import { describe, expect, it } from 'vitest';
import {
  RIVER,
  buildSeries,
  chartPoints,
  chooseStation,
  hourlySamples,
  latestReadings,
  nearbyStations,
  neighbourStations,
  observeRiver,
  snapToGrid,
  stationSearchBox,
  trendOf,
} from './river';
import type {
  RiverCandidate,
  RiverData,
  RiverLatest,
  RiverPoint,
  RiverProbeRow,
  RiverRow,
  RiverSeries,
  RiverStation,
} from './river';

/*
 * Les cours d'eau (K1) : la station hydrometrique la plus proche qui a transmis recemment, sa courbe
 * de 48 heures, l'age de sa derniere mesure et sa tendance calculee sur les mesures. Rien ici ne dit
 * qu'un niveau est dangereux : l'API ne donne aucun seuil, et inventer le notre serait faux. Les
 * valeurs sont en unites du SI (metres, metres cubes par seconde) ; le client convertit a la lecture.
 */

/** 2026-12-29T06:30:00Z. */
const NOW = new Date(Date.UTC(2026, 11, 29, 6, 30, 0));
const MINUTE = 60_000;

function ago(minutes: number): number {
  return NOW.getTime() - minutes * MINUTE;
}

/** Un kilometre, en degres de latitude : la distance le long d'un meridien est alors exacte. */
const KM_PER_DEGREE = (6371 * Math.PI) / 180;

/** Lyon 6e. */
const PLACE = { latitude: 45.7578, longitude: 4.832 };

function station(overrides: Partial<RiverStation> = {}): RiverStation {
  return {
    code: 'U472002001',
    siteCode: 'U4720020',
    name: 'La Saone a Lyon [Pont La Feuillee]',
    river: 'La Saone',
    commune: 'LYON',
    latitude: PLACE.latitude,
    longitude: PLACE.longitude,
    ...overrides,
  };
}

/** Une station a `km` kilometres au nord du lieu. */
function northOf(code: string, km: number): RiverStation {
  return station({
    code,
    siteCode: code.slice(0, 8),
    latitude: PLACE.latitude + km / KM_PER_DEGREE,
  });
}

function candidate(code: string, distanceKm: number): RiverCandidate {
  return { ...station({ code, siteCode: code.slice(0, 8) }), distanceKm };
}

function point(
  minutesAgo: number,
  value: number | null,
  overrides: Partial<RiverPoint> = {},
): RiverPoint {
  return { timeMs: ago(minutesAgo), value, status: 'raw', method: 'measured', ...overrides };
}

function row(
  quantity: RiverRow['quantity'],
  minutesAgo: number,
  value: number | null,
  overrides: Partial<RiverRow> = {},
): RiverRow {
  return {
    quantity,
    timeMs: ago(minutesAgo),
    value,
    status: 'raw',
    method: 'measured',
    ...overrides,
  };
}

function latest(
  code: string,
  quantity: RiverLatest['quantity'],
  minutesAgo: number,
  value = 2.2,
  method: RiverLatest['method'] = 'measured',
): RiverLatest {
  return { code, quantity, timeMs: ago(minutesAgo), value, method };
}

/** Une ligne de la lecture rapide des stations proches (celle qui dit qui a transmis recemment). */
function probe(
  code: string,
  quantity: RiverProbeRow['quantity'],
  minutesAgo: number,
  value: number | null,
  method: RiverProbeRow['method'] = 'measured',
): RiverProbeRow {
  return { code, quantity, timeMs: ago(minutesAgo), value, method };
}

/** Une serie de hauteurs, un point toutes les dix minutes, la derniere il y a `lastAgo` minutes. */
function heights(count: number, lastAgo: number, valueAt: (index: number) => number): RiverSeries {
  const points: RiverPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    points.push(point(lastAgo + (count - 1 - index) * 10, valueAt(index)));
  }
  return { quantity: 'height', points };
}

describe('snapToGrid', () => {
  it('arrondit la position au dixieme de degre', () => {
    expect(snapToGrid(PLACE)).toEqual({ latitude: 45.8, longitude: 4.8 });
    expect(snapToGrid({ latitude: 48.8566, longitude: 2.3522 })).toEqual({
      latitude: 48.9,
      longitude: 2.4,
    });
  });

  it('ne rend jamais un zero negatif (un lieu juste a l ouest du meridien)', () => {
    const snapped = snapToGrid({ latitude: 49.02, longitude: -0.03 });
    expect(Object.is(snapped.longitude, 0)).toBe(true);
    expect(snapped.latitude).toBe(49);
  });

  it('garde une longitude negative a l ouest', () => {
    expect(snapToGrid({ latitude: 47.2184, longitude: -1.5536 })).toEqual({
      latitude: 47.2,
      longitude: -1.6,
    });
  });
});

describe('stationSearchBox', () => {
  it('encadre le centre arrondi de 28 km (20 km de rayon et 8 km pour l arrondi), arrondi vers l exterieur', () => {
    // 28 / 111,1949 = 0,25181 degre de latitude ; 0,25181 / cos(45,8 degres) = 0,36119 de longitude :
    // de 4,44 a 5,16 degres de longitude et de 45,55 a 46,05 de latitude, bords repousses a la 4e decimale.
    expect(stationSearchBox(PLACE)).toEqual({
      west: 4.4388,
      south: 45.5481,
      east: 5.1612,
      north: 46.0519,
    });
  });

  it('contient tout le cercle de 20 km autour du lieu, ou que le lieu tombe dans sa maille arrondie', () => {
    for (const latitude of [41.4, 43.3, 45.7578, 48.8566, 50.9]) {
      for (const dLat of [-0.049, 0, 0.049]) {
        for (const dLon of [-0.049, 0, 0.049]) {
          const place = { latitude: latitude + dLat, longitude: 4.8 + dLon };
          const box = stationSearchBox(place);
          const reach = RIVER.radiusKm / KM_PER_DEGREE;
          const cosine = Math.cos((place.latitude * Math.PI) / 180);
          expect(box.south).toBeLessThanOrEqual(place.latitude - reach);
          expect(box.north).toBeGreaterThanOrEqual(place.latitude + reach);
          expect(box.west).toBeLessThanOrEqual(place.longitude - reach / cosine);
          expect(box.east).toBeGreaterThanOrEqual(place.longitude + reach / cosine);
        }
      }
    }
  });

  it('ne depend pas de l endroit exact du lieu dans sa maille : la requete ne le dit pas', () => {
    expect(stationSearchBox({ latitude: 45.7501, longitude: 4.7501 })).toEqual(
      stationSearchBox({ latitude: 45.8499, longitude: 4.8499 }),
    );
  });
});

describe('nearbyStations', () => {
  it('garde les stations a 20 km ou moins, de la plus proche a la plus lointaine, avec leur distance', () => {
    const found = nearbyStations(
      [
        northOf('V3000000A1', 12),
        northOf('V3000000B2', 0.9),
        northOf('V3000000C3', 19.9),
        northOf('V3000000D4', 20.1),
      ],
      PLACE,
    );
    expect(found.map((item) => item.code)).toEqual(['V3000000B2', 'V3000000A1', 'V3000000C3']);
    expect(found[0]?.distanceKm).toBeCloseTo(0.9, 6);
    expect(found[1]?.distanceKm).toBeCloseTo(12, 6);
    expect(found[2]?.distanceKm).toBeCloseTo(19.9, 6);
  });

  it('en garde six au plus : ce sont elles qu on interroge', () => {
    const stations = Array.from({ length: 10 }, (_, index) =>
      northOf(`V300000${index}01`, index + 1),
    );
    const found = nearbyStations(stations, PLACE);
    expect(found).toHaveLength(RIVER.candidateCount);
    expect(found.map((item) => item.code)).toEqual(stations.slice(0, 6).map((item) => item.code));
  });

  it('departage deux stations a la meme place par leur code, pour que le choix ne change pas d une lecture a l autre', () => {
    for (const codes of [
      ['V3000000B2', 'V3000000A1'],
      ['V3000000A1', 'V3000000B2'],
    ]) {
      const found = nearbyStations(
        codes.map((code) => northOf(code, 3)),
        PLACE,
      );
      expect(found.map((item) => item.code)).toEqual(['V3000000A1', 'V3000000B2']);
    }
  });

  it('ne garde qu une fois une station que le service donne deux fois', () => {
    const found = nearbyStations(
      [northOf('V3000000A1', 3), northOf('V3000000A1', 3), northOf('V3000000B2', 4)],
      PLACE,
    );
    expect(found.map((item) => item.code)).toEqual(['V3000000A1', 'V3000000B2']);
  });

  it('ne rend rien sans station, ni sans station assez proche', () => {
    expect(nearbyStations([], PLACE)).toEqual([]);
    expect(nearbyStations([northOf('V3000000A1', 45)], PLACE)).toEqual([]);
  });

  it('garde le nom, le cours d eau et la commune de la station, tels que le service les donne', () => {
    const found = nearbyStations([station({ river: null, commune: null })], PLACE);
    expect(found[0]).toMatchObject({
      code: 'U472002001',
      siteCode: 'U4720020',
      name: 'La Saone a Lyon [Pont La Feuillee]',
      river: null,
      commune: null,
    });
  });
});

describe('latestReadings', () => {
  it('rend la derniere mesure de chaque station et de chaque grandeur, sans tenir compte de l ordre des lignes', () => {
    const rows = [
      probe('A', 'height', 30, 2.1),
      probe('A', 'height', 10, 2.3),
      probe('A', 'height', 20, 2.2),
      probe('A', 'discharge', 50, 400),
      probe('B', 'height', 5, 0.5),
    ];
    expect(latestReadings(rows)).toEqual([
      { code: 'A', quantity: 'height', timeMs: ago(10), value: 2.3, method: 'measured' },
      { code: 'A', quantity: 'discharge', timeMs: ago(50), value: 400, method: 'measured' },
      { code: 'B', quantity: 'height', timeMs: ago(5), value: 0.5, method: 'measured' },
    ]);
  });

  it('garde la methode de la derniere mesure, pas celle d une mesure plus ancienne', () => {
    const rows = [
      probe('A', 'discharge', 30, 380, 'measured'),
      probe('A', 'discharge', 10, 400, 'computed'),
      probe('A', 'discharge', 20, 390, 'measured'),
    ];
    expect(latestReadings(rows)).toEqual([
      { code: 'A', quantity: 'discharge', timeMs: ago(10), value: 400, method: 'computed' },
    ]);
  });

  it('ignore la methode d une ligne sans valeur : la derniere mesure est la derniere qui ait une valeur', () => {
    const rows = [
      probe('A', 'discharge', 5, null, 'computed'),
      probe('A', 'discharge', 15, 390, 'measured'),
    ];
    expect(latestReadings(rows)).toEqual([
      { code: 'A', quantity: 'discharge', timeMs: ago(15), value: 390, method: 'measured' },
    ]);
  });

  it('saute une mesure absente : null n est pas zero, et une station qui n a que des trous n a rien transmis', () => {
    const rows = [
      probe('A', 'height', 5, null),
      probe('A', 'height', 15, 2.2),
      probe('B', 'height', 5, null),
    ];
    expect(latestReadings(rows)).toEqual([
      { code: 'A', quantity: 'height', timeMs: ago(15), value: 2.2, method: 'measured' },
    ]);
  });

  it('garde une mesure a zero : un cours d eau a sec est une mesure', () => {
    expect(latestReadings([probe('A', 'discharge', 5, 0)])).toEqual([
      { code: 'A', quantity: 'discharge', timeMs: ago(5), value: 0, method: 'measured' },
    ]);
  });

  it('ne rend rien sans ligne', () => {
    expect(latestReadings([])).toEqual([]);
  });
});

describe('chooseStation', () => {
  const near = candidate('V3000000A1', 0.9);
  const middle = candidate('V3000000B2', 5);
  const far = candidate('V3000000C3', 12);

  it('retient la plus proche qui a transmis dans les trois dernieres heures', () => {
    const readings = [latest('V3000000A1', 'height', 40), latest('V3000000B2', 'height', 5)];
    expect(chooseStation([near, middle, far], readings, NOW)).toBe(near);
  });

  it('passe a la suivante quand la plus proche n a rien transmis depuis plus de trois heures', () => {
    const readings = [latest('V3000000A1', 'height', 181), latest('V3000000B2', 'height', 30)];
    expect(chooseStation([near, middle, far], readings, NOW)).toBe(middle);
  });

  it('passe a la suivante quand la plus proche n a aucune mesure du tout (station en service sans transmission)', () => {
    expect(chooseStation([near, middle, far], [latest('V3000000C3', 'discharge', 20)], NOW)).toBe(
      far,
    );
  });

  it('tient trois heures pile pour recente, pas une minute de plus', () => {
    expect(
      chooseStation([near], [latest('V3000000A1', 'height', RIVER.usableUntilMinutes)], NOW),
    ).toBe(near);
    expect(
      chooseStation([near], [latest('V3000000A1', 'height', RIVER.usableUntilMinutes + 1)], NOW),
    ).toBeNull();
  });

  it('compte une grandeur ou l autre : une station qui ne donne que le debit est une station', () => {
    expect(chooseStation([near], [latest('V3000000A1', 'discharge', 10)], NOW)).toBe(near);
  });

  it('prend une mesure datee du futur (horloge de l appareil en retard) pour une mesure d a l instant', () => {
    expect(chooseStation([near], [latest('V3000000A1', 'height', -45)], NOW)).toBe(near);
  });

  it('ne rend rien sans candidate, ni sans mesure recente', () => {
    expect(chooseStation([], [latest('V3000000A1', 'height', 5)], NOW)).toBeNull();
    expect(chooseStation([near, middle], [], NOW)).toBeNull();
  });
});

describe('neighbourStations', () => {
  const near = candidate('V3000000A1', 0.9);
  const middle = candidate('V3000000B2', 5);
  const far = candidate('V3000000C3', 12);
  const readings = [
    latest('V3000000A1', 'height', 5, 2.2),
    latest('V3000000B2', 'height', 30, 0.5),
    latest('V3000000B2', 'discharge', 30, 400),
    latest('V3000000C3', 'height', 181, 1.4),
  ];

  it('rend les autres stations qui ont transmis recemment, avec leurs mesures, sans celle qu on lit', () => {
    expect(neighbourStations([near, middle, far], readings, near, NOW)).toEqual([
      {
        station: middle,
        readings: [
          latest('V3000000B2', 'height', 30, 0.5),
          latest('V3000000B2', 'discharge', 30, 400),
        ],
      },
    ]);
  });

  it('rend toutes les stations proches qui ont transmis quand aucune n est lue, la plus proche d abord', () => {
    expect(
      neighbourStations([near, middle, far], readings, null, NOW).map((item) => item.station.code),
    ).toEqual(['V3000000A1', 'V3000000B2']);
  });

  it('ne rend rien sans mesure recente d une autre station', () => {
    expect(neighbourStations([near, far], readings, near, NOW)).toEqual([]);
    expect(neighbourStations([], readings, null, NOW)).toEqual([]);
  });
});

describe('buildSeries', () => {
  it('range chaque grandeur par ordre du temps, la hauteur avant le debit, meme si le service rend le plus recent d abord', () => {
    const series = buildSeries([
      row('discharge', 10, 400),
      row('height', 10, 2.3),
      row('height', 30, 2.1),
      row('discharge', 30, 380),
      row('height', 20, 2.2),
    ]);
    expect(series.map((item) => item.quantity)).toEqual(['height', 'discharge']);
    expect(series[0]?.points.map((item) => item.value)).toEqual([2.1, 2.2, 2.3]);
    expect(series[0]?.points.map((item) => item.timeMs)).toEqual([ago(30), ago(20), ago(10)]);
    expect(series[1]?.points.map((item) => item.value)).toEqual([380, 400]);
  });

  it('ne rend pas une grandeur qui n a aucun point', () => {
    expect(buildSeries([row('discharge', 10, 400)]).map((item) => item.quantity)).toEqual([
      'discharge',
    ]);
    expect(buildSeries([])).toEqual([]);
  });

  it('garde un trou comme un trou : une valeur absente reste null, jamais zero', () => {
    const series = buildSeries([
      row('height', 20, 2.2),
      row('height', 10, null),
      row('height', 0, 2.4),
    ]);
    expect(series[0]?.points.map((item) => item.value)).toEqual([2.2, null, 2.4]);
  });

  it('garde l etat et la methode de chaque mesure', () => {
    const series = buildSeries([
      row('discharge', 10, 400, { status: 'raw', method: 'computed' }),
      row('discharge', 20, 380, { status: 'corrected', method: 'measured' }),
    ]);
    expect(series[0]?.points).toEqual([
      point(20, 380, { status: 'corrected', method: 'measured' }),
      point(10, 400, { status: 'raw', method: 'computed' }),
    ]);
  });

  it('ne garde qu un point par instant, le mieux valide : une donnee corrigee avant une brute', () => {
    const series = buildSeries([
      row('height', 10, 2.31, { status: 'raw' }),
      row('height', 10, 2.3, { status: 'corrected' }),
      row('height', 20, 2.2, { status: 'validated' }),
      row('height', 20, 2.25, { status: 'prevalidated' }),
      row('height', 30, 2.1, { status: 'none' }),
      row('height', 30, 2.15, { status: 'raw' }),
      row('height', 40, 2.0, { status: 'unknown' }),
      row('height', 40, 2.05, { status: 'none' }),
    ]);
    expect(series[0]?.points.map((item) => [item.timeMs, item.value, item.status])).toEqual([
      [ago(40), 2.05, 'none'],
      [ago(30), 2.15, 'raw'],
      [ago(20), 2.2, 'validated'],
      [ago(10), 2.3, 'corrected'],
    ]);
  });

  it('a valeur egale de validation, garde la derniere ligne lue : le choix est le meme a chaque lecture', () => {
    const series = buildSeries([row('height', 10, 2.3), row('height', 10, 2.4)]);
    expect(series[0]?.points.map((item) => item.value)).toEqual([2.4]);
  });
});

describe('chartPoints', () => {
  it('laisse une serie reguliere telle quelle', () => {
    const series = heights(4, 0, (index) => 2 + index / 10);
    expect(chartPoints(series.points).map((item) => item.value)).toEqual([2, 2.1, 2.2, 2.3]);
  });

  it('met un trou a la place des mesures qui manquent : un trou de serie est un trou de courbe', () => {
    // Un point toutes les dix minutes, puis rien pendant 70 minutes (le trou lu le 28 decembre 2026).
    const points = [point(100, 2.0), point(90, 2.1), point(80, 2.2), point(10, 2.3), point(0, 2.4)];
    const drawn = chartPoints(points);
    expect(drawn.map((item) => item.value)).toEqual([
      2.0,
      2.1,
      2.2,
      null,
      null,
      null,
      null,
      null,
      null,
      2.3,
      2.4,
    ]);
    expect(drawn.map((item) => item.timeMs)).toEqual(
      [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0].map(ago),
    );
  });

  it('prend le pas de la serie : un point par heure, un trou de deux heures n en perd qu un', () => {
    const points = [
      point(300, 0.4),
      point(240, 0.5),
      point(180, 0.6),
      point(60, 0.7),
      point(0, 0.8),
    ];
    expect(chartPoints(points).map((item) => item.value)).toEqual([0.4, 0.5, 0.6, null, 0.7, 0.8]);
  });

  it('ne voit pas un trou dans un retard de quelques minutes', () => {
    const points = [point(30, 2.0), point(20, 2.1), point(9, 2.2), point(0, 2.3)];
    expect(chartPoints(points)).toHaveLength(4);
  });

  it('tient un ecart d une fois et demie le pas pour un retard, pas pour un trou', () => {
    // Pas de dix minutes, puis quinze minutes entre deux mesures : pas un trou. Vingt : un trou.
    const late = [point(50, 2.0), point(40, 2.1), point(30, 2.2), point(20, 2.3), point(5, 2.4)];
    expect(chartPoints(late).map((item) => item.value)).toEqual([2.0, 2.1, 2.2, 2.3, 2.4]);
    const missed = [point(60, 2.0), point(50, 2.1), point(40, 2.2), point(30, 2.3), point(10, 2.4)];
    expect(chartPoints(missed).map((item) => item.value)).toEqual([2.0, 2.1, 2.2, 2.3, null, 2.4]);
  });

  it('ne boucle pas quand des mesures tombent au meme instant : un ecart nul n est pas un pas', () => {
    const doubled = [point(30, 2.0), point(30, 2.1), point(30, 2.2), point(10, 2.3)];
    expect(chartPoints(doubled).map((item) => item.value)).toEqual([2.0, 2.1, 2.2, 2.3]);
    const same = [point(10, 2.0), point(10, 2.1)];
    expect(chartPoints(same).map((item) => item.value)).toEqual([2.0, 2.1]);
  });

  it('garde une valeur absente de la serie comme un trou, sans en ajouter', () => {
    const points = [point(20, 2.0), point(10, null), point(0, 2.2)];
    expect(chartPoints(points).map((item) => item.value)).toEqual([2.0, null, 2.2]);
  });

  it('ne change rien a un point seul ni a une serie vide', () => {
    expect(chartPoints([point(0, 2)])).toEqual([{ timeMs: ago(0), value: 2 }]);
    expect(chartPoints([])).toEqual([]);
  });
});

describe('hourlySamples', () => {
  /** Des points toutes les dix minutes, de 03:00 a 06:00 UTC le 29 decembre (NOW est a 06:30). */
  function everyTenMinutes(): RiverPoint[] {
    const points: RiverPoint[] = [];
    for (let minutes = 0; minutes <= 180; minutes += 10) {
      points.push({
        timeMs: Date.UTC(2026, 11, 29, 3, 0, 0) + minutes * MINUTE,
        value: 2 + minutes / 1000,
        status: 'raw',
        method: 'measured',
      });
    }
    return points;
  }

  it('garde le point de chaque heure pile, de la premiere a la derniere', () => {
    const samples = hourlySamples(everyTenMinutes());
    expect(samples.map((item) => item.timeMs)).toEqual([
      Date.UTC(2026, 11, 29, 3),
      Date.UTC(2026, 11, 29, 4),
      Date.UTC(2026, 11, 29, 5),
      Date.UTC(2026, 11, 29, 6),
    ]);
    expect(samples.map((item) => item.value)).toEqual([2, 2.06, 2.12, 2.18]);
  });

  it('montre une heure sans mesure comme un trou, avec ses voisines', () => {
    const points = everyTenMinutes().filter(
      (item) =>
        item.timeMs !== Date.UTC(2026, 11, 29, 4) && item.timeMs !== Date.UTC(2026, 11, 29, 4, 10),
    );
    const samples = hourlySamples(points);
    expect(samples.map((item) => item.value)).toEqual([2, null, 2.12, 2.18]);
    expect(samples[1]).toMatchObject({
      timeMs: Date.UTC(2026, 11, 29, 4),
      status: 'none',
      method: 'unknown',
    });
  });

  it('garde l etat et la methode du point de l heure', () => {
    const points = [
      {
        timeMs: Date.UTC(2026, 11, 29, 5),
        value: 2.2,
        status: 'corrected' as const,
        method: 'computed' as const,
      },
      {
        timeMs: Date.UTC(2026, 11, 29, 6),
        value: 2.3,
        status: 'raw' as const,
        method: 'measured' as const,
      },
    ];
    expect(hourlySamples(points)).toEqual(points);
  });

  it('ne rend rien sans point, ni quand aucun point ne tombe sur une heure pile', () => {
    expect(hourlySamples([])).toEqual([]);
    expect(hourlySamples([point(0, 2), point(10, 2.1)])).toEqual([]);
  });
});

describe('trendOf', () => {
  it('compare la derniere mesure a celle de trois heures plus tot, et dit la duree exacte', () => {
    const series = heights(20, 0, (index) => 2 + index * 0.01);
    // 20 points, un toutes les 10 minutes : la derniere vaut 2,19 ; celle de 180 minutes plus tot, 2,01.
    expect(trendOf(series.points)).toEqual({ windowMinutes: 180, delta: expect.closeTo(0.18, 9) });
  });

  it('rend une baisse en nombre negatif', () => {
    const series = heights(20, 0, (index) => 2.4 - index * 0.01);
    expect(trendOf(series.points)?.delta).toBeCloseTo(-0.18, 9);
  });

  it('rend un ecart nul quand rien n a bouge', () => {
    expect(trendOf(heights(20, 0, () => 2.2).points)).toEqual({ windowMinutes: 180, delta: 0 });
  });

  it('part de la derniere mesure, pas de l heure actuelle : une serie en retard garde sa tendance', () => {
    const series = heights(20, 95, (index) => 2 + index * 0.01);
    expect(trendOf(series.points)?.windowMinutes).toBe(180);
  });

  it('prend la plus proche mesure d avant, jusqu a une demi-heure de plus que trois heures, et le dit', () => {
    // Pas d une heure : celle de 180 minutes manque, la plus proche d avant est a 240 minutes (hors tolerance)...
    const hourly = [point(300, 0.4), point(240, 0.5), point(60, 0.7), point(0, 0.8)];
    expect(trendOf(hourly)).toBeNull();
    // ... mais a 200 minutes, elle est dans la tolerance : la duree dite est celle qui separe vraiment les deux.
    const shifted = [point(200, 0.5), point(100, 0.7), point(0, 0.8)];
    const trend = trendOf(shifted);
    expect(trend?.windowMinutes).toBe(200);
    expect(trend?.delta).toBeCloseTo(0.3, 9);
  });

  it('refuse une mesure de depart a plus de trois heures et demie', () => {
    expect(trendOf([point(211, 2.0), point(0, 2.2)])).toBeNull();
    expect(trendOf([point(210, 2.0), point(0, 2.2)])?.windowMinutes).toBe(210);
  });

  it('ne se fonde pas sur une mesure plus recente que trois heures, qui dirait une autre duree', () => {
    expect(trendOf([point(179, 2.0), point(0, 2.2)])).toBeNull();
  });

  it('saute les trous : la derniere mesure est la derniere qui ait une valeur, et le depart aussi', () => {
    // Derniere valeur : il y a 20 minutes. Depart : au plus tard il y a 200 minutes. Celle de 200 est un trou,
    // la suivante qui ait une valeur est a 215 : 195 minutes separent les deux mesures.
    const points = [
      point(215, 2.0),
      point(200, null),
      point(20, 2.2),
      point(10, null),
      point(0, null),
    ];
    expect(trendOf(points)).toEqual({ windowMinutes: 195, delta: expect.closeTo(0.2, 9) });
  });

  it('ne rend rien sans mesure d il y a trois heures, avec un seul point ou sans point', () => {
    expect(trendOf([point(60, 2), point(0, 2.1)])).toBeNull();
    expect(trendOf([point(0, 2.1)])).toBeNull();
    expect(trendOf([])).toBeNull();
    expect(trendOf([point(180, null), point(0, null)])).toBeNull();
  });
});

describe('observeRiver', () => {
  const saone = candidate('U472002001', 0.9);
  const rhone = candidate('V300002001', 1.3);

  function data(overrides: Partial<RiverData> = {}): RiverData {
    return {
      nearest: saone,
      station: saone,
      series: [heights(20, 5, (index) => 2 + index * 0.01)],
      neighbours: [],
      ...overrides,
    };
  }

  it('dit qu il n y a aucune station quand aucune n est en service dans le rayon', () => {
    expect(
      observeRiver({ data: data({ nearest: null, station: null, series: [] }), now: NOW }),
    ).toEqual({
      status: 'none',
    });
  });

  it('dit que les stations proches se taisent, en nommant la plus proche, quand aucune n a transmis recemment', () => {
    expect(observeRiver({ data: data({ station: null, series: [] }), now: NOW })).toEqual({
      status: 'quiet',
      nearest: saone,
    });
  });

  it('lit la station choisie : la valeur, son age, sa tendance, son etendue et sa courbe', () => {
    const view = observeRiver({ data: data(), now: NOW });
    expect(view.status).toBe('ready');
    if (view.status !== 'ready') {
      return;
    }
    expect(view.station).toBe(saone);
    expect(view.skipped).toBeNull();
    expect(view.readings).toHaveLength(1);
    const reading = view.readings[0];
    expect(reading).toMatchObject({
      quantity: 'height',
      timeMs: ago(5),
      ageMinutes: 5,
      old: false,
      status: 'raw',
      method: 'measured',
    });
    expect(reading?.value).toBeCloseTo(2.19, 9);
    expect(reading?.min).toBe(2);
    expect(reading?.max).toBeCloseTo(2.19, 9);
    expect(reading?.trend?.windowMinutes).toBe(180);
    expect(reading?.trend?.delta).toBeCloseTo(0.18, 9);
    expect(reading?.points).toHaveLength(20);
  });

  it('dit que la plus proche a ete laissee de cote quand la station lue n est pas elle', () => {
    const view = observeRiver({ data: data({ nearest: saone, station: rhone }), now: NOW });
    expect(view.status === 'ready' && view.skipped).toBe(saone);
  });

  it('ne dit pas « laissee de cote » quand la station lue est la plus proche', () => {
    const view = observeRiver({ data: data(), now: NOW });
    expect(view.status === 'ready' && view.skipped).toBeNull();
  });

  it('dit ancienne une mesure de plus de deux heures, pas avant', () => {
    const at120 = observeRiver({ data: data({ series: [heights(20, 120, () => 2)] }), now: NOW });
    const at121 = observeRiver({ data: data({ series: [heights(20, 121, () => 2)] }), now: NOW });
    expect(at120.status === 'ready' && at120.readings[0]?.old).toBe(false);
    expect(at121.status === 'ready' && at121.readings[0]?.old).toBe(true);
  });

  it('ne lit plus une mesure de plus de trois heures : la station se tait', () => {
    const at180 = observeRiver({ data: data({ series: [heights(20, 180, () => 2)] }), now: NOW });
    const at181 = observeRiver({ data: data({ series: [heights(20, 181, () => 2)] }), now: NOW });
    expect(at180.status).toBe('ready');
    expect(at181).toEqual({ status: 'quiet', nearest: saone });
  });

  it('garde la grandeur recente et laisse l autre quand une seule est trop ancienne (hauteur a jour, debit muet)', () => {
    const discharge: RiverSeries = {
      quantity: 'discharge',
      points: [point(400, 380), point(300, 390)],
    };
    const view = observeRiver({
      data: data({ series: [heights(20, 5, () => 2.2), discharge] }),
      now: NOW,
    });
    expect(view.status === 'ready' && view.readings.map((item) => item.quantity)).toEqual([
      'height',
    ]);
  });

  it('range la hauteur avant le debit', () => {
    const discharge: RiverSeries = {
      quantity: 'discharge',
      points: [point(15, 380), point(5, 390)],
    };
    const view = observeRiver({
      data: data({ series: [discharge, heights(20, 5, () => 2.2)] }),
      now: NOW,
    });
    expect(view.status === 'ready' && view.readings.map((item) => item.quantity)).toEqual([
      'height',
      'discharge',
    ]);
  });

  it('prend la derniere mesure qui a une valeur, et en dit l age', () => {
    const points = [point(30, 2.0), point(20, 2.1), point(10, null), point(0, null)];
    const view = observeRiver({
      data: data({ series: [{ quantity: 'height', points }] }),
      now: NOW,
    });
    expect(view.status === 'ready' && view.readings[0]).toMatchObject({
      value: 2.1,
      ageMinutes: 20,
    });
  });

  it('dit la station muette quand la serie n a que des trous', () => {
    const points = [point(10, null), point(0, null)];
    const view = observeRiver({
      data: data({ series: [{ quantity: 'height', points }] }),
      now: NOW,
    });
    expect(view).toEqual({ status: 'quiet', nearest: saone });
  });

  it('dit muette une station choisie dont la serie est vide', () => {
    expect(observeRiver({ data: data({ series: [] }), now: NOW })).toEqual({
      status: 'quiet',
      nearest: saone,
    });
  });

  it('rend une tendance nulle quand la serie est trop courte, sans rien inventer', () => {
    const view = observeRiver({ data: data({ series: [heights(5, 5, () => 2.2)] }), now: NOW });
    expect(view.status === 'ready' && view.readings[0]?.trend).toBeNull();
  });

  it('garde l etat de la derniere mesure : brute, ou corrigee quand le producteur l a corrigee', () => {
    const points = [
      point(30, 2.0, { status: 'corrected' }),
      point(20, 2.1, { status: 'raw' }),
      point(10, 2.2, { status: 'corrected', method: 'computed' }),
    ];
    const view = observeRiver({
      data: data({ series: [{ quantity: 'height', points }] }),
      now: NOW,
    });
    expect(view.status === 'ready' && view.readings[0]).toMatchObject({
      status: 'corrected',
      method: 'computed',
    });
  });

  it('garde les stations voisines qui ont transmis recemment, de la plus proche a la plus lointaine, trois au plus', () => {
    const neighbours = [
      {
        station: candidate('V3000000A1', 1.3),
        readings: [latest('V3000000A1', 'height', 20, 0.49)],
      },
      { station: candidate('V3000000B2', 4), readings: [latest('V3000000B2', 'height', 200, 1.1)] },
      {
        station: candidate('V3000000C3', 6),
        readings: [latest('V3000000C3', 'discharge', 60, 450)],
      },
      { station: candidate('V3000000D4', 8), readings: [latest('V3000000D4', 'height', 5, 0.7)] },
      { station: candidate('V3000000E5', 9), readings: [latest('V3000000E5', 'height', 5, 0.8)] },
    ];
    const view = observeRiver({ data: data({ neighbours }), now: NOW });
    expect(view.status === 'ready' && view.neighbours.map((item) => item.station.code)).toEqual([
      'V3000000A1',
      'V3000000C3',
      'V3000000D4',
    ]);
    expect(view.status === 'ready' && view.neighbours[0]?.readings[0]).toMatchObject({
      quantity: 'height',
      value: 0.49,
      ageMinutes: 20,
      method: 'measured',
    });
  });

  it('garde la methode de la mesure d une station voisine : un debit calcule n est pas dit mesure', () => {
    const neighbours = [
      {
        station: candidate('V3000000A1', 1.3),
        readings: [
          latest('V3000000A1', 'height', 20, 0.49, 'measured'),
          latest('V3000000A1', 'discharge', 20, 0.4, 'computed'),
        ],
      },
    ];
    const view = observeRiver({ data: data({ neighbours }), now: NOW });
    expect(
      view.status === 'ready' &&
        view.neighbours[0]?.readings.map((item) => [item.quantity, item.method]),
    ).toEqual([
      ['height', 'measured'],
      ['discharge', 'computed'],
    ]);
  });

  it('range les voisines de la plus proche a la plus lointaine, quel que soit l ordre recu', () => {
    const neighbours = [
      { station: candidate('V3000000D4', 8), readings: [latest('V3000000D4', 'height', 5, 0.7)] },
      {
        station: candidate('V3000000A1', 1.3),
        readings: [latest('V3000000A1', 'height', 20, 0.49)],
      },
      { station: candidate('V3000000C3', 6), readings: [latest('V3000000C3', 'height', 60, 1.2)] },
    ];
    const view = observeRiver({ data: data({ neighbours }), now: NOW });
    expect(view.status === 'ready' && view.neighbours.map((item) => item.station.code)).toEqual([
      'V3000000A1',
      'V3000000C3',
      'V3000000D4',
    ]);
  });

  it('ne garde d une station voisine que les grandeurs recentes', () => {
    const neighbours = [
      {
        station: candidate('V3000000A1', 1.3),
        readings: [
          latest('V3000000A1', 'height', 20, 0.49),
          latest('V3000000A1', 'discharge', 400, 450),
        ],
      },
    ];
    const view = observeRiver({ data: data({ neighbours }), now: NOW });
    expect(
      view.status === 'ready' && view.neighbours[0]?.readings.map((item) => item.quantity),
    ).toEqual(['height']);
  });
});
