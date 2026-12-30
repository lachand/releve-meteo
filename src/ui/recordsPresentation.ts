import { NORMALS } from '../domain/normals';
import type { ClimateSeries, DayExtreme, Standing } from '../domain/records';
import type { ModelId } from '../domain/types';
import { MISSING, formatOneDecimal, formatTemperature } from './format';
import { MODEL_LABELS } from './modelLabels';

/*
 * Phrases du feuillet « Aujourd'hui parmi 30 ans » : ou se place la prevision du jour parmi les jours
 * comparables de 1991 a 2020. Chaque phrase dit le modele qui prevoit, la source de la comparaison (la
 * reanalyse ERA5, une estimation) et la periode ; jamais « depuis 1991 », jamais « record » sans
 * « reanalyse » (BACKLOG, Ecarts du 2026-12-28).
 */

const NBSP = '\u00a0';

const SERIES_TITLE: Readonly<Record<ClimateSeries, string>> = {
  tempMax: 'Maximum',
  tempMin: 'Minimum',
};

export function seriesTitle(series: ClimateSeries): string {
  return SERIES_TITLE[series];
}

/** « de 1991 à 2020 » : la periode de la serie, dite en toutes lettres. */
export const RECORDS_PERIOD = `de ${NORMALS.periodStart} à ${NORMALS.periodEnd}`;

/** La source de la comparaison, dite a chaque phrase. */
export const RECORDS_SOURCE = 'réanalyse ERA5, estimation';

/** « 87 % » ; « au moins 99 % » quand l'arrondi donnerait 100 : on n'ecrit jamais 100 % sans « tous ». */
function share(proportion: number): string {
  const rounded = Math.round(proportion * 100);
  return rounded >= 100 ? `d’au moins 99${NBSP}%` : `de ${rounded}${NBSP}%`;
}

/**
 * « plus élevé que celui de 87 % des jours comparables » : le rang de la valeur, du cote le plus court a lire
 * (au-dessus de la moitie des jours, ou au-dessous). Jamais 0 % ni 100 % : au-dessus ou au-dessous de tous,
 * on le dit avec le nombre de jours ; egale a tous, on dit « identique ».
 */
export function rankPhrase(standing: Standing): string {
  const { samples, equal, below, above } = standing;
  if (equal === samples) {
    return `identique à celui des ${samples} jours comparables`;
  }
  if (above === 0 && equal === 0) {
    return `plus élevé que celui des ${samples} jours comparables, sans exception`;
  }
  if (below === 0 && equal === 0) {
    return `plus bas que celui des ${samples} jours comparables, sans exception`;
  }
  return standing.share >= 0.5
    ? `plus élevé que celui ${share(standing.share)} des jours comparables`
    : `plus bas que celui ${share(1 - standing.share)} des jours comparables`;
}

/** « AROME prévoit un maximum de 24 °C aujourd’hui » : le modele qui prevoit, nomme. */
export function forecastClause(input: {
  readonly model: ModelId;
  readonly series: ClimateSeries;
  readonly value: number;
}): string {
  const noun = input.series === 'tempMax' ? 'un maximum' : 'un minimum';
  return `${MODEL_LABELS[input.model]} prévoit ${noun} de ${formatTemperature(input.value)}${NBSP}°C aujourd’hui`;
}

/** « plus élevé que celui de 87 % des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation) ». */
export function rankClause(standing: Standing): string {
  return `${rankPhrase(standing)} ${RECORDS_PERIOD} (${RECORDS_SOURCE})`;
}

/** La phrase entiere, pour les tests et pour un lecteur d'ecran : la prevision, deux points, le rang. */
export function rankSentence(input: {
  readonly model: ModelId;
  readonly series: ClimateSeries;
  readonly value: number;
  readonly standing: Standing;
}): string {
  return `${forecastClause(input)} : ${rankClause(input.standing)}.`;
}

/** Au dixieme, avec le moins typographique ; jamais « -0,0 ». */
function tenths(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return rounded < 0 ? `\u2212${formatOneDecimal(-rounded)}` : formatOneDecimal(rounded + 0);
}

/** « 31,0 °C » : la valeur d'un extreme. */
export function extremeValue(extreme: DayExtreme): string {
  return `${tenths(extreme.value)}${NBSP}°C`;
}

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

/** « le 29 septembre 2003 », « le 1er octobre 1996 » ; un tiret quand la date est illisible. */
export function extremeDate(extreme: DayExtreme): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(extreme.date);
  const month = match === null ? undefined : MONTHS[Number(match[2]) - 1];
  if (match === null || month === undefined) {
    return MISSING;
  }
  const day = Number(match[3]);
  return `le ${day === 1 ? '1er' : day} ${month} ${match[1]}`;
}

/** « 31,0 °C, le 29 septembre 2003 ». */
export function extremeText(extreme: DayExtreme): string {
  return `${extremeValue(extreme)}, ${extremeDate(extreme)}`;
}

/** « 210 jours sur 30 ans » : ce que compare un tableau d'extremes. */
export function samplesText(input: { readonly samples: number; readonly years: number }): string {
  return `${input.samples} jours sur ${input.years} ans`;
}

/** Legende d'un tableau d'extremes : la serie, le nombre de jours, la periode et la source, avant les chiffres. */
export function recordsTableTitle(input: {
  readonly series: ClimateSeries;
  readonly samples: number;
  readonly years: number;
}): string {
  return `${seriesTitle(input.series)} des jours comparables : ${samplesText(input)}, ${RECORDS_PERIOD} (${RECORDS_SOURCE})`;
}

/** Titre du feuillet : ce qu'il montre, avec le nombre d'annees de la serie. */
export const RECORDS_SHEET_TITLE = `Rang et extrêmes du jour, sur ${NORMALS.periodEnd - NORMALS.periodStart + 1} ans`;

/**
 * Ce que le feuillet ne dit pas. Le mot « record » n'y figure que pour etre nie, dans une phrase qui dit aussi
 * « reanalyse ».
 */
export function recordsCaveat(): string {
  const days = 2 * NORMALS.halfWindowDays + 1;
  const years = NORMALS.periodEnd - NORMALS.periodStart + 1;
  return (
    `Jours comparables : les ${days} jours autour de la date (${NORMALS.halfWindowDays} de part et d’autre), ` +
    `chacune des ${years} années ${RECORDS_PERIOD}, soit au plus ${days * years} valeurs de la réanalyse ERA5. ` +
    'Le rang compte pour moitié les jours de valeur égale ; il compare une prévision à une maille d’environ ' +
    '30 km de réanalyse : il est indicatif. ' +
    'Les extrêmes ne sont pas des records de station : la réanalyse lisse les extrêmes, et la série s’arrête en ' +
    `${NORMALS.periodEnd}.`
  );
}

/** Quand les jours comparables manquent : on le dit, on n'invente pas de rang. */
export const RECORDS_NOT_ENOUGH =
  'Pas assez de jours comparables dans la réanalyse pour situer cette date : rien n’est affiché plutôt qu’un rang fragile.';
