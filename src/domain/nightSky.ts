import type { AlertPoint } from './alerts';
import { ASTRO, twilight } from './astro';
import { sunElevation } from './sun';
import { localIsoFromUtc, utcMsFromLocalIso } from './time';
import type { LocalIsoHour, ModelId } from './types';

/*
 * La nuit qui vient et ce que les modeles prevoient de la nebulosite : une ligne « degage, variable ou
 * couvert » par tranche d'heures, de la nebulosite totale du modele retenu (jamais un melange silencieux :
 * le modele de chaque tranche est nomme, et quand le modele retenu n'a pas la nebulosite, celui qui l'a
 * donnee est nomme aussi). Aucun verdict : la ligne ne dit pas si la nuit est « bonne » pour quoi que ce
 * soit, elle dit ce que les modeles prevoient du ciel. La nuit elle-meme est calculee (voir astro.ts) :
 * du debut du crepuscule civil du soir (soleil a 6 degres sous l'horizon) a celui du matin.
 */

export const NIGHT = {
  /** Jusqu'a ce pourcentage de nebulosite (deux huitiemes), le ciel est dit degage. */
  clearMaxPercent: 25,
  /** A partir de ce pourcentage (six huitiemes), le ciel est dit couvert ; entre les deux : variable. */
  overcastMinPercent: 75,
} as const;

/** De combien d'heures on cherche le crepuscule du soir puis celui du matin : une nuit ne dure jamais 36 heures sous ces latitudes. */
const SCAN_MS = 36 * 3_600_000;
const HOUR_MS = 3_600_000;

export interface NightWindow {
  /** Debut de la nuit (epoch ms) : maintenant si on y est deja. */
  readonly from: number;
  /** Fin de la nuit (epoch ms) : le prochain crepuscule civil du matin. */
  readonly to: number;
}

/**
 * La nuit en cours, ou la prochaine, au point donne. null quand le soleil ne descend jamais sous les 6
 * degres (les nuits blanches des hautes latitudes : jamais en France, mais le domaine ne le suppose pas).
 */
export function nightWindow(
  latitude: number,
  longitude: number,
  nowMs: number,
): NightWindow | null {
  const { dawn, dusk } = twilight(latitude, longitude, 'civil', nowMs, nowMs + SCAN_MS);
  const nightNow = sunElevation(latitude, longitude, nowMs) < ASTRO.twilightAngles.civil;
  const from = nightNow ? nowMs : dusk;
  return from === null || dawn === null ? null : { from, to: dawn };
}

export type CloudLevel = 'clear' | 'variable' | 'overcast';

/** Degage, variable ou couvert, d'apres la nebulosite totale en pourcentage (echelle des huitiemes). */
export function cloudLevel(percent: number): CloudLevel {
  if (percent <= NIGHT.clearMaxPercent) {
    return 'clear';
  }
  return percent >= NIGHT.overcastMinPercent ? 'overcast' : 'variable';
}

export interface NightHour {
  readonly time: LocalIsoHour;
  /** Nebulosite totale prevue, %, ou null : une valeur absente reste absente. */
  readonly percent: number | null;
  readonly level: CloudLevel | null;
}

interface NightRunSpan {
  readonly start: LocalIsoHour;
  /** Etiquette de la derniere heure de la tranche (comprise). */
  readonly last: LocalIsoHour;
  /** Etiquette de l'heure qui suit la derniere (exclue). */
  readonly end: LocalIsoHour;
  readonly hours: number;
}

/** Une suite d'heures de meme niveau ; `level` null : sans valeur, et alors aucune etendue. */
export type NightRun = NightRunSpan &
  (
    | { readonly level: CloudLevel; readonly minPercent: number; readonly maxPercent: number }
    | { readonly level: null; readonly minPercent: null; readonly maxPercent: null }
  );

/** Un morceau de la nuit dont la valeur vient d'un meme modele ; la bascule entre deux morceaux est a `start`. */
export interface NightSegment {
  readonly model: ModelId;
  readonly start: LocalIsoHour;
  readonly hours: number;
}

/** Un modele retenu pour ces heures qui n'avait pas la nebulosite, et celui qui l'a donnee a sa place. */
export interface NightFill {
  readonly retained: ModelId;
  readonly source: ModelId;
}

export interface NightClouds {
  readonly hours: readonly NightHour[];
  readonly runs: readonly NightRun[];
  readonly segments: readonly NightSegment[];
  readonly fills: readonly NightFill[];
  /** Etiquette de l'heure qui suit la derniere heure de la nuit couverte par les previsions (exclue). */
  readonly end: LocalIsoHour;
  /** Heures avec une valeur. */
  readonly knownHours: number;
  /** Moyenne des heures avec une valeur, %, ou null quand aucune n'en a. */
  readonly meanPercent: number | null;
}

/** L'etiquette de l'heure qui suit (heure murale : un changement d'heure ne casse pas la suite). */
function nextHourLabel(label: LocalIsoHour): LocalIsoHour {
  return localIsoFromUtc(utcMsFromLocalIso(label) + HOUR_MS);
}

function toRun(group: readonly NightHour[]): NightRun {
  const first = group[0] as NightHour;
  const last = group[group.length - 1] as NightHour;
  const span: NightRunSpan = {
    start: first.time,
    last: last.time,
    end: nextHourLabel(last.time),
    hours: group.length,
  };
  if (first.level === null) {
    return { ...span, level: null, minPercent: null, maxPercent: null };
  }
  // Un niveau n'existe que pour une heure avec valeur : la tranche en a au moins une.
  const percents = group.map((hour) => hour.percent).filter((percent) => percent !== null);
  return {
    ...span,
    level: first.level,
    minPercent: Math.min(...percents),
    maxPercent: Math.max(...percents),
  };
}

/** Vrai quand `hour` est l'heure qui suit `previous` : un point hors cascade entre les deux casse la suite. */
function follows(previous: NightHour | undefined, hour: NightHour): boolean {
  return previous !== undefined && hour.time === nextHourLabel(previous.time);
}

/** Regroupe les heures qui se suivent au meme niveau (« sans valeur » est un niveau a part, jamais « degage »). */
function runsOf(hours: readonly NightHour[]): NightRun[] {
  const groups: NightHour[][] = [];
  for (const hour of hours) {
    const group = groups[groups.length - 1];
    if (
      group !== undefined &&
      (group[0] as NightHour).level === hour.level &&
      follows(group[group.length - 1], hour)
    ) {
      group.push(hour);
    } else {
      groups.push([hour]);
    }
  }
  return groups.map(toRun);
}

/** Regroupe les heures qui se suivent au meme modele source : une bascule est un nouveau morceau. */
function segmentsOf(hours: readonly NightHour[], sources: readonly ModelId[]): NightSegment[] {
  const segments: { model: ModelId; start: LocalIsoHour; hours: number }[] = [];
  hours.forEach((hour, index) => {
    const model = sources[index] as ModelId;
    const segment = segments[segments.length - 1];
    if (segment !== undefined && segment.model === model && follows(hours[index - 1], hour)) {
      segment.hours += 1;
    } else {
      segments.push({ model, start: hour.time, hours: 1 });
    }
  });
  return segments;
}

/**
 * La nebulosite de la nuit, heure par heure, a partir des points de la cascade. Une heure compte quand son
 * etiquette tombe dans [from, to[ (la valeur d'Open-Meteo est celle de l'etiquette). null quand aucune heure
 * de la nuit n'est couverte par les previsions.
 */
export function nightClouds(
  points: readonly (AlertPoint | null)[],
  window: NightWindow,
): NightClouds | null {
  // Un point null est une heure hors cascade (aucun modele ne la couvre) : elle n'est pas listee, et elle
  // coupe la tranche et le morceau de modele qui la jouxtent, jamais un trou comble en silence.
  const inside = points.filter((point): point is AlertPoint => {
    if (point === null) {
      return false;
    }
    const at = utcMsFromLocalIso(point.time);
    return at >= window.from && at < window.to;
  });
  if (inside.length === 0) {
    return null;
  }

  const hours: NightHour[] = inside.map((point) => {
    const percent = point.cloudCover.value;
    return { time: point.time, percent, level: percent === null ? null : cloudLevel(percent) };
  });
  // Le modele qui a donne la valeur : celui qui l'a completee quand le modele retenu ne l'avait pas.
  const sources = inside.map((point) => point.filledFrom?.cloudCover ?? point.model);

  const fills: NightFill[] = [];
  for (const point of inside) {
    const source = point.filledFrom?.cloudCover;
    if (
      source !== undefined &&
      !fills.some((fill) => fill.retained === point.model && fill.source === source)
    ) {
      fills.push({ retained: point.model, source });
    }
  }

  const known = hours.flatMap((hour) => (hour.percent === null ? [] : [hour.percent]));
  return {
    hours,
    runs: runsOf(hours),
    segments: segmentsOf(hours, sources),
    fills,
    end: nextHourLabel((hours[hours.length - 1] as NightHour).time),
    knownHours: known.length,
    meanPercent:
      known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0) / known.length,
  };
}
