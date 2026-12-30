import { hoursInclude, isValidHours } from './alertSchedule';
import type { AlertPoint } from './alerts';
import type { EnsembleHourly } from './ensemble';
import { phaseInputOfPoint, summarizePrecipitation } from './precipitationPhase';
import type { PrecipitationPhase } from './precipitationPhase';
import { localIsoFromUtc, utcMsFromLocalIso } from './time';
import type { AlertHours, LocalIsoHour, ModelId, SlotThresholds } from './types';
import { lastCoveredIndex, whenWindow } from './whenPicks';

/*
 * « Quand ? » avec les seuils de l'utilisateur : il ecrit ce qu'il supporte (pluie, rafales, plage de
 * temperatures, plage d'heures) et on liste, dans la fenetre de « Quand ? » (les 72 heures qui viennent),
 * les creneaux ou toutes ses limites sont respectees. Aucun verdict : un creneau est une suite d'heures
 * ou les valeurs prevues restent dans ce qu'il a ecrit, pas une recommandation. Une valeur absente n'est
 * jamais comptee comme bonne : elle coupe le creneau. Chaque creneau nomme son modele (et ses bascules) ;
 * la part des membres de l'ensemble ECMWF qui respectent aussi les seuils sur tout le creneau n'est
 * donnee que quand assez de membres ont toutes les valeurs.
 */

export const SLOTS = {
  /** Un creneau plus court n'est pas annonce, heures. */
  minHours: 2,
  /** Sous ce nombre de membres complets, une part ne dit rien : elle n'est pas donnee. */
  minMembers: 10,
} as const;

/** Aucun seuil ecrit : rien n'est cherche. */
export const NO_SLOT_THRESHOLDS: SlotThresholds = {
  rainMaxMm: null,
  gustMaxKmh: null,
  tempMinC: null,
  tempMaxC: null,
  hours: null,
};

/** Bornes de ce qu'on accepte d'un seuil, et nombre de decimales gardees (le bruit d'une conversion en noeuds). */
export const SLOT_BOUNDS = {
  rainMaxMm: { min: 0, max: 50, digits: 2 },
  gustMaxKmh: { min: 0, max: 300, digits: 1 },
  tempC: { min: -60, max: 60, digits: 1 },
} as const;

interface Bounds {
  readonly min: number;
  readonly max: number;
  readonly digits: number;
}

/** Un seuil lisible (nombre fini dans ses bornes, arrondi), ou null : jamais 0 par defaut, jamais -0. */
function boundedNumber(value: unknown, bounds: Bounds): number | null {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < bounds.min ||
    value > bounds.max
  ) {
    return null;
  }
  const factor = 10 ** bounds.digits;
  const rounded = Math.round(value * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

/** Nombre d'heures d'une plage murale, minuit compris : 22 h a 6 h fait huit heures. */
function hoursSpan(hours: AlertHours): number {
  return hours.fromHour < hours.toHour
    ? hours.toHour - hours.fromHour
    : 24 - hours.fromHour + hours.toHour;
}

/** Une plage d'heures qui peut contenir un creneau : valide, et d'au moins `SLOTS.minHours` heures. */
export function isSlotHours(value: unknown): value is AlertHours {
  return isValidHours(value) && hoursSpan(value) >= SLOTS.minHours;
}

/**
 * Des seuils lus du stockage ou d'une sauvegarde : chaque champ illisible ou hors bornes devient « pas de
 * limite » sans toucher aux autres ; un minimum de temperature au-dessus du maximum ecarte les deux
 * (aucune heure ne les satisferait, la plage dirait « jamais » a tort).
 */
export function readSlotThresholds(value: unknown): SlotThresholds {
  if (typeof value !== 'object' || value === null) {
    return NO_SLOT_THRESHOLDS;
  }
  const raw = value as Record<string, unknown>;
  const min = boundedNumber(raw.tempMinC, SLOT_BOUNDS.tempC);
  const max = boundedNumber(raw.tempMaxC, SLOT_BOUNDS.tempC);
  const inverted = min !== null && max !== null && min > max;
  const hours = raw.hours;
  return {
    rainMaxMm: boundedNumber(raw.rainMaxMm, SLOT_BOUNDS.rainMaxMm),
    gustMaxKmh: boundedNumber(raw.gustMaxKmh, SLOT_BOUNDS.gustMaxKmh),
    tempMinC: inverted ? null : min,
    tempMaxC: inverted ? null : max,
    hours: isSlotHours(hours) ? { fromHour: hours.fromHour, toHour: hours.toHour } : null,
  };
}

/** Au moins une limite de pluie, de rafales ou de temperature : une plage d'heures seule ne dit rien a chercher. */
export function hasWeatherThreshold(thresholds: SlotThresholds): boolean {
  return (
    thresholds.rainMaxMm !== null ||
    thresholds.gustMaxKmh !== null ||
    thresholds.tempMinC !== null ||
    thresholds.tempMaxC !== null
  );
}

type Judgement = 'ok' | 'bad' | 'missing';

/** Une valeur dans [min, max] (bornes comprises, une borne null n'existe pas) ; sans borne, tout va. */
function judge(
  value: number | null | undefined,
  min: number | null,
  max: number | null,
): Judgement {
  if (min === null && max === null) {
    return 'ok';
  }
  if (value === null || value === undefined) {
    return 'missing';
  }
  return (min === null || value >= min) && (max === null || value <= max) ? 'ok' : 'bad';
}

/** L'heure respecte-t-elle tous les seuils ? Une valeur absente, la ou il y a un seuil, ne les respecte pas. */
function fits(point: AlertPoint, thresholds: SlotThresholds): boolean {
  if (thresholds.hours !== null && !hoursInclude({ hours: thresholds.hours }, point.time)) {
    return false;
  }
  return (
    judge(point.precipitation.value, null, thresholds.rainMaxMm) === 'ok' &&
    judge(point.windGust.value, null, thresholds.gustMaxKmh) === 'ok' &&
    judge(point.temperature.value, thresholds.tempMinC, thresholds.tempMaxC) === 'ok'
  );
}

/** Les valeurs extremes d'un creneau, pour les seules grandeurs qui ont un seuil (les autres : null). */
export interface SlotValues {
  /** Plus forte eau tombee en une heure sur le creneau, mm : de l'eau, neige comprise en equivalent eau. */
  readonly rainMaxMm: number | null;
  /**
   * Ce qui tombe sur le creneau d'apres les heures du modele (pluie, neige, melange, sec), ou null quand la
   * pluie n'a pas de seuil. Jamais « pluie » par defaut : une phase que le modele ne dit pas reste inconnue.
   */
  readonly rainPhase: PrecipitationPhase | null;
  readonly gustMaxKmh: number | null;
  readonly tempMinC: number | null;
  readonly tempMaxC: number | null;
}

/** Un morceau d'un creneau qui vient d'un meme modele ; la bascule entre deux morceaux est a `start`. */
export interface SlotSegment {
  readonly model: ModelId;
  readonly start: LocalIsoHour;
  readonly hours: number;
}

export interface Slot {
  /** Index de la premiere et de la derniere heure du creneau dans la timeline (bornes comprises). */
  readonly startIndex: number;
  readonly endIndex: number;
  readonly start: LocalIsoHour;
  /** Etiquette locale de la derniere heure du creneau (borne comprise). */
  readonly last: LocalIsoHour;
  /** Heure locale qui suit la derniere heure du creneau (borne exclue). */
  readonly end: LocalIsoHour;
  readonly hours: number;
  /** L'etiquette locale de chaque heure, dans l'ordre. */
  readonly times: readonly LocalIsoHour[];
  /** Le modele retenu, heure apres heure, regroupe : une bascule est un nouveau morceau. */
  readonly segments: readonly SlotSegment[];
  /** Modeles qui ont complete une grandeur testee (le modele retenu ne la donnait pas), dans l'ordre. */
  readonly filledBy: readonly ModelId[];
  readonly values: SlotValues;
}

export type SlotSearch =
  | { readonly status: 'unset' }
  | { readonly status: 'unavailable' }
  | {
      readonly status: 'ready';
      readonly slots: readonly Slot[];
      /** Heures verifiees a partir de maintenant : 72, ou moins quand la cascade s'arrete avant. */
      readonly horizonHours: number;
    };

type TestedField = 'precipitation' | 'windGust' | 'temperature';

/** Les grandeurs qui portent un seuil, dans un ordre fixe. */
function testedFields(thresholds: SlotThresholds): readonly TestedField[] {
  const fields: TestedField[] = [];
  if (thresholds.rainMaxMm !== null) {
    fields.push('precipitation');
  }
  if (thresholds.gustMaxKmh !== null) {
    fields.push('windGust');
  }
  if (thresholds.tempMinC !== null || thresholds.tempMaxC !== null) {
    fields.push('temperature');
  }
  return fields;
}

/** Heure locale qui suit, changement d'heure et minuit compris. */
function nextHour(time: LocalIsoHour): LocalIsoHour {
  return localIsoFromUtc(utcMsFromLocalIso(time) + 60 * 60 * 1000);
}

function segmentsOf(points: readonly AlertPoint[]): readonly SlotSegment[] {
  const segments: SlotSegment[] = [];
  for (const point of points) {
    const current = segments.at(-1);
    if (current !== undefined && current.model === point.model) {
      segments[segments.length - 1] = { ...current, hours: current.hours + 1 };
    } else {
      segments.push({ model: point.model, start: point.time, hours: 1 });
    }
  }
  return segments;
}

function fillersOf(points: readonly AlertPoint[], fields: readonly TestedField[]): ModelId[] {
  const models: ModelId[] = [];
  for (const point of points) {
    for (const field of fields) {
      const donor = point.filledFrom?.[field];
      if (donor !== undefined && !models.includes(donor)) {
        models.push(donor);
      }
    }
  }
  return models;
}

/** Plus petite et plus grande valeur d'une grandeur sur le creneau (toutes presentes : l'heure les exigeait). */
function extremes(
  points: readonly AlertPoint[],
  field: TestedField,
): { readonly min: number; readonly max: number } {
  const values = points
    .map((point) => point[field].value)
    .filter((value): value is number => value !== null);
  return { min: Math.min(...values), max: Math.max(...values) };
}

interface Run {
  readonly startIndex: number;
  readonly points: AlertPoint[];
  readonly first: AlertPoint;
  last: AlertPoint;
}

function slotOf(run: Run, thresholds: SlotThresholds): Slot {
  const fields = testedFields(thresholds);
  const rain = fields.includes('precipitation') ? extremes(run.points, 'precipitation') : null;
  const gust = fields.includes('windGust') ? extremes(run.points, 'windGust') : null;
  const temperature = fields.includes('temperature') ? extremes(run.points, 'temperature') : null;
  return {
    startIndex: run.startIndex,
    endIndex: run.startIndex + run.points.length - 1,
    start: run.first.time,
    last: run.last.time,
    end: nextHour(run.last.time),
    hours: run.points.length,
    times: run.points.map((point) => point.time),
    segments: segmentsOf(run.points),
    filledBy: fillersOf(run.points, fields),
    values: {
      rainMaxMm: rain?.max ?? null,
      rainPhase:
        rain === null ? null : summarizePrecipitation(run.points.map(phaseInputOfPoint)).phase,
      gustMaxKmh: gust?.max ?? null,
      tempMinC: temperature?.min ?? null,
      tempMaxC: temperature?.max ?? null,
    },
  };
}

/**
 * Les creneaux des heures qui viennent (la fenetre de « Quand ? » : de l'heure qui suit maintenant a 72 heures
 * plus tard, ou a la fin de la cascade si elle s'arrete avant) ou chaque heure respecte tous les seuils.
 * `points` est la cascade de modeles par index de timeline, null hors cascade ; deux heures voisines de la
 * timeline sont deux heures reelles de suite, y compris les jours de 23 et de 25 heures.
 */
export function findSlots(input: {
  readonly points: readonly (AlertPoint | null)[];
  readonly nowIndex: number;
  readonly thresholds: SlotThresholds;
}): SlotSearch {
  const { points, thresholds } = input;
  if (!hasWeatherThreshold(thresholds)) {
    return { status: 'unset' };
  }
  const window = whenWindow({ nowIndex: input.nowIndex, lastIndex: lastCoveredIndex(points) });
  if (window === null) {
    return { status: 'unavailable' };
  }
  const slots: Slot[] = [];
  const current: { run: Run | null } = { run: null };
  const close = () => {
    const { run } = current;
    if (run !== null && run.points.length >= SLOTS.minHours) {
      slots.push(slotOf(run, thresholds));
    }
    current.run = null;
  };
  for (let index = window.first; index <= window.last; index += 1) {
    const point = points[index] ?? null;
    if (point === null || !fits(point, thresholds)) {
      close();
    } else if (current.run === null) {
      current.run = { startIndex: index, points: [point], first: point, last: point };
    } else {
      current.run.points.push(point);
      current.run.last = point;
    }
  }
  close();
  return { status: 'ready', slots, horizonHours: window.last - input.nowIndex };
}

/**
 * La part des membres de l'ensemble qui respectent aussi les seuils a chaque heure du creneau. `members`
 * compte les membres dont on peut dire oui ou non : un membre qui franchit un seuil compte contre meme s'il
 * lui manque une valeur ailleurs, un membre sans franchissement mais avec une valeur absente n'est pas
 * compte (il pourrait dire l'un ou l'autre). `total` est le nombre de membres de l'ensemble.
 */
export interface SlotAgreement {
  readonly agree: number;
  readonly members: number;
  readonly total: number;
}

type MemberVerdict = 'agree' | 'disagree' | 'unknown';

function memberVerdict(
  ensemble: EnsembleHourly,
  member: number,
  columns: readonly number[],
  thresholds: SlotThresholds,
): MemberVerdict {
  let missing = false;
  for (const column of columns) {
    const judgements = [
      judge(ensemble.precipitation[member]?.[column], null, thresholds.rainMaxMm),
      judge(ensemble.windGust[member]?.[column], null, thresholds.gustMaxKmh),
      judge(ensemble.temperature[member]?.[column], thresholds.tempMinC, thresholds.tempMaxC),
    ];
    if (judgements.includes('bad')) {
      return 'disagree';
    }
    if (judgements.includes('missing')) {
      missing = true;
    }
  }
  return missing ? 'unknown' : 'agree';
}

/**
 * Part des membres de l'ensemble d'accord avec ce creneau, ou null quand elle ne se calcule pas : pas
 * d'ensemble, une heure du creneau absente (ou ambigue) dans sa timeline, ou moins de `SLOTS.minMembers`
 * membres dont on peut dire oui ou non. Les heures se retrouvent par leur etiquette locale.
 */
export function slotAgreement(input: {
  readonly ensemble: EnsembleHourly | null;
  readonly slot: Slot;
  readonly thresholds: SlotThresholds;
}): SlotAgreement | null {
  const { ensemble, slot, thresholds } = input;
  if (ensemble === null || new Set(slot.times).size !== slot.times.length) {
    return null;
  }
  const columnOf = new Map<LocalIsoHour, number>();
  const ambiguous = new Set<LocalIsoHour>();
  ensemble.timeline.forEach((time, index) => {
    if (columnOf.has(time)) {
      ambiguous.add(time);
    } else {
      columnOf.set(time, index);
    }
  });
  const columns: number[] = [];
  for (const time of slot.times) {
    const column = columnOf.get(time);
    if (column === undefined || ambiguous.has(time)) {
      return null;
    }
    columns.push(column);
  }
  const total = Math.max(
    ensemble.temperature.length,
    ensemble.precipitation.length,
    ensemble.windGust.length,
  );
  let agree = 0;
  let members = 0;
  for (let member = 0; member < total; member += 1) {
    const verdict = memberVerdict(ensemble, member, columns, thresholds);
    if (verdict !== 'unknown') {
      members += 1;
      agree += verdict === 'agree' ? 1 : 0;
    }
  }
  return members < SLOTS.minMembers ? null : { agree, members, total };
}
