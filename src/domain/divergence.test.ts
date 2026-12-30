import { describe, expect, it } from 'vitest';
import { buildBundle, buildHourlyTimeline } from '../../tests/factories';
import type { HourlyValues } from '../../tests/factories';
import {
  DIVERGENCE_HORIZON_HOURS,
  divergenceOutlook,
  divergencePhase,
  localTrackRecord,
} from './divergence';
import type { ModelVerification } from './reliability';
import type { ModelId, WeatherVariable } from './types';

const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 48);

/** Valeurs de chaque modele, heure par heure : `byModel[modele][heure]`, sinon le defaut du modele. */
function bundleOf(
  byModel: Partial<Record<ModelId, (index: number) => HourlyValues>>,
  timeline: readonly string[] = TIMELINE,
) {
  return buildBundle({
    timeline,
    models: Object.keys(byModel) as ModelId[],
    values: (model, index) => byModel[model]?.(index) ?? {},
  });
}

describe('divergenceOutlook, la fenêtre', () => {
  it(`regarde ${DIVERGENCE_HORIZON_HOURS} heures à partir de maintenant`, () => {
    // L'écart est énorme avant « maintenant » et après la fenêtre, nul dedans : seul le dedans compte.
    const bundle = bundleOf({
      arome: (i) => ({ temperature: i < 5 || i >= 29 ? 30 : 14 }),
      arpege: () => ({ temperature: 14 }),
    });
    const outlook = divergenceOutlook(bundle, 5);
    expect(outlook.fromIndex).toBe(5);
    expect(outlook.toIndex).toBe(5 + DIVERGENCE_HORIZON_HOURS);
    expect(outlook.variables.find((v) => v.variable === 'temperature')?.spread).toBe(0);
  });

  it('s’arrête au bout de la série', () => {
    const outlook = divergenceOutlook(
      bundleOf({ arome: () => ({}), arpege: () => ({}) }, TIMELINE.slice(0, 30)),
      20,
    );
    expect(outlook.toIndex).toBe(30);
  });

  it('commence à la première heure quand « maintenant » précède la série', () => {
    const outlook = divergenceOutlook(bundleOf({ arome: () => ({}), arpege: () => ({}) }), -3);
    expect(outlook.fromIndex).toBe(0);
    expect(outlook.toIndex).toBe(DIVERGENCE_HORIZON_HOURS);
  });

  it('ne rend rien quand « maintenant » est au-delà de la série', () => {
    const outlook = divergenceOutlook(bundleOf({ arome: () => ({}), arpege: () => ({}) }), 60);
    expect(outlook.variables).toEqual([]);
  });

  it('accepte une autre durée', () => {
    const outlook = divergenceOutlook(bundleOf({ arome: () => ({}), arpege: () => ({}) }), 0, 6);
    expect(outlook.toIndex).toBe(6);
  });
});

describe('divergenceOutlook, le plus grand écart', () => {
  it('trouve l’heure du plus grand écart de température et nomme les deux modèles qui le font', () => {
    const bundle = bundleOf({
      arome: (i) => ({ temperature: i === 15 ? 10.8 : 14 }),
      ecmwf: (i) => ({ temperature: i === 15 ? 14.2 : 14.5 }),
      arpege: () => ({ temperature: 13 }),
    });
    const temperature = divergenceOutlook(bundle, 0).variables.find(
      (v) => v.variable === 'temperature',
    );
    expect(temperature?.index).toBe(15);
    expect(temperature?.time).toBe('2026-09-28T15:00');
    expect(temperature?.spread).toBeCloseTo(3.4, 5);
    expect(temperature?.highest).toEqual({ model: 'ecmwf', value: 14.2 });
    expect(temperature?.lowest).toEqual({ model: 'arome', value: 10.8 });
  });

  it('range les lectures de la plus haute à la plus basse, à égalité dans l’ordre du catalogue', () => {
    const bundle = bundleOf({
      gfs: () => ({ temperature: 12 }),
      arome: () => ({ temperature: 12 }),
      ecmwf: () => ({ temperature: 15 }),
    });
    const temperature = divergenceOutlook(bundle, 0).variables.find(
      (v) => v.variable === 'temperature',
    );
    expect(temperature?.readings.map((r) => r.model)).toEqual(['ecmwf', 'arome', 'gfs']);
    expect(temperature?.modelCount).toBe(3);
  });

  it('prend la première heure quand deux heures ont le même écart', () => {
    const bundle = bundleOf({
      arome: (i) => ({ temperature: i === 4 || i === 9 ? 10 : 14 }),
      arpege: () => ({ temperature: 14 }),
    });
    const temperature = divergenceOutlook(bundle, 0).variables.find(
      (v) => v.variable === 'temperature',
    );
    expect(temperature?.index).toBe(4);
  });

  it('retient la lecture la plus haute de la fenêtre, tous modèles confondus', () => {
    const bundle = bundleOf({
      arome: (i) => ({ precipitation: i === 7 ? 2.4 : 0 }),
      arpege: () => ({ precipitation: 0.1 }),
    });
    const rain = divergenceOutlook(bundle, 0).variables.find((v) => v.variable === 'precipitation');
    expect(rain?.peak).toEqual({ model: 'arome', value: 2.4 });
  });

  it('range le vent et la pluie comme la température', () => {
    const bundle = bundleOf({
      arome: () => ({ windSpeed: 30, precipitation: 0 }),
      icon_d2: () => ({ windSpeed: 12, precipitation: 1.2 }),
    });
    const outlook = divergenceOutlook(bundle, 0);
    expect(outlook.variables.map((v) => v.variable)).toEqual([
      'temperature',
      'wind',
      'precipitation',
    ]);
    const wind = outlook.variables.find((v) => v.variable === 'wind');
    expect(wind?.spread).toBe(18);
    expect(wind?.highest.model).toBe('arome');
    expect(wind?.lowest.model).toBe('icon_d2');
  });
});

describe('divergenceOutlook, une valeur absente n’est pas un zéro', () => {
  it('écarte un modèle sans valeur à l’heure, sans le compter comme 0', () => {
    const bundle = bundleOf({
      arome: () => ({ temperature: 14 }),
      arpege: () => ({ temperature: 15 }),
      // Si cette absence valait 0, l'écart serait de 15 °C.
      gfs: () => ({ temperature: null }),
    });
    const temperature = divergenceOutlook(bundle, 0).variables.find(
      (v) => v.variable === 'temperature',
    );
    expect(temperature?.spread).toBe(1);
    expect(temperature?.modelCount).toBe(2);
    expect(temperature?.readings.map((r) => r.model)).not.toContain('gfs');
  });

  it('ne compare pas une heure où un seul modèle répond', () => {
    const bundle = bundleOf({
      arome: () => ({ temperature: 20 }),
      arpege: (i) => ({ temperature: i === 3 ? 10 : null }),
    });
    const temperature = divergenceOutlook(bundle, 0).variables.find(
      (v) => v.variable === 'temperature',
    );
    // Seule l'heure 3 a deux modèles : c'est la seule comparable.
    expect(temperature?.index).toBe(3);
    expect(temperature?.spread).toBe(10);
  });

  it('saute une heure où aucun modèle ne répond', () => {
    const bundle = bundleOf({
      arome: (i) => ({ temperature: i === 2 ? null : 14 }),
      arpege: (i) => ({ temperature: i === 2 ? null : 14 + (i === 6 ? 2 : 0) }),
    });
    const temperature = divergenceOutlook(bundle, 0).variables.find(
      (v) => v.variable === 'temperature',
    );
    expect(temperature?.index).toBe(6);
    expect(temperature?.spread).toBe(2);
  });

  it('omet une grandeur que moins de deux modèles donnent', () => {
    const bundle = bundleOf({
      arome: () => ({ windSpeed: 20 }),
      arpege: () => ({ windSpeed: null }),
    });
    const variables = divergenceOutlook(bundle, 0).variables.map((v) => v.variable);
    expect(variables).not.toContain('wind');
    expect(variables).toContain('temperature');
  });

  it('ne rend aucune grandeur quand un seul modèle répond', () => {
    expect(divergenceOutlook(bundleOf({ arome: () => ({}) }), 0).variables).toEqual([]);
  });

  it('ignore un modèle absent de la série', () => {
    const bundle = bundleOf({ arome: () => ({}), arpege: () => ({}) });
    const withoutGfs = divergenceOutlook(bundle, 0).variables[0];
    expect(withoutGfs?.readings.map((r) => r.model)).toEqual(['arome', 'arpege']);
  });
});

describe('divergenceOutlook, la pluie qui se partage', () => {
  it('dit quels modèles annoncent de la pluie et lesquels non, à l’heure du plus grand écart', () => {
    const bundle = bundleOf({
      arome: (i) => ({ precipitation: i === 15 ? 1.2 : 0 }),
      icon_d2: (i) => ({ precipitation: i === 15 ? 0.4 : 0 }),
      arpege: () => ({ precipitation: 0 }),
      gfs: () => ({ precipitation: 0.1 }),
    });
    const rain = divergenceOutlook(bundle, 0).variables.find((v) => v.variable === 'precipitation');
    expect(rain?.index).toBe(15);
    // Dans l'ordre des lectures : de la plus haute à la plus basse.
    expect(rain?.rainSplit).toEqual({ wet: ['arome', 'icon_d2'], dry: ['gfs', 'arpege'] });
  });

  it('ne partage rien quand tous les modèles sont du même côté du seuil', () => {
    const bundle = bundleOf({
      arome: () => ({ precipitation: 2.4 }),
      arpege: () => ({ precipitation: 1.2 }),
    });
    const rain = divergenceOutlook(bundle, 0).variables.find((v) => v.variable === 'precipitation');
    expect(rain?.rainSplit).toBeNull();
  });

  it('ne partage rien quand aucun modèle n’annonce de pluie', () => {
    const bundle = bundleOf({
      arome: () => ({ precipitation: 0 }),
      arpege: () => ({ precipitation: 0.1 }),
    });
    const rain = divergenceOutlook(bundle, 0).variables.find((v) => v.variable === 'precipitation');
    expect(rain?.rainSplit).toBeNull();
  });

  it('ne parle de pluie ni pour la température ni pour le vent', () => {
    const outlook = divergenceOutlook(bundleOf({ arome: () => ({}), arpege: () => ({}) }), 0);
    for (const variable of outlook.variables) {
      if (variable.variable !== 'precipitation') {
        expect(variable.rainSplit).toBeNull();
      }
    }
  });
});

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

describe('divergencePhase, ce que les modèles annoncent sur la fenêtre', () => {
  const RAIN = { precipitation: 1.2, snowfall: 0, weatherCode: 61 } as const;
  // 1,2 mm d'eau pour 0,84 cm de neige : toute l'eau est tombee en neige (0,7 cm par mm).
  const SNOW = { precipitation: 1.2, snowfall: 0.84, weatherCode: 73 } as const;

  const phaseOf = (
    byModel: Partial<Record<ModelId, (index: number) => HourlyValues>>,
    nowIndex = 0,
  ): string => {
    const bundle = bundleOf(byModel);
    return divergencePhase(bundle, divergenceOutlook(bundle, nowIndex));
  };

  it('dit sec quand aucun modèle n’annonce rien', () => {
    expect(phaseOf({ arome: () => ({}), arpege: () => ({}) })).toBe('dry');
  });

  it('dit pluie quand les modèles n’annoncent que de la pluie', () => {
    expect(phaseOf({ arome: (i) => (i === 15 ? RAIN : {}), arpege: () => ({}) })).toBe('rain');
  });

  it('dit neige quand les modèles n’annoncent que de la neige', () => {
    expect(
      phaseOf({ arome: (i) => (i === 15 ? SNOW : {}), arpege: (i) => (i === 15 ? SNOW : {}) }),
    ).toBe('snow');
  });

  it('dit mélange dès qu’un modèle annonce de la pluie et un autre de la neige', () => {
    expect(
      phaseOf({ arome: (i) => (i === 15 ? RAIN : {}), gfs: (i) => (i === 16 ? SNOW : {}) }),
    ).toBe('mixed');
  });

  it('compte tous les modèles : un seul qui annonce de la neige suffit à la dire', () => {
    expect(
      phaseOf({ arome: () => ({}), arpege: () => ({}), gfs: (i) => (i === 3 ? SNOW : {}) }),
    ).toBe('snow');
  });

  it('ne lit que la fenêtre : ni avant maintenant, ni après la dernière heure', () => {
    const snowOutside = (i: number): HourlyValues => (i === 2 || i === 40 ? SNOW : {});
    expect(phaseOf({ arome: snowOutside, arpege: snowOutside }, 5)).toBe('dry');
  });

  it('dit inconnue quand une heure mouillée ne dit pas ce qui tombe, et sans aucun modèle', () => {
    const noPhase = { precipitation: 1.2, snowfall: null, weatherCode: null } as const;
    expect(phaseOf({ arome: (i) => (i === 15 ? noPhase : {}), arpege: () => ({}) })).toBe(
      'unknown',
    );
    expect(phaseOf({})).toBe('unknown');
  });
});

describe('localTrackRecord', () => {
  it('rend l’erreur moyenne de chaque modèle comparé, dans l’ordre demandé', () => {
    const record = localTrackRecord(
      [verification('arome', 'temperature', 1.1), verification('ecmwf', 'temperature', 1.8)],
      'temperature',
      ['ecmwf', 'arome'],
    );
    expect(record?.entries).toEqual([
      { model: 'ecmwf', mae: 1.8, sampleCount: 30 },
      { model: 'arome', mae: 1.1, sampleCount: 30 },
    ]);
    expect(record?.reference).toBe('observed');
  });

  it('ne dit rien si un des modèles n’a pas encore assez de jours', () => {
    expect(
      localTrackRecord(
        [verification('arome', 'temperature', 1.1), verification('ecmwf', 'temperature', null)],
        'temperature',
        ['arome', 'ecmwf'],
      ),
    ).toBeNull();
  });

  it('ne dit rien si un des modèles n’a aucune vérification', () => {
    expect(
      localTrackRecord([verification('arome', 'temperature', 1.1)], 'temperature', [
        'arome',
        'ecmwf',
      ]),
    ).toBeNull();
  });

  it('ne lit que les prévisions de la veille, pour la grandeur demandée', () => {
    const record = localTrackRecord(
      [
        verification('arome', 'temperature', 9, { leadDays: 3 }),
        verification('arome', 'wind', 7),
        verification('arome', 'temperature', 1.1),
        verification('ecmwf', 'temperature', 1.8),
      ],
      'temperature',
      ['arome', 'ecmwf'],
    );
    expect(record?.entries.map((e) => e.mae)).toEqual([1.1, 1.8]);
  });

  it('dit « estimé » dès qu’une des références n’est pas une mesure', () => {
    const record = localTrackRecord(
      [
        verification('arome', 'temperature', 1.1),
        verification('ecmwf', 'temperature', 1.8, { reference: 'estimated' }),
      ],
      'temperature',
      ['arome', 'ecmwf'],
    );
    expect(record?.reference).toBe('estimated');
  });

  it('ne note pas la pluie par une erreur moyenne en millimètres', () => {
    expect(
      localTrackRecord(
        [verification('arome', 'precipitation', 0.2), verification('ecmwf', 'precipitation', 0.3)],
        'precipitation',
        ['arome', 'ecmwf'],
      ),
    ).toBeNull();
  });

  it('ne dit rien sans modèle à comparer', () => {
    expect(localTrackRecord([], 'temperature', [])).toBeNull();
  });
});
