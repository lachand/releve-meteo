import { leadHoursFrom } from './time';
import type { DailyPoint, HourlyPoint } from './types';

/*
 * Pluie, neige ou melange : ce que le modele annonce de la phase de l'eau qui tombe.
 *
 * Open-Meteo donne `precipitation` en mm d'EAU (pluie, averses et neige en equivalent eau) et
 * `snowfall` en cm de neige fraiche. Sa documentation convertit l'un en l'autre avec un rapport fixe,
 * pour chaque modele que Relevé lit (pages Meteo-France, DWD, ECMWF et GFS) : « Snowfall converts the
 * native snowfall water equivalent with 0.7 cm per mm. Rain is total precipitation minus the snowfall
 * water equivalent » ; la page de l'API l'illustre : « 7 cm snow = 10 mm precipitation water
 * equivalent ». La part de l'eau tombee en neige se lit donc sans rien supposer d'autre.
 *
 * Il n'existe pas de code WMO « pluie et neige melees » dans la table d'Open-Meteo : le melange ne se lit
 * que dans les quantites. Rien ici n'est une mesure : c'est une lecture de la prevision du modele, et
 * l'ecran le dit.
 */

/** Hauteur de neige fraiche, cm, pour 1 mm d'eau (rapport fixe d'Open-Meteo, non mesure sur le terrain). */
export const SNOW_CM_PER_MM_WATER = 0.7;

/** Cumul, mm, a partir duquel une heure (ou un jour) compte comme mouillee : le seuil de l'ensemble. */
export const WET_MIN_MM = 0.1;

/**
 * Part de l'eau tombee en neige. Jusqu'a `min` : de la pluie (la neige est dans l'arrondi). A partir de
 * `max` : de la neige. Entre les deux : pluie et neige melees. Deux seuils de Relevé, pas du modele.
 */
export const MIXED_SNOW_SHARE = { min: 0.1, max: 0.9 } as const;

/** Les arrondis de la division ne decident pas d'une borne : 6,3 cm sur 10 mm valent bien 90 %. */
const SHARE_TOLERANCE = 1e-9;

/** Codes WMO de neige : neige, grains de neige et averses de neige. */
export const SNOW_WEATHER_CODES: ReadonlySet<number> = new Set([71, 73, 75, 77, 85, 86]);

/** Codes WMO de pluie : bruine, pluie, averses, orages, verglacantes comprises (liquides avant de geler). */
const RAIN_WEATHER_CODES: ReadonlySet<number> = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99,
]);

export type PrecipitationPhase = 'dry' | 'rain' | 'snow' | 'mixed' | 'unknown';

/** Toutes les phases, pour relire un enregistrement garde sur l'appareil sans lui faire confiance. */
export const PRECIPITATION_PHASES: readonly PrecipitationPhase[] = [
  'dry',
  'rain',
  'snow',
  'mixed',
  'unknown',
];

export interface PhaseInput {
  /** Eau tombee, mm : pluie, averses et neige en equivalent eau. */
  readonly precipitationMm: number | null;
  /** Neige fraiche, cm. */
  readonly snowfallCm: number | null;
  /** Code de temps WMO. */
  readonly weatherCode: number | null;
}

export interface PhaseReading {
  readonly phase: PrecipitationPhase;
  /** Part de l'eau tombee en neige (0 a 1), ou null quand la neige annoncee ou le cumul manque. */
  readonly snowShare: number | null;
  /** Ce qui a decide : les quantites, le code de temps, ou rien (sec, ou phase inconnue). */
  readonly basis: 'amounts' | 'code' | null;
}

type Family = 'rain' | 'snow' | null;

function familyOfCode(code: number | null): Family {
  if (code === null) {
    return null;
  }
  if (SNOW_WEATHER_CODES.has(code)) {
    return 'snow';
  }
  return RAIN_WEATHER_CODES.has(code) ? 'rain' : null;
}

function snowShareOf(precipitationMm: number | null, snowfallCm: number | null): number | null {
  if (precipitationMm === null || snowfallCm === null) {
    return null;
  }
  return Math.min(1, snowfallCm / SNOW_CM_PER_MM_WATER / precipitationMm);
}

function phaseOfShare(share: number): 'rain' | 'snow' | 'mixed' {
  if (share >= MIXED_SNOW_SHARE.max - SHARE_TOLERANCE) {
    return 'snow';
  }
  return share <= MIXED_SNOW_SHARE.min + SHARE_TOLERANCE ? 'rain' : 'mixed';
}

/**
 * La phase d'une heure, ou d'un jour entier (memes unites, meme sens : la part de l'eau tombee en neige).
 * Les quantites decident quand elles sont toutes deux annoncees ; le code de temps decide sinon, et ne
 * sait dire que pluie ou neige. Quand code et quantites s'opposent (code de neige, quantites de pluie, ou
 * l'inverse), le modele annonce les deux : melange. Une phase qu'aucun des deux ne donne reste inconnue,
 * jamais « pluie » par defaut.
 */
export function classifyPrecipitation(input: PhaseInput): PhaseReading {
  const { precipitationMm, snowfallCm, weatherCode } = input;
  if (precipitationMm !== null && precipitationMm < WET_MIN_MM) {
    return { phase: 'dry', snowShare: null, basis: null };
  }
  const family = familyOfCode(weatherCode);
  const share = snowShareOf(precipitationMm, snowfallCm);
  if (share === null) {
    return family === null
      ? { phase: 'unknown', snowShare: null, basis: null }
      : { phase: family, snowShare: null, basis: 'code' };
  }
  const fromAmounts = phaseOfShare(share);
  // Un code de pluie ou de neige que les quantites ne confirment pas (elles disent l'autre phase, ou un
  // melange) se lit comme un melange : le modele annonce les deux.
  const opposed = family !== null && family !== fromAmounts;
  return { phase: opposed ? 'mixed' : fromAmounts, snowShare: share, basis: 'amounts' };
}

export interface PrecipitationSummary {
  /** Eau tombee sur la fenetre, mm ; null quand aucune heure n'a de cumul. */
  readonly waterMm: number | null;
  /** Neige fraiche sur la fenetre, cm ; null quand aucune heure n'en annonce la hauteur. */
  readonly snowCm: number | null;
  readonly phase: PrecipitationPhase;
}

function sumKnown(values: readonly (number | null)[]): number | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
}

function windowPhase(seen: ReadonlySet<PrecipitationPhase>): PrecipitationPhase {
  if (seen.has('mixed') || (seen.has('rain') && seen.has('snow'))) {
    return 'mixed';
  }
  if (seen.has('unknown')) {
    return 'unknown';
  }
  if (seen.has('rain')) {
    return 'rain';
  }
  if (seen.has('snow')) {
    return 'snow';
  }
  return seen.has('dry') ? 'dry' : 'unknown';
}

/**
 * Le cumul d'eau, la neige et la phase d'une suite d'heures. Une heure sans cumul ni code de
 * precipitation est sautee, comme dans les autres cumuls (l'absence de donnee n'est ni du sec ni de la
 * pluie) ; une heure mouillee dont la phase n'est pas connue rend la fenetre inconnue, sauf si pluie et
 * neige s'y trouvent deja toutes deux.
 */
export function summarizePrecipitation(hours: readonly PhaseInput[]): PrecipitationSummary {
  const seen = new Set<PrecipitationPhase>();
  for (const hour of hours) {
    const { phase } = classifyPrecipitation(hour);
    if (phase !== 'unknown' || hour.precipitationMm !== null) {
      seen.add(phase);
    }
  }
  return {
    waterMm: sumKnown(hours.map((hour) => hour.precipitationMm)),
    snowCm: sumKnown(hours.map((hour) => hour.snowfallCm)),
    phase: windowPhase(seen),
  };
}

/** Les trois grandeurs d'une heure du modele, telles quelles : une valeur absente reste null. */
export function phaseInputOfPoint(
  point: Pick<HourlyPoint, 'precipitation' | 'snowfall' | 'weatherCode'>,
): PhaseInput {
  return {
    precipitationMm: point.precipitation.value,
    snowfallCm: point.snowfall.value,
    weatherCode: point.weatherCode,
  };
}

/** Les trois grandeurs d'un jour du modele, telles quelles : une valeur absente reste null. */
export function phaseInputOfDay(
  day: Pick<DailyPoint, 'precipitationSum' | 'snowfallSum' | 'weatherCode'>,
): PhaseInput {
  return {
    precipitationMm: day.precipitationSum.value,
    snowfallCm: day.snowfallSum.value,
    weatherCode: day.weatherCode,
  };
}

/** Les champs d'une heure du modele que lit `upcomingPhase`. */
type PhasePoint = Pick<HourlyPoint, 'time' | 'precipitation' | 'snowfall' | 'weatherCode'>;

/** Heures gardees avant l'heure courante : celle qui contient `now` a commence jusqu'a une heure plus tot. */
const CURRENT_HOUR_LEAD = -1;

/**
 * Ce qui tombe dans les prochaines heures d'un lieu, d'apres les heures du modele retenu : de l'heure
 * courante a `hours` heures plus tard. Une heure absente (null) est sautee ; sans aucune heure dans la
 * fenetre la phase est inconnue, jamais « sec ».
 */
export function upcomingPhase(
  points: readonly (PhasePoint | null)[],
  now: Date,
  hours: number,
): PrecipitationPhase {
  const window = points.filter((point): point is PhasePoint => {
    if (point === null) {
      return false;
    }
    const lead = leadHoursFrom(now, point.time);
    return lead >= CURRENT_HOUR_LEAD && lead <= hours;
  });
  return summarizePrecipitation(window.map(phaseInputOfPoint)).phase;
}
