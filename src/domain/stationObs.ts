import { haversineKm } from './terrain';

/*
 * Sol et neige mesures a une station de Meteo-France (K3b). Les valeurs viennent de l'API d'observations
 * (« Donnees d'observation », mesure horaire d'une station) : temperatures du sol a 10, 20, 50 et 100 cm
 * de profondeur, etat du sol (code de 0 a 9) et hauteur totale de la couverture neigeuse. Ce sont des
 * MESURES (`observed`), jamais melangees aux previsions d'ICON de K3.
 *
 * Les unites sont celles du descriptif technique de Meteo-France (juin 2026) : kelvins pour les
 * temperatures, metres pour la neige. Une valeur absente est `null` de bout en bout, jamais zero : un
 * zero de neige est une mesure (« pas de neige »), un `null` est un capteur muet ou absent. Une valeur
 * hors de ce qu'un sol ou un manteau neigeux peut avoir (des degres Celsius pris pour des kelvins, par
 * exemple) est ecartee, pas corrigee.
 */

export const STATION_OBS = {
  /** Au-dela, une station n'est plus « pres » du lieu : le sol et la neige changent vite avec le lieu. */
  radiusKm: 50,
  /**
   * Stations lues l'une apres l'autre, de la plus proche, pour en trouver une qui mesure le sol ou la neige. Trois
   * est le minimum pour Lyon (Tete d'Or et Saint-Genis-Laval, pack ETENDU, passent avant Bron, pack RADOME, qui
   * mesure) ; trois stations sans capteur plus proches qu'une qui en a un la cacheraient (la fiche dit alors, en
   * toutes lettres, que seules les plus proches sont lues).
   */
  probeCount: 3,
  /** Une mesure horaire a normalement moins d'une heure, plus un delai de transmission : au-dela de 90 minutes, elle est dite ancienne (un choix de l'application). */
  oldAfterMinutes: 90,
  /** Au-dela de trois heures, la station a manque au moins deux publications : sa mesure n'est plus utilisee. */
  usableUntilMinutes: 180,
  /** Temperatures du sol plausibles, en kelvins : de -40 a +60 degres Celsius. */
  soilKelvin: { min: 233.15, max: 333.15 },
  /** Hauteur de neige plausible, en metres (un manteau de montagne depasse rarement 6 m). */
  snowMetresMax: 20,
} as const;

const MINUTE_MS = 60_000;
const KELVIN_OFFSET = 273.15;

/** Une station de la liste de Meteo-France. */
export interface ObsStation {
  /** Le numero a 8 chiffres (departement, commune, rang), garde en texte : un zero de tete compte. */
  readonly id: string;
  /** Le nom usuel tel que publie, vide s'il manque. */
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  /** Altitude de la station, metres ; `null` si la liste ne la donne pas. */
  readonly altitude: number | null;
}

/** Une station proche d'un lieu, avec sa distance au lieu, en km, a un dixieme pres. */
export interface ObsCandidate extends ObsStation {
  readonly distanceKm: number;
}

/** Les codes de la table officielle de l'etat du sol (0 : sec, 4 : gele, 5 : verglas, 9 : tres sec avec fissures...). */
export const GROUND_STATE_CODES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type GroundStateCode = (typeof GROUND_STATE_CODES)[number];

export function isGroundStateCode(value: unknown): value is GroundStateCode {
  return typeof value === 'number' && (GROUND_STATE_CODES as readonly number[]).includes(value);
}

/** Les temperatures du sol, en degres Celsius, a un dixieme, par profondeur sous la surface. */
export interface SoilTemperatures {
  readonly cm10: number | null;
  readonly cm20: number | null;
  readonly cm50: number | null;
  readonly cm100: number | null;
}

/** La derniere mesure horaire d'une station. */
export interface StationReading {
  /** L'instant de la mesure par le capteur (`validity_time`), epoch ms. */
  readonly validityMs: number;
  readonly soil: SoilTemperatures;
  readonly groundState: GroundStateCode | null;
  /** Hauteur totale de la couverture neigeuse, metres ; 0 : la station mesure et il n'y a pas de neige. */
  readonly snowDepthMetres: number | null;
}

/** Ce que la lecture d'un lieu garde : la station retenue et sa mesure, ou pourquoi il n'y en a pas. */
export interface StationObsData {
  readonly radiusKm: number;
  /** Stations de la liste a moins de `radiusKm` du lieu. */
  readonly nearby: number;
  /**
   * Stations plus proches que celle retenue (ou, sans station retenue, toutes celles qui ont ete lues) qui
   * n'ont pas servi : mesure sans sol ni neige, plus vieille que trois heures, ou rien de publie. Au plus
   * `STATION_OBS.probeCount` stations sont lues.
   */
  readonly passedOver: number;
  readonly found: {
    readonly station: ObsCandidate;
    readonly reading: StationReading;
  } | null;
}

/** Kelvins vers degres Celsius a un dixieme ; `null` pour une absence ou une valeur hors de la plage d'un sol. */
export function kelvinToSoilCelsius(kelvin: number | null): number | null {
  if (kelvin === null || !Number.isFinite(kelvin)) {
    return null;
  }
  if (kelvin < STATION_OBS.soilKelvin.min || kelvin > STATION_OBS.soilKelvin.max) {
    return null;
  }
  const celsius = Math.round((kelvin - KELVIN_OFFSET) * 10) / 10;
  // Pas de « -0 » : un sol a 273,12 K vaut 0 degre.
  return celsius === 0 ? 0 : celsius;
}

/** Une hauteur de neige en metres, ou `null` si elle est absente ou hors de ce qu'un manteau peut etre. */
export function plausibleSnowDepth(metres: number | null): number | null {
  if (metres === null || !Number.isFinite(metres)) {
    return null;
  }
  return metres >= 0 && metres <= STATION_OBS.snowMetresMax ? metres : null;
}

export function groundStateOf(code: number | null): GroundStateCode | null {
  return isGroundStateCode(code) ? code : null;
}

/** Les valeurs lues telles que la station les donne, avant conversion. */
export interface RawReading {
  readonly validityMs: number;
  readonly t10: number | null;
  readonly t20: number | null;
  readonly t50: number | null;
  readonly t100: number | null;
  readonly groundState: number | null;
  readonly snowDepth: number | null;
}

/** Range une lecture brute : kelvins en degres, neige en metres, etat du sol en code ; chaque valeur seule, jamais zero par defaut. */
export function readingFrom(raw: RawReading): StationReading {
  return {
    validityMs: raw.validityMs,
    soil: {
      cm10: kelvinToSoilCelsius(raw.t10),
      cm20: kelvinToSoilCelsius(raw.t20),
      cm50: kelvinToSoilCelsius(raw.t50),
      cm100: kelvinToSoilCelsius(raw.t100),
    },
    groundState: groundStateOf(raw.groundState),
    snowDepthMetres: plausibleSnowDepth(raw.snowDepth),
  };
}

/** La station donne-t-elle au moins une valeur de sol, d'etat du sol ou de neige (un zero de neige en est une) ? */
export function hasSoilOrSnow(reading: StationReading): boolean {
  const { cm10, cm20, cm50, cm100 } = reading.soil;
  return (
    cm10 !== null ||
    cm20 !== null ||
    cm50 !== null ||
    cm100 !== null ||
    reading.groundState !== null ||
    reading.snowDepthMetres !== null
  );
}

/** L'age de la mesure en minutes entieres ; une mesure datee du futur (horloge decalee) vaut 0. */
export function readingAgeMinutes(reading: StationReading, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - reading.validityMs) / MINUTE_MS));
}

export function isOld(reading: StationReading, now: Date): boolean {
  return readingAgeMinutes(reading, now) > STATION_OBS.oldAfterMinutes;
}

/** Une mesure utilisable : pas plus vieille que trois heures, et qui dit quelque chose du sol ou de la neige. */
export function isUsable(reading: StationReading, now: Date): boolean {
  return (
    readingAgeMinutes(reading, now) <= STATION_OBS.usableUntilMinutes && hasSoilOrSnow(reading)
  );
}

/**
 * Les stations de la liste a moins de `STATION_OBS.radiusKm` du lieu, de la plus proche a la plus loin
 * (a egalite, par numero). La distance est arrondie a un dixieme de km, et c'est cette valeur qui se
 * compare au rayon : celle que l'ecran montre est celle qui a decide.
 */
export function nearbyStations(
  stations: readonly ObsStation[],
  latitude: number,
  longitude: number,
): ObsCandidate[] {
  const candidates: ObsCandidate[] = [];
  for (const station of stations) {
    if (!Number.isFinite(station.latitude) || !Number.isFinite(station.longitude)) {
      continue;
    }
    const distanceKm =
      Math.round(haversineKm(latitude, longitude, station.latitude, station.longitude) * 10) / 10;
    if (distanceKm <= STATION_OBS.radiusKm) {
      candidates.push({ ...station, distanceKm });
    }
  }
  return candidates.sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
}

/** De combien la station est plus haute (positif) ou plus basse (negatif) que le lieu, metres ; `null` sans altitude. */
export function altitudeGapMetres(station: ObsStation, elevation: number): number | null {
  if (station.altitude === null) {
    return null;
  }
  const gap = Math.round(station.altitude - elevation);
  return gap === 0 ? 0 : gap;
}
