import type { WatchStatus } from '../pwa/backgroundWatch';
import type { RefreshHours, RefreshRecord } from '../domain/refresh';
import { localIsoFromUtc } from '../domain/time';
import { formatDayHour } from './format';

/*
 * Les phrases du reglage « Actualisation automatique ». Chacune dit ce qui se passera vraiment sur cet
 * appareil : ni promesse de rythme la ou le systeme decide, ni « temps reel ». Pures, donc testables sans
 * rendu.
 */

export const REFRESH_LABELS: Readonly<Record<RefreshHours, string>> = {
  1: 'Toutes les heures',
  2: 'Toutes les 2 heures',
  0: 'Jamais',
};

export const REFRESH_QUOTA_SENTENCE =
  'Chaque lecture compte pour le quota gratuit d’Open-Meteo, partagé avec les autres usagers de votre connexion : Relevé s’arrête dès que le service demande d’attendre, et ne tente rien hors ligne.';

/** Ou et comment l'actualisation tourne application fermee. */
export type RefreshPlatform = 'android' | 'browser-background' | 'browser-open-only';

export function refreshPlatform(input: {
  readonly android: boolean;
  readonly watchStatus: WatchStatus | null;
}): RefreshPlatform {
  if (input.android) {
    return 'android';
  }
  return input.watchStatus === 'on' || input.watchStatus === 'collecting'
    ? 'browser-background'
    : 'browser-open-only';
}

function every(hours: 1 | 2): string {
  return hours === 1 ? 'toutes les heures' : 'toutes les 2 heures';
}

/** Ce que fait l'actualisation pendant que Relevé est ouvert. */
export function openPageSentence(hours: RefreshHours): string {
  return hours === 0
    ? 'Relevé ouvert, la prévision n’est relue qu’à l’ouverture d’un lieu, quand sa copie a plus d’une heure.'
    : `Relevé ouvert, la prévision du lieu affiché est relue ${every(hours)}, tant que l’écran est visible et le réseau disponible.`;
}

/** Ce que fait l'actualisation application fermee, selon ce que la plateforme permet. */
export function closedAppSentence(hours: RefreshHours, platform: RefreshPlatform): string {
  if (platform === 'browser-open-only') {
    return 'Application fermée : rien, ce navigateur ne le permet pas. Chrome et Edge le permettent, une fois Relevé installé et la veille activée plus bas.';
  }
  if (platform === 'android') {
    return hours === 0
      ? 'Application fermée : rien n’est relu. Les widgets et les alertes ne se mettent à jour qu’à l’ouverture de l’application ou quand vous le demandez.'
      : `Application fermée : Android recalcule les widgets et relit la prévision de vos favoris et des lieux qui ont des alertes (cinq lieux au plus) ${every(hours)}. Android choisit le moment : jamais sans réseau, et retardé par l’économie d’énergie.`;
  }
  return hours === 0
    ? 'Application fermée : la prévision n’est pas relue à l’avance. La veille ne la lit que pour évaluer vos alertes.'
    : 'Application fermée : le navigateur réveille Relevé quand il le décide, souvent toutes les 12 heures ou plus, jamais sans réseau. La prévision de vos favoris et des lieux qui ont des alertes (cinq lieux au plus) est alors relue.';
}

function placesRead(count: number): string {
  return `${count} ${count === 1 ? 'lieu relu' : 'lieux relus'}`;
}

function outcomeOf(record: RefreshRecord): string {
  if (record.ok === record.tried) {
    return placesRead(record.ok);
  }
  const reason = record.limited
    ? 'le service gratuit a demandé d’attendre (quota atteint)'
    : record.ok === 0
      ? 'le service n’a pas répondu'
      : 'les autres n’ont pas répondu';
  return record.ok === 0
    ? `aucun lieu relu : ${reason}`
    : `${placesRead(record.ok)} sur ${record.tried} : ${reason}`;
}

/** La derniere actualisation menee application fermee, ou le fait qu'aucune n'a eu lieu. */
export function lastRefreshSentence(last: RefreshRecord | null): string {
  if (last === null) {
    return 'Aucune actualisation en arrière-plan pour l’instant.';
  }
  const who = last.source === 'android' ? 'widgets Android' : 'navigateur';
  return `Dernière actualisation en arrière-plan : ${formatDayHour(localIsoFromUtc(last.atMs))} (${who}), ${outcomeOf(last)}.`;
}
