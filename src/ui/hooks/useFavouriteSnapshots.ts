import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readModelChoice } from '../../data/cache/modelChoice';
import { createLimiter } from '../../data/queue';
import { getForecast, peekVerifications } from '../../data/repository';
import { comparisonHours, dayDigest } from '../../domain/dayDigest';
import type { ComparisonHour, DayDigest } from '../../domain/dayDigest';
import type { BlendedPoint } from '../../domain/modelCascade';
import { MODEL_ORDER } from '../../domain/models';
import type { ForecastBundle, ModelId, Place } from '../../domain/types';
import type { ModelVerification } from '../../domain/reliability';
import type { CascadeView } from '../cascadeView';
import { computeCascadeView } from './useCascadeView';
import { terrainOf } from './useTerrain';

/*
 * Apercu de chaque favori pour la carte « Mes lieux » : la valeur du
 * moment selon le modele que la page du lieu retiendrait, avec les memes
 * intrants (terrain, choix manuel, verification deja en cache). Aucune
 * requete de verification ici : seule la prevision est chargee, et elle
 * sert ensuite telle quelle a l'ouverture du lieu. Au plus
 * `FAVOURITE_LOADS_AT_ONCE` lieux chargent a la fois, les autres attendent
 * leur tour : dix favoris ne font pas dix requetes d'un coup.
 */

/** Combien de lieux chargent leur prevision en meme temps ; les suivants attendent, dans l'ordre. */
export const FAVOURITE_LOADS_AT_ONCE = 4;

let limitLoads = createLimiter(FAVOURITE_LOADS_AT_ONCE);

/** Repart d'un plafond vide : une tache restee en vol d'un essai ne doit pas bloquer le suivant. */
export function resetFavouriteLoadsForTests(): void {
  limitLoads = createLimiter(FAVOURITE_LOADS_AT_ONCE);
}

export type FavouriteSnapshot =
  | { readonly place: Place; readonly status: 'loading' }
  | { readonly place: Place; readonly status: 'error' }
  | {
      readonly place: Place;
      readonly status: 'ready';
      /** Modele retenu a l'instant present, ou null si aucun ne le couvre. */
      readonly model: ModelId | null;
      readonly point: BlendedPoint | null;
      readonly manual: boolean;
      /** 24 prochaines heures, pour comparer les lieux ; null sans heure a venir. */
      readonly digest: DayDigest | null;
      /** 48 prochaines heures selon le modele retenu, pour tracer deux lieux ensemble. */
      readonly hours: readonly ComparisonHour[];
    };

/**
 * Apercu d'un lieu a partir d'une cascade deja calculee : celle de la page pour le lieu ouvert, pour
 * que sa ligne dise exactement ce que la page dit (meme modele, meme valeur).
 */
export function snapshotFromView(input: {
  readonly place: Place;
  readonly view: CascadeView;
  readonly preferred: ModelId | null;
  readonly now: Date;
}): FavouriteSnapshot {
  const { view } = input;
  const points = view.points.filter((p) => p !== null);
  const point = view.nowIndex === -1 ? null : (view.points[view.nowIndex] ?? null);
  return {
    place: input.place,
    status: 'ready',
    model: point?.model ?? null,
    point,
    manual: input.preferred !== null && input.preferred === point?.model,
    digest: dayDigest({ points, now: input.now }),
    hours: comparisonHours({ points, now: input.now }),
  };
}

/** Valeur du moment d'un favori, pure : exportee pour les tests. */
export function snapshotOf(input: {
  readonly place: Place;
  readonly bundle: ForecastBundle;
  readonly verification: readonly ModelVerification[];
  readonly preferred: ModelId | null;
  readonly now: Date;
}): FavouriteSnapshot {
  const view = computeCascadeView(
    input.bundle,
    {
      terrain: terrainOf(input.bundle.place),
      verification: input.verification,
      preferred: input.preferred,
    },
    input.now,
  );
  return snapshotFromView({
    place: input.place,
    view,
    preferred: input.preferred,
    now: input.now,
  });
}

async function loadSnapshot(place: Place): Promise<FavouriteSnapshot> {
  try {
    const [forecast, verification] = await Promise.all([
      getForecast({ place, models: MODEL_ORDER }),
      peekVerifications(place, MODEL_ORDER),
    ]);
    if (!forecast.ok) {
      return { place, status: 'error' };
    }
    return snapshotOf({
      place,
      bundle: forecast.value.bundle,
      verification: verification?.verifications ?? [],
      preferred: readModelChoice(place.id),
      now: new Date(),
    });
  } catch {
    // Une prevision qui leve au lieu de repondre est l'echec de CE lieu : la ligne le dit.
    return { place, status: 'error' };
  }
}

export interface FavouriteSnapshots {
  readonly snapshots: readonly FavouriteSnapshot[];
  /** Redemande les lieux dont la prevision a echoue ; les autres restent affiches, sans nouvelle requete. */
  readonly retry: () => void;
}

/** Apercus des lieux, completes au fil des reponses, au plus quatre requetes a la fois. */
export function useFavouriteSnapshots(places: readonly Place[]): FavouriteSnapshots {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, FavouriteSnapshot>>(new Map());
  // Nombre de reprises demandees par lieu : un lieu n'est (re)lance que si ce nombre a change.
  const [retries, setRetries] = useState<ReadonlyMap<string, number>>(new Map());
  // Pour quel nombre de reprises le chargement de chaque lieu a deja ete lance.
  const started = useRef(new Map<string, number>());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const ids = new Set(places.map((place) => place.id));
    for (const id of [...started.current.keys()]) {
      if (!ids.has(id)) {
        // Un lieu retire puis remis est recharge : l'ancien apercu a pu vieillir.
        started.current.delete(id);
      }
    }
    for (const place of places) {
      const attempt = retries.get(place.id) ?? 0;
      if (started.current.get(place.id) === attempt) {
        continue;
      }
      started.current.set(place.id, attempt);
      // La tache ne part que si la vue est encore la quand son tour vient : quitter l'onglet
      // vide la file au lieu de lancer les requetes restantes.
      void limitLoads(async () => (alive.current ? loadSnapshot(place) : null)).then((snapshot) => {
        if (snapshot !== null && alive.current) {
          setLoaded((previous) => new Map(previous).set(place.id, snapshot));
        }
      });
    }
  }, [places, retries]);

  const retry = useCallback(() => {
    const failed = [...loaded.values()]
      .filter((snapshot) => snapshot.status === 'error')
      .map((snapshot) => snapshot.place.id);
    if (failed.length === 0) {
      return;
    }
    setLoaded((previous) => {
      const next = new Map(previous);
      for (const id of failed) {
        next.delete(id);
      }
      return next;
    });
    setRetries((previous) => {
      const next = new Map(previous);
      for (const id of failed) {
        next.set(id, (previous.get(id) ?? 0) + 1);
      }
      return next;
    });
  }, [loaded]);

  const snapshots = useMemo(
    () =>
      places.map(
        (place): FavouriteSnapshot => loaded.get(place.id) ?? { place, status: 'loading' },
      ),
    [places, loaded],
  );
  return { snapshots, retry };
}
