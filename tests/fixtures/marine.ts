/*
 * Les captures de la mer (Marseille et Dunkerque, 13 decembre 2026, tests/fixtures/live/marine-*.json),
 * que chaque appelant lit a sa facon : lecture du disque pour apiStub.ts (le chargeur de Playwright
 * refuse un import JSON sans attribut de type). Ce module ne lit rien : il ne fait que decaler l'axe
 * du temps sur le jour fige de l'horloge des essais de bout en bout (28 septembre 2026), pour que la
 * fenetre de 48 h tombe sur des valeurs. Seules les heures changent : les vagues, l'eau et le niveau
 * de la mer sont ceux du service.
 */
export interface MarineCapture {
  readonly hourly: { readonly time: readonly string[] } & Readonly<Record<string, unknown>>;
}

/** La capture dont la premiere heure est minuit du jour `firstDay` ('AAAA-MM-JJ'), puis heure par heure. */
export function shiftedMarine<T extends MarineCapture>(capture: T, firstDay: string): T {
  const start = Date.parse(`${firstDay}T00:00:00Z`);
  const time = capture.hourly.time.map((_, index) =>
    new Date(start + index * 3_600_000).toISOString().slice(0, 16),
  );
  return { ...capture, hourly: { ...capture.hourly, time } };
}
