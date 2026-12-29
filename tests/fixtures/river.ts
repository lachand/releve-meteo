/*
 * Les captures de Hub'Eau (Lyon, 29 decembre 2026, tests/fixtures/live/hubeau-*.json), que chaque
 * appelant lit a sa facon : lecture du disque pour apiStub.ts (le chargeur de Playwright refuse un
 * import JSON sans attribut de type), `?raw` pour Vitest. Ce module ne lit rien : il decale les dates
 * des mesures pour que la plus recente tombe `ageMinutes` avant l'horloge de l'essai (28 septembre 2026
 * pour les essais de bout en bout). Seules les dates changent : les stations, les valeurs, les etats et
 * les methodes sont ceux du service.
 */

interface ObservationsCapture {
  readonly data: readonly ({ readonly date_obs?: unknown } & Readonly<Record<string, unknown>>)[];
}

const MINUTE_MS = 60_000;

function isCapture(raw: unknown): raw is ObservationsCapture {
  return typeof raw === 'object' && raw !== null && Array.isArray((raw as { data?: unknown }).data);
}

function dateOf(entry: { readonly date_obs?: unknown }): number | null {
  if (typeof entry.date_obs !== 'string') {
    return null;
  }
  const time = Date.parse(entry.date_obs);
  return Number.isNaN(time) ? null : time;
}

/**
 * Une lecture d'observations (une ou plusieurs stations) dont les dates sont decalees d'un meme ecart :
 * la plus recente tombe `ageMinutes` avant `nowMs`, les ecarts entre mesures sont ceux du service.
 */
export function shiftedObservations<T>(capture: T, nowMs: number, ageMinutes: number): T {
  if (!isCapture(capture)) {
    return capture;
  }
  const times = capture.data.flatMap((entry) => {
    const time = dateOf(entry);
    return time === null ? [] : [time];
  });
  if (times.length === 0) {
    return capture;
  }
  const shift = nowMs - ageMinutes * MINUTE_MS - Math.max(...times);
  const data = capture.data.map((entry) => {
    const time = dateOf(entry);
    return time === null
      ? entry
      : { ...entry, date_obs: `${new Date(time + shift).toISOString().slice(0, 19)}Z` };
  });
  return { ...capture, data };
}

/** Une lecture sans aucune mesure : une station en service qui n'a rien transmis. */
export function emptyObservations(): { readonly count: 0; readonly data: readonly [] } {
  return { count: 0, data: [] };
}

/**
 * Une capture (stations ou mesures) sans les lignes des stations de `without` : une station absente de
 * la zone, ou qui se tait.
 */
export function withoutStations<T>(capture: T, without: readonly string[]): T {
  if (!isCapture(capture)) {
    return capture;
  }
  const data = capture.data.filter((entry) => !without.includes(String(entry.code_station)));
  return { ...capture, count: data.length, data };
}
