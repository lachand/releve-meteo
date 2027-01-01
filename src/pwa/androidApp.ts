/*
 * Relevé dans son application Android : la page tourne dans une WebView qui
 * expose `ReleveAndroid`. Hors de l'application (navigateur, PWA installee),
 * l'objet n'existe pas et rien ne change.
 */

import { parseInstalledChannel, parseInstalledVersion } from '../domain/apkUpdate';
import type { AppChannel, ApkVersion } from '../domain/apkUpdate';

export interface AndroidAppBridge {
  /** Demande un calcul immediat du contenu des widgets. */
  readonly refreshWidgets?: () => void;
  /**
   * Le rythme de l'actualisation automatique, en heures : 1, 2, ou 0 (jamais). L'application planifie
   * le calcul periodique des widgets (et des alertes) sur ce rythme, ou le coupe.
   */
  readonly setRefreshHours?: (hours: number) => void;
  /** « on », « off » ou « denied » (voulu, mais refuse par Android). */
  readonly notificationsState?: () => string;
  /** Active ou coupe les notifications d'alerte (demande l'autorisation a Android si besoin). */
  readonly setNotifications?: (on: boolean) => void;
  /**
   * Remet un fichier a l'utilisateur par la feuille de partage d'Android : une WebView ne telecharge
   * ni ne partage de fichier. Le contenu passe en base 64 (le pont ne porte que du texte). Vrai quand
   * la feuille s'ouvre, faux quand l'application n'a pas pu preparer le fichier.
   */
  readonly shareFile?: (name: string, mimeType: string, base64: string, title: string) => boolean;
  /**
   * La couleur du fond de la page, « #rrggbb » : Android 15 et plus laisse les barres du systeme transparentes,
   * et ce qu'on voit derriere est cette couleur, que seule la page connait (son theme).
   */
  readonly setBarsColor?: (color: string) => void;
  /**
   * Le style visuel (`carnet`, `console`, `gazette`, `ciel`, `lisible`) et le theme tel qu'il est regle
   * (`auto`, `light`, `dark`), pour que les widgets en prennent les couleurs, les formes et les polices : ils
   * sont dessines en Kotlin, hors de la page, qui seule sait ce que l'utilisateur a choisi. Le theme est dit
   * tel quel, pas resolu : « auto » suit le telephone, et le telephone change de mode page fermee.
   */
  readonly setLook?: (direction: string, theme: string) => void;
  /**
   * La version de l'application installee, en JSON :
   * `{"versionCode":12,"versionName":"0.1.12","channel":"direct"}`. Elle ne sert qu'a la comparer, sur
   * l'appareil, a la derniere APK publiee (domain/apkUpdate.ts), et seulement quand le canal est
   * « direct » (l'APK de GitHub) : la version de Google Play se met a jour par Google Play.
   */
  readonly appVersion?: () => string;
}

export type AndroidNotificationsState = 'on' | 'off' | 'denied';

/** L'etat des notifications natives, ou null hors de l'application (ou dans une version qui ne les a pas). */
export function androidNotificationsState(): AndroidNotificationsState | null {
  const state = androidApp()?.notificationsState?.();
  return state === 'on' || state === 'off' || state === 'denied' ? state : null;
}

/**
 * La version de l'application installee, ou null hors de l'application (navigateur, PWA installee),
 * dans une version qui ne la dit pas, ou quand le pont repond autre chose qu'une version lisible.
 */
export function androidInstalledVersion(): ApkVersion | null {
  try {
    return parseInstalledVersion(androidApp()?.appVersion?.());
  } catch {
    return null;
  }
}

/**
 * Le canal par lequel l'application a ete installee (« direct » : l'APK de GitHub, « play » : Google
 * Play), ou null hors de l'application, dans une version qui ne le dit pas, ou quand il est inconnu.
 */
export function androidInstallChannel(): AppChannel | null {
  try {
    return parseInstalledChannel(androidApp()?.appVersion?.());
  } catch {
    return null;
  }
}

export function androidApp(): AndroidAppBridge | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const bridge = (window as unknown as { ReleveAndroid?: AndroidAppBridge }).ReleveAndroid;
  return bridge ?? null;
}
