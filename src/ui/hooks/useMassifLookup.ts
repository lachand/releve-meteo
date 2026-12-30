import { useEffect, useMemo, useState } from 'react';
import { loadMassifs } from '../../data/clients/massifs';
import type { HttpResult } from '../../data/clients/http';
import { massifAt, mayBeInMassif } from '../../domain/massif';
import type { Massif } from '../../domain/massif';

/** Un point dont on cherche le massif : seules ses coordonnees comptent. */
export interface LookupPoint {
  readonly latitude: number;
  readonly longitude: number;
}

export type MassifLookup =
  /** Pas de lieu, ou un lieu hors des regions de montagne, ou dans aucun contour de massif. */
  | { readonly status: 'outside' }
  /** Le fichier des contours se lit. */
  | { readonly status: 'loading' }
  | { readonly status: 'found'; readonly massif: Massif }
  /** Le fichier des contours n'a pas pu etre lu : on ne sait pas dire si le lieu est en massif. */
  | { readonly status: 'unavailable' };

const OUTSIDE = { status: 'outside' } as const;
const LOADING = { status: 'loading' } as const;
const UNAVAILABLE = { status: 'unavailable' } as const;

interface Settled {
  readonly key: string;
  readonly outcome: HttpResult<readonly Massif[]>;
}

/**
 * Le massif du lieu, retrouve par ses COORDONNEES dans les contours officiels livres avec l'application
 * (aucune position ne quitte l'appareil). Un lieu hors des regions de montagne est dit « hors massif »
 * sans lire le fichier : seuls les lieux des Alpes, des Pyrenees et de la Corse le chargent. Le fichier
 * est lu une fois par session ; un echec n'est pas retenu, le lieu suivant le relit.
 */
export function useMassifLookup(point: LookupPoint | null): MassifLookup {
  // Les coordonnees seules comptent : un objet neuf pour le meme lieu ne relit ni ne recalcule rien.
  const latitude = point?.latitude ?? null;
  const longitude = point?.longitude ?? null;
  const key =
    latitude !== null && longitude !== null && mayBeInMassif(latitude, longitude)
      ? `${latitude.toFixed(4)}:${longitude.toFixed(4)}`
      : null;
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    if (key === null) {
      return;
    }
    let cancelled = false;
    void loadMassifs().then((outcome) => {
      if (!cancelled) {
        setSettled({ key, outcome });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return useMemo((): MassifLookup => {
    if (latitude === null || longitude === null || key === null) {
      return OUTSIDE;
    }
    if (settled === null || settled.key !== key) {
      return LOADING;
    }
    if (!settled.outcome.ok) {
      return UNAVAILABLE;
    }
    const massif = massifAt(latitude, longitude, settled.outcome.value);
    return massif === null ? OUTSIDE : { status: 'found', massif };
  }, [latitude, longitude, key, settled]);
}
