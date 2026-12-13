/*
 * Le fichier du relais des observations (capture du 13 decembre 2026, tests/fixtures/live/relay-france.json),
 * que chaque appelant lit a sa facon : import JSON pour Vitest, lecture du disque pour apiStub.ts (le
 * chargeur de Playwright refuse un import JSON sans attribut de type). Ce module ne lit rien : il ne fait
 * que decaler les heures.
 */
export interface RelayFile {
  readonly version: number;
  readonly generatedAt: number;
  readonly source: string;
  readonly stations: readonly { readonly obsTime: number }[];
}

/**
 * Le fichier decale pour que son bulletin le plus recent ait `ageMinutes` a l'instant `now` : les tests
 * dont l'horloge est figee ailleurs (28 septembre 2026) lisent ainsi des ages plausibles. Seules les
 * heures changent. Le texte brut des bulletins garde son jour et son heure d'origine : aucun test ne le
 * compare a l'heure affichee.
 */
export function shiftedRelay<T extends RelayFile>(relay: T, now: Date, ageMinutes = 20): T {
  const newest = Math.max(...relay.stations.map((station) => station.obsTime));
  const shift = Math.floor(now.getTime() / 1000) - ageMinutes * 60 - newest;
  return {
    ...relay,
    generatedAt: relay.generatedAt + shift,
    stations: relay.stations.map((station) => ({ ...station, obsTime: station.obsTime + shift })),
  };
}
