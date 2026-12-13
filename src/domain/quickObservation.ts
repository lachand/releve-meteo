import { MODEL_ORDER } from './models';
import type { ForecastBundle, LocalIsoHour, ModelId } from './types';

/*
 * Observation rapide : un geste, « il pleut ici », « sec », « brouillard », « neige ». Ce que chaque
 * modele disait de cette heure est FIGE au moment du geste : on ne relit rien apres coup, l'observation
 * est un temoignage date, pas une valeur qui bouge avec les mises a jour. Provenance : ce que vous voyez
 * est « observed », saisi par vous ; ce que disaient les modeles est « forecast ».
 *
 * Une valeur que le modele n'a pas donnee reste « non noté » : jamais « sec », jamais « faux » (AGENTS.md,
 * regle 3). Les seuils disent ce que veut dire chaque mot ; ils sont nommes ici et rien d'autre ne decide.
 */

export type ObservedNature = 'rain' | 'dry' | 'fog' | 'snow';

export const OBSERVED_NATURES: readonly ObservedNature[] = ['rain', 'dry', 'fog', 'snow'];

export const QUICK_OBSERVATIONS = {
  /** Pluie : au moins ce cumul, en mm, dans l'heure (le seuil de « 0,1 mm » des pluviometres). */
  rainMm: 0.1,
  /** Brouillard : une visibilite sous ce seuil, en m (la definition meteorologique du brouillard). */
  fogVisibilityM: 1000,
  /** Neige : au moins cette chute, en cm, dans l'heure. */
  snowCm: 0.1,
  /** Observations gardees, tous lieux confondus, au plus. */
  maxKept: 400,
  /** Rien n'est conclu avant ce nombre d'observations comparables, par modele. */
  minToConclude: 8,
} as const;

/** Codes WMO du brouillard (45) et du brouillard givrant (48). */
const FOG_CODES: ReadonlySet<number> = new Set([45, 48]);

function isSnowCode(code: number): boolean {
  // 71 a 77 : chutes de neige, grains de neige ; 85 et 86 : averses de neige.
  return (code >= 71 && code <= 77) || code === 85 || code === 86;
}

/** Ce qu'un modele disait de l'heure, aux seules valeurs qui servent a juger. */
export interface ModelSnapshot {
  readonly model: ModelId;
  /** Cumul de l'heure, mm. */
  readonly precipitation: number | null;
  /** Neige de l'heure, cm. */
  readonly snowfall: number | null;
  /** Visibilite, m. */
  readonly visibility: number | null;
  readonly weatherCode: number | null;
}

export interface QuickObservation {
  /** Un geste par lieu et par heure : `lieu|heure`. Le suivant, dans la meme heure, remplace le precedent. */
  readonly id: string;
  readonly placeId: string;
  /** Instant du geste, epoch ms. */
  readonly takenAt: number;
  /** L'heure de prevision figee : celle de « Maintenant ». */
  readonly hour: LocalIsoHour;
  readonly nature: ObservedNature;
  readonly models: readonly ModelSnapshot[];
}

/** Ce que le modele disait de la nature observee : oui, non, ou rien de lisible. */
export type Said = 'yes' | 'no' | 'unknown';

/** Le modele avait-il annonce cette nature ? « sec » se lit comme l'absence de pluie. */
export function modelSaid(snapshot: ModelSnapshot, nature: ObservedNature): Said {
  if (nature === 'rain' || nature === 'dry') {
    if (snapshot.precipitation === null) {
      return 'unknown';
    }
    return snapshot.precipitation >= QUICK_OBSERVATIONS.rainMm ? 'yes' : 'no';
  }
  if (nature === 'fog') {
    const { visibility, weatherCode } = snapshot;
    if (visibility === null && weatherCode === null) {
      return 'unknown';
    }
    const foggy =
      (visibility !== null && visibility < QUICK_OBSERVATIONS.fogVisibilityM) ||
      (weatherCode !== null && FOG_CODES.has(weatherCode));
    return foggy ? 'yes' : 'no';
  }
  const { snowfall, weatherCode } = snapshot;
  if (snowfall === null && weatherCode === null) {
    return 'unknown';
  }
  const snowy =
    (snowfall !== null && snowfall >= QUICK_OBSERVATIONS.snowCm) ||
    (weatherCode !== null && isSnowCode(weatherCode));
  return snowy ? 'yes' : 'no';
}

export type Verdict = 'right' | 'wrong' | 'not_noted';

/** Le modele avait-il vu juste ? Sans valeur lisible : « non noté », jamais un jugement. */
export function verdictOf(snapshot: ModelSnapshot, nature: ObservedNature): Verdict {
  const said = modelSaid(snapshot, nature);
  if (said === 'unknown') {
    return 'not_noted';
  }
  // Pour « sec », voir de l'eau est une erreur ; pour les autres, ne pas l'annoncer en est une.
  const expectedYes = nature !== 'dry';
  return (said === 'yes') === expectedYes ? 'right' : 'wrong';
}

/** Les valeurs de l'heure `index` de chaque modele qui en a une, dans l'ordre du catalogue. */
export function snapshotModels(bundle: ForecastBundle, index: number): readonly ModelSnapshot[] {
  const snapshots: ModelSnapshot[] = [];
  for (const model of MODEL_ORDER) {
    const point = bundle.series[model]?.hourly[index];
    if (point === undefined) {
      continue;
    }
    snapshots.push({
      model,
      precipitation: point.precipitation.value,
      snowfall: point.snowfall.value,
      visibility: point.visibility.value,
      weatherCode: point.weatherCode,
    });
  }
  return snapshots;
}

/** L'observation du moment, ou null sans heure courante ni modele a cette heure : on ne note pas dans le vide. */
export function makeObservation(input: {
  readonly bundle: ForecastBundle;
  readonly nowIndex: number;
  readonly nature: ObservedNature;
  readonly now: Date;
}): QuickObservation | null {
  const hour = input.bundle.timeline[input.nowIndex];
  if (hour === undefined) {
    return null;
  }
  const models = snapshotModels(input.bundle, input.nowIndex);
  if (models.length === 0) {
    return null;
  }
  const placeId = input.bundle.place.id;
  return {
    id: `${placeId}|${hour}`,
    placeId,
    takenAt: input.now.getTime(),
    hour,
    nature: input.nature,
    models,
  };
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isSnapshot(value: unknown): value is ModelSnapshot {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.model === 'string' &&
    (MODEL_ORDER as readonly string[]).includes(entry.model) &&
    // Les quatre champs sont requis (null compris) : `undefined` est un enregistrement abime.
    'precipitation' in entry &&
    'snowfall' in entry &&
    'visibility' in entry &&
    'weatherCode' in entry &&
    isNullableNumber(entry.precipitation) &&
    isNullableNumber(entry.snowfall) &&
    isNullableNumber(entry.visibility) &&
    isNullableNumber(entry.weatherCode)
  );
}

/** Un fichier de sauvegarde ou un stockage abime n'entre jamais : chaque enregistrement est verifie. */
export function isQuickObservation(value: unknown): value is QuickObservation {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.placeId === 'string' &&
    typeof entry.takenAt === 'number' &&
    Number.isFinite(entry.takenAt) &&
    typeof entry.hour === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(entry.hour) &&
    typeof entry.nature === 'string' &&
    (OBSERVED_NATURES as readonly string[]).includes(entry.nature) &&
    Array.isArray(entry.models) &&
    entry.models.length > 0 &&
    entry.models.every(isSnapshot)
  );
}

/** Ajoute l'observation (celle du meme lieu et de la meme heure est remplacee), la plus recente en tete. */
export function upsertObservation(
  list: readonly QuickObservation[],
  observation: QuickObservation,
): readonly QuickObservation[] {
  return [observation, ...list.filter((entry) => entry.id !== observation.id)]
    .sort((a, b) => b.takenAt - a.takenAt)
    .slice(0, QUICK_OBSERVATIONS.maxKept);
}

/**
 * Reunit deux listes (une sauvegarde et un appareil) : une observation par identifiant, celle de
 * `preferred` l'emporte, la plus recente en tete, `maxKept` au plus. Restaurer ne fait pas perdre
 * ce qui a ete note depuis la sauvegarde.
 */
export function mergeObservations(
  base: readonly QuickObservation[],
  preferred: readonly QuickObservation[],
): readonly QuickObservation[] {
  const byId = new Map<string, QuickObservation>();
  for (const entry of [...base, ...preferred]) {
    byId.set(entry.id, entry);
  }
  return [...byId.values()]
    .sort((a, b) => b.takenAt - a.takenAt)
    .slice(0, QUICK_OBSERVATIONS.maxKept);
}

export function removeObservation(
  list: readonly QuickObservation[],
  id: string,
): readonly QuickObservation[] {
  return list.filter((entry) => entry.id !== id);
}

export interface NatureTally {
  readonly right: number;
  readonly wrong: number;
}

export interface ModelTally {
  readonly model: ModelId;
  readonly right: number;
  readonly wrong: number;
  /** Observations ou ce modele n'avait pas de valeur lisible : comptees a part, jamais fausses ni justes. */
  readonly notNoted: number;
  readonly byNature: Readonly<Record<ObservedNature, NatureTally>>;
}

export interface RankedModel {
  readonly model: ModelId;
  readonly right: number;
  /** Observations ou le modele avait une valeur lisible : justes plus fausses. */
  readonly comparable: number;
}

export interface ObservationsSummary {
  /** Observations de ce lieu. */
  readonly total: number;
  readonly byNature: Readonly<Record<ObservedNature, number>>;
  /** Observations encore attendues avant de pouvoir comparer les modeles. */
  readonly needed: number;
  readonly remaining: number;
  /** Les modeles vus au moins une fois, dans l'ordre du catalogue. */
  readonly models: readonly ModelTally[];
  /** Vide tant qu'aucun modele n'a assez d'observations comparables ; sinon du plus souvent juste au moins. */
  readonly ranked: readonly RankedModel[];
}

const EMPTY_NATURES = { rain: 0, dry: 0, fog: 0, snow: 0 } as const;

/** Ce que les observations d'un lieu disent de chaque modele, sans rien conclure avant d'en avoir assez. */
export function summarizeObservations(
  list: readonly QuickObservation[],
  placeId: string,
): ObservationsSummary {
  const mine = list.filter((entry) => entry.placeId === placeId);
  const byNature: Record<ObservedNature, number> = { ...EMPTY_NATURES };
  const tallies = new Map<
    ModelId,
    {
      right: number;
      wrong: number;
      notNoted: number;
      byNature: Record<ObservedNature, { right: number; wrong: number }>;
    }
  >();
  for (const entry of mine) {
    byNature[entry.nature] += 1;
    for (const snapshot of entry.models) {
      let tally = tallies.get(snapshot.model);
      if (tally === undefined) {
        tally = {
          right: 0,
          wrong: 0,
          notNoted: 0,
          byNature: {
            rain: { right: 0, wrong: 0 },
            dry: { right: 0, wrong: 0 },
            fog: { right: 0, wrong: 0 },
            snow: { right: 0, wrong: 0 },
          },
        };
        tallies.set(snapshot.model, tally);
      }
      const verdict = verdictOf(snapshot, entry.nature);
      if (verdict === 'not_noted') {
        tally.notNoted += 1;
      } else if (verdict === 'right') {
        tally.right += 1;
        tally.byNature[entry.nature].right += 1;
      } else {
        tally.wrong += 1;
        tally.byNature[entry.nature].wrong += 1;
      }
    }
  }
  const models: ModelTally[] = MODEL_ORDER.flatMap((model) => {
    const tally = tallies.get(model);
    return tally === undefined ? [] : [{ model, ...tally }];
  });
  const needed = QUICK_OBSERVATIONS.minToConclude;
  const ranked: RankedModel[] = models
    .map((tally) => ({
      model: tally.model,
      right: tally.right,
      comparable: tally.right + tally.wrong,
    }))
    .filter((entry) => entry.comparable >= needed)
    // Tri stable : a part et a nombre egaux, l'ordre du catalogue (du plus fin au plus large) demeure.
    .sort((a, b) => b.right / b.comparable - a.right / a.comparable || b.comparable - a.comparable);
  return {
    total: mine.length,
    byNature,
    needed,
    remaining: Math.max(0, needed - mine.length),
    models,
    ranked,
  };
}
