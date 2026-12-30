import { ENSEMBLE_RAIN_DAY_MM } from './ensemble';
import type { StationRecord } from './stationCheck';
import { calendarDaysBetween, utcMsFromLocalIso } from './time';
import type { LocalIsoHour } from './types';

/*
 * Probabilites de pluie auto-evaluees : quand Relevé annoncait « 70 % de
 * chances de pluie » pour un jour, a-t-il plu ce jour-la, et avec quelle
 * frequence les jours annonces ainsi ont-ils ete pluvieux ? L'annonce est la
 * part des membres de l'ensemble qui prevoient au moins 1 mm sur la journee
 * (domain/ensemble.ts), lue vers 24 h avant midi du jour. Elle est gardee
 * telle qu'elle etait lisible, puis comparee au jour reellement pluvieux ou
 * sec : d'apres la station quand elle a mesure assez d'heures, sinon d'apres
 * la reanalyse ERA5 (une estimation, jamais une mesure). Rien n'est recalcule
 * apres coup, rien n'est devine : un jour que ni l'une ni l'autre ne tranche
 * est abandonne, jamais compte sec.
 *
 * Rien n'est conclu avant assez de jours : chaque seuil est chiffre ici.
 */

const HOUR_MS = 60 * 60 * 1000;

export const RAIN_CALIBRATION = {
  /** Jours gardes, au plus. */
  maxDays: 365,
  /** Cumul a partir duquel un jour est pluvieux, mm : celui de la probabilite annoncee. */
  wetDayMm: ENSEMBLE_RAIN_DAY_MM,
  /** Membres d'ensemble minimaux pour qu'une probabilite soit gardee. */
  minMembers: 10,
  /** Heures mesurees par la station pour declarer un jour sec : une heure sans mesure n'est pas un zero. */
  stationMinHours: 20,
  /** Heures de la reanalyse pour declarer un jour sec (23 un jour de changement d'heure). */
  reanalysisMinHours: 23,
  /** L'annonce comparee est celle lue vers 24 h avant midi du jour, a cette tolerance pres, heures. */
  targetLeadHours: 24,
  leadToleranceHours: 12,
  /** Retard de la reanalyse, jours : un jour plus recent ne peut pas en etre tranche. */
  reanalysisDelayDays: 6,
  /** Un jour annonce que rien n'a tranche est abandonne au bout de ce nombre de jours. */
  expiryDays: 40,
  /** Bornes des tranches de probabilite annoncee : six tranches, de 0 a 100 %. */
  binEdges: [0.1, 0.3, 0.5, 0.7, 0.9],
  /** Jours par tranche pour la juger. */
  minDaysPerBin: 8,
  /** Jours tranches pour juger l'ensemble. */
  minDays: 30,
  /** Jours annonces dans les tranches du milieu (ni quasi sec ni quasi sur) pour juger l'ensemble. */
  minUncertainDays: 10,
  /** Intervalle de confiance d'une part observee (95 %). */
  intervalZ: 1.96,
  /** Ecart, en ecarts types, au-dela duquel le total de jours pluvieux ne colle plus a l'annonce. */
  verdictZ: 2,
} as const;

export type RainSource = 'station' | 'reanalysis';

/** Ce qu'a donne le jour : pluvieux (au moins 1 mm) ou sec, et d'ou on le sait. */
export interface RainOutcome {
  readonly wet: boolean;
  /** Cumul connu du jour, mm : un minimum quand des heures manquent. */
  readonly mm: number;
  readonly source: RainSource;
}

/** Un jour annonce, tranche (issue presente) ou en attente. */
export interface RainRecord {
  readonly date: string; // 'YYYY-MM-DD'
  /** Part des membres annoncant au moins 1 mm, [0, 1], telle que lue vers 24 h avant midi. */
  readonly probability: number;
  /** Instant de la prevision d'ensemble comparee, epoch ms. */
  readonly issuedAt: number;
  readonly outcome?: RainOutcome;
}

function isProbability(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

/** Ecart, en heures, entre l'echeance de l'annonce (jusqu'a midi du jour) et l'echeance voulue. */
function leadGap(date: string, issuedAt: number): number {
  const lead = (utcMsFromLocalIso(`${date}T12:00`) - issuedAt) / HOUR_MS;
  return Math.abs(lead - RAIN_CALIBRATION.targetLeadHours);
}

/** Un jour d'ensemble, tel que `dailyEnsemble` le rend. */
export interface AnnouncedDay {
  readonly date: string;
  readonly rainProbability: number | null;
  readonly memberCount: number;
}

/**
 * Les jours que cette prevision d'ensemble annonce a l'echeance voulue (24 h
 * avant midi, a douze heures pres) : un zero est une probabilite, pas une
 * absence ; un jour sans probabilite, ou trop peu de membres, n'est pas garde.
 */
export function rainAnnouncements(input: {
  readonly days: readonly AnnouncedDay[];
  /** Instant de lecture de l'ensemble, epoch ms. */
  readonly issuedAt: number;
}): readonly RainRecord[] {
  return input.days.flatMap((day): RainRecord[] =>
    isProbability(day.rainProbability) &&
    day.memberCount >= RAIN_CALIBRATION.minMembers &&
    leadGap(day.date, input.issuedAt) <= RAIN_CALIBRATION.leadToleranceHours
      ? [{ date: day.date, probability: day.rainProbability, issuedAt: input.issuedAt }]
      : [],
  );
}

/** Le millimetre pres au millieme : dix heures a 0,1 mm font 1 mm, pas 0,9999999999999999. */
function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Un cumul connu d'au moins 1 mm tranche toujours (les heures manquantes ne
 * peuvent que l'augmenter) ; un jour sec ne se tranche que sur assez d'heures.
 */
function decide(
  known: number,
  total: number,
  minHours: number,
  source: RainSource,
): RainOutcome | null {
  const mm = roundMm(total);
  if (mm >= RAIN_CALIBRATION.wetDayMm) {
    return { wet: true, mm, source };
  }
  return known >= minHours ? { wet: false, mm, source } : null;
}

/** Le jour d'apres la station (provenance observee), ou null quand ses heures mesurees ne suffisent pas. */
export function outcomeFromStation(
  records: readonly StationRecord[],
  date: string,
): RainOutcome | null {
  // Une heure sans mesure est absente, jamais un zero ; une heure lue deux fois compte une fois.
  const hours = new Map<LocalIsoHour, number>();
  for (const record of records) {
    const value = record.precipitation.value;
    if (value !== null && record.time.startsWith(date)) {
      hours.set(record.time, value);
    }
  }
  let total = 0;
  for (const value of hours.values()) {
    total += value;
  }
  return decide(hours.size, total, RAIN_CALIBRATION.stationMinHours, 'station');
}

/** Le jour d'apres la reanalyse (provenance estimee), ou null quand ses heures ne suffisent pas. */
export function outcomeFromReanalysis(
  hourly: ReadonlyMap<LocalIsoHour, number>,
  date: string,
): RainOutcome | null {
  let known = 0;
  let total = 0;
  for (const [time, value] of hourly) {
    if (time.startsWith(date)) {
      known += 1;
      total += value;
    }
  }
  return decide(known, total, RAIN_CALIBRATION.reanalysisMinHours, 'reanalysis');
}

/**
 * Tranche les jours finis (avant `today`) qui ne le sont pas encore, avec
 * l'issue que donne `outcomeOf` (null : toujours en attente). Rend la liste
 * recue quand rien ne change, pour ne rien reecrire pour rien.
 */
export function settleRecords(
  records: readonly RainRecord[],
  today: string,
  outcomeOf: (date: string) => RainOutcome | null,
): readonly RainRecord[] {
  let changed = false;
  const next = records.map((record): RainRecord => {
    if (record.outcome !== undefined || record.date >= today) {
      return record;
    }
    const outcome = outcomeOf(record.date);
    if (outcome === null) {
      return record;
    }
    changed = true;
    return { ...record, outcome };
  });
  return changed ? next : records;
}

function ageDays(date: string, today: string): number {
  return calendarDaysBetween(`${date}T12:00`, `${today}T12:00`);
}

export interface ReanalysisWindow {
  readonly startDate: string;
  readonly endDate: string;
}

/**
 * Les dates a demander a la reanalyse : du plus ancien jour en attente au plus
 * recent que la reanalyse publie deja (6 jours de retard). null sans jour a trancher.
 */
export function reanalysisWindow(
  records: readonly RainRecord[],
  today: string,
): ReanalysisWindow | null {
  const dates = records
    .filter(
      (record) =>
        record.outcome === undefined &&
        ageDays(record.date, today) >= RAIN_CALIBRATION.reanalysisDelayDays,
    )
    .map((record) => record.date)
    .sort();
  const first = dates.at(0);
  const last = dates.at(-1);
  return first === undefined || last === undefined ? null : { startDate: first, endDate: last };
}

function isOutcome(value: unknown): value is RainOutcome {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const outcome = value as Record<string, unknown>;
  return (
    typeof outcome.wet === 'boolean' &&
    typeof outcome.mm === 'number' &&
    Number.isFinite(outcome.mm) &&
    outcome.mm >= 0 &&
    (outcome.source === 'station' || outcome.source === 'reanalysis') &&
    // Un jour pluvieux a au moins 1 mm, un jour sec moins : sinon le fichier a ete modifie.
    outcome.wet === outcome.mm >= RAIN_CALIBRATION.wetDayMm
  );
}

/** Un jour lu d'un enregistrement : un enregistrement abime ne doit jamais casser le bilan. */
export function isRainRecord(value: unknown): value is RainRecord {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
    isProbability(record.probability) &&
    typeof record.issuedAt === 'number' &&
    Number.isFinite(record.issuedAt) &&
    (record.outcome === undefined || isOutcome(record.outcome))
  );
}

/** `candidate` doit-il remplacer `known`, deja retenu pour le meme jour ? */
function replaces(candidate: RainRecord, known: RainRecord): boolean {
  if (known.outcome !== undefined) {
    return false;
  }
  if (candidate.outcome !== undefined) {
    return true;
  }
  return leadGap(candidate.date, candidate.issuedAt) < leadGap(known.date, known.issuedAt);
}

/**
 * Reunit deux listes de jours (celle de l'appareil d'abord, puis celle qu'on
 * lui ajoute : nouvelles annonces ou sauvegarde) : un jour une seule fois. Un
 * jour tranche l'emporte sur un jour en attente ; entre deux jours tranches,
 * ou deux annonces, celle de l'appareil l'emporte, sauf une annonce plus proche
 * de 24 h avant midi. Du plus recent au plus ancien, `maxDays` jours au plus.
 * Les enregistrements illisibles sont ecartes.
 */
export function mergeRainRecords(local: unknown, incoming: unknown): readonly RainRecord[] {
  const byDate = new Map<string, RainRecord>();
  for (const list of [local, incoming]) {
    for (const candidate of Array.isArray(list) ? (list as unknown[]) : []) {
      if (!isRainRecord(candidate)) {
        continue;
      }
      const known = byDate.get(candidate.date);
      if (known === undefined || replaces(candidate, known)) {
        byDate.set(candidate.date, candidate);
      }
    }
  }
  return [...byDate.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RAIN_CALIBRATION.maxDays);
}

/** Abandonne les jours annonces que rien n'a tranches en `expiryDays` jours. */
export function pruneRainRecords(
  records: readonly RainRecord[],
  today: string,
): readonly RainRecord[] {
  const kept = records.filter(
    (record) =>
      record.outcome !== undefined || ageDays(record.date, today) <= RAIN_CALIBRATION.expiryDays,
  );
  return kept.length === records.length ? records : kept;
}

export type RainBinStatus = 'empty' | 'collecting' | 'consistent' | 'wetter' | 'drier';
export type RainVerdict = 'collecting' | 'consistent' | 'wetter' | 'drier';

/** Une tranche de probabilite annoncee : [from, to[, la derniere jusqu'a 1 compris. */
export interface RainBin {
  readonly from: number;
  readonly to: number;
  /** Jours tranches annonces dans cette tranche. */
  readonly days: number;
  /** ... dont jours pluvieux. */
  readonly wetDays: number;
  /** Probabilite annoncee en moyenne, [0, 1] ; null sans jour. */
  readonly announced: number | null;
  /** Part de ces jours qui ont ete pluvieux, [0, 1] ; null sans jour. */
  readonly observed: number | null;
  /** Jours de la tranche tranches d'apres la reanalyse, pas d'apres une mesure. */
  readonly estimatedDays: number;
  /**
   * « empty » sans jour, « collecting » sous `minDaysPerBin`, sinon la part
   * observee face a la probabilite annoncee : coherente, ou plus (« wetter »)
   * ou moins (« drier ») de pluie qu'annonce.
   */
  readonly status: RainBinStatus;
}

export interface RainReliability {
  /** Jours tranches. */
  readonly days: number;
  /** Jours annonces que rien n'a encore tranches. */
  readonly pending: number;
  /** Premier et dernier jour tranches ; null sans jour tranche. */
  readonly from: string | null;
  readonly to: string | null;
  readonly wetDays: number;
  /** Jours pluvieux attendus d'apres les probabilites annoncees : leur somme. */
  readonly expectedWetDays: number;
  /** Jours annonces dans les tranches du milieu. */
  readonly uncertainDays: number;
  /** Jours tranches d'apres la reanalyse. */
  readonly estimatedDays: number;
  /** Les six tranches, de la moins a la plus pluvieuse, vides comprises. */
  readonly bins: readonly RainBin[];
  /** Le total de jours pluvieux colle-t-il a ce qui etait annonce ? « collecting » tant que les jours ne suffisent pas. */
  readonly verdict: RainVerdict;
}

function binLimits(): readonly { readonly from: number; readonly to: number }[] {
  const limits: { from: number; to: number }[] = [];
  let from = 0;
  for (const edge of [...RAIN_CALIBRATION.binEdges, 1]) {
    limits.push({ from, to: edge });
    from = edge;
  }
  return limits;
}

const BIN_LIMITS = binLimits();

function binIndexOf(probability: number): number {
  const index = BIN_LIMITS.findIndex((limit) => probability < limit.to);
  // 1 compris dans la derniere tranche.
  return index === -1 ? BIN_LIMITS.length - 1 : index;
}

/**
 * La part observee de `wet` jours pluvieux sur `days` est-elle compatible avec
 * la probabilite annoncee ? Intervalle de Wilson : fiable sur peu de jours et
 * pres de 0 ou de 1, ou l'intervalle usuel deborde.
 */
function judgeBin(wet: number, days: number, announced: number): 'consistent' | 'wetter' | 'drier' {
  const z = RAIN_CALIBRATION.intervalZ;
  const share = wet / days;
  const squared = z * z;
  const denominator = 1 + squared / days;
  const centre = (share + squared / (2 * days)) / denominator;
  const half =
    (z * Math.sqrt((share * (1 - share)) / days + squared / (4 * days * days))) / denominator;
  if (announced < centre - half) {
    return 'wetter';
  }
  return announced > centre + half ? 'drier' : 'consistent';
}

/** Un jour tranche : le jour annonce et son issue. */
type SettledRecord = RainRecord & { readonly outcome: RainOutcome };

function isSettled(record: RainRecord): record is SettledRecord {
  return record.outcome !== undefined;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** Une tranche : les jours tranches dont la probabilite annoncee y tombe. */
function binOf(
  limit: { readonly from: number; readonly to: number },
  own: readonly SettledRecord[],
): RainBin {
  if (own.length === 0) {
    return {
      ...limit,
      days: 0,
      wetDays: 0,
      announced: null,
      observed: null,
      estimatedDays: 0,
      status: 'empty',
    };
  }
  const wetDays = own.filter((record) => record.outcome.wet).length;
  const announced = sum(own.map((record) => record.probability)) / own.length;
  return {
    ...limit,
    days: own.length,
    wetDays,
    announced,
    observed: wetDays / own.length,
    estimatedDays: own.filter((record) => record.outcome.source === 'reanalysis').length,
    status:
      own.length < RAIN_CALIBRATION.minDaysPerBin
        ? 'collecting'
        : judgeBin(wetDays, own.length, announced),
  };
}

/** Le bilan des probabilites annoncees, ou null sans aucun jour garde. */
export function rainReliability(records: readonly RainRecord[]): RainReliability | null {
  if (records.length === 0) {
    return null;
  }
  const done = records.filter(isSettled);
  const bins = BIN_LIMITS.map((limit, index) =>
    binOf(
      limit,
      done.filter((record) => binIndexOf(record.probability) === index),
    ),
  );
  const dates = done.map((record) => record.date).sort();
  const probabilities = done.map((record) => record.probability);
  const wetDays = done.filter((record) => record.outcome.wet).length;
  const expected = sum(probabilities);
  const uncertainDays = sum(bins.slice(1, -1).map((bin) => bin.days));
  return {
    days: done.length,
    pending: records.length - done.length,
    from: dates.at(0) ?? null,
    to: dates.at(-1) ?? null,
    wetDays,
    expectedWetDays: expected,
    uncertainDays,
    estimatedDays: done.filter((record) => record.outcome.source === 'reanalysis').length,
    bins,
    verdict: verdictOf({
      days: done.length,
      uncertainDays,
      wetDays,
      expected,
      variance: sum(probabilities.map((p) => p * (1 - p))),
    }),
  };
}

function verdictOf(input: {
  readonly days: number;
  readonly uncertainDays: number;
  readonly wetDays: number;
  readonly expected: number;
  readonly variance: number;
}): RainVerdict {
  if (
    input.days < RAIN_CALIBRATION.minDays ||
    input.uncertainDays < RAIN_CALIBRATION.minUncertainDays
  ) {
    return 'collecting';
  }
  // Avec au moins `minUncertainDays` jours entre 10 et 90 %, la variance depasse 0,9 : jamais nulle.
  const z = (input.wetDays - input.expected) / Math.sqrt(input.variance);
  if (z >= RAIN_CALIBRATION.verdictZ) {
    return 'wetter';
  }
  return z <= -RAIN_CALIBRATION.verdictZ ? 'drier' : 'consistent';
}
