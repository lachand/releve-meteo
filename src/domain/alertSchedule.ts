import { addLocalDays, localIsoFromUtc, utcMsFromLocalIso } from './time';
import type { AlertHours, AlertRule, LocalIsoHour } from './types';

/*
 * Quand une alerte compte : la plage d'heures de la journee et la pause. Une seule decision pour
 * tous ceux qui evaluent les regles (la page a l'ouverture, la veille en arriere-plan, les notes du
 * widget et donc les notifications d'Android) : ils passent tous par les fonctions d'evaluation
 * du domaine, qui passent par ici. Aucune lecture de l'horloge : « maintenant » est un parametre.
 */

const HOUR_MS = 60 * 60 * 1000;

/** « Jusqu'a demain » : demain matin a cette heure, heure murale du lieu. */
export const PAUSE_TOMORROW_HOUR = 7;

/** Une plage valide : deux heures entieres de 0 a 23, differentes (egales, elles ne diraient rien). */
export function isValidHours(value: unknown): value is AlertHours {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { fromHour, toHour } = value as Record<string, unknown>;
  return (
    typeof fromHour === 'number' &&
    typeof toHour === 'number' &&
    Number.isInteger(fromHour) &&
    Number.isInteger(toHour) &&
    fromHour >= 0 &&
    fromHour <= 23 &&
    toHour >= 0 &&
    toHour <= 23 &&
    fromHour !== toHour
  );
}

/** Heure murale (0 a 23) d'un point de la serie. */
export function hourOfTime(time: LocalIsoHour): number {
  return Number(time.slice(11, 13));
}

/**
 * Cette heure compte-t-elle pour la regle ? Sans plage, toutes. Deux bornes egales (une plage que
 * `isValidHours` refuse) comptent toutes les heures : une erreur de saisie ne doit jamais faire
 * taire une alerte.
 */
export function hoursInclude(rule: { readonly hours?: AlertHours }, time: LocalIsoHour): boolean {
  const { hours } = rule;
  if (hours === undefined) {
    return true;
  }
  const hour = hourOfTime(time);
  return hours.fromHour < hours.toHour
    ? hour >= hours.fromHour && hour < hours.toHour
    : hour >= hours.fromHour || hour < hours.toHour;
}

/** La regle est en pause a cet instant : elle reprend a l'instant meme de la fin. */
export function isPaused(rule: { readonly pausedUntilUtcMs?: number }, now: Date): boolean {
  return rule.pausedUntilUtcMs !== undefined && now.getTime() < rule.pausedUntilUtcMs;
}

/** La regle est a evaluer : activee, et pas en pause. */
export function isLive(rule: AlertRule, now: Date): boolean {
  return rule.enabled && !isPaused(rule, now);
}

export type PauseChoice = 'day' | 'tomorrow' | 'week';

/**
 * Fin d'une pause choisie : 24 heures pleines, demain matin (`PAUSE_TOMORROW_HOUR` h, heure
 * murale : le jour d'apres, meme passe minuit) ou sept jours pleins.
 */
export function pauseUntilUtcMs(choice: PauseChoice, now: Date): number {
  switch (choice) {
    case 'day':
      return now.getTime() + 24 * HOUR_MS;
    case 'week':
      return now.getTime() + 7 * 24 * HOUR_MS;
    case 'tomorrow': {
      const tomorrow = addLocalDays(localIsoFromUtc(now.getTime()), 1).slice(0, 10);
      const hour = String(PAUSE_TOMORROW_HOUR).padStart(2, '0');
      return utcMsFromLocalIso(`${tomorrow}T${hour}:00`);
    }
  }
}
