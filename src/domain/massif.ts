/*
 * Massif du bulletin d'estimation du risque d'avalanche (BRA) d'un lieu, retrouve sur l'appareil dans
 * les contours officiels de Meteo-France (public/data/massifs-bra.json, Licence Ouverte 2.0) : le
 * bulletin est publie par massif (35 : Alpes, Pyrenees, Corse), et un lieu n'a pas de massif dans son
 * nom. Rien n'est demande a l'utilisateur, et aucune position ne part nulle part pour le trouver.
 */

import { insideRing } from './geometry';
import type { Ring } from './geometry';

export type MassifZone = 'Alpes du Nord' | 'Alpes du Sud' | 'Corse' | 'Pyrénées';

export interface Massif {
  /** Numero du massif dans le bulletin (1 a 74) : celui que prend l'API. */
  readonly id: number;
  readonly name: string;
  readonly zone: MassifZone;
  /** Anneaux exterieurs, [longitude, latitude]. Les contours officiels n'ont ni trou ni autre forme. */
  readonly rings: readonly Ring[];
}

/**
 * Le massif qui contient le point, ou `null`. Jamais de repli sur le massif le plus proche, contrairement
 * aux departements : hors des contours officiels il n'y a pas de bulletin, et le bulletin d'une autre
 * montagne serait pire que pas de bulletin du tout. Une coordonnee absente ou illisible ne donne aucun
 * massif.
 */
export function massifAt(
  latitude: number,
  longitude: number,
  massifs: readonly Massif[],
): Massif | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return (
    massifs.find((massif) => massif.rings.some((ring) => insideRing(latitude, longitude, ring))) ??
    null
  );
}

export interface MassifRegion {
  readonly name: string;
  readonly minLatitude: number;
  readonly maxLatitude: number;
  readonly minLongitude: number;
  readonly maxLongitude: number;
}

/**
 * Boites qui contiennent tous les massifs, avec une marge d'environ 0,1 degre : un lieu hors de ces trois
 * boites ne peut pas etre en massif, et l'application ne telecharge alors pas les contours (150 ko) pour
 * Paris ou Brest. Un essai verifie que chaque sommet du fichier livre y tient.
 */
export const MASSIF_REGIONS: readonly MassifRegion[] = [
  { name: 'Alpes', minLatitude: 43.8, maxLatitude: 46.5, minLongitude: 5.0, maxLongitude: 7.8 },
  { name: 'Pyrénées', minLatitude: 42.2, maxLatitude: 43.3, minLongitude: -1.4, maxLongitude: 2.8 },
  { name: 'Corse', minLatitude: 41.6, maxLatitude: 42.7, minLongitude: 8.7, maxLongitude: 9.4 },
];

/** Vrai si le lieu est dans l'une des boites : alors seulement il vaut la peine de lire les contours. */
export function mayBeInMassif(latitude: number, longitude: number): boolean {
  return MASSIF_REGIONS.some(
    (region) =>
      latitude >= region.minLatitude &&
      latitude <= region.maxLatitude &&
      longitude >= region.minLongitude &&
      longitude <= region.maxLongitude,
  );
}
