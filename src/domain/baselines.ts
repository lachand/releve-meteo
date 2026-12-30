import { MODEL_ORDER } from './models';
import { dayNormal } from './normals';
import type { ClimateDaily } from './normals';
import type { VerificationPair } from './reliability';
import { addLocalDays } from './time';
import type { LocalIsoHour, ModelId, Provenance, WeatherVariable } from './types';

/*
 * Se comparer a une regle simple (K6). « 1,2 degre d'erreur » ne dit rien tout seul : cette erreur se
 * lit a cote de ce que donnerait une regle sans aucun modele.
 *
 *  - « demain comme aujourd'hui » (persistance) : la prevision du jour J est la mesure du jour J-1.
 *    Elle n'a de sens qu'a un jour d'echeance, la ou la veille est la meilleure information disponible ;
 *  - la normale 1991-2020 du jour (maximale et minimale, deja chargee pour l'ecart a la normale) :
 *    ce que l'on dirait en ne sachant rien de la situation du moment. Pas de normale pour le vent ni
 *    pour la pluie : l'application n'en charge pas ;
 *  - pour la pluie, qui ne se compare pas en degres, la frequence : un jour est « de pluie » a partir de
 *    1 mm, et l'on compte les jours bien annonces. La regle de reference est « toujours la situation
 *    la plus frequente de ces jours » : elle connait les jours qu'elle devine (elle est donc flattee),
 *    et a egalite elle dit « sec ».
 *
 * Tout se compare jour par jour, sur les MEMES jours : un jour compte s'il a au moins 22 heures
 * communes au modele et a la reference, si sa veille a une mesure, et (pour les temperatures, quand la
 * normale est chargee) si la normale existe. Une grandeur absente reste absente : jamais zero.
 *
 * Module pur : ni reseau, ni horloge. Le calcul des jours se fait dans le client de verification, le
 * rapprochement avec les regles ici, sur des donnees deja resumees.
 */

export type BaselineKind = 'tempMax' | 'tempMin' | 'wind' | 'rain';
export type ErrorKind = Exclude<BaselineKind, 'rain'>;

export const BASELINE_KINDS: readonly BaselineKind[] = ['tempMax', 'tempMin', 'wind', 'rain'];

/** La grandeur de la verification dont chaque resume est tire. */
export const BASELINE_VARIABLE: Readonly<Record<BaselineKind, WeatherVariable>> = {
  tempMax: 'temperature',
  tempMin: 'temperature',
  wind: 'wind',
  rain: 'precipitation',
};

export const BASELINES = {
  /** Heures communes (prevu et reel) qu'un jour doit avoir pour compter. */
  minHours: 22,
  /** Jours comparables minimaux pour donner un chiffre : en deca, « en collecte ». */
  minDays: 10,
  /** Jours de pluie ET jours secs minimaux pour comparer une frequence. */
  minEachRainCase: 3,
  /** Cumul d'un jour de pluie, mm : le seuil usuel des statistiques de jours de pluie. */
  rainDayMm: 1,
} as const;

/** Une grandeur resumee sur un jour local : le maximum, le minimum, la moyenne ou le cumul. */
export interface DaySummary {
  /** Jour local, 'AAAA-MM-JJ'. */
  readonly date: string;
  readonly value: number;
}

/** Le prevu a un jour d'echeance et le reel d'un meme jour, resumes sur les memes heures. */
export interface DayPair {
  readonly date: string;
  readonly forecast: number;
  readonly observed: number;
}

export interface DateRange {
  /** Premier et dernier jours inclus, 'AAAA-MM-JJ'. */
  readonly from: string;
  readonly to: string;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function aggregate(values: readonly number[], kind: BaselineKind): number {
  switch (kind) {
    case 'tempMax':
      return Math.max(...values);
    case 'tempMin':
      return Math.min(...values);
    case 'wind':
      return sum(values) / values.length;
    case 'rain':
      // Au centieme de mm : dix heures a 0,1 mm font 1 mm, pas 0,9999999999999999 (sous le seuil).
      return Math.round(sum(values) * 100) / 100;
  }
}

function byDate(a: { readonly date: string }, b: { readonly date: string }): number {
  return a.date < b.date ? -1 : 1;
}

/**
 * Un resume par jour d'une serie de reference (mesure ou reanalyse). Un jour de moins de 22 heures
 * n'est pas resume : un maximum ou un cumul sur une journee trouee n'est pas celui de la journee.
 */
export function referenceDays(
  series: ReadonlyMap<LocalIsoHour, number>,
  kind: BaselineKind,
  range?: DateRange,
): readonly DaySummary[] {
  const hours = new Map<string, number[]>();
  for (const [time, value] of series) {
    const date = time.slice(0, 10);
    if (range !== undefined && (date < range.from || date > range.to)) {
      continue;
    }
    const list = hours.get(date) ?? [];
    list.push(value);
    hours.set(date, list);
  }
  const days: DaySummary[] = [];
  for (const [date, values] of hours) {
    if (values.length >= BASELINES.minHours) {
      days.push({ date, value: aggregate(values, kind) });
    }
  }
  return days.sort(byDate);
}

/**
 * Le prevu et le reel de chaque jour, resumes sur les seules heures ou les deux existent (jamais une
 * heure lue comme zero). Un jour de moins de 22 heures communes n'est pas rendu.
 */
export function dayPairs(
  pairs: readonly VerificationPair[],
  kind: BaselineKind,
): readonly DayPair[] {
  const hours = new Map<string, { forecast: number[]; observed: number[] }>();
  for (const pair of pairs) {
    if (pair.time === undefined || pair.predicted === null || pair.observed === null) {
      continue;
    }
    const date = pair.time.slice(0, 10);
    const entry = hours.get(date) ?? { forecast: [], observed: [] };
    entry.forecast.push(pair.predicted);
    entry.observed.push(pair.observed);
    hours.set(date, entry);
  }
  const days: DayPair[] = [];
  for (const [date, { forecast, observed }] of hours) {
    if (forecast.length >= BASELINES.minHours) {
      days.push({
        date,
        forecast: aggregate(forecast, kind),
        observed: aggregate(observed, kind),
      });
    }
  }
  return days.sort(byDate);
}

/** La veille d'un jour local, en date civile (un changement d'heure ne decale rien). */
function eveOf(date: string): string {
  return addLocalDays(`${date}T00:00`, -1).slice(0, 10);
}

function valuesByDate(days: readonly DaySummary[]): ReadonlyMap<string, number> {
  return new Map(days.map((day) => [day.date, day.value] as const));
}

export type Collecting = 'few-days' | 'few-cases';

/** Une ligne d'erreur prete : le modele, « demain comme aujourd'hui » et la normale, sur les memes jours. */
export interface ReadyErrorLine {
  readonly kind: ErrorKind;
  readonly status: 'ready';
  /** Jours comparables, les memes pour les trois erreurs. */
  readonly days: number;
  /** Erreur absolue moyenne du modele, dans l'unite de la grandeur. */
  readonly model: number;
  readonly persistence: number;
  /** null sans normale chargee, ou pour le vent (qui n'en a pas). */
  readonly normal: number | null;
  readonly reason: null;
}

/** Pas assez de jours comparables : aucun chiffre, le nombre de jours et la raison. */
export interface CollectingErrorLine {
  readonly kind: ErrorKind;
  readonly status: 'collecting';
  readonly days: number;
  readonly model: null;
  readonly persistence: null;
  readonly normal: null;
  readonly reason: Collecting;
}

export type ErrorLine = ReadyErrorLine | CollectingErrorLine;

export function compareErrors(input: {
  readonly kind: ErrorKind;
  readonly pairs: readonly DayPair[];
  /** La reference de chaque jour : sa veille est la regle « demain comme aujourd'hui ». */
  readonly reference: readonly DaySummary[];
  /** La normale d'un jour ; null : pas de normale pour cette grandeur ou pas encore chargee. */
  readonly normalOf: ((date: string) => number | null) | null;
}): ErrorLine {
  const reference = valuesByDate(input.reference);
  let days = 0;
  let model = 0;
  let persistence = 0;
  let normal = 0;
  for (const pair of input.pairs) {
    const eve = reference.get(eveOf(pair.date));
    if (eve === undefined) {
      continue;
    }
    let normalValue: number | null = null;
    if (input.normalOf !== null) {
      normalValue = input.normalOf(pair.date);
      if (normalValue === null) {
        continue;
      }
    }
    days += 1;
    model += Math.abs(pair.forecast - pair.observed);
    persistence += Math.abs(eve - pair.observed);
    if (normalValue !== null) {
      normal += Math.abs(normalValue - pair.observed);
    }
  }
  if (days < BASELINES.minDays) {
    return {
      kind: input.kind,
      status: 'collecting',
      days,
      model: null,
      persistence: null,
      normal: null,
      reason: 'few-days',
    };
  }
  return {
    kind: input.kind,
    status: 'ready',
    days,
    model: model / days,
    persistence: persistence / days,
    normal: input.normalOf === null ? null : normal / days,
    reason: null,
  };
}

/** La frequence de la pluie : des jours bien annonces, « pluie » ou « sec ». */
export interface ReadyRainLine {
  readonly kind: 'rain';
  readonly status: 'ready';
  readonly days: number;
  /** Jours de pluie observes parmi les jours comparables. */
  readonly rainyDays: number;
  /** Jours bien annonces par le modele, puis par « demain comme aujourd'hui ». */
  readonly model: number;
  readonly persistence: number;
  /** « Toujours la situation la plus frequente », et les jours qu'elle devine. */
  readonly majority: { readonly case: 'dry' | 'rain'; readonly correct: number };
  readonly reason: null;
}

export interface CollectingRainLine {
  readonly kind: 'rain';
  readonly status: 'collecting';
  readonly days: number;
  readonly rainyDays: number;
  readonly model: null;
  readonly persistence: null;
  readonly majority: null;
  readonly reason: Collecting;
}

export type RainLine = ReadyRainLine | CollectingRainLine;

const isRainDay = (millimetres: number): boolean => millimetres >= BASELINES.rainDayMm;

export function compareRain(input: {
  readonly pairs: readonly DayPair[];
  readonly reference: readonly DaySummary[];
}): RainLine {
  const reference = valuesByDate(input.reference);
  let days = 0;
  let rainyDays = 0;
  let model = 0;
  let persistence = 0;
  for (const pair of input.pairs) {
    const eve = reference.get(eveOf(pair.date));
    if (eve === undefined) {
      continue;
    }
    days += 1;
    const observedRain = isRainDay(pair.observed);
    if (observedRain) {
      rainyDays += 1;
    }
    if (isRainDay(pair.forecast) === observedRain) {
      model += 1;
    }
    if (isRainDay(eve) === observedRain) {
      persistence += 1;
    }
  }
  const dryDays = days - rainyDays;
  const collecting = (reason: Collecting): CollectingRainLine => ({
    kind: 'rain',
    status: 'collecting',
    days,
    rainyDays,
    model: null,
    persistence: null,
    majority: null,
    reason,
  });
  if (days < BASELINES.minDays) {
    return collecting('few-days');
  }
  if (rainyDays < BASELINES.minEachRainCase || dryDays < BASELINES.minEachRainCase) {
    return collecting('few-cases');
  }
  return {
    kind: 'rain',
    status: 'ready',
    days,
    rainyDays,
    model,
    persistence,
    majority:
      rainyDays > dryDays
        ? { case: 'rain', correct: rainyDays }
        : { case: 'dry', correct: dryDays },
    reason: null,
  };
}

/**
 * La normale du jour (maximale ou minimale), lue dans le climat 1991-2020 du lieu : une fonction qui
 * se souvient de ses reponses (la lecture du climat parcourt trente ans de jours). null sans climat ;
 * la fonction rend null pour un jour sans normale (moins de vingt annees), jamais zero.
 */
export function normalLookup(
  climate: ClimateDaily | null,
  kind: 'tempMax' | 'tempMin',
): ((date: string) => number | null) | null {
  if (climate === null) {
    return null;
  }
  const remembered = new Map<string, number | null>();
  return (date) => {
    const known = remembered.get(date);
    if (known !== undefined) {
      return known;
    }
    const normal = dayNormal(climate, date.slice(5));
    const value = normal === null ? null : kind === 'tempMax' ? normal.tempMax : normal.tempMin;
    remembered.set(date, value);
    return value;
  };
}

export interface BaselineReference {
  readonly kind: BaselineKind;
  /** Mesure d'une station (observe) ou reanalyse (estime) : ce contre quoi tout est compare. */
  readonly provenance: Provenance;
  readonly window: { readonly startDate: string; readonly endDate: string };
  /** Un resume par jour de la reference, la veille de la fenetre comprise. */
  readonly days: readonly DaySummary[];
}

export interface BaselineModelDays {
  readonly model: ModelId;
  readonly kind: BaselineKind;
  readonly days: readonly DayPair[];
}

/** Ce que la verification garde pour se comparer aux regles : des resumes par jour, quelques dizaines de chiffres. */
export interface BaselineData {
  readonly references: readonly BaselineReference[];
  readonly models: readonly BaselineModelDays[];
}

interface TableBase {
  readonly provenance: Provenance;
  readonly window: { readonly startDate: string; readonly endDate: string };
}

export interface ErrorTable extends TableBase {
  readonly kind: ErrorKind;
  /** La normale s'applique-t-elle : `none` (le vent), `unavailable` (climat pas chargé), `ready`. */
  readonly normal: 'none' | 'unavailable' | 'ready';
  readonly rows: readonly { readonly model: ModelId; readonly line: ErrorLine }[];
}

export interface RainTable extends TableBase {
  readonly kind: 'rain';
  readonly rows: readonly { readonly model: ModelId; readonly line: RainLine }[];
}

export type BaselineTable = ErrorTable | RainTable;

/**
 * Les tableaux a montrer : un par grandeur qui a sa reference, une ligne par modele (le plus fin
 * d'abord, comme partout), dans l'ordre des grandeurs.
 */
export function baselineTables(
  data: BaselineData,
  climate: ClimateDaily | null,
): readonly BaselineTable[] {
  const tables: BaselineTable[] = [];
  for (const kind of BASELINE_KINDS) {
    const reference = data.references.find((entry) => entry.kind === kind);
    if (reference === undefined) {
      continue;
    }
    const entries = MODEL_ORDER.flatMap((model) => {
      const found = data.models.find((entry) => entry.model === model && entry.kind === kind);
      return found === undefined ? [] : [{ model, days: found.days }];
    });
    if (entries.length === 0) {
      continue;
    }
    const base = { provenance: reference.provenance, window: reference.window };
    if (kind === 'rain') {
      tables.push({
        ...base,
        kind,
        rows: entries.map(({ model, days }) => ({
          model,
          line: compareRain({ pairs: days, reference: reference.days }),
        })),
      });
      continue;
    }
    const normalOf = kind === 'wind' ? null : normalLookup(climate, kind);
    tables.push({
      ...base,
      kind,
      normal: kind === 'wind' ? 'none' : normalOf === null ? 'unavailable' : 'ready',
      rows: entries.map(({ model, days }) => ({
        model,
        line: compareErrors({ kind, pairs: days, reference: reference.days, normalOf }),
      })),
    });
  }
  return tables;
}
