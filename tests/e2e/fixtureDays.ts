/*
 * Les reponses enregistrees (tests/fixtures/live/) datent du 2026-09-28. Les essais de bout en bout
 * dont l'horloge n'est pas figee (la veille du service worker) les decalent d'autant de jours qu'il
 * en separe aujourd'hui. L'application parle en jours de Paris (« aujourd'hui », « hier ») : le
 * decalage se compte donc en jours du calendrier de Paris, pas en jours UTC. Compte en jours UTC, il
 * se trompait d'un jour entre 23 h et minuit UTC (minuit est deja passe a Paris, une heure plus tot
 * en ete), et le bulletin du jour devenait « de hier 15h » : l'essai echouait une heure par jour.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const FIXTURE_DAY = Date.parse('2026-09-28T00:00:00Z');

/** Jour du calendrier de Paris, 'AAAA-MM-JJ'. */
export function parisDate(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(ms);
}

/** Jours du calendrier de Paris entre le jour des reponses enregistrees et celui de `nowMs`. */
export function daysSinceFixture(nowMs: number = Date.now()): number {
  return Math.round((Date.parse(`${parisDate(nowMs)}T00:00:00Z`) - FIXTURE_DAY) / DAY_MS);
}
