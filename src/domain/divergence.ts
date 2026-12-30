import { fieldValue } from './confidence';
import { MODEL_ORDER } from './models';
import { phaseInputOfPoint, summarizePrecipitation } from './precipitationPhase';
import type { PrecipitationPhase } from './precipitationPhase';
import { RAIN_EVENT_THRESHOLD_MM } from './reliability';
import type { ModelVerification } from './reliability';
import type { ForecastBundle, ModelId, Provenance, WeatherVariable } from './types';

/*
 * Ou, et de combien, les modeles divergent sur les prochaines heures. Pur : rien n'est lu ni ecrit,
 * « maintenant » est un indice de la serie. Ce module ne dit que ce qui se mesure : l'heure du plus
 * grand ecart, les deux modeles qui le font, leurs valeurs ; jamais une cause meteorologique.
 *
 * Une valeur absente n'est pas un zero : un modele sans valeur a l'heure n'est pas compare.
 */

export const DIVERGENCE_HORIZON_HOURS = 24;

const VARIABLES: readonly WeatherVariable[] = ['temperature', 'wind', 'precipitation'];

export interface ModelReading {
  readonly model: ModelId;
  readonly value: number;
}

/** Les modeles de part et d'autre du seuil de pluie, a l'heure du plus grand ecart. */
export interface RainSplit {
  readonly wet: readonly ModelId[];
  readonly dry: readonly ModelId[];
}

export interface VariableDivergence {
  readonly variable: WeatherVariable;
  /** Indice, dans la serie, de l'heure du plus grand ecart ; a egalite, la premiere. */
  readonly index: number;
  readonly time: string;
  /** Plus haute lecture moins plus basse : °C, km/h, mm. */
  readonly spread: number;
  readonly highest: ModelReading;
  readonly lowest: ModelReading;
  /** Tous les modeles qui ont une valeur a cette heure, du plus haut au plus bas. */
  readonly readings: readonly ModelReading[];
  readonly modelCount: number;
  /** La plus haute lecture de la fenetre, tous modeles et toutes heures confondus. */
  readonly peak: ModelReading;
  /** Pour la pluie seulement, et seulement quand les modeles se partagent. */
  readonly rainSplit: RainSplit | null;
}

export interface Divergence {
  readonly fromIndex: number;
  /** Exclu. */
  readonly toIndex: number;
  /** Dans l'ordre temperature, vent, pluie ; une grandeur que moins de deux modeles donnent est omise. */
  readonly variables: readonly VariableDivergence[];
}

/** Les valeurs des modeles a une heure, du plus haut au plus bas ; a egalite, l'ordre du catalogue. */
function readingsAt(bundle: ForecastBundle, index: number, variable: WeatherVariable) {
  const readings: ModelReading[] = [];
  for (const model of MODEL_ORDER) {
    const point = bundle.series[model]?.hourly[index];
    const value = point === undefined ? null : fieldValue(point, variable);
    if (value !== null) {
      readings.push({ model, value });
    }
  }
  return readings.sort((a, b) => b.value - a.value);
}

function splitByRain(readings: readonly ModelReading[]): RainSplit | null {
  const wet = readings.filter((r) => r.value >= RAIN_EVENT_THRESHOLD_MM).map((r) => r.model);
  const dry = readings.filter((r) => r.value < RAIN_EVENT_THRESHOLD_MM).map((r) => r.model);
  return wet.length > 0 && dry.length > 0 ? { wet, dry } : null;
}

interface Candidate {
  readonly index: number;
  readonly time: string;
  readonly spread: number;
  readonly readings: readonly ModelReading[];
  readonly highest: ModelReading;
  readonly lowest: ModelReading;
}

function divergenceOf(
  bundle: ForecastBundle,
  variable: WeatherVariable,
  fromIndex: number,
  toIndex: number,
): VariableDivergence | null {
  let best: Candidate | null = null;
  let peak: ModelReading | null = null;

  for (const [offset, time] of bundle.timeline.slice(fromIndex, toIndex).entries()) {
    const index = fromIndex + offset;
    const readings = readingsAt(bundle, index, variable);
    const highest = readings[0];
    const lowest = readings[readings.length - 1];
    // Aucun modele ne repond a cette heure.
    if (highest === undefined || lowest === undefined) {
      continue;
    }
    if (peak === null || highest.value > peak.value) {
      peak = highest;
    }
    // Une seule lecture : rien a comparer a cette heure.
    if (readings.length < 2) {
      continue;
    }
    const spread = highest.value - lowest.value;
    // Strictement plus grand : a egalite, l'heure la plus proche reste.
    if (best === null || spread > best.spread) {
      best = { index, time, spread, readings, highest, lowest };
    }
  }

  if (best === null || peak === null) {
    return null;
  }
  return {
    variable,
    index: best.index,
    time: best.time,
    spread: best.spread,
    highest: best.highest,
    lowest: best.lowest,
    readings: best.readings,
    modelCount: best.readings.length,
    peak,
    rainSplit: variable === 'precipitation' ? splitByRain(best.readings) : null,
  };
}

/** Le plus grand ecart entre modeles, pour chaque grandeur, sur `hours` heures depuis `nowIndex`. */
export function divergenceOutlook(
  bundle: ForecastBundle,
  nowIndex: number,
  hours: number = DIVERGENCE_HORIZON_HOURS,
): Divergence {
  const fromIndex = Math.max(0, nowIndex);
  const toIndex = Math.min(bundle.timeline.length, fromIndex + hours);
  const variables: VariableDivergence[] = [];
  for (const variable of VARIABLES) {
    const divergence = divergenceOf(bundle, variable, fromIndex, toIndex);
    if (divergence !== null) {
      variables.push(divergence);
    }
  }
  return { fromIndex, toIndex, variables };
}

/**
 * Ce que les modeles annoncent sur la fenetre : de la pluie, de la neige, un melange. Tous les modeles et toutes
 * les heures de la fenetre y comptent, car les grandeurs comparees sont des millimetres d'EAU sans phase :
 * l'ecran dit « pluie » tant que tous annoncent de la pluie (ou du sec), « précipitations » sinon. Sans aucune
 * heure, rien ne le dit : inconnue.
 */
export function divergencePhase(
  bundle: ForecastBundle,
  outlook: Pick<Divergence, 'fromIndex' | 'toIndex'>,
): PrecipitationPhase {
  const inputs = MODEL_ORDER.flatMap((model) =>
    (bundle.series[model]?.hourly.slice(outlook.fromIndex, outlook.toIndex) ?? []).map(
      phaseInputOfPoint,
    ),
  );
  return summarizePrecipitation(inputs).phase;
}

export interface TrackRecordEntry {
  readonly model: ModelId;
  /** Erreur absolue moyenne, dans l'unite de la grandeur. */
  readonly mae: number;
  readonly sampleCount: number;
}

/** Ce que ces modeles ont fait ici, sur les derniers jours. */
export interface TrackRecord {
  readonly entries: readonly TrackRecordEntry[];
  /** `observed` seulement si chaque comparaison s'est faite a des mesures ; sinon `estimated`. */
  readonly reference: Provenance;
}

/** Prevision emise la veille : la plus proche des prochaines 24 h. */
const RECORD_LEAD_DAYS = 1;

/**
 * L'erreur moyenne, ici, de chacun de ces modeles pour cette grandeur. Rien n'est dit si l'un d'eux
 * n'a pas assez de jours : comparer un modele mesure a un modele pas encore mesure serait penser
 * que l'un a raison faute d'avoir regarde l'autre. La pluie n'a pas d'erreur moyenne qui parle
 * (beaucoup d'heures seches) : elle se juge sur les epreuves pluie ou sec de l'onglet Fiabilite.
 */
export function localTrackRecord(
  verifications: readonly ModelVerification[],
  variable: WeatherVariable,
  models: readonly ModelId[],
): TrackRecord | null {
  if (variable === 'precipitation' || models.length === 0) {
    return null;
  }
  const entries: TrackRecordEntry[] = [];
  let reference: Provenance = 'observed';
  for (const model of models) {
    const found = verifications.find(
      (v) => v.model === model && v.variable === variable && v.leadDays === RECORD_LEAD_DAYS,
    );
    if (found === undefined || found.stats === null) {
      return null;
    }
    entries.push({ model, mae: found.stats.mae, sampleCount: found.stats.count });
    if (found.reference !== 'observed') {
      reference = 'estimated';
    }
  }
  return { entries, reference };
}
