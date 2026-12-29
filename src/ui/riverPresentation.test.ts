import { describe, expect, it } from 'vitest';
import type {
  RiverCandidate,
  RiverMethod,
  RiverNeighbourReading,
  RiverPoint,
  RiverReading,
  RiverStatus,
} from '../domain/river';
import {
  RIVER_CLOSED_NOTE,
  RIVER_ERROR,
  RIVER_HEIGHT_NOTE,
  RIVER_LOADING,
  RIVER_NO_THRESHOLD_NOTE,
  RIVER_SOURCE_NOTE,
  RIVER_STALE_NOTE,
  VIGICRUES_URL,
  chartLabel,
  chartScale,
  chartTicks,
  tickLabel,
  formatDischarge,
  formatHeight,
  formatReading,
  hourlyRows,
  measuredSentence,
  methodProvenance,
  neighbourHead,
  neighbourReadingText,
  noneSentence,
  oldSentence,
  quantityLabel,
  quietSentence,
  rangeSentence,
  readingProvenance,
  skippedSentence,
  stationSentence,
  statusSentence,
  trendSentence,
} from './riverPresentation';

/*
 * Les phrases du feuillet « Cours d'eau ». Une valeur absente n'y devient jamais zero ; aucune phrase
 * ne dit qu'un niveau est haut, bas ou dangereux (le service ne donne aucun seuil) ; chaque mesure dit
 * son age, son etat (brute ou validee) et comment elle a ete obtenue (mesuree ou calculee).
 */

const NBSP = '\u00a0';
/** 2026-12-29T06:30:00Z : 07 h 30 a Paris. */
const NOW = Date.UTC(2026, 11, 29, 6, 30, 0);
const MINUTE = 60_000;

function point(minutesAgo: number, value: number | null): RiverPoint {
  return {
    timeMs: NOW - minutesAgo * MINUTE,
    value,
    status: 'raw',
    method: 'measured',
  };
}

function reading(overrides: Partial<RiverReading> = {}): RiverReading {
  return {
    quantity: 'height',
    value: 2.237,
    timeMs: NOW - 30 * MINUTE,
    ageMinutes: 30,
    old: false,
    status: 'raw',
    method: 'measured',
    trend: { windowMinutes: 180, delta: 0.04 },
    min: 2.13,
    max: 2.33,
    points: [point(2900, 2.13), point(30, 2.237)],
    ...overrides,
  };
}

function station(overrides: Partial<RiverCandidate> = {}): RiverCandidate {
  return {
    code: 'U472002001',
    siteCode: 'U4720020',
    name: 'La Saône à Lyon [Pont La Feuillée]',
    river: 'La Saône',
    commune: 'LYON',
    latitude: 45.766,
    longitude: 4.8305,
    distanceKm: 0.925,
    ...overrides,
  };
}

describe('formatHeight', () => {
  it('ecrit la hauteur en metres, a deux decimales, avec une espace insecable avant l unite', () => {
    expect(formatHeight(2.237)).toBe(`2,24${NBSP}m`);
    expect(formatHeight(0.5)).toBe(`0,50${NBSP}m`);
    expect(formatHeight(12)).toBe(`12,00${NBSP}m`);
  });

  it('ecrit un zero comme une mesure, et un petit negatif sans « -0 »', () => {
    expect(formatHeight(0)).toBe(`0,00${NBSP}m`);
    expect(formatHeight(-0.001)).toBe(`0,00${NBSP}m`);
  });

  it('ecrit le signe moins typographique d une hauteur negative (zero de l echelle au-dessus du niveau)', () => {
    expect(formatHeight(-0.12)).toBe(`\u22120,12${NBSP}m`);
  });
});

describe('formatDischarge', () => {
  it('choisit l unite d apres l ordre de grandeur : litres par seconde sous 1 m3/s, un chiffre apres la virgule sous 10, entier au-dela', () => {
    expect(formatDischarge(0.329)).toBe(`329${NBSP}l/s`);
    expect(formatDischarge(3.456)).toBe(`3,5${NBSP}m\u00b3/s`);
    expect(formatDischarge(448)).toBe(`448${NBSP}m\u00b3/s`);
    expect(formatDischarge(1)).toBe(`1,0${NBSP}m\u00b3/s`);
    expect(formatDischarge(10)).toBe(`10${NBSP}m\u00b3/s`);
  });

  it('ecrit un debit nul comme une mesure : un cours d eau a sec', () => {
    expect(formatDischarge(0)).toBe(`0${NBSP}l/s`);
  });

  it('dit « moins de 1 l/s » d un debit positif que l arrondi ferait tomber a zero', () => {
    expect(formatDischarge(0.0004)).toBe(`moins de 1${NBSP}l/s`);
  });

  it('separe les milliers d une espace fine insecable', () => {
    expect(formatDischarge(2150)).toBe(`2\u202f150${NBSP}m\u00b3/s`);
  });
});

describe('formatReading', () => {
  it('ecrit chaque grandeur dans son unite', () => {
    expect(formatReading('height', 2.237)).toBe(`2,24${NBSP}m`);
    expect(formatReading('discharge', 448)).toBe(`448${NBSP}m\u00b3/s`);
  });
});

describe('quantityLabel', () => {
  it('nomme la hauteur et le debit', () => {
    expect(quantityLabel('height')).toBe('Hauteur d’eau');
    expect(quantityLabel('discharge')).toBe('Débit');
  });
});

describe('stationSentence', () => {
  it('nomme la station, dit sa distance au lieu et donne son code', () => {
    expect(stationSentence(station())).toBe(
      'La Saône à Lyon [Pont La Feuillée], à 0,9\u00a0km du lieu (station U472002001).',
    );
  });

  it('ecrit un kilometre entier sans decimale', () => {
    expect(stationSentence(station({ distanceKm: 12 }))).toContain('à 12\u00a0km du lieu');
  });
});

describe('measuredSentence', () => {
  it('dit l heure locale de la mesure (07h pour 06:00 UTC en hiver) et son age', () => {
    expect(measuredSentence(reading())).toBe('Mesure de 07h, il y a 30\u00a0min.');
  });

  it('ecrit les minutes de l heure quand elles ne sont pas nulles, et l age en heures', () => {
    expect(
      measuredSentence(reading({ timeMs: Date.UTC(2026, 11, 29, 5, 0, 0), ageMinutes: 90 })),
    ).toBe('Mesure de 06h, il y a 1\u00a0h\u00a030.');
  });

  it('dit « il y a 1 min » d une mesure d une minute, et « à l instant » d une mesure plus recente', () => {
    expect(measuredSentence(reading({ ageMinutes: 1 }))).toBe('Mesure de 07h, il y a 1\u00a0min.');
  });

  it('dit « à l instant » d une mesure de moins d une minute', () => {
    expect(measuredSentence(reading({ ageMinutes: 0 }))).toBe('Mesure de 07h, à l’instant.');
  });
});

describe('oldSentence', () => {
  it('dit le retard d une station dont la derniere mesure a plus de deux heures', () => {
    expect(oldSentence(reading({ old: true, ageMinutes: 150 }))).toBe(
      'Mesure ancienne : la station n’a rien transmis depuis plus de 2\u00a0h.',
    );
  });

  it('se tait quand la mesure est recente', () => {
    expect(oldSentence(reading())).toBeNull();
  });
});

describe('trendSentence', () => {
  it('dit une hausse en centimetres, avec la duree qui separe vraiment les deux mesures', () => {
    expect(trendSentence(reading())).toBe(`En hausse de 4${NBSP}cm depuis 3\u00a0h.`);
    expect(trendSentence(reading({ trend: { windowMinutes: 195, delta: 0.123 } }))).toBe(
      `En hausse de 12${NBSP}cm depuis 3\u00a0h\u00a015.`,
    );
  });

  it('dit une baisse', () => {
    expect(trendSentence(reading({ trend: { windowMinutes: 180, delta: -0.18 } }))).toBe(
      `En baisse de 18${NBSP}cm depuis 3\u00a0h.`,
    );
  });

  it('dit « stable » d un ecart qui s arrondit a zero centimetre, hausse ou baisse', () => {
    expect(trendSentence(reading({ trend: { windowMinutes: 180, delta: 0.004 } }))).toBe(
      'Stable depuis 3\u00a0h.',
    );
    expect(trendSentence(reading({ trend: { windowMinutes: 180, delta: -0.004 } }))).toBe(
      'Stable depuis 3\u00a0h.',
    );
    expect(trendSentence(reading({ trend: { windowMinutes: 180, delta: 0 } }))).toBe(
      'Stable depuis 3\u00a0h.',
    );
  });

  it('passe aux metres au-dela d un metre', () => {
    expect(trendSentence(reading({ trend: { windowMinutes: 180, delta: 1.236 } }))).toBe(
      `En hausse de 1,24${NBSP}m depuis 3\u00a0h.`,
    );
    expect(trendSentence(reading({ trend: { windowMinutes: 180, delta: 0.994 } }))).toBe(
      `En hausse de 99${NBSP}cm depuis 3\u00a0h.`,
    );
  });

  it('dit l ecart de debit dans l unite du debit : litres par seconde, ou metres cubes par seconde', () => {
    const small = reading({
      quantity: 'discharge',
      value: 0.329,
      trend: { windowMinutes: 180, delta: -0.04 },
    });
    expect(trendSentence(small)).toBe(`En baisse de 40${NBSP}l/s depuis 3\u00a0h.`);
    const medium = reading({
      quantity: 'discharge',
      value: 3.4,
      trend: { windowMinutes: 180, delta: 0.52 },
    });
    expect(trendSentence(medium)).toBe(`En hausse de 0,5${NBSP}m\u00b3/s depuis 3\u00a0h.`);
    const large = reading({
      quantity: 'discharge',
      value: 448,
      trend: { windowMinutes: 180, delta: 36 },
    });
    expect(trendSentence(large)).toBe(`En hausse de 36${NBSP}m\u00b3/s depuis 3\u00a0h.`);
  });

  it('dit « stable » d un debit dont l ecart s arrondit a zero dans son unite', () => {
    const large = reading({
      quantity: 'discharge',
      value: 448,
      trend: { windowMinutes: 180, delta: 0.3 },
    });
    expect(trendSentence(large)).toBe('Stable depuis 3\u00a0h.');
  });

  it('dit qu il manque des mesures plutot que d inventer une tendance', () => {
    expect(trendSentence(reading({ trend: null }))).toBe(
      'Évolution sur 3\u00a0h : pas assez de mesures pour la dire.',
    );
  });

  it('ne parle jamais d alerte, de danger ni de crue', () => {
    for (const delta of [-5, -0.5, 0, 0.5, 5]) {
      const sentence = trendSentence(reading({ trend: { windowMinutes: 180, delta } }));
      expect(sentence).not.toMatch(/alerte|danger|crue|vigilance|inond|normal|haut niveau/i);
    }
  });
});

describe('rangeSentence', () => {
  it('dit les extremes de la serie lue et la duree qu elle couvre', () => {
    expect(rangeSentence(reading({ points: [point(2880, 2.13), point(0, 2.237)] }))).toBe(
      `Sur 48\u00a0h : de 2,13 à 2,33${NBSP}m.`,
    );
  });

  it('ecrit les extremes d un debit dans l unite de son maximum', () => {
    const discharge = reading({
      quantity: 'discharge',
      value: 448,
      min: 346,
      max: 543,
      points: [point(2820, 346), point(0, 448)],
    });
    expect(rangeSentence(discharge)).toBe(`Sur 47\u00a0h : de 346 à 543${NBSP}m\u00b3/s.`);
    const small = reading({
      quantity: 'discharge',
      value: 0.329,
      min: 0.325,
      max: 0.434,
      points: [point(1500, 0.325), point(0, 0.329)],
    });
    expect(rangeSentence(small)).toBe(`Sur 25\u00a0h : de 325 à 434${NBSP}l/s.`);
  });

  it('ecrit un debit dont les extremes sont de part et d autre de 1 m3/s dans l unite du maximum', () => {
    const crossing = reading({
      quantity: 'discharge',
      value: 1.1,
      min: 0.8,
      max: 1.2,
      points: [point(600, 0.8), point(0, 1.1)],
    });
    expect(rangeSentence(crossing)).toBe(`Sur 10\u00a0h : de 0,8 à 1,2${NBSP}m\u00b3/s.`);
  });

  it('dit « sans variation » quand les deux extremes s ecrivent pareil', () => {
    const flat = reading({ min: 2.231, max: 2.234, points: [point(600, 2.231), point(0, 2.234)] });
    expect(rangeSentence(flat)).toBe(`Sur 10\u00a0h : 2,23${NBSP}m, sans variation.`);
  });

  it('compte en minutes une serie de moins d une heure', () => {
    const short = reading({ min: 2.2, max: 2.3, points: [point(40, 2.2), point(0, 2.3)] });
    expect(rangeSentence(short)).toBe(`Sur 40\u00a0min : de 2,20 à 2,30${NBSP}m.`);
  });

  it('ne dit rien d une serie d une seule mesure', () => {
    expect(rangeSentence(reading({ points: [point(0, 2.237)] }))).toBeNull();
  });

  it('compte la serie de la premiere a la derniere mesure qui ait une valeur', () => {
    const holes = reading({
      points: [point(3000, null), point(2880, 2.13), point(0, 2.237), point(-10, null)],
    });
    expect(rangeSentence(holes)).toBe(`Sur 48\u00a0h : de 2,13 à 2,33${NBSP}m.`);
  });
});

describe('statusSentence', () => {
  it.each<[RiverStatus, RiverMethod, string]>([
    ['raw', 'measured', 'Donnée brute, pas encore validée. Valeur mesurée par la station.'],
    [
      'corrected',
      'measured',
      'Donnée corrigée par le producteur, pas encore validée. Valeur mesurée par la station.',
    ],
    [
      'prevalidated',
      'measured',
      'Donnée pré-validée par le producteur. Valeur mesurée par la station.',
    ],
    ['validated', 'measured', 'Donnée validée par le producteur. Valeur mesurée par la station.'],
    [
      'none',
      'measured',
      'État de la donnée non précisé par le service. Valeur mesurée par la station.',
    ],
    [
      'unknown',
      'measured',
      'État de la donnée non précisé par le service. Valeur mesurée par la station.',
    ],
    [
      'raw',
      'computed',
      'Donnée brute, pas encore validée. Valeur calculée par le producteur à partir d’autres mesures (la hauteur, par exemple), pas mesurée directement.',
    ],
    [
      'raw',
      'reconstituted',
      'Donnée brute, pas encore validée. Valeur reconstituée par le producteur, pas mesurée directement.',
    ],
    [
      'raw',
      'interpolated',
      'Donnée brute, pas encore validée. Valeur interpolée par le producteur entre deux mesures.',
    ],
    [
      'raw',
      'unknown',
      'Donnée brute, pas encore validée. Méthode d’obtention non précisée par le service.',
    ],
  ])('etat %s, methode %s', (status, method, sentence) => {
    expect(statusSentence(reading({ status, method }))).toBe(sentence);
  });
});

describe('readingProvenance', () => {
  it('ne dit « observed » que d une valeur mesuree par la station', () => {
    expect(readingProvenance(reading({ method: 'measured' }))).toBe('observed');
  });

  it.each<RiverMethod>(['computed', 'reconstituted', 'interpolated', 'unknown'])(
    'dit « estimated » d une valeur de methode %s : ce n est pas une mesure directe',
    (method) => {
      expect(readingProvenance(reading({ method }))).toBe('estimated');
      expect(methodProvenance(method)).toBe('estimated');
    },
  );

  it('dit « observed » d une methode mesuree, pour une station voisine comme pour la station lue', () => {
    expect(methodProvenance('measured')).toBe('observed');
  });
});

describe('les phrases de station absente ou muette', () => {
  it('dit qu aucune station n est en service dans le rayon', () => {
    expect(noneSentence()).toBe(
      'Aucune station de mesure de cours d’eau n’est en service à moins de 20\u00a0km de ce lieu.',
    );
  });

  it('dit que les stations proches se taisent, et nomme la plus proche', () => {
    expect(quietSentence(station())).toBe(
      'Les stations proches n’ont rien transmis depuis plus de 3\u00a0h. La plus proche : La Saône à Lyon [Pont La Feuillée], à 0,9\u00a0km.',
    );
  });

  it('dit que la plus proche a ete laissee de cote, et pourquoi', () => {
    expect(skippedSentence(station())).toBe(
      'La station la plus proche, La Saône à Lyon [Pont La Feuillée] (à 0,9\u00a0km), n’a rien transmis depuis plus de 3\u00a0h : celle-ci est la plus proche qui l’a fait.',
    );
  });
});

describe('les stations voisines', () => {
  const yzeron = station({
    code: 'V301502002',
    name: 'L’Yzeron à Francheville - Pont',
    distanceKm: 5.154,
  });
  const reading = (
    quantity: RiverNeighbourReading['quantity'],
    value: number,
    ageMinutes: number,
    method: RiverNeighbourReading['method'] = 'measured',
  ): RiverNeighbourReading => ({
    quantity,
    value,
    timeMs: NOW - ageMinutes * MINUTE,
    ageMinutes,
    method,
  });

  it('nomme la station et dit sa distance au lieu', () => {
    expect(neighbourHead(yzeron)).toBe('L’Yzeron à Francheville - Pont, à 5,2\u00a0km :');
  });

  it('dit une mesure avec son age', () => {
    expect(neighbourReadingText(reading('height', 0.303, 20))).toBe(
      `hauteur d’eau 0,30${NBSP}m (il y a 20\u00a0min)`,
    );
  });

  it('ecrit l age de chaque grandeur : un debit horaire peut etre plus ancien que la hauteur', () => {
    expect(neighbourReadingText(reading('discharge', 448, 85))).toBe(
      `débit 448${NBSP}m\u00b3/s (il y a 1\u00a0h\u00a025)`,
    );
  });

  it('dit « à l instant » d une mesure de moins d une minute', () => {
    expect(neighbourReadingText(reading('height', 0.303, 0))).toBe(
      `hauteur d’eau 0,30${NBSP}m (à l’instant)`,
    );
  });

  it.each<[RiverNeighbourReading['method'], string]>([
    ['computed', 'calculé par le producteur'],
    ['reconstituted', 'reconstitué par le producteur'],
    ['interpolated', 'interpolé par le producteur'],
    ['unknown', 'méthode non précisée'],
  ])('dit comment une valeur de methode %s a ete obtenue', (method, words) => {
    expect(neighbourReadingText(reading('discharge', 0.399, 20, method))).toBe(
      `débit 399${NBSP}l/s, ${words} (il y a 20\u00a0min)`,
    );
  });

  it('ne dit rien de plus d une valeur mesuree', () => {
    expect(neighbourReadingText(reading('discharge', 448, 20, 'measured'))).not.toMatch(
      /calcul|reconstitu|interpol|méthode/,
    );
  });
});

describe('les graduations du graphique', () => {
  it('place une graduation a minuit et a midi locaux sur deux jours (hiver, UTC+1)', () => {
    const ticks = chartTicks(Date.UTC(2026, 11, 27, 6, 20), Date.UTC(2026, 11, 29, 6, 0));
    expect(ticks).toEqual([
      Date.UTC(2026, 11, 27, 11),
      Date.UTC(2026, 11, 27, 23),
      Date.UTC(2026, 11, 28, 11),
      Date.UTC(2026, 11, 28, 23),
    ]);
  });

  it('suit l heure d ete (UTC+2) : minuit local est 22 h UTC', () => {
    const ticks = chartTicks(Date.UTC(2026, 6, 14, 4, 0), Date.UTC(2026, 6, 16, 4, 0));
    expect(ticks).toEqual([
      Date.UTC(2026, 6, 14, 10),
      Date.UTC(2026, 6, 14, 22),
      Date.UTC(2026, 6, 15, 10),
      Date.UTC(2026, 6, 15, 22),
    ]);
  });

  it('serre les graduations quand la serie est plus courte : toutes les 6 h, 3 h, puis chaque heure', () => {
    const six = chartTicks(Date.UTC(2026, 11, 29, 0, 0), Date.UTC(2026, 11, 29, 20, 0));
    expect(six).toEqual([
      Date.UTC(2026, 11, 29, 5),
      Date.UTC(2026, 11, 29, 11),
      Date.UTC(2026, 11, 29, 17),
    ]);
    const three = chartTicks(Date.UTC(2026, 11, 29, 6, 10), Date.UTC(2026, 11, 29, 13, 0));
    expect(three).toEqual([Date.UTC(2026, 11, 29, 8), Date.UTC(2026, 11, 29, 11)]);
    const hourly = chartTicks(Date.UTC(2026, 11, 29, 6, 10), Date.UTC(2026, 11, 29, 9, 50));
    expect(hourly).toEqual([
      Date.UTC(2026, 11, 29, 7),
      Date.UTC(2026, 11, 29, 8),
      Date.UTC(2026, 11, 29, 9),
    ]);
  });

  it('change de pas pile aux seuils : 6 h, 12 h et 30 h', () => {
    const START = Date.UTC(2026, 11, 29, 0, 0);
    const HOUR = 3_600_000;
    // 5 h 54 : chaque heure (de 0 h a 5 h UTC) ; 6 h : toutes les 3 h.
    expect(chartTicks(START, START + 5.9 * HOUR)).toHaveLength(6);
    expect(chartTicks(START, START + 6 * HOUR).map((tick) => (tick - START) / HOUR)).toEqual([
      2, 5,
    ]);
    // 11 h 54 : toutes les 3 h ; 12 h : toutes les 6 h (heures locales 06 h et 12 h).
    expect(chartTicks(START, START + 11.9 * HOUR).map((tick) => (tick - START) / HOUR)).toEqual([
      2, 5, 8, 11,
    ]);
    expect(chartTicks(START, START + 12 * HOUR).map((tick) => (tick - START) / HOUR)).toEqual([
      5, 11,
    ]);
    // 29 h 54 : toutes les 6 h ; 30 h : toutes les 12 h (minuit et midi locaux).
    expect(chartTicks(START, START + 29.9 * HOUR).map((tick) => (tick - START) / HOUR)).toEqual([
      5, 11, 17, 23, 29,
    ]);
    expect(chartTicks(START, START + 30 * HOUR).map((tick) => (tick - START) / HOUR)).toEqual([
      11, 23,
    ]);
  });

  it('ne rend rien pour un intervalle vide ou inverse', () => {
    expect(chartTicks(Date.UTC(2026, 11, 29, 6, 0), Date.UTC(2026, 11, 29, 6, 0))).toEqual([]);
    expect(chartTicks(Date.UTC(2026, 11, 29, 7, 0), Date.UTC(2026, 11, 29, 6, 0))).toEqual([]);
  });

  it('ecrit sur l axe l heure de chaque graduation, et le jour a minuit', () => {
    expect(tickLabel(Date.UTC(2026, 11, 27, 11))).toBe('12h');
    expect(tickLabel(Date.UTC(2026, 11, 27, 23))).toBe('lun. 28');
    expect(tickLabel(Date.UTC(2026, 6, 14, 22))).toBe('mer. 15');
    expect(tickLabel(Date.UTC(2026, 11, 29, 6, 20))).toBe('07h20');
  });

  it('ecrit le jour et l heure locale de chaque graduation', () => {
    expect(chartLabel(Date.UTC(2026, 11, 27, 11))).toBe('dim. 27 12h');
    expect(chartLabel(Date.UTC(2026, 11, 27, 23))).toBe('lun. 28 00h');
    expect(chartLabel(Date.UTC(2026, 11, 29, 6, 20))).toBe('mar. 29 07h20');
  });
});

describe('chartScale', () => {
  it('trace la hauteur en metres', () => {
    expect(chartScale(reading())).toEqual({ unit: 'm', factor: 1, decimals: 2 });
  });

  it('trace un debit dans l unite de son maximum', () => {
    expect(chartScale(reading({ quantity: 'discharge', max: 0.434 }))).toEqual({
      unit: 'l/s',
      factor: 1000,
      decimals: 0,
    });
    expect(chartScale(reading({ quantity: 'discharge', max: 3.4 }))).toEqual({
      unit: 'm\u00b3/s',
      factor: 1,
      decimals: 1,
    });
    expect(chartScale(reading({ quantity: 'discharge', max: 543 }))).toEqual({
      unit: 'm\u00b3/s',
      factor: 1,
      decimals: 0,
    });
  });
});

describe('hourlyRows', () => {
  it('range l heure locale, la valeur dans l unite du graphique et l etat de la donnee', () => {
    const points: RiverPoint[] = [
      { timeMs: Date.UTC(2026, 11, 29, 4), value: 2.2, status: 'corrected', method: 'measured' },
      { timeMs: Date.UTC(2026, 11, 29, 5), value: null, status: 'none', method: 'unknown' },
      { timeMs: Date.UTC(2026, 11, 29, 6), value: 2.237, status: 'raw', method: 'measured' },
    ];
    expect(hourlyRows(reading({ points }))).toEqual([
      {
        key: Date.UTC(2026, 11, 29, 4),
        time: 'mardi 05h',
        value: `2,20${NBSP}m`,
        state: 'corrigée',
        provenance: 'observed',
      },
      {
        key: Date.UTC(2026, 11, 29, 5),
        time: 'mardi 06h',
        value: null,
        state: null,
        provenance: 'observed',
      },
      {
        key: Date.UTC(2026, 11, 29, 6),
        time: 'mardi 07h',
        value: `2,24${NBSP}m`,
        state: 'brute',
        provenance: 'observed',
      },
    ]);
  });

  it.each<[RiverStatus, string | null]>([
    ['raw', 'brute'],
    ['corrected', 'corrigée'],
    ['prevalidated', 'pré-validée'],
    ['validated', 'validée'],
    ['none', null],
    ['unknown', null],
  ])('dit l etat %s de la ligne par « %s »', (status, word) => {
    const rows = hourlyRows(
      reading({
        points: [{ timeMs: Date.UTC(2026, 11, 29, 6), value: 2.2, status, method: 'measured' }],
      }),
    );
    expect(rows[0]?.state).toBe(word);
  });

  it('ne donne pas d etat a une heure sans valeur, meme si le service lui en a donne un', () => {
    const rows = hourlyRows(
      reading({
        points: [
          { timeMs: Date.UTC(2026, 11, 29, 5), value: null, status: 'raw', method: 'measured' },
          { timeMs: Date.UTC(2026, 11, 29, 6), value: 2.2, status: 'raw', method: 'measured' },
        ],
      }),
    );
    expect(rows[0]).toMatchObject({ value: null, state: null });
    expect(rows[1]).toMatchObject({ state: 'brute' });
  });

  it('dit la provenance de chaque heure : un debit calcule est estime, une heure sans valeur suit la serie', () => {
    const points: RiverPoint[] = [
      { timeMs: Date.UTC(2026, 11, 29, 4), value: 0.4, status: 'raw', method: 'computed' },
      { timeMs: Date.UTC(2026, 11, 29, 5), value: null, status: 'none', method: 'unknown' },
      { timeMs: Date.UTC(2026, 11, 29, 6), value: 0.41, status: 'raw', method: 'measured' },
    ];
    const rows = hourlyRows(
      reading({ quantity: 'discharge', method: 'computed', max: 0.41, points }),
    );
    expect(rows.map((row) => row.provenance)).toEqual(['estimated', 'estimated', 'observed']);
    // Une heure sans valeur prend la provenance de la serie lue.
    expect(hourlyRows(reading({ method: 'measured', points }))[1]?.provenance).toBe('observed');
  });

  it('ne rend rien sans mesure a l heure pile', () => {
    expect(hourlyRows(reading({ points: [point(3, 2.2)] }))).toEqual([]);
  });
});

describe('les notes du feuillet', () => {
  it('ne contiennent ni tiret cadratin, ni mot de danger, ni consigne', () => {
    const notes = [
      RIVER_CLOSED_NOTE,
      RIVER_ERROR,
      RIVER_LOADING,
      RIVER_STALE_NOTE,
      RIVER_SOURCE_NOTE,
      RIVER_NO_THRESHOLD_NOTE,
      RIVER_HEIGHT_NOTE,
    ];
    for (const note of notes) {
      expect(note).not.toMatch(/[\u2014\u2013]/);
      expect(note).not.toMatch(/dangereux ?!|évacu|restez|ne traversez/i);
    }
  });

  it('disent qu aucun seuil n est donne et renvoient a Vigicrues, la vigilance officielle', () => {
    expect(RIVER_NO_THRESHOLD_NOTE).toBe(
      'Ce service ne donne aucun seuil : rien ici ne dit qu’un niveau est haut, bas ou dangereux.',
    );
    expect(VIGICRUES_URL).toBe('https://www.vigicrues.gouv.fr/');
  });

  it('nomment la source et la regle de la donnee brute', () => {
    expect(RIVER_SOURCE_NOTE).toContain('Hub’Eau');
    expect(RIVER_SOURCE_NOTE).toContain('brutes');
  });

  it('disent ce qu est la hauteur d une station', () => {
    expect(RIVER_HEIGHT_NOTE).toContain('échelle de la station');
    expect(RIVER_HEIGHT_NOTE).toContain('pas la profondeur');
  });
});
