import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../../tests/msw';
import relayRaw from '../../../tests/fixtures/live/relay-france.json?raw';
import { OBSERVATIONS_URL, fetchObservations, mapObservations } from './observations';

const RELAY = JSON.parse(relayRaw) as Record<string, unknown>;
const KMH_PER_KNOT = 1.852;

function station(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'LFXX',
    name: 'Essai',
    lat: 47.1,
    lon: 2.2,
    elev: 120,
    obsTime: 1797161400,
    temp: 11,
    dewp: 8,
    wdir: 250,
    wspd: 12,
    wgst: null,
    altim: 1015,
    visibM: 10000,
    wx: null,
    cover: 'FEW',
    raw: 'METAR LFXX 131130Z 25012KT 9999 FEW040 11/08 Q1015',
    ...overrides,
  };
}

function relayOf(...stations: unknown[]): unknown {
  return { version: 1, generatedAt: 1797162000, source: 'essai', stations };
}

function readOne(overrides: Record<string, unknown> = {}) {
  const result = mapObservations(relayOf(station(overrides)));
  if (!result.ok) {
    throw new Error(`lecture refusee : ${JSON.stringify(result.failure)}`);
  }
  const first = result.value[0];
  if (first === undefined) {
    throw new Error('aucun aerodrome lu');
  }
  return first;
}

describe('mapObservations, fichier reel du 13 decembre 2026', () => {
  it('lit les 63 aerodromes du relais', () => {
    const result = mapObservations(RELAY);
    expect(result.ok && result.value).toHaveLength(63);
  });

  it('convertit un bulletin aux unites du domaine, sans rien arrondir ni inventer', () => {
    const result = mapObservations(RELAY);
    if (!result.ok) throw new Error('lecture refusee');
    const tours = result.value.find((report) => report.id === 'LFOT');
    expect(tours).toEqual({
      id: 'LFOT',
      name: 'Tours/Val de Loire',
      latitude: 47.444,
      longitude: 0.728,
      elevation: 107,
      observedAtMs: 1797161400 * 1000,
      temperature: 12,
      dewPoint: 11,
      windDirection: 270,
      windVariable: false,
      windSpeed: 10 * KMH_PER_KNOT,
      windGust: null,
      pressure: 1022,
      visibility: 10000,
      weather: null,
      sky: 'OVC',
      bulletin: 'METAR LFOT 131130Z AUTO 27010KT 9999 OVC012 12/11 Q1022 TEMPO BKN015',
    });
  });

  it('garde les rafales et le vent variable', () => {
    const result = mapObservations(RELAY);
    if (!result.ok) throw new Error('lecture refusee');
    const gusty = result.value.find((report) => report.id === 'LFMT');
    expect([gusty?.windSpeed, gusty?.windGust]).toEqual([18 * KMH_PER_KNOT, 29 * KMH_PER_KNOT]);
    const variable = result.value.find((report) => report.id === 'LFTH');
    expect([variable?.windDirection, variable?.windVariable]).toEqual([null, true]);
    expect(variable?.windSpeed).toBe(KMH_PER_KNOT);
  });
});

describe('mapObservations, robustesse', () => {
  it('garde une valeur absente a null, jamais a 0, et un vent calme a 0', () => {
    expect(readOne({ temp: null, dewp: undefined, altim: null, visibM: null })).toMatchObject({
      temperature: null,
      dewPoint: null,
      pressure: null,
      visibility: null,
    });
    expect(readOne({ wdir: 0, wspd: 0 })).toMatchObject({ windDirection: 0, windSpeed: 0 });
    expect(readOne({ wdir: null, wspd: null })).toMatchObject({
      windDirection: null,
      windSpeed: null,
      windGust: null,
    });
  });

  it('rejette champ par champ ce qui n est pas plausible', () => {
    expect(
      readOne({ temp: 99, dewp: -120, wdir: 400, wspd: -3, wgst: 40, altim: 700, visibM: 20000 }),
    ).toMatchObject({
      temperature: null,
      dewPoint: null,
      windDirection: null,
      windSpeed: null,
      windGust: null,
      pressure: null,
      visibility: null,
    });
    expect(readOne({ temp: '12' }).temperature).toBeNull();
    expect(readOne({ wspd: 20, wgst: 12 }).windGust).toBeNull();
    expect(readOne({ wspd: 20, wgst: 31 }).windGust).toBe(31 * KMH_PER_KNOT);
  });

  it('ne lit que ce que le domaine connait : ciel, temps present, bulletin', () => {
    expect(readOne({ cover: 'XYZ' }).sky).toBeNull();
    expect(readOne({ cover: 'CAVOK' }).sky).toBe('CAVOK');
    expect(readOne({ wx: '-RA BR' }).weather).toBe('-RA BR');
    expect(readOne({ wx: '<b>' }).weather).toBeNull();
    expect(readOne({ raw: 'x'.repeat(401) }).bulletin).toBeNull();
    expect(readOne({ raw: 'café' }).bulletin).toBeNull();
    expect(readOne({ raw: 12 }).bulletin).toBeNull();
  });

  it('ecarte un aerodrome illisible sans completer, et garde les autres', () => {
    const result = mapObservations(
      relayOf(
        station(),
        station({ id: 'lfxx' }),
        station({ id: 12 }),
        station({ lat: 'x' }),
        station({ lon: null }),
        station({ obsTime: 'hier' }),
        station({ obsTime: 1.5 }),
        station({ elev: 'haut' }),
        station({ id: 'LFYY', elev: null }),
        'pas un objet',
        null,
      ),
    );
    expect(result.ok && result.value.map((report) => report.id)).toEqual(['LFXX', 'LFYY']);
    expect(result.ok && result.value[1]?.elevation).toBeNull();
  });

  it('prend l identifiant pour nom quand le nom manque', () => {
    expect(readOne({ name: '' }).name).toBe('LFXX');
    expect(readOne({ name: undefined }).name).toBe('LFXX');
  });

  it('refuse un fichier d une autre forme ou sans aucun aerodrome lisible', () => {
    const failing = [
      null,
      [],
      { version: 2, stations: [station()] },
      { version: 1 },
      { version: 1, stations: 'LFLL' },
      relayOf(),
      relayOf(station({ id: 'x' })),
    ];
    for (const input of failing) {
      const result = mapObservations(input);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.failure.kind).toBe('malformed');
    }
  });
});

describe('fetchObservations', () => {
  it('lit le fichier du relais', async () => {
    server.use(http.get(OBSERVATIONS_URL, () => HttpResponse.json(RELAY)));
    const result = await fetchObservations();
    expect(result.ok && result.value).toHaveLength(63);
  });

  it('interroge un seul fichier sans parametre : aucune position ne quitte l appareil', () => {
    const url = new URL(OBSERVATIONS_URL);
    expect(url.hostname).toBe('raw.githubusercontent.com');
    expect(url.search).toBe('');
    expect(url.pathname.endsWith('/observations/latest.json')).toBe(true);
  });

  it('rend l echec quand le fichier n existe pas encore (avant la premiere publication)', async () => {
    server.use(http.get(OBSERVATIONS_URL, () => new HttpResponse(null, { status: 404 })));
    const result = await fetchObservations();
    expect(result).toEqual({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 404' } });
  });

  it('rend l echec quand le contenu n est pas celui du relais', async () => {
    server.use(http.get(OBSERVATIONS_URL, () => HttpResponse.json({ version: 3, stations: [] })));
    const result = await fetchObservations();
    expect(!result.ok && result.failure.kind).toBe('malformed');
  });

  it('rend le quota depasse comme tel', async () => {
    server.use(http.get(OBSERVATIONS_URL, () => new HttpResponse(null, { status: 429 })));
    const result = await fetchObservations();
    expect(!result.ok && result.failure.kind).toBe('rate_limited');
  });
});
