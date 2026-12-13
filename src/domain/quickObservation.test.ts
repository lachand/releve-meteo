import { describe, expect, it } from 'vitest';
import { buildBundle, buildHourlyTimeline } from '../../tests/factories';
import {
  QUICK_OBSERVATIONS,
  isQuickObservation,
  makeObservation,
  mergeObservations,
  modelSaid,
  removeObservation,
  snapshotModels,
  summarizeObservations,
  upsertObservation,
  verdictOf,
} from './quickObservation';
import type { ModelSnapshot, ObservedNature, QuickObservation } from './quickObservation';
import type { ModelId } from './types';

const timeline = buildHourlyTimeline('2026-09-28T00:00', 48);

function snapshot(
  model: ModelId,
  values: Partial<Omit<ModelSnapshot, 'model'>> = {},
): ModelSnapshot {
  return {
    model,
    precipitation: 0,
    snowfall: 0,
    visibility: 20000,
    weatherCode: 1,
    ...values,
  };
}

function observation(
  nature: ObservedNature,
  models: readonly ModelSnapshot[],
  options: { placeId?: string; hour?: string; takenAt?: number } = {},
): QuickObservation {
  const placeId = options.placeId ?? '45.7578:4.8320';
  const hour = options.hour ?? '2026-09-28T16:00';
  return {
    id: `${placeId}|${hour}`,
    placeId,
    takenAt: options.takenAt ?? 1,
    hour,
    nature,
    models,
  };
}

describe('seuils', () => {
  it('nomme les seuils qui disent ce que veut dire « il pleut », « brouillard », « neige »', () => {
    expect(QUICK_OBSERVATIONS.rainMm).toBe(0.1);
    expect(QUICK_OBSERVATIONS.fogVisibilityM).toBe(1000);
    expect(QUICK_OBSERVATIONS.snowCm).toBe(0.1);
    expect(QUICK_OBSERVATIONS.minToConclude).toBe(8);
  });
});

describe('modelSaid', () => {
  it('pluie : au moins 0,1 mm dans l’heure ; en dessous, non ; sans valeur, on ne sait pas', () => {
    expect(modelSaid(snapshot('arome', { precipitation: 0.1 }), 'rain')).toBe('yes');
    expect(modelSaid(snapshot('arome', { precipitation: 3 }), 'rain')).toBe('yes');
    expect(modelSaid(snapshot('arome', { precipitation: 0.09 }), 'rain')).toBe('no');
    expect(modelSaid(snapshot('arome', { precipitation: 0 }), 'rain')).toBe('no');
    expect(modelSaid(snapshot('arome', { precipitation: null }), 'rain')).toBe('unknown');
  });

  it('brouillard : visibilité sous 1 000 m, ou code 45 ou 48', () => {
    expect(modelSaid(snapshot('icon_d2', { visibility: 999 }), 'fog')).toBe('yes');
    expect(modelSaid(snapshot('icon_d2', { visibility: 1000 }), 'fog')).toBe('no');
    expect(modelSaid(snapshot('icon_d2', { visibility: 20000, weatherCode: 45 }), 'fog')).toBe(
      'yes',
    );
    expect(modelSaid(snapshot('icon_d2', { visibility: null, weatherCode: 48 }), 'fog')).toBe(
      'yes',
    );
    // Une seule des deux valeurs suffit pour dire non quand elle ne montre pas de brouillard.
    expect(modelSaid(snapshot('icon_d2', { visibility: 5000, weatherCode: null }), 'fog')).toBe(
      'no',
    );
    expect(modelSaid(snapshot('icon_d2', { visibility: null, weatherCode: 3 }), 'fog')).toBe('no');
    expect(modelSaid(snapshot('icon_d2', { visibility: null, weatherCode: null }), 'fog')).toBe(
      'unknown',
    );
  });

  it('neige : au moins 0,1 cm dans l’heure, ou code 71 à 77, 85 ou 86', () => {
    expect(modelSaid(snapshot('arpege', { snowfall: 0.1 }), 'snow')).toBe('yes');
    expect(modelSaid(snapshot('arpege', { snowfall: 0.09 }), 'snow')).toBe('no');
    for (const code of [71, 73, 75, 77, 85, 86]) {
      expect(modelSaid(snapshot('arpege', { snowfall: 0, weatherCode: code }), 'snow')).toBe('yes');
    }
    for (const code of [3, 61, 70, 78, 80, 84, 87]) {
      expect(modelSaid(snapshot('arpege', { snowfall: 0, weatherCode: code }), 'snow')).toBe('no');
    }
    expect(modelSaid(snapshot('arpege', { snowfall: null, weatherCode: 3 }), 'snow')).toBe('no');
    expect(modelSaid(snapshot('arpege', { snowfall: null, weatherCode: null }), 'snow')).toBe(
      'unknown',
    );
  });

  it('sec se lit comme l’absence de pluie : la même valeur que « pluie »', () => {
    expect(modelSaid(snapshot('gfs', { precipitation: 0.5 }), 'dry')).toBe('yes');
    expect(modelSaid(snapshot('gfs', { precipitation: 0 }), 'dry')).toBe('no');
    expect(modelSaid(snapshot('gfs', { precipitation: null }), 'dry')).toBe('unknown');
  });
});

describe('verdictOf', () => {
  it('pluie vue : juste si le modèle annonçait de la pluie, faux sinon', () => {
    expect(verdictOf(snapshot('arome', { precipitation: 0.8 }), 'rain')).toBe('right');
    expect(verdictOf(snapshot('arome', { precipitation: 0 }), 'rain')).toBe('wrong');
  });

  it('sec vu : juste si le modèle annonçait de l’eau en moins de 0,1 mm, faux s’il annonçait de la pluie', () => {
    expect(verdictOf(snapshot('arome', { precipitation: 0 }), 'dry')).toBe('right');
    expect(verdictOf(snapshot('arome', { precipitation: 0.09 }), 'dry')).toBe('right');
    expect(verdictOf(snapshot('arome', { precipitation: 0.4 }), 'dry')).toBe('wrong');
  });

  it('une valeur absente est « non noté », jamais « sec » ni « faux »', () => {
    expect(verdictOf(snapshot('arome', { precipitation: null }), 'dry')).toBe('not_noted');
    expect(verdictOf(snapshot('arome', { precipitation: null }), 'rain')).toBe('not_noted');
    expect(verdictOf(snapshot('arome', { visibility: null, weatherCode: null }), 'fog')).toBe(
      'not_noted',
    );
    expect(verdictOf(snapshot('arome', { snowfall: null, weatherCode: null }), 'snow')).toBe(
      'not_noted',
    );
  });

  it('brouillard et neige vus : juste si le modèle l’annonçait', () => {
    expect(verdictOf(snapshot('icon_d2', { visibility: 300 }), 'fog')).toBe('right');
    expect(verdictOf(snapshot('icon_d2', { visibility: 15000 }), 'fog')).toBe('wrong');
    expect(verdictOf(snapshot('icon_d2', { snowfall: 0.6 }), 'snow')).toBe('right');
    expect(verdictOf(snapshot('icon_d2', { snowfall: 0 }), 'snow')).toBe('wrong');
  });
});

describe('snapshotModels', () => {
  it('fige, pour chaque modèle, les quatre valeurs de l’heure, dans l’ordre des modèles', () => {
    const bundle = buildBundle({
      timeline,
      models: ['arpege', 'arome'],
      values: (model, index) =>
        index === 16
          ? {
              precipitation: model === 'arome' ? 0.8 : 0,
              snowfall: 0,
              visibility: model === 'arome' ? 4000 : 20000,
              weatherCode: model === 'arome' ? 61 : 3,
            }
          : {},
    });
    expect(snapshotModels(bundle, 16)).toEqual([
      { model: 'arome', precipitation: 0.8, snowfall: 0, visibility: 4000, weatherCode: 61 },
      { model: 'arpege', precipitation: 0, snowfall: 0, visibility: 20000, weatherCode: 3 },
    ]);
  });

  it('garde une valeur absente à null : jamais zéro', () => {
    const bundle = buildBundle({
      timeline,
      models: ['arome'],
      values: () => ({ precipitation: null, snowfall: null, visibility: null, weatherCode: null }),
    });
    expect(snapshotModels(bundle, 16)).toEqual([
      { model: 'arome', precipitation: null, snowfall: null, visibility: null, weatherCode: null },
    ]);
  });

  it('écarte un modèle qui n’a pas de point à cette heure', () => {
    const bundle = buildBundle({ timeline, models: ['arome', 'icon_d2'] });
    const arome = bundle.series.arome;
    if (arome === undefined) {
      throw new Error('arome manque');
    }
    const shortArome = { ...arome, hourly: arome.hourly.slice(0, 10) };
    const cut = { ...bundle, series: { ...bundle.series, arome: shortArome } };
    expect(snapshotModels(cut, 16).map((entry) => entry.model)).toEqual(['icon_d2']);
  });
});

describe('makeObservation', () => {
  const bundle = buildBundle({ timeline, models: ['arome', 'arpege'] });
  const now = new Date('2026-09-28T13:27:00Z');

  it('fige l’instant, l’heure de « Maintenant » et ce que chaque modèle en disait', () => {
    const result = makeObservation({ bundle, nowIndex: 16, nature: 'rain', now });
    expect(result).not.toBeNull();
    expect(result?.id).toBe('45.4936:5.4708|2026-09-28T16:00');
    expect(result?.placeId).toBe('45.4936:5.4708');
    expect(result?.takenAt).toBe(now.getTime());
    expect(result?.hour).toBe('2026-09-28T16:00');
    expect(result?.nature).toBe('rain');
    expect(result?.models.map((entry) => entry.model)).toEqual(['arome', 'arpege']);
  });

  it('ne note rien sans heure courante ni modèle à cette heure', () => {
    expect(makeObservation({ bundle, nowIndex: -1, nature: 'dry', now })).toBeNull();
    expect(makeObservation({ bundle, nowIndex: 999, nature: 'dry', now })).toBeNull();
    const empty = { ...bundle, series: {} };
    expect(makeObservation({ bundle: empty, nowIndex: 16, nature: 'dry', now })).toBeNull();
  });
});

describe('isQuickObservation', () => {
  const good = observation('rain', [snapshot('arome')]);

  it('reconnaît une observation entière, valeurs absentes comprises', () => {
    expect(isQuickObservation(good)).toBe(true);
    expect(
      isQuickObservation(
        observation('fog', [
          snapshot('arome', {
            precipitation: null,
            snowfall: null,
            visibility: null,
            weatherCode: null,
          }),
        ]),
      ),
    ).toBe(true);
  });

  it('refuse ce qui est abîmé', () => {
    expect(isQuickObservation(null)).toBe(false);
    expect(isQuickObservation('pluie')).toBe(false);
    expect(isQuickObservation({ ...good, nature: 'grele' })).toBe(false);
    expect(isQuickObservation({ ...good, id: 3 })).toBe(false);
    expect(isQuickObservation({ ...good, placeId: undefined })).toBe(false);
    expect(isQuickObservation({ ...good, takenAt: Number.NaN })).toBe(false);
    expect(isQuickObservation({ ...good, takenAt: '12' })).toBe(false);
    expect(isQuickObservation({ ...good, hour: 'hier' })).toBe(false);
    expect(isQuickObservation({ ...good, models: 'arome' })).toBe(false);
    expect(isQuickObservation({ ...good, models: [] })).toBe(false);
    expect(isQuickObservation({ ...good, models: [{ model: 'inconnu' }] })).toBe(false);
    // Un instantane qui n'est pas un objet (null, texte) abime tout l'enregistrement.
    expect(isQuickObservation({ ...good, models: [null] })).toBe(false);
    expect(isQuickObservation({ ...good, models: ['arome'] })).toBe(false);
    expect(
      isQuickObservation({ ...good, models: [{ model: 'arome', precipitation: 0, snowfall: 0 }] }),
    ).toBe(false);
    expect(
      isQuickObservation({
        ...good,
        models: [
          { model: 'arome', precipitation: 'x', snowfall: 0, visibility: 0, weatherCode: 0 },
        ],
      }),
    ).toBe(false);
  });
});

describe('upsertObservation et removeObservation', () => {
  it('une observation par lieu et par heure : la nouvelle remplace l’ancienne, la plus récente en tête', () => {
    const first = observation('dry', [snapshot('arome')], { hour: '2026-09-28T16:00', takenAt: 1 });
    const later = observation('rain', [snapshot('arome')], {
      hour: '2026-09-28T18:00',
      takenAt: 2,
    });
    const corrected = observation('fog', [snapshot('arome')], {
      hour: '2026-09-28T16:00',
      takenAt: 3,
    });
    const list = upsertObservation(upsertObservation([], first), later);
    expect(list.map((entry) => entry.nature)).toEqual(['rain', 'dry']);
    const replaced = upsertObservation(list, corrected);
    expect(replaced).toHaveLength(2);
    expect(replaced.find((entry) => entry.hour === '2026-09-28T16:00')?.nature).toBe('fog');
    // Le tri est par instant, le plus récent d'abord.
    expect(replaced.map((entry) => entry.takenAt)).toEqual([3, 2]);
  });

  it('en garde au plus maxKept, les plus récentes', () => {
    let list: readonly QuickObservation[] = [];
    for (let index = 0; index < QUICK_OBSERVATIONS.maxKept + 5; index += 1) {
      list = upsertObservation(
        list,
        observation('dry', [snapshot('arome')], { hour: `h${index}`, takenAt: index }),
      );
    }
    expect(list).toHaveLength(QUICK_OBSERVATIONS.maxKept);
    expect(list[0]?.takenAt).toBe(QUICK_OBSERVATIONS.maxKept + 4);
    expect(list.some((entry) => entry.takenAt === 0)).toBe(false);
  });

  it('retire une observation par son identifiant, et rien d’autre', () => {
    const a = observation('dry', [snapshot('arome')], { hour: 'a' });
    const b = observation('rain', [snapshot('arome')], { hour: 'b' });
    expect(removeObservation([a, b], a.id)).toEqual([b]);
    expect(removeObservation([a, b], 'inconnu')).toEqual([a, b]);
  });
});

describe('summarizeObservations', () => {
  const rainy = (hour: string, wet: readonly ModelId[], dry: readonly ModelId[]) =>
    observation(
      'rain',
      [
        ...wet.map((model) => snapshot(model, { precipitation: 0.6 })),
        ...dry.map((model) => snapshot(model, { precipitation: 0 })),
      ],
      { hour },
    );
  const dryHour = (hour: string, wet: readonly ModelId[], dry: readonly ModelId[]) =>
    observation(
      'dry',
      [
        ...wet.map((model) => snapshot(model, { precipitation: 0.6 })),
        ...dry.map((model) => snapshot(model, { precipitation: 0 })),
      ],
      { hour },
    );

  it('sans observation, rien n’est compté ni conclu', () => {
    const summary = summarizeObservations([], '45.7578:4.8320');
    expect(summary.total).toBe(0);
    expect(summary.needed).toBe(8);
    expect(summary.remaining).toBe(8);
    expect(summary.models).toEqual([]);
    expect(summary.ranked).toEqual([]);
  });

  it('ne compte que les observations du lieu, par nature', () => {
    const list = [
      rainy('h1', ['arome'], ['arpege']),
      dryHour('h2', [], ['arome', 'arpege']),
      observation('fog', [snapshot('arome', { visibility: 400 })], { hour: 'h3' }),
      { ...rainy('h4', ['arome'], []), placeId: 'ailleurs', id: 'ailleurs|h4' },
    ];
    const summary = summarizeObservations(list, '45.7578:4.8320');
    expect(summary.total).toBe(3);
    expect(summary.byNature).toEqual({ rain: 1, dry: 1, fog: 1, snow: 0 });
    expect(summary.remaining).toBe(5);
  });

  it('compte, par modèle et par nature, ce qui est juste, faux et non noté', () => {
    const list = [
      rainy('h1', ['arome'], ['arpege']),
      dryHour('h2', ['arome'], ['arpege']),
      observation('rain', [snapshot('arome', { precipitation: null })], { hour: 'h3' }),
    ];
    const summary = summarizeObservations(list, '45.7578:4.8320');
    const arome = summary.models.find((entry) => entry.model === 'arome');
    const arpege = summary.models.find((entry) => entry.model === 'arpege');
    expect(arome).toMatchObject({ right: 1, wrong: 1, notNoted: 1 });
    expect(arome?.byNature.rain).toEqual({ right: 1, wrong: 0 });
    expect(arome?.byNature.dry).toEqual({ right: 0, wrong: 1 });
    expect(arpege).toMatchObject({ right: 1, wrong: 1, notNoted: 0 });
    // L'ordre est celui du catalogue des modèles.
    expect(summary.models.map((entry) => entry.model)).toEqual(['arome', 'arpege']);
  });

  it('ne conclut qu’avec 8 observations comparables par modèle', () => {
    const seven = Array.from({ length: 7 }, (_, index) =>
      rainy(`h${index}`, ['arome'], ['arpege']),
    );
    const seenSeven = summarizeObservations(seven, '45.7578:4.8320');
    expect(seenSeven.ranked).toEqual([]);
    expect(seenSeven.remaining).toBe(1);

    const eight = Array.from({ length: 8 }, (_, index) =>
      rainy(`h${index}`, ['arome'], ['arpege']),
    );
    const seenEight = summarizeObservations(eight, '45.7578:4.8320');
    expect(seenEight.remaining).toBe(0);
    expect(seenEight.ranked).toEqual([
      { model: 'arome', right: 8, comparable: 8 },
      { model: 'arpege', right: 0, comparable: 8 },
    ]);
  });

  it('un modèle qui n’a pas 8 observations comparables n’est pas classé, même avec 8 observations en tout', () => {
    const list = Array.from({ length: 8 }, (_, index) =>
      observation(
        'rain',
        [
          snapshot('arome', { precipitation: 0.5 }),
          snapshot('arpege', { precipitation: index < 4 ? null : 0.5 }),
        ],
        { hour: `h${index}` },
      ),
    );
    const summary = summarizeObservations(list, '45.7578:4.8320');
    expect(summary.remaining).toBe(0);
    expect(summary.ranked.map((entry) => entry.model)).toEqual(['arome']);
    expect(summary.models.find((entry) => entry.model === 'arpege')?.notNoted).toBe(4);
  });

  it('classe par part de justes, puis par nombre d’observations comparables, puis dans l’ordre du catalogue', () => {
    // ecmwf : 7 sur 8 ; arome et icon_d2 : 6 sur 8 chacun, departages par l'ordre du catalogue.
    const list = Array.from({ length: 8 }, (_, index) =>
      observation(
        'rain',
        [
          snapshot('arome', { precipitation: index < 6 ? 0.5 : 0 }),
          snapshot('icon_d2', { precipitation: index >= 2 ? 0.5 : 0 }),
          snapshot('ecmwf', { precipitation: index === 0 ? 0 : 0.5 }),
        ],
        { hour: `h${index}` },
      ),
    );
    const summary = summarizeObservations(list, '45.7578:4.8320');
    expect(summary.ranked).toEqual([
      { model: 'ecmwf', right: 7, comparable: 8 },
      { model: 'arome', right: 6, comparable: 8 },
      { model: 'icon_d2', right: 6, comparable: 8 },
    ]);
  });
});

describe('mergeObservations', () => {
  it('réunit deux listes : une observation par identifiant, celle qui est préférée l’emporte', () => {
    const fromBackup = observation('rain', [snapshot('arome')], { hour: 'a', takenAt: 1 });
    const onDevice = observation('fog', [snapshot('arome')], { hour: 'a', takenAt: 5 });
    const onlyBackup = observation('dry', [snapshot('arome')], { hour: 'b', takenAt: 3 });
    const merged = mergeObservations([fromBackup, onlyBackup], [onDevice]);
    expect(merged.map((entry) => `${entry.hour}:${entry.nature}`)).toEqual(['a:fog', 'b:dry']);
  });

  it('range du plus récent au plus ancien et n’en garde que maxKept', () => {
    const many = Array.from({ length: QUICK_OBSERVATIONS.maxKept + 3 }, (_, index) =>
      observation('dry', [snapshot('arome')], { hour: `h${index}`, takenAt: index }),
    );
    const merged = mergeObservations(many, []);
    expect(merged).toHaveLength(QUICK_OBSERVATIONS.maxKept);
    expect(merged[0]?.takenAt).toBe(QUICK_OBSERVATIONS.maxKept + 2);
    expect(mergeObservations([], [])).toEqual([]);
  });
});
