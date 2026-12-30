import type { AlertPoint } from './alerts';
import type { PrecipitationPhase } from './precipitationPhase';
import { phaseInputOfPoint, summarizePrecipitation } from './precipitationPhase';
import { leadHoursFrom } from './time';
import type { LocalIsoHour, ModelId } from './types';

/*
 * Resume des 24 prochaines heures d'un lieu, pour les comparer d'un coup
 * d'oeil (tableau des favoris). Les valeurs viennent du modele retenu
 * heure par heure. Une grandeur sans aucune valeur reste null, jamais 0.
 */

export const DIGEST_HOURS = 24;

export interface DayDigest {
  readonly tempMin: number | null;
  readonly tempMax: number | null;
  /** Eau tombee, mm : pluie, averses et neige en equivalent eau. */
  readonly rainMm: number | null;
  /** Neige fraiche annoncee, cm ; null quand aucune heure n'en donne la hauteur. */
  readonly snowCm: number | null;
  /** Ce qui tombe sur la fenetre : pluie, neige, melange, ou inconnu quand rien ne le dit. */
  readonly phase: PrecipitationPhase;
  /** Rafale maximale, km/h. */
  readonly gustMax: number | null;
}

function known(values: readonly (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null);
}

export function dayDigest(input: {
  readonly points: readonly AlertPoint[];
  readonly now: Date;
}): DayDigest | null {
  const upcoming = input.points.filter((point) => {
    const lead = leadHoursFrom(input.now, point.time);
    return lead >= -1 && lead <= DIGEST_HOURS;
  });
  if (upcoming.length === 0) {
    return null;
  }
  const temperatures = known(upcoming.map((point) => point.temperature.value));
  const gusts = known(upcoming.map((point) => point.windGust.value));
  const precipitation = summarizePrecipitation(upcoming.map(phaseInputOfPoint));
  return {
    tempMin: temperatures.length === 0 ? null : Math.min(...temperatures),
    tempMax: temperatures.length === 0 ? null : Math.max(...temperatures),
    rainMm: precipitation.waterMm,
    snowCm: precipitation.snowCm,
    phase: precipitation.phase,
    gustMax: gusts.length === 0 ? null : Math.max(...gusts),
  };
}

/** Fenetre de la comparaison de deux lieux, heures. */
export const COMPARISON_HOURS = 48;

/** Une heure du modele retenu, pour tracer deux lieux l'un contre l'autre. */
export interface ComparisonHour {
  readonly time: LocalIsoHour;
  readonly temperature: number | null;
  /** Eau tombee dans l'heure, mm : pluie, averses et neige en equivalent eau. */
  readonly precipitation: number | null;
  /** Neige fraiche de l'heure, cm ; null quand le modele n'en donne pas la hauteur. */
  readonly snowfall: number | null;
  /** Code de temps WMO de l'heure ; null quand le modele n'en donne pas. */
  readonly weatherCode: number | null;
  /** Modele qui donne cette heure : il peut changer d'une heure a l'autre. */
  readonly model: ModelId;
}

/**
 * Temperature et pluie heure par heure sur les prochaines heures, selon le
 * modele retenu pour chacune. Une valeur absente reste null, jamais 0.
 */
export function comparisonHours(input: {
  readonly points: readonly AlertPoint[];
  readonly now: Date;
  readonly hours?: number;
}): readonly ComparisonHour[] {
  const horizon = input.hours ?? COMPARISON_HOURS;
  return input.points
    .filter((point) => {
      const lead = leadHoursFrom(input.now, point.time);
      return lead >= -1 && lead <= horizon;
    })
    .map((point) => ({
      time: point.time,
      temperature: point.temperature.value,
      precipitation: point.precipitation.value,
      snowfall: point.snowfall.value,
      weatherCode: point.weatherCode,
      model: point.model,
    }));
}

/**
 * Ce qui tombe sur les heures de plusieurs lieux, dit une fois : pluie, neige, melange (un lieu en pluie et
 * l'autre en neige comptent comme un melange), ou inconnu. Sans aucune heure, inconnu : jamais « sec ».
 */
export function comparisonPhase(
  ...series: readonly (readonly ComparisonHour[])[]
): PrecipitationPhase {
  return summarizePrecipitation(
    series.flat().map((hour) => ({
      precipitationMm: hour.precipitation,
      snowfallCm: hour.snowfall,
      weatherCode: hour.weatherCode,
    })),
  ).phase;
}
