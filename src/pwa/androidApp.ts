/*
 * Relevé dans son application Android : la page tourne dans une WebView qui
 * expose `ReleveAndroid`. Hors de l'application (navigateur, PWA installee),
 * l'objet n'existe pas et rien ne change.
 */

export interface AndroidAppBridge {
  /** Demande un calcul immediat du contenu des widgets. */
  readonly refreshWidgets?: () => void;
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
}

export type AndroidNotificationsState = 'on' | 'off' | 'denied';

/** L'etat des notifications natives, ou null hors de l'application (ou dans une version qui ne les a pas). */
export function androidNotificationsState(): AndroidNotificationsState | null {
  const state = androidApp()?.notificationsState?.();
  return state === 'on' || state === 'off' || state === 'denied' ? state : null;
}

export function androidApp(): AndroidAppBridge | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const bridge = (window as unknown as { ReleveAndroid?: AndroidAppBridge }).ReleveAndroid;
  return bridge ?? null;
}
