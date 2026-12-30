import { calendarDaysBetween } from './time';
import type { LocalIsoHour } from './types';

/*
 * « Quand ? » : les heures que l'on peut demander au bulletin (matin, apres-midi et soir des trois
 * jours qui viennent) et la fenetre du curseur. Tout se lit sur la timeline locale (heures de Paris) :
 * un changement d'heure ne decale rien, et l'etiquette d'une pastille est toujours l'heure du mur.
 * Un index de la timeline vaut une heure reelle, y compris les jours de 23 h et de 25 h.
 */

/** Les heures murales proposees chaque jour : le matin, l'apres-midi, le soir. */
export const WHEN_HOURS = [8, 14, 20] as const;
export type WhenHour = (typeof WHEN_HOURS)[number];

/** Jusqu'ou l'on peut demander : trois jours. */
export const WHEN_HORIZON_HOURS = 72;

export interface WhenPick {
  /** Index dans la timeline. */
  readonly index: number;
  /** 0 aujourd'hui, 1 demain, 2 apres-demain, 3 le jour d'apres, en jours civils de Paris. */
  readonly dayOffset: number;
  readonly hour: WhenHour;
}

export interface WhenWindow {
  /** Premier index que l'on peut demander : l'heure qui suit maintenant. */
  readonly first: number;
  /** Dernier index : 72 h plus tard, ou la fin de la cascade si elle s'arrete avant. */
  readonly last: number;
}

/** Dernier index que la cascade couvre (un point qui n'est pas null) ; -1 quand elle ne couvre rien. */
export function lastCoveredIndex(points: readonly (object | null)[]): number {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (points[index] !== null) {
      return index;
    }
  }
  return -1;
}

interface WhenInput {
  /** Index de l'heure courante dans la timeline ; -1 sans heure courante. */
  readonly nowIndex: number;
  /** Dernier index couvert par la cascade de modeles. */
  readonly lastIndex: number;
  readonly horizonHours?: number;
}

/** Les heures que l'on peut demander, ou null s'il n'y en a aucune : rien n'est invente au-dela de la cascade. */
export function whenWindow(input: WhenInput): WhenWindow | null {
  if (input.nowIndex < 0) {
    return null;
  }
  const first = input.nowIndex + 1;
  const last = Math.min(
    input.lastIndex,
    input.nowIndex + (input.horizonHours ?? WHEN_HORIZON_HOURS),
  );
  return last < first ? null : { first, last };
}

/**
 * Les pastilles : ce soir 20 h, puis 8 h, 14 h et 20 h de chaque jour a venir, dans la fenetre. Une
 * heure murale qui apparait deux fois (l'heure repetee de l'automne) ne donne qu'une pastille.
 */
export function whenPicks(
  input: WhenInput & { readonly timeline: readonly LocalIsoHour[] },
): readonly WhenPick[] {
  const window = whenWindow(input);
  const now = input.timeline[input.nowIndex];
  if (window === null || now === undefined) {
    return [];
  }
  const seen = new Set<LocalIsoHour>();
  const picks: WhenPick[] = [];
  for (let index = window.first; index <= window.last; index += 1) {
    const entry = input.timeline[index];
    if (entry === undefined || seen.has(entry)) {
      continue;
    }
    const hour = WHEN_HOURS.find((candidate) =>
      entry.endsWith(`T${String(candidate).padStart(2, '0')}:00`),
    );
    if (hour === undefined) {
      continue;
    }
    seen.add(entry);
    picks.push({ index, dayOffset: calendarDaysBetween(now, entry), hour });
  }
  return picks;
}
