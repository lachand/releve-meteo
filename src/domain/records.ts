import { NORMALS, windowDays } from './normals';
import type { ClimateDaily } from './normals';

/*
 * Ou se place une valeur parmi les jours comparables de 1991 a 2020 : les jours de la meme saison (la
 * fenetre des normales, 3 jours de part et d'autre de la date, sur 30 ans, au plus 210 valeurs). Les valeurs
 * viennent de la reanalyse ERA5 : une estimation sur une maille d'environ 30 km, jamais une mesure de
 * station, et aucun « record » de station n'est revendique (BACKLOG, Ecarts du 2026-12-28).
 */

export const RECORDS = {
  /** Valeurs comparables au moins, pour dire un rang ou des extremes : sous ce nombre, rien n'est dit. */
  minSamples: 100,
} as const;

/** La grandeur lue dans la serie : le maximum ou le minimum du jour. */
export type ClimateSeries = 'tempMax' | 'tempMin';

/** Une valeur extreme de la fenetre, avec le jour ou elle a ete atteinte. */
export interface DayExtreme {
  readonly value: number;
  /** 'AAAA-MM-JJ'. */
  readonly date: string;
}

/** Les valeurs de la grandeur sur les jours comparables d'une date. */
export interface ComparableDays {
  /** Une valeur par jour comparable qui en a une (les valeurs absentes ne comptent pas). */
  readonly values: readonly number[];
  /** Annees distinctes representees. */
  readonly years: number;
  /** Le plus bas ; a egalite, le jour le plus recent. */
  readonly lowest: DayExtreme;
  /** Le plus haut ; a egalite, le jour le plus recent. */
  readonly highest: DayExtreme;
}

/**
 * Les jours comparables de `monthDay` ('MM-JJ') pour une grandeur. null quand la date est illisible, quand
 * moins de `NORMALS.minYears` annees ont une valeur ou quand il y a moins de `RECORDS.minSamples` valeurs :
 * on ne parle pas d'un rang sur trop peu de jours. Une valeur absente n'est ni comptee ni prise pour zero.
 */
export function comparableDays(
  climate: ClimateDaily,
  monthDay: string,
  series: ClimateSeries,
): ComparableDays | null {
  const days = windowDays(climate, monthDay);
  if (days === null) {
    return null;
  }
  const values: number[] = [];
  const years = new Set<string>();
  let lowest: DayExtreme | null = null;
  let highest: DayExtreme | null = null;
  // Les dates de la serie sont dans l'ordre : `<=` et `>=` gardent, a egalite, le jour le plus recent.
  for (const { index, date } of days) {
    const value = climate[series][index] ?? null;
    if (value === null) {
      continue;
    }
    values.push(value);
    years.add(date.slice(0, 4));
    if (lowest === null || value <= lowest.value) {
      lowest = { value, date };
    }
    if (highest === null || value >= highest.value) {
      highest = { value, date };
    }
  }
  if (
    lowest === null ||
    highest === null ||
    years.size < NORMALS.minYears ||
    values.length < RECORDS.minSamples
  ) {
    return null;
  }
  return { values, years: years.size, lowest, highest };
}

/** Le rang d'une valeur parmi les jours comparables. */
export interface Standing {
  readonly samples: number;
  /** Jours comparables strictement plus bas que la valeur. */
  readonly below: number;
  readonly equal: number;
  /** Jours comparables strictement plus hauts. */
  readonly above: number;
  /** Rang moyen, de 0 a 1 : la part des plus bas, plus la moitie de celle des egaux. */
  readonly share: number;
}

export function standingOf(days: ComparableDays, value: number): Standing {
  let below = 0;
  let equal = 0;
  for (const other of days.values) {
    if (other < value) {
      below += 1;
    } else if (other === value) {
      equal += 1;
    }
  }
  const samples = days.values.length;
  return {
    samples,
    below,
    equal,
    above: samples - below - equal,
    share: (below + equal / 2) / samples,
  };
}
