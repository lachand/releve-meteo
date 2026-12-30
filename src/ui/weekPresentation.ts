import type { BlendedDay } from '../domain/dailyBlend';
import { windowTotal } from '../domain/derived';
import {
  classifyPrecipitation,
  phaseInputOfDay,
  summarizePrecipitation,
} from '../domain/precipitationPhase';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { formatCompact } from './format';
import { MODEL_LABELS } from './modelPresentation';
import { cumulPhrase, precipitationComplement } from './precipitationPresentation';

/*
 * La phrase du cumul de la semaine, en tete de « Jour par jour ». Elle dit ce qui tombe : tant que la
 * semaine n'annonce que de la pluie (ou du sec), c'est la phrase d'avant ; des qu'une neige, un melange ou
 * une phase inconnue s'y trouve, le mot change et les centimetres de neige s'ajoutent, avec l'eau qu'ils
 * donnent fondus. Un jour sans cumul n'est jamais compte comme zero : le total devient « au moins ».
 */

/** Jours du cumul hebdomadaire, aujourd'hui compris. */
const WEEK_DAYS = 7;

/** Le cumul en millimetres, arrondi au dixieme : celui que l'on montre est celui que l'on somme. */
function tenth(value: number | null): string {
  return formatCompact(value === null ? null : Math.round(value * 10) / 10);
}

/** « selon AROME », « selon AROME, ICON-EU et ECMWF IFS » : les modeles retenus sur la semaine. */
function sourcesOf(week: readonly BlendedDay[]): string {
  const models = [...new Set(week.map((day) => MODEL_LABELS[day.model]))];
  return models.length === 1
    ? `selon ${models[0] ?? ''}`
    : `selon ${models.slice(0, -1).join(', ')} et ${models.at(-1) ?? ''}`;
}

/**
 * « Cumul de pluie prévu, aujourd’hui compris : 14,3 mm sur 7 jours, selon AROME, ICON-EU et ECMWF IFS. »
 * ou, avec de la neige, « Cumul de neige prévu, aujourd’hui compris : 12 cm de neige (17,1 mm d’eau) sur
 * 7 jours, selon AROME. » ; null quand aucun des jours n'a de cumul.
 */
export function weekCumulSentence(days: readonly BlendedDay[]): string | null {
  const week = days.slice(0, WEEK_DAYS);
  const { total, missing } = windowTotal(week.map((day) => day.precipitationSum.value));
  if (total === null || week.length === 0) {
    return null;
  }
  const summary = summarizePrecipitation(week.map(phaseInputOfDay));
  const amount = `${cumulPhrase({ waterMm: total, snowCm: summary.snowCm, phase: summary.phase }, tenth)} sur ${week.length}\u00a0jours`;
  const sources = sourcesOf(week);
  const body =
    missing === 0
      ? `${amount}, ${sources}`
      : `au moins ${amount}, ${sources} (${missing}\u00a0jour${missing > 1 ? 's' : ''} sans donnée)`;
  return `Cumul de ${precipitationComplement(summary.phase)} prévu, aujourd’hui compris : ${body}.`;
}

/**
 * Ce que la prevision annonce sur tous ses jours : le mot des grandeurs que l'ensemble compte sans dire leur
 * phase (« pluie » ou « précipitations »). Sans aucun jour, rien ne le dit : inconnue.
 */
export function daysPhase(days: readonly BlendedDay[]): PrecipitationPhase {
  return summarizePrecipitation(days.map(phaseInputOfDay)).phase;
}

/**
 * Un jour au moins est de neige ou de pluie et de neige : la liste des jours explique alors ce que sont
 * les millimetres, une fois, et l'eventail d'ensemble de la meme page n'a pas a le redire. Une phase
 * inconnue n'est pas de la neige : la liste se tait, et c'est l'eventail qui dit la note.
 */
export function daysAreFrozen(days: readonly BlendedDay[]): boolean {
  return days.some((day) => {
    const { phase } = classifyPrecipitation(phaseInputOfDay(day));
    return phase === 'snow' || phase === 'mixed';
  });
}
