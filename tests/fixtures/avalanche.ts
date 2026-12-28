/*
 * Bulletin d'avalanche des essais : la capture reelle de la reponse de l'API de Meteo-France pour le
 * Mont-Blanc (28 decembre 2026, tests/fixtures/live/avalanche-bra-api-mont-blanc.xml), dont seules les
 * dates sont decalees pour tomber sur le jour fige des essais (28 septembre 2026, 15 h 27 a Paris).
 *
 * Par defaut le bulletin est emis le 27 a 16 h et vaut jusqu'au 28 a 18 h : en vigueur, comme la capture
 * l'etait le 28 decembre. Avec `expired`, tout est recule de dix jours : il a pris fin le 18.
 */
export function shiftedAvalancheXml(
  raw: string,
  options: { readonly expired?: boolean } = {},
): string {
  return raw.replaceAll('2026-12-2', options.expired === true ? '2026-09-1' : '2026-09-2');
}

/** La reponse du service quand il n'y a pas de bulletin a servir (hors saison, massif inconnu). */
export const NO_BULLETIN_BODY = '{"detail":"no matching blob"}';
