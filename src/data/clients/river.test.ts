import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import probeLyonRaw from '../../../tests/fixtures/live/hubeau-probe-lyon.json?raw';
import rhonePerracheRaw from '../../../tests/fixtures/live/hubeau-series-rhone-perrache.json?raw';
import saoneLyonRaw from '../../../tests/fixtures/live/hubeau-series-saone-lyon.json?raw';
import yzeronRaw from '../../../tests/fixtures/live/hubeau-series-yzeron.json?raw';
import stationsLyonRaw from '../../../tests/fixtures/live/hubeau-stations-lyon.json?raw';
import { server } from '../../../tests/msw';
import {
  buildProbeUrl,
  buildSeriesUrl,
  buildStationsUrl,
  fetchRiver,
  mapProbe,
  mapSeries,
  mapStations,
} from './river';

/*
 * Hub'Eau (Eaufrance) : les stations de mesure des cours d'eau et leurs mesures en temps reel. Les
 * captures de tests/fixtures/live/hubeau-*.json sont les vraies reponses du service, lues le
 * 29 decembre 2026 a 06:15 UTC aux adresses que construit ce module (voir tests/fixtures/README.md).
 */

const stationsLyon = JSON.parse(stationsLyonRaw) as unknown;
const probeLyon = JSON.parse(probeLyonRaw) as unknown;
const saoneLyon = JSON.parse(saoneLyonRaw) as unknown;
const yzeron = JSON.parse(yzeronRaw) as unknown;
const rhonePerrache = JSON.parse(rhonePerracheRaw) as unknown;

/** Lyon 6e. */
const LYON = { latitude: 45.7578, longitude: 4.832 };
/** L'instant de la capture : 15 minutes apres la derniere mesure de la Saone (06:00 UTC). */
const CAPTURED_AT = Date.UTC(2026, 11, 29, 6, 15, 12);
const HOUR = 3_600_000;

const STATIONS_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations';
const OBSERVATIONS_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr';

const SAONE = 'U472002001';
const RHONE_PERRACHE = 'V300002002';
const RHONE_MORAND = 'V300002001';
const YZERON_FRANCHEVILLE = 'V301502002';

/** Les six stations les plus proches de Lyon 6e, dans l'ordre (distances calculees a part, en Python). */
const SIX_NEAREST = [
  SAONE,
  RHONE_PERRACHE,
  RHONE_MORAND,
  YZERON_FRANCHEVILLE,
  'V300002003',
  'V301502301',
];

function entry(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    code_site: 'U4720020',
    code_station: SAONE,
    libelle_station: 'La Saône à Lyon [Pont La Feuillée]',
    longitude_station: 4.8337,
    latitude_station: 45.7656,
    libelle_commune: 'LYON',
    libelle_cours_eau: 'La Saône',
    en_service: true,
    ...overrides,
  };
}

function observation(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    code_station: SAONE,
    grandeur_hydro: 'H',
    date_obs: '2026-12-29T06:00:00Z',
    resultat_obs: 2237,
    code_statut: 4,
    code_methode_obs: 0,
    ...overrides,
  };
}

/** Les parametres de l'adresse, tels qu'ils sont ecrits (sans decodage). */
function rawParameters(url: string): Record<string, string> {
  const query = url.split('?')[1] ?? '';
  return Object.fromEntries(
    query.split('&').map((pair) => {
      const at = pair.indexOf('=');
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
}

describe('les adresses', () => {
  it('cherche les stations en service dans la boite du centre arrondi, sans dire ou l on est dans la maille', () => {
    const url = buildStationsUrl(LYON);
    expect(url.split('?')[0]).toBe(STATIONS_URL);
    expect(rawParameters(url)).toEqual({
      bbox: '4.4388,45.5481,5.1612,46.0519',
      en_service: '1',
      size: '500',
      fields:
        'code_station,code_site,libelle_station,libelle_cours_eau,libelle_commune,latitude_station,longitude_station,en_service',
    });
  });

  it('ne laisse echapper ni la latitude ni la longitude exactes du lieu', () => {
    for (const url of [buildStationsUrl(LYON), buildProbeUrl(SIX_NEAREST, CAPTURED_AT)]) {
      expect(url).not.toContain('45.7578');
      expect(url).not.toContain('4.832');
    }
    // Deux lieux voisins, de la meme maille de dix kilometres, envoient la meme requete.
    expect(buildStationsUrl({ latitude: 45.7501, longitude: 4.8499 })).toBe(
      buildStationsUrl({ latitude: 45.8499, longitude: 4.7501 }),
    );
  });

  it('interroge les six plus proches sur les trois dernieres heures, la plus recente d abord', () => {
    const url = buildProbeUrl(SIX_NEAREST, CAPTURED_AT);
    expect(url.split('?')[0]).toBe(OBSERVATIONS_URL);
    expect(rawParameters(url)).toEqual({
      code_entite: SIX_NEAREST.join(','),
      date_debut_obs: '2026-12-29T03:15:00Z',
      sort: 'desc',
      size: '1000',
      fields: 'code_station,grandeur_hydro,date_obs,resultat_obs,code_methode_obs',
    });
  });

  it('lit une station sur quarante-huit heures, la plus recente d abord pour qu une page courte perde les plus anciennes', () => {
    const url = buildSeriesUrl(SAONE, CAPTURED_AT);
    expect(url.split('?')[0]).toBe(OBSERVATIONS_URL);
    expect(rawParameters(url)).toEqual({
      code_entite: SAONE,
      date_debut_obs: '2026-12-27T06:15:00Z',
      sort: 'desc',
      size: '2000',
      fields: 'grandeur_hydro,date_obs,resultat_obs,code_statut,code_methode_obs',
    });
  });

  it('ecrit l instant en UTC a la minute pres, sans millisecondes (une adresse par minute, pas par milliseconde)', () => {
    const a = buildSeriesUrl(SAONE, Date.UTC(2026, 11, 29, 6, 15, 0, 1));
    const b = buildSeriesUrl(SAONE, Date.UTC(2026, 11, 29, 6, 15, 59, 999));
    expect(a).toBe(b);
    expect(rawParameters(a).date_debut_obs).toBe('2026-12-27T06:15:00Z');
  });

  it('n ecrit que des chiffres, des lettres, des virgules, des points, des deux-points et des tirets', () => {
    const urls = [
      buildStationsUrl({ latitude: -21.1, longitude: -55.5 }),
      buildProbeUrl(SIX_NEAREST, CAPTURED_AT),
      buildSeriesUrl(SAONE, CAPTURED_AT),
    ];
    for (const url of urls) {
      for (const value of Object.values(rawParameters(url))) {
        expect(value).toMatch(/^[A-Za-z0-9,.:_-]+$/);
      }
    }
  });
});

describe('mapStations', () => {
  it('lit la vraie reponse de Lyon : 27 stations en service, avec leur nom, leur cours d eau et leur commune', () => {
    const result = mapStations(stationsLyon);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toHaveLength(27);
    expect(result.value.every((item) => /^[A-Za-z0-9]{10}$/.test(item.code))).toBe(true);
    expect(result.value.find((item) => item.code === SAONE)).toEqual({
      code: SAONE,
      siteCode: 'U4720020',
      name: 'La Saône à Lyon [Pont La Feuillée]',
      river: 'La Saône',
      commune: 'LYON',
      latitude: 45.766053282,
      longitude: 4.830534574,
    });
  });

  it('garde les stations dans l ordre du service, avec la position qu il donne, sans rien arrondir', () => {
    const raw = stationsLyon as {
      readonly data: readonly {
        readonly code_station: string;
        readonly latitude_station: number;
        readonly longitude_station: number;
      }[];
    };
    const found = mapStations(stationsLyon);
    expect(
      found.ok && found.value.map((item) => [item.code, item.latitude, item.longitude]),
    ).toEqual(
      raw.data.map((item) => [item.code_station, item.latitude_station, item.longitude_station]),
    );
  });

  it('prend le code du site pour les huit premiers caracteres de la station quand le service l omet', () => {
    const result = mapStations({ data: [entry({ code_site: undefined })] });
    expect(result).toMatchObject({ ok: true, value: [{ code: SAONE, siteCode: 'U4720020' }] });
  });

  it('garde une station sans cours d eau ni commune, avec null a la place', () => {
    const result = mapStations({
      data: [entry({ libelle_cours_eau: null, libelle_commune: '  ' })],
    });
    expect(result).toMatchObject({ ok: true, value: [{ river: null, commune: null }] });
  });

  it('nomme une station sans nom par son code, plutot que de la perdre', () => {
    const result = mapStations({ data: [entry({ libelle_station: null })] });
    expect(result).toMatchObject({ ok: true, value: [{ name: SAONE }] });
  });

  it('ignore une station hors service, sans coordonnees ou dont le code pourrait s ajouter a une adresse', () => {
    const result = mapStations({
      data: [
        entry({ code_station: 'V300002001' }),
        entry({ en_service: false, code_station: 'V300002002' }),
        entry({ latitude_station: null, code_station: 'V300002003' }),
        entry({ longitude_station: '4.8', code_station: 'V300002004' }),
        entry({ latitude_station: 91, code_station: 'V300002005' }),
        entry({ longitude_station: -181, code_station: 'V300002006' }),
        entry({ code_station: 'V300002007&size=1' }),
        entry({ code_station: 'A,B' }),
        entry({ code_station: 'V3000' }),
        entry({ code_station: '' }),
        entry({ code_station: 42 }),
        null,
        'texte',
        [],
      ],
    });
    expect(result).toMatchObject({ ok: true, value: [{ code: 'V300002001' }] });
    expect(result.ok && result.value).toHaveLength(1);
  });

  it('rend une liste vide pour une page vide : aucune station dans la boite', () => {
    expect(mapStations({ count: 0, data: [] })).toEqual({ ok: true, value: [] });
  });

  it('refuse une reponse qui n est pas une liste de stations', () => {
    for (const raw of [null, 'texte', 42, [], {}, { data: 'x' }, { data: { 0: entry() } }]) {
      expect(mapStations(raw)).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    }
  });
});

describe('mapProbe', () => {
  it('lit la vraie lecture rapide : les mesures de quatre stations sur les trois dernieres heures', () => {
    const result = mapProbe(probeLyon);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toHaveLength(103);
    const codes = new Set(result.value.map((row) => row.code));
    expect([...codes].sort()).toEqual([SAONE, RHONE_MORAND, RHONE_PERRACHE, YZERON_FRANCHEVILLE]);
    expect(result.value[0]).toEqual({
      code: SAONE,
      quantity: 'height',
      timeMs: Date.UTC(2026, 11, 29, 6, 0, 0),
      // 2 237 millimetres : 2,237 m.
      value: 2.237,
      method: 'measured',
    });
  });

  it('garde la methode de chaque mesure : le debit de l Yzeron est calcule par le producteur, pas mesure', () => {
    const result = mapProbe(probeLyon);
    const rows = result.ok ? result.value : [];
    const methods = (code: string, quantity: string) =>
      new Set(
        rows
          .filter((row) => row.code === code && row.quantity === quantity)
          .map((row) => row.method),
      );
    expect(methods(YZERON_FRANCHEVILLE, 'discharge')).toEqual(new Set(['computed']));
    expect(methods(YZERON_FRANCHEVILLE, 'height')).toEqual(new Set(['measured']));
    expect(methods(SAONE, 'height')).toEqual(new Set(['measured']));
    expect(methods(RHONE_PERRACHE, 'discharge')).toEqual(new Set(['measured']));
  });

  it('lit la methode d obtention par son code, et dit « inconnue » d un code absent ou nouveau', () => {
    const rows = mapProbe({
      data: [
        observation({ code_methode_obs: 0 }),
        observation({ code_methode_obs: 4 }),
        observation({ code_methode_obs: 8 }),
        observation({ code_methode_obs: 12 }),
        observation({ code_methode_obs: 99 }),
        observation({ code_methode_obs: undefined }),
        observation({ code_methode_obs: 'huit' }),
      ],
    });
    expect(rows.ok && rows.value.map((row) => row.method)).toEqual([
      'measured',
      'reconstituted',
      'computed',
      'interpolated',
      'unknown',
      'unknown',
      'unknown',
    ]);
  });

  it('convertit les millimetres en metres et les litres par seconde en metres cubes par seconde', () => {
    const rows = mapProbe({
      data: [
        observation({ grandeur_hydro: 'H', resultat_obs: 303 }),
        observation({ code_station: YZERON_FRANCHEVILLE, grandeur_hydro: 'Q', resultat_obs: 399 }),
        observation({ code_station: RHONE_PERRACHE, grandeur_hydro: 'Q', resultat_obs: 448000 }),
      ],
    });
    expect(rows.ok && rows.value.map((row) => [row.quantity, row.value])).toEqual([
      ['height', 0.303],
      ['discharge', 0.399],
      ['discharge', 448],
    ]);
  });

  it('ignore une mesure sans station : on ne sait pas a qui elle est', () => {
    const rows = mapProbe({ data: [observation({ code_station: undefined }), observation()] });
    expect(rows.ok && rows.value).toHaveLength(1);
  });

  it('refuse une reponse qui n est pas une liste de mesures', () => {
    expect(mapProbe({})).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(mapProbe(null)).toMatchObject({ ok: false });
  });
});

describe('mapSeries', () => {
  it('lit la vraie serie de la Saone a Lyon : 281 hauteurs en metres, une toutes les dix minutes', () => {
    const result = mapSeries(saoneLyon);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toHaveLength(281);
    expect(new Set(result.value.map((row) => row.quantity))).toEqual(new Set(['height']));
    const values = result.value.flatMap((row) => (row.value === null ? [] : [row.value]));
    expect(values).toHaveLength(281);
    expect(Math.min(...values)).toBe(2.13);
    expect(Math.max(...values)).toBe(2.33);
    expect(result.value[0]).toEqual({
      quantity: 'height',
      timeMs: Date.UTC(2026, 11, 29, 6, 0, 0),
      value: 2.237,
      status: 'raw',
      method: 'measured',
    });
  });

  it('reconnait l etat de chaque mesure : brute pour les plus recentes, corrigee pour les plus anciennes', () => {
    const result = mapSeries(saoneLyon);
    if (!result.ok) {
      throw new Error('reponse illisible');
    }
    const counts = new Map<string, number>();
    for (const row of result.value) {
      counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({ raw: 138, corrected: 143 });
    expect(result.value.at(-1)).toMatchObject({ status: 'corrected' });
  });

  it('lit un debit calcule a partir de la hauteur : methode « calculee » (code 8), que le service ne documente pas', () => {
    const result = mapSeries(yzeron);
    if (!result.ok) {
      throw new Error('reponse illisible');
    }
    expect(result.value).toHaveLength(562);
    const discharge = result.value.filter((row) => row.quantity === 'discharge');
    const height = result.value.filter((row) => row.quantity === 'height');
    expect(discharge).toHaveLength(281);
    expect(height).toHaveLength(281);
    expect(new Set(discharge.map((row) => row.method))).toEqual(new Set(['computed']));
    expect(new Set(height.map((row) => row.method))).toEqual(new Set(['measured']));
    // 329 litres par seconde : 0,329 m3/s ; 403 millimetres : 0,403 m.
    expect(discharge[0]?.value).toBe(0.329);
    expect(height[0]?.value).toBe(0.403);
  });

  it('lit un debit mesure d un grand fleuve : 448 000 litres par seconde font 448 m3/s', () => {
    const result = mapSeries(rhonePerrache);
    if (!result.ok) {
      throw new Error('reponse illisible');
    }
    expect(result.value).toHaveLength(46);
    expect(result.value[0]).toEqual({
      quantity: 'discharge',
      timeMs: Date.UTC(2026, 11, 29, 5, 0, 0),
      value: 448,
      status: 'raw',
      method: 'measured',
    });
  });

  it.each([
    [0, 'none'],
    [4, 'raw'],
    [8, 'corrected'],
    [12, 'prevalidated'],
    [16, 'validated'],
    [2, 'unknown'],
    [99, 'unknown'],
    [null, 'unknown'],
    ['4', 'unknown'],
    [undefined, 'unknown'],
  ])('traduit le code d etat %s en « %s »', (code, status) => {
    const result = mapSeries({ data: [observation({ code_statut: code })] });
    expect(result.ok && result.value[0]?.status).toBe(status);
  });

  it.each([
    [0, 'measured'],
    [4, 'reconstituted'],
    [8, 'computed'],
    [12, 'interpolated'],
    [2, 'unknown'],
    [99, 'unknown'],
    [null, 'unknown'],
    ['0', 'unknown'],
    [undefined, 'unknown'],
  ])('traduit le code de methode %s en « %s »', (code, method) => {
    const result = mapSeries({ data: [observation({ code_methode_obs: code })] });
    expect(result.ok && result.value[0]?.method).toBe(method);
  });

  it('garde une valeur absente a null : un trou n est pas un cours d eau a sec', () => {
    const result = mapSeries({
      data: [
        observation({ resultat_obs: null }),
        observation({ resultat_obs: undefined }),
        observation({ resultat_obs: '2237' }),
        observation({ resultat_obs: true }),
        observation({ resultat_obs: 0 }),
      ],
    });
    expect(result.ok && result.value.map((row) => row.value)).toEqual([null, null, null, null, 0]);
  });

  it('ignore une mesure d une grandeur inconnue, sans date ou dont la date est illisible', () => {
    const result = mapSeries({
      data: [
        observation({ grandeur_hydro: 'T' }),
        observation({ grandeur_hydro: undefined }),
        observation({ date_obs: undefined }),
        observation({ date_obs: 'hier' }),
        observation({ date_obs: 1767000000 }),
        null,
        'texte',
        observation(),
      ],
    });
    expect(result.ok && result.value).toHaveLength(1);
  });

  it('refuse une reponse qui n est pas une liste de mesures', () => {
    expect(mapSeries({ data: 'x' })).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(mapSeries(undefined)).toMatchObject({ ok: false });
  });
});

describe('fetchRiver', () => {
  interface Scenario {
    readonly stations?: unknown;
    readonly probe?: unknown;
    readonly series?: Readonly<Record<string, unknown>>;
  }

  /** Branche le service ; rend les adresses demandees, dans l'ordre. */
  function serve(scenario: Scenario = {}): string[] {
    const requested: string[] = [];
    server.use(
      http.get(STATIONS_URL, ({ request }) => {
        requested.push(request.url);
        return HttpResponse.json((scenario.stations ?? stationsLyon) as never);
      }),
      http.get(OBSERVATIONS_URL, ({ request }) => {
        requested.push(request.url);
        const codes = new URL(request.url).searchParams.get('code_entite') ?? '';
        if (codes.includes(',')) {
          return HttpResponse.json((scenario.probe ?? probeLyon) as never);
        }
        const series = scenario.series ?? {
          [SAONE]: saoneLyon,
          [RHONE_PERRACHE]: rhonePerrache,
          [RHONE_MORAND]: saoneLyon,
          [YZERON_FRANCHEVILLE]: yzeron,
        };
        return HttpResponse.json((series[codes] ?? { data: [] }) as never);
      }),
    );
    return requested;
  }

  function without(code: string): unknown {
    const raw = probeLyon as { readonly data: readonly { readonly code_station: string }[] };
    return { ...raw, data: raw.data.filter((row) => row.code_station !== code) };
  }

  it('lit la plus proche station qui a transmis : trois lectures, de la plus legere a la plus lourde', async () => {
    const requested = serve();
    const result = await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { nearest, station, series, neighbours } = result.value;
    expect(nearest?.code).toBe(SAONE);
    expect(station?.code).toBe(SAONE);
    expect(station?.distanceKm).toBeCloseTo(0.925, 3);
    expect(series.map((item) => item.quantity)).toEqual(['height']);
    expect(series[0]?.points).toHaveLength(281);
    expect(series[0]?.points[0]?.timeMs).toBe(Date.UTC(2026, 11, 27, 6, 20, 0));
    expect(series[0]?.points.at(-1)).toMatchObject({
      timeMs: Date.UTC(2026, 11, 29, 6, 0, 0),
      value: 2.237,
      status: 'raw',
      method: 'measured',
    });
    // Les trois voisines qui ont transmis, de la plus proche a la plus lointaine.
    expect(neighbours.map((item) => item.station.code)).toEqual([
      RHONE_PERRACHE,
      RHONE_MORAND,
      YZERON_FRANCHEVILLE,
    ]);
    expect(neighbours[0]?.readings).toEqual([
      {
        code: RHONE_PERRACHE,
        quantity: 'discharge',
        timeMs: Date.UTC(2026, 11, 29, 6, 0, 0),
        // 446 000 litres par seconde : 446 m3/s, mesure toutes les heures.
        value: 446,
        method: 'measured',
      },
    ]);
    // La hauteur de l'Yzeron est mesuree ; son debit est calcule a partir d'elle par le producteur.
    expect(neighbours[2]?.readings.map((item) => [item.quantity, item.value, item.method])).toEqual(
      [
        ['height', 0.303, 'measured'],
        ['discharge', 0.399, 'computed'],
      ],
    );

    expect(requested).toHaveLength(3);
    expect(requested[0]?.startsWith(STATIONS_URL)).toBe(true);
    expect(rawParameters(requested[1] ?? '').code_entite).toBe(SIX_NEAREST.join(','));
    expect(rawParameters(requested[2] ?? '').code_entite).toBe(SAONE);
    expect(requested.some((url) => url.includes('45.7578') || url.includes('4.832'))).toBe(false);
  });

  it('passe a la suivante quand la plus proche n a rien transmis, et garde la plus proche pour le dire', async () => {
    const requested = serve({ probe: without(SAONE) });
    const result = await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.nearest?.code).toBe(SAONE);
    // Perrache n'a qu'un debit, une mesure par heure : c'est la plus proche qui ait quelque chose.
    expect(result.value.station?.code).toBe(RHONE_PERRACHE);
    expect(result.value.series.map((item) => item.quantity)).toEqual(['discharge']);
    expect(result.value.series[0]?.points).toHaveLength(46);
    expect(result.value.neighbours.map((item) => item.station.code)).toEqual([
      RHONE_MORAND,
      YZERON_FRANCHEVILLE,
    ]);
    expect(rawParameters(requested[2] ?? '').code_entite).toBe(RHONE_PERRACHE);
  });

  it('dit que les stations proches se taisent, sans lire de courbe, quand aucune n a transmis depuis trois heures', async () => {
    const requested = serve();
    const result = await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT + 4 * HOUR);
    expect(result).toMatchObject({
      ok: true,
      value: { station: null, series: [], neighbours: [] },
    });
    expect(result.ok && result.value.nearest?.code).toBe(SAONE);
    expect(requested).toHaveLength(2);
  });

  it('dit qu il n y a aucune station quand la boite est vide, sans interroger les mesures', async () => {
    const requested = serve({ stations: { count: 0, data: [] } });
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toEqual({
      ok: true,
      value: { nearest: null, station: null, series: [], neighbours: [] },
    });
    expect(requested).toHaveLength(1);
  });

  it('dit qu il n y a aucune station quand toutes sont a plus de vingt kilometres', async () => {
    const requested = serve();
    const result = await fetchRiver(43.3, 5.4, CAPTURED_AT);
    expect(result).toMatchObject({ ok: true, value: { nearest: null, station: null } });
    expect(requested).toHaveLength(1);
  });

  it('propage l echec de la liste des stations, sans aller plus loin', async () => {
    const requested: string[] = [];
    server.use(
      http.get(STATIONS_URL, ({ request }) => {
        requested.push(request.url);
        return new HttpResponse(null, { status: 429 });
      }),
    );
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toMatchObject({
      ok: false,
      failure: { kind: 'rate_limited' },
    });
    expect(requested).toHaveLength(1);
  });

  it('propage l echec de la lecture rapide : sans elle, on ne sait pas quelle station est la bonne', async () => {
    const requested = serve();
    server.use(http.get(OBSERVATIONS_URL, () => new HttpResponse(null, { status: 429 })));
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toMatchObject({
      ok: false,
      failure: { kind: 'rate_limited' },
    });
    expect(requested).toHaveLength(1);
  });

  it('propage l echec de la serie : une station sans sa courbe n est pas un resultat', async () => {
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json(stationsLyon as never)),
      http.get(OBSERVATIONS_URL, ({ request }) =>
        new URL(request.url).searchParams.get('code_entite')?.includes(',') === true
          ? HttpResponse.json(probeLyon as never)
          : new HttpResponse(null, { status: 404 }),
      ),
    );
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed', detail: 'HTTP 404' },
    });
  });

  it('refuse une reponse de stations ou de mesures qui n a pas la forme attendue', async () => {
    serve({ stations: { data: 'x' } });
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed' },
    });
    serve({ probe: { count: 3 } });
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed' },
    });
    serve({ series: { [SAONE]: { count: 3 } } });
    expect(await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed' },
    });
  });

  it('rend l abandon demande par l appelant, et ne lance aucune lecture', async () => {
    const requested = serve();
    const controller = new AbortController();
    controller.abort();
    expect(
      await fetchRiver(LYON.latitude, LYON.longitude, CAPTURED_AT, controller.signal),
    ).toMatchObject({ ok: false, failure: { kind: 'aborted' } });
    expect(requested).toHaveLength(0);
  });
});
