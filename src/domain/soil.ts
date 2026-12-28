import { addLocalDays, leadHoursFrom, localIsoFromUtc, utcMsFromLocalIso } from './time';
import type { LocalIsoHour } from './types';

/*
 * Sol, neige et eau d'un lieu, d'apres un modele (ICON, via Open-Meteo) : temperature et humidite du
 * sol par profondeur, hauteur de neige au sol, evapotranspiration de reference (ET0) et bilan « pluie
 * moins ET0 » sur sept jours. Ce sont des previsions de modele sur une maille de plusieurs kilometres,
 * jamais une mesure faite dans un jardin ou sur un versant, et le module ne dit aucun conseil
 * (arroser, semer, traiter). Une valeur absente reste null : jamais un sol a zero degre, une neige
 * absente ou une pluie nulle.
 */

type Values = readonly (number | null)[];

/** Temperature du sol, degres Celsius, a une profondeur. */
export interface SoilTemperatureSeries {
  readonly depthCm: number;
  readonly values: Values;
}

/** Humidite du sol d'une couche : part du volume occupee par l'eau (m3 d'eau par m3 de sol). */
export interface SoilMoistureSeries {
  readonly fromCm: number;
  readonly toCm: number;
  readonly values: Values;
}

/** Series horaires du sol ; la case i de chaque serie va avec `timeline[i]`. */
export interface SoilHourly {
  readonly timeline: readonly LocalIsoHour[];
  readonly temperature: readonly SoilTemperatureSeries[];
  readonly moisture: readonly SoilMoistureSeries[];
  /** Hauteur de neige au sol, m. */
  readonly snowDepth: Values;
  /** Evapotranspiration de reference (FAO-56 Penman-Monteith), mm sur l'heure. */
  readonly et0: Values;
  /** Pluie (et neige fondue : equivalent en eau), mm sur l'heure. */
  readonly precipitation: Values;
}

/** Fenetre du creux et du pic de la temperature et de l'humidite du sol. */
export const SOIL_WINDOW_HOURS = 48;

/** Nombre de jours civils du bilan, aujourd'hui compris. */
export const WATER_BALANCE_DAYS = 7;

/**
 * Sous cette hauteur (m), la neige est une trace : un choix de prudence, pas une valeur de la source.
 * Un modele sur une maille de plusieurs kilometres donne des millimetres de neige sans qu'il y ait de
 * neige a voir ; on les dit « pas de neige au sol ».
 */
export const SNOW_TRACE_M = 0.005;

export function hasSnow(depthMetres: number): boolean {
  return depthMetres >= SNOW_TRACE_M;
}

function isKnown(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function knownAt(values: Values, index: number): number | null {
  const value = values[index];
  return isKnown(value) ? value : null;
}

/** Au dixieme : la precision que l'ecran montre, pour que le tableau s'additionne. `+ 0` ecarte « -0 ». */
function tenth(value: number): number {
  return Math.round(value * 10) / 10 + 0;
}

interface CurrentHour {
  readonly index: number;
  readonly time: LocalIsoHour;
}

/**
 * L'heure courante de la serie : la premiere heure commencee il y a moins d'une heure, ou a venir.
 * Null quand la serie s'est arretee avant maintenant, ou qu'elle commence plus tard : une heure qui
 * n'a pas commence n'est pas l'heure courante, et ses valeurs ne se donnent pas pour celles de maintenant.
 */
function currentHour(timeline: readonly LocalIsoHour[], now: Date): CurrentHour | null {
  const index = timeline.findIndex((time) => leadHoursFrom(now, time) > -1);
  const time = timeline[index];
  return time !== undefined && leadHoursFrom(now, time) <= 0 ? { index, time } : null;
}

export interface SoilReading {
  /** Valeur de l'heure courante ; null quand elle manque. */
  readonly now: number | null;
  /** Plus bas et plus haut de la fenetre ; null quand elle n'a aucune valeur. */
  readonly min: number | null;
  readonly max: number | null;
}

export interface SoilTemperatureRow extends SoilReading {
  readonly depthCm: number;
}

export interface SoilMoistureRow extends SoilReading {
  readonly fromCm: number;
  readonly toCm: number;
}

export interface SoilProfile {
  /** L'heure courante de la serie ; null quand elle ne la contient pas. */
  readonly time: LocalIsoHour | null;
  readonly temperature: readonly SoilTemperatureRow[];
  readonly moisture: readonly SoilMoistureRow[];
  /** Une profondeur au moins a une valeur dans la fenetre. */
  readonly hasTemperature: boolean;
  readonly hasMoisture: boolean;
}

function reading(
  values: Values,
  current: CurrentHour | null,
  window: readonly number[],
): SoilReading {
  const inWindow = window.flatMap((index): number[] => {
    const value = knownAt(values, index);
    return value === null ? [] : [value];
  });
  return {
    now: current === null ? null : knownAt(values, current.index),
    min: inWindow.length === 0 ? null : Math.min(...inWindow),
    max: inWindow.length === 0 ? null : Math.max(...inWindow),
  };
}

/**
 * Temperature et humidite du sol maintenant et sur les heures qui viennent : par profondeur, la valeur
 * de l'heure courante, la plus basse et la plus haute de la fenetre.
 */
export function soilProfile(input: {
  readonly series: SoilHourly;
  readonly now: Date;
  readonly hours?: number;
}): SoilProfile {
  const { series, now } = input;
  const horizon = input.hours ?? SOIL_WINDOW_HOURS;
  const current = currentHour(series.timeline, now);
  const window = series.timeline.flatMap((time, index): number[] => {
    const lead = leadHoursFrom(now, time);
    return lead > -1 && lead <= horizon ? [index] : [];
  });
  const temperature = series.temperature.map((row): SoilTemperatureRow => ({
    depthCm: row.depthCm,
    ...reading(row.values, current, window),
  }));
  const moisture = series.moisture.map((row): SoilMoistureRow => ({
    fromCm: row.fromCm,
    toCm: row.toCm,
    ...reading(row.values, current, window),
  }));
  return {
    time: current === null ? null : current.time,
    temperature,
    moisture,
    hasTemperature: temperature.some((row) => row.max !== null),
    hasMoisture: moisture.some((row) => row.max !== null),
  };
}

export interface SnowOutlook {
  /** L'heure courante de la serie ; null quand elle ne la contient pas. */
  readonly time: LocalIsoHour | null;
  /** Hauteur de neige de l'heure courante, m ; null quand elle manque. 0 est une valeur : pas de neige. */
  readonly current: number | null;
  /** Le plus haut des heures a venir (la plus proche en cas d'egalite) ; null sans aucune valeur. */
  readonly peak: { readonly time: LocalIsoHour; readonly depth: number } | null;
}

/** Neige au sol maintenant, et le plus haut de ce que la serie annonce. */
export function snowOutlook(input: {
  readonly series: SoilHourly;
  readonly now: Date;
}): SnowOutlook {
  const { series, now } = input;
  const current = currentHour(series.timeline, now);
  let peak: SnowOutlook['peak'] = null;
  for (const [index, time] of series.timeline.entries()) {
    if (leadHoursFrom(now, time) <= -1) {
      continue;
    }
    const depth = knownAt(series.snowDepth, index);
    if (depth !== null && (peak === null || depth > peak.depth)) {
      peak = { time, depth };
    }
  }
  return {
    time: current === null ? null : current.time,
    current: current === null ? null : knownAt(series.snowDepth, current.index),
    peak,
  };
}

export interface WaterDay {
  /** Jour civil, 'AAAA-MM-JJ'. */
  readonly date: string;
  /** Pluie du jour, mm au dixieme ; null tant qu'une heure du jour manque. */
  readonly precipitation: number | null;
  /** ET0 du jour, mm au dixieme ; null tant qu'une heure du jour manque. */
  readonly et0: number | null;
  /** Pluie moins ET0, mm ; null quand l'une des deux manque. */
  readonly balance: number | null;
}

export interface WaterTotal {
  readonly precipitation: number;
  readonly et0: number;
  readonly balance: number;
}

export interface WaterBalance {
  /** Les jours civils que la serie couvre, d'aujourd'hui a six jours plus tard au plus. */
  readonly days: readonly WaterDay[];
  /** Somme des sept jours ; null tant qu'un des sept jours n'est pas complet. */
  readonly total: WaterTotal | null;
}

/** Nombre d'heures d'un jour civil de Paris : 24, mais 23 au passage a l'heure d'ete et 25 au retour. */
function hoursInDay(date: string): number {
  const start = utcMsFromLocalIso(`${date}T00:00`);
  const next = utcMsFromLocalIso(addLocalDays(`${date}T00:00`, 1));
  return (next - start) / (60 * 60 * 1000);
}

/** Somme d'un jour au dixieme ; null si une heure du jour n'est pas dans la serie ou n'a pas de valeur. */
function dayTotal(
  values: Values,
  indexes: readonly number[],
  expectedHours: number,
): number | null {
  if (indexes.length !== expectedHours) {
    return null;
  }
  let sum = 0;
  for (const index of indexes) {
    const value = knownAt(values, index);
    if (value === null) {
      return null;
    }
    sum += value;
  }
  return tenth(sum);
}

/**
 * Bilan « pluie moins ET0 » des sept jours civils a partir d'aujourd'hui (aujourd'hui compris).
 *
 *   bilan du jour = pluie du jour - ET0 du jour            (mm, chacune arrondie au dixieme d'abord)
 *   bilan des 7 jours = somme des 7 bilans des jours
 *
 * Un jour n'est compte que si toutes ses heures sont dans la serie, avec une valeur, la pluie et
 * l'ET0 chacune pour elle-meme. Le total n'est donne que si les sept jours sont complets : un bilan
 * sur quatre jours ne se fait pas passer pour un bilan sur sept. Pluie et ET0 viennent du meme modele ;
 * les arrondir avant de sommer fait que le tableau s'additionne a l'ecran.
 */
export function waterBalance(input: {
  readonly series: SoilHourly;
  readonly now: Date;
}): WaterBalance {
  const { series, now } = input;
  const today = localIsoFromUtc(now.getTime()).slice(0, 10);
  const days: WaterDay[] = [];
  for (let offset = 0; offset < WATER_BALANCE_DAYS; offset += 1) {
    const date = addLocalDays(`${today}T00:00`, offset).slice(0, 10);
    const indexes = series.timeline.flatMap((time, index): number[] =>
      time.startsWith(date) ? [index] : [],
    );
    if (indexes.length === 0) {
      continue;
    }
    const expected = hoursInDay(date);
    const precipitation = dayTotal(series.precipitation, indexes, expected);
    const et0 = dayTotal(series.et0, indexes, expected);
    days.push({
      date,
      precipitation,
      et0,
      balance: precipitation === null || et0 === null ? null : tenth(precipitation - et0),
    });
  }
  const complete = days.flatMap((day): { p: number; e: number }[] =>
    day.precipitation !== null && day.et0 !== null ? [{ p: day.precipitation, e: day.et0 }] : [],
  );
  if (days.length < WATER_BALANCE_DAYS || complete.length < WATER_BALANCE_DAYS) {
    return { days, total: null };
  }
  const precipitation = tenth(complete.reduce((sum, day) => sum + day.p, 0));
  const et0 = tenth(complete.reduce((sum, day) => sum + day.e, 0));
  return { days, total: { precipitation, et0, balance: tenth(precipitation - et0) } };
}
