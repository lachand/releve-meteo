import { describe, expect, it } from 'vitest';
import { buildBundle, buildHourlyTimeline } from '../../tests/factories';
import type { HourlyValues } from '../../tests/factories';
import { divergenceOutlook } from '../domain/divergence';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import type { ModelVerification } from '../domain/reliability';
import type { ModelId, WeatherVariable } from '../domain/types';
import {
  divergenceCards,
  type DivergenceCard,
  type VerificationInput,
} from './divergencePresentation';

const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 48);
const PENDING: VerificationInput = { status: 'pending' };

function cardsOf(
  byModel: Partial<Record<ModelId, (index: number) => HourlyValues>>,
  options: {
    readonly windUnit?: 'kmh' | 'kt';
    readonly verification?: VerificationInput;
    readonly hours?: number;
    readonly phase?: PrecipitationPhase;
  } = {},
): readonly DivergenceCard[] {
  const bundle = buildBundle({
    timeline: TIMELINE,
    models: Object.keys(byModel) as ModelId[],
    values: (model, index) => byModel[model]?.(index) ?? {},
  });
  return divergenceCards(divergenceOutlook(bundle, 0, options.hours), {
    windUnit: options.windUnit ?? 'kmh',
    verification: options.verification ?? PENDING,
    ...(options.phase === undefined ? {} : { phase: options.phase }),
  });
}

function cardFor(cards: readonly DivergenceCard[], variable: WeatherVariable): DivergenceCard {
  const card = cards.find((c) => c.variable === variable);
  if (card === undefined) {
    throw new Error(`no card for ${variable}`);
  }
  return card;
}

function verification(
  model: ModelId,
  variable: WeatherVariable,
  mae: number | null,
  overrides: Partial<ModelVerification> = {},
): ModelVerification {
  return {
    model,
    variable,
    leadDays: 1,
    stats: mae === null ? null : { mae, bias: 0, rmse: mae, count: 30 },
    rain: null,
    sampleCount: 30,
    status: mae === null ? 'collecting' : 'ready',
    reference: 'observed',
    ...overrides,
  };
}

const TEMPERATURE_GAP = {
  arome: (i: number) => ({ temperature: i === 15 ? 10.8 : 14 }),
  ecmwf: (i: number) => ({ temperature: i === 15 ? 14.2 : 14.5 }),
};

describe('divergenceCards, la température', () => {
  it('dit l’heure du plus grand écart, son ampleur et les deux modèles avec leur valeur', () => {
    const card = cardFor(cardsOf(TEMPERATURE_GAP), 'temperature');
    expect(card.title).toBe('Température');
    expect(card.headline).toBe(
      'Plus grand écart lundi 15h\u00a0: 3,4\u00a0°C entre ECMWF IFS (14,2\u00a0°C) et AROME (10,8\u00a0°C).',
    );
    expect(card.hourLabel).toBe('lundi 15h');
  });

  it('range les modèles du plus haut au plus bas, avec leur maille', () => {
    const card = cardFor(cardsOf(TEMPERATURE_GAP), 'temperature');
    expect(card.rows).toEqual([
      { model: 'ecmwf', label: 'ECMWF IFS', mesh: '25 km', value: '14,2\u00a0°C' },
      { model: 'arome', label: 'AROME', mesh: '1,3 km', value: '10,8\u00a0°C' },
    ]);
  });

  it('écrit un écart qui se retrouve en soustrayant les valeurs affichées', () => {
    // 14,25 s'affiche 14,3 et 10,84 s'affiche 10,8 : l'écart affiché est donc 3,5, pas 3,4.
    const card = cardFor(
      cardsOf({
        arome: () => ({ temperature: 10.84 }),
        ecmwf: () => ({ temperature: 14.25 }),
      }),
      'temperature',
    );
    expect(card.headline).toContain('3,5\u00a0°C');
    expect(card.headline).toContain('(14,3\u00a0°C)');
    expect(card.headline).toContain('(10,8\u00a0°C)');
  });

  it('écrit un signe moins typographique pour une valeur négative', () => {
    const card = cardFor(
      cardsOf({
        arome: () => ({ temperature: -3.2 }),
        ecmwf: () => ({ temperature: 0.4 }),
      }),
      'temperature',
    );
    expect(card.rows.map((r) => r.value)).toEqual(['0,4\u00a0°C', '\u22123,2\u00a0°C']);
    expect(card.headline).toContain('3,6\u00a0°C');
  });

  it('nomme la plus haute température annoncée sur la fenêtre, avec son modèle', () => {
    const card = cardFor(
      cardsOf({
        arome: (i) => ({ temperature: i === 7 ? 19.4 : 14 }),
        ecmwf: () => ({ temperature: 15 }),
      }),
      'temperature',
    );
    expect(card.peak).toBe(
      'Plus haute température annoncée sur 24\u00a0h\u00a0: 19,4\u00a0°C, selon AROME.',
    );
  });

  it('dit la durée réellement regardée quand la série s’arrête avant', () => {
    const card = cardFor(cardsOf(TEMPERATURE_GAP, { hours: 6 }), 'temperature');
    expect(card.peak).toContain('sur 6\u00a0h');
  });
});

describe('divergenceCards, ils s’accordent', () => {
  const AGREE = {
    arome: () => ({ temperature: 14, windSpeed: 12, precipitation: 0 }),
    ecmwf: () => ({ temperature: 14.04, windSpeed: 12, precipitation: 0 }),
  };

  it('le dit sans inventer un écart, sans tableau ni mesure locale', () => {
    const card = cardFor(cardsOf(AGREE), 'temperature');
    expect(card.agreement).toBe(true);
    expect(card.headline).toBe('Les modèles s’accordent à moins de 0,1\u00a0°C sur 24\u00a0h.');
    expect(card.rows).toEqual([]);
    expect(card.rain).toBeNull();
    expect(card.record).toBeNull();
  });

  it('garde la plus haute valeur annoncée, qui reste utile', () => {
    const card = cardFor(cardsOf(AGREE), 'temperature');
    expect(card.peak).toContain('14,0\u00a0°C');
  });

  it('garde un tableau et un écart dès qu’un dixième sépare deux modèles', () => {
    const card = cardFor(
      cardsOf({
        arome: () => ({ temperature: 14 }),
        ecmwf: () => ({ temperature: 14.1 }),
      }),
      'temperature',
    );
    expect(card.agreement).toBe(false);
    expect(card.headline).toContain('0,1\u00a0°C entre ECMWF');
  });
});

describe('divergenceCards, le vent', () => {
  const WIND = {
    arome: () => ({ windSpeed: 30.4 }),
    icon_d2: () => ({ windSpeed: 12.6 }),
  };

  it('suit l’unité choisie : km/h par défaut', () => {
    const card = cardFor(cardsOf(WIND), 'wind');
    expect(card.title).toBe('Vent');
    expect(card.headline).toBe(
      'Plus grand écart lundi 00h\u00a0: 17,8\u00a0km/h entre AROME (30,4\u00a0km/h) et ICON-D2 (12,6\u00a0km/h).',
    );
  });

  it('suit l’unité choisie : nœuds, valeurs et écart convertis', () => {
    const card = cardFor(cardsOf(WIND, { windUnit: 'kt' }), 'wind');
    // 30,4 km/h = 16,4 kt ; 12,6 km/h = 6,8 kt ; écart affiché 9,6 kt.
    expect(card.rows.map((r) => r.value)).toEqual(['16,4\u00a0kt', '6,8\u00a0kt']);
    expect(card.headline).toContain('9,6\u00a0kt entre AROME');
    expect(card.peak).toBe(
      'Vent moyen le plus fort annoncé sur 24\u00a0h\u00a0: 16,4\u00a0kt, selon AROME.',
    );
  });
});

describe('divergenceCards, la pluie', () => {
  const RAIN = {
    arome: (i: number) => ({ precipitation: i === 15 ? 1.2 : 0 }),
    icon_d2: (i: number) => ({ precipitation: i === 15 ? 0.4 : 0 }),
    arpege: () => ({ precipitation: 0 }),
    gfs: () => ({ precipitation: 0.1 }),
  };

  it('dit quels modèles annoncent de la pluie et lesquels n’en annoncent pas', () => {
    const card = cardFor(cardsOf(RAIN), 'precipitation');
    expect(card.title).toBe('Précipitations');
    expect(card.rain).toBe(
      'À cette heure, AROME et ICON-D2 annoncent de la pluie (0,2\u00a0mm ou plus)\u00a0; GFS et ARPEGE n’en annoncent pas.',
    );
  });

  it('accorde le verbe avec un seul modèle de chaque côté', () => {
    const card = cardFor(
      cardsOf({
        arome: (i) => ({ precipitation: i === 15 ? 1.2 : 0 }),
        arpege: () => ({ precipitation: 0 }),
      }),
      'precipitation',
    );
    expect(card.rain).toBe(
      'À cette heure, AROME annonce de la pluie (0,2\u00a0mm ou plus)\u00a0; ARPEGE n’en annonce pas.',
    );
  });

  it('énumère trois modèles avec des virgules puis « et »', () => {
    const card = cardFor(
      cardsOf({
        arome: () => ({ precipitation: 1 }),
        icon_d2: () => ({ precipitation: 0.8 }),
        arpege: () => ({ precipitation: 0.5 }),
        gfs: () => ({ precipitation: 0 }),
      }),
      'precipitation',
    );
    expect(card.rain).toContain('AROME, ICON-D2 et ARPEGE annoncent de la pluie');
  });

  it('ne dit rien du partage quand tous les modèles sont du même côté', () => {
    const card = cardFor(
      cardsOf({
        arome: () => ({ precipitation: 2.4 }),
        arpege: () => ({ precipitation: 1.2 }),
      }),
      'precipitation',
    );
    expect(card.rain).toBeNull();
    expect(card.headline).toContain(
      '1,2\u00a0mm entre AROME (2,4\u00a0mm) et ARPEGE (1,2\u00a0mm)',
    );
  });

  it('nomme la plus forte pluie d’une heure annoncée sur la fenêtre', () => {
    const card = cardFor(cardsOf(RAIN), 'precipitation');
    expect(card.peak).toBe(
      'Plus forte pluie annoncée sur 24\u00a0h\u00a0: 1,2\u00a0mm en une heure, selon AROME.',
    );
  });

  it('ne parle pas de partage pour la température ni pour le vent', () => {
    const cards = cardsOf({
      arome: () => ({ temperature: 14, windSpeed: 12 }),
      arpege: () => ({ temperature: 16, windSpeed: 30 }),
    });
    expect(cardFor(cards, 'temperature').rain).toBeNull();
    expect(cardFor(cards, 'wind').rain).toBeNull();
  });
});

describe('divergenceCards, la pluie, selon ce que les modèles annoncent', () => {
  const RAIN = {
    arome: (i: number) => ({ precipitation: i === 15 ? 1.2 : 0 }),
    icon_d2: (i: number) => ({ precipitation: i === 15 ? 0.4 : 0 }),
    arpege: () => ({ precipitation: 0 }),
    gfs: () => ({ precipitation: 0.1 }),
  };

  it('garde les mots d’avant pour la pluie, pour le sec et sans phase', () => {
    const before = cardFor(cardsOf(RAIN), 'precipitation');
    for (const phase of ['dry', 'rain'] as const) {
      expect(cardFor(cardsOf(RAIN, { phase }), 'precipitation')).toEqual(before);
    }
    expect(before.rain).toContain('annoncent de la pluie (0,2\u00a0mm ou plus)');
    expect(before.peak).toBe(
      'Plus forte pluie annoncée sur 24\u00a0h\u00a0: 1,2\u00a0mm en une heure, selon AROME.',
    );
  });

  it('dit précipitations, en millimètres d’eau, quand ils annoncent de la neige ou un mélange', () => {
    for (const phase of ['snow', 'mixed', 'unknown'] as const) {
      const card = cardFor(cardsOf(RAIN, { phase }), 'precipitation');
      expect(card.rain).toBe(
        'À cette heure, AROME et ICON-D2 annoncent des précipitations (0,2\u00a0mm d’eau ou plus)\u00a0; GFS et ARPEGE n’en annoncent pas.',
      );
      expect(card.peak).toBe(
        'Plus fortes précipitations annoncées sur 24\u00a0h\u00a0: 1,2\u00a0mm d’eau en une heure, selon AROME.',
      );
      expect(card.headline).toBe(
        'Plus grand écart lundi 15h\u00a0: 1,2\u00a0mm d’eau entre AROME (1,2\u00a0mm d’eau) et ARPEGE (0,0\u00a0mm d’eau).',
      );
      expect(card.rows.map((row) => row.value)).toEqual([
        '1,2\u00a0mm d’eau',
        '0,4\u00a0mm d’eau',
        '0,1\u00a0mm d’eau',
        '0,0\u00a0mm d’eau',
      ]);
    }
  });

  it('accorde le verbe avec un seul modèle de chaque côté', () => {
    const card = cardFor(
      cardsOf(
        {
          arome: (i) => ({ precipitation: i === 15 ? 1.2 : 0 }),
          arpege: () => ({ precipitation: 0 }),
        },
        { phase: 'snow' },
      ),
      'precipitation',
    );
    expect(card.rain).toBe(
      'À cette heure, AROME annonce des précipitations (0,2\u00a0mm d’eau ou plus)\u00a0; ARPEGE n’en annonce pas.',
    );
  });

  it('dit les modèles d’accord en millimètres d’eau, et ne change ni la température ni le vent', () => {
    const agree = cardFor(
      cardsOf(
        { arome: () => ({ precipitation: 1 }), arpege: () => ({ precipitation: 1 }) },
        { phase: 'snow' },
      ),
      'precipitation',
    );
    expect(agree.headline).toBe(
      'Les modèles s’accordent à moins de 0,1\u00a0mm d’eau sur 24\u00a0h.',
    );
    const cards = cardsOf({ ...TEMPERATURE_GAP }, { phase: 'snow' });
    expect(cardFor(cards, 'temperature').headline).toContain('3,4\u00a0°C entre ECMWF IFS');
  });

  it('garde le renvoi vers la colonne « Pluie ou sec J+1 » de la fiabilité, qui ne mesure que la pluie', () => {
    const card = cardFor(cardsOf(RAIN, { phase: 'snow' }), 'precipitation');
    expect(card.record?.text).toContain('« Pluie ou sec J+1 »');
  });
});

describe('divergenceCards, l’erreur passée de ces deux modèles', () => {
  const ready = (verifications: readonly ModelVerification[]): VerificationInput => ({
    status: 'ready',
    verifications,
  });

  it('rend l’erreur moyenne de la veille de chacun, dans l’ordre du tableau, sur des mesures', () => {
    const card = cardFor(
      cardsOf(TEMPERATURE_GAP, {
        verification: ready([
          verification('ecmwf', 'temperature', 1.8),
          verification('arome', 'temperature', 1.1),
        ]),
      }),
      'temperature',
    );
    expect(card.record).toEqual({
      text: 'Ici, la prévision de la veille s’est écartée en moyenne de 1,8\u00a0°C pour ECMWF IFS et de 1,1\u00a0°C pour AROME, d’après les mesures de la station.',
      provenance: 'observed',
    });
  });

  it('dit « estimation » quand la référence n’est pas une mesure, et ce que cela change pour ECMWF', () => {
    const card = cardFor(
      cardsOf(TEMPERATURE_GAP, {
        verification: ready([
          verification('ecmwf', 'temperature', 1.2, { reference: 'estimated' }),
          verification('arome', 'temperature', 1.1, { reference: 'estimated' }),
        ]),
      }),
      'temperature',
    );
    expect(card.record?.provenance).toBe('estimated');
    expect(card.record?.text).toContain(
      'd’après la réanalyse ERA5, une estimation et non une mesure',
    );
    expect(card.record?.text).toContain('ERA5 vient de l’ECMWF : elle avantage ce modèle.');
  });

  it('ne parle pas d’ECMWF quand il n’est pas comparé', () => {
    const card = cardFor(
      cardsOf(
        {
          arome: () => ({ temperature: 10 }),
          icon_d2: () => ({ temperature: 13 }),
        },
        {
          verification: ready([
            verification('arome', 'temperature', 1.1, { reference: 'estimated' }),
            verification('icon_d2', 'temperature', 1.4, { reference: 'estimated' }),
          ]),
        },
      ),
      'temperature',
    );
    expect(card.record?.text).not.toContain('ECMWF');
  });

  it('convertit l’erreur moyenne du vent dans l’unité choisie', () => {
    const card = cardFor(
      cardsOf(
        {
          arome: () => ({ windSpeed: 30 }),
          icon_d2: () => ({ windSpeed: 12 }),
        },
        {
          windUnit: 'kt',
          verification: ready([
            verification('arome', 'wind', 3.7),
            verification('icon_d2', 'wind', 5.6),
          ]),
        },
      ),
      'wind',
    );
    expect(card.record?.text).toContain('2,0\u00a0kt pour AROME et de 3,0\u00a0kt pour ICON-D2');
  });

  it('dit qu’il manque des jours quand un des deux modèles n’a pas assez de vérification', () => {
    const card = cardFor(
      cardsOf(TEMPERATURE_GAP, {
        verification: ready([
          verification('ecmwf', 'temperature', 1.8),
          verification('arome', 'temperature', null),
        ]),
      }),
      'temperature',
    );
    expect(card.record).toEqual({
      text: 'Pas encore assez de jours de vérification ici pour dire lequel de ces deux modèles s’est le moins écarté du réel.',
      provenance: null,
    });
  });

  it('renvoie la pluie au tableau « Pluie ou sec » de la fiabilité', () => {
    const card = cardFor(
      cardsOf(
        {
          arome: () => ({ precipitation: 1 }),
          arpege: () => ({ precipitation: 0 }),
        },
        { verification: ready([]) },
      ),
      'precipitation',
    );
    expect(card.record).toEqual({
      text: 'Pour la pluie, la colonne « Pluie ou sec J+1 » de la fiabilité dit ce que chaque modèle a donné ici.',
      provenance: null,
    });
  });

  it('dit que la vérification est en cours, puis qu’elle est indisponible', () => {
    const pending = cardFor(cardsOf(TEMPERATURE_GAP, { verification: PENDING }), 'temperature');
    expect(pending.record).toEqual({
      text: 'Erreur passée de ces modèles\u00a0: vérification locale en cours.',
      provenance: null,
    });
    const unavailable = cardFor(
      cardsOf(TEMPERATURE_GAP, { verification: { status: 'unavailable' } }),
      'temperature',
    );
    expect(unavailable.record).toEqual({
      text: 'Erreur passée de ces modèles\u00a0: vérification locale indisponible.',
      provenance: null,
    });
  });
});

describe('divergenceCards, rien à comparer', () => {
  it('ne rend aucune carte quand moins de deux modèles répondent', () => {
    expect(cardsOf({ arome: () => ({}) })).toEqual([]);
  });

  it('ne rend que les grandeurs que deux modèles au moins donnent', () => {
    const cards = cardsOf({
      arome: () => ({ windSpeed: null }),
      arpege: () => ({ windSpeed: 20 }),
    });
    expect(cards.map((c) => c.variable)).toEqual(['temperature', 'precipitation']);
  });
});
