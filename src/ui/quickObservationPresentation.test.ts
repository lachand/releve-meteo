import { describe, expect, it } from 'vitest';
import { summarizeObservations } from '../domain/quickObservation';
import type {
  ModelSnapshot,
  ObservationsSummary,
  ObservedNature,
  QuickObservation,
} from '../domain/quickObservation';
import type { ModelId } from '../domain/types';
import {
  NATURE_BUTTONS,
  NATURE_COLUMNS,
  NATURE_NOTED,
  observationLine,
  savedSentence,
  saidText,
  summaryHeadline,
  tallyCell,
  verdictsLine,
} from './quickObservationPresentation';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

function snapshot(
  model: ModelId,
  values: Partial<Omit<ModelSnapshot, 'model'>> = {},
): ModelSnapshot {
  return { model, precipitation: 0, snowfall: 0, visibility: 20000, weatherCode: 1, ...values };
}

function observation(
  nature: ObservedNature,
  models: readonly ModelSnapshot[],
  hour = '2026-10-03T16:00',
): QuickObservation {
  return { id: `lyon|${hour}`, placeId: 'lyon', takenAt: 1, hour, nature, models };
}

describe('libellés', () => {
  it('dit les quatre gestes avec les mots de tous les jours', () => {
    expect(NATURE_BUTTONS).toEqual({
      rain: 'Il pleut',
      dry: 'Sec',
      fog: 'Brouillard',
      snow: 'Neige',
    });
    expect(NATURE_NOTED.rain).toBe('il pleut');
    expect(NATURE_COLUMNS.rain).toBe('Pluie');
  });
});

describe('saidText', () => {
  it('pluie et sec : de la pluie ou pas, avec le cumul, et deux décimales sous 1 mm', () => {
    expect(plain(saidText(snapshot('arome', { precipitation: 0.8 }), 'rain'))).toBe(
      'de la pluie (0,8 mm)',
    );
    expect(plain(saidText(snapshot('arome', { precipitation: 12 }), 'rain'))).toBe(
      'de la pluie (12 mm)',
    );
    expect(plain(saidText(snapshot('arome', { precipitation: 0 }), 'dry'))).toBe(
      'pas de pluie (0 mm)',
    );
    // Sous le seuil, le cumul ne s'arrondit pas au seuil : 0,05 mm ne s'ecrit pas « 0,1 mm ».
    expect(plain(saidText(snapshot('arome', { precipitation: 0.05 }), 'dry'))).toBe(
      'pas de pluie (0,05 mm)',
    );
  });

  it('une valeur absente est « non noté », jamais « sec » ni « 0 »', () => {
    for (const nature of ['rain', 'dry'] as const) {
      expect(saidText(snapshot('arome', { precipitation: null }), nature)).toBe('non noté');
    }
    expect(saidText(snapshot('arome', { visibility: null, weatherCode: null }), 'fog')).toBe(
      'non noté',
    );
    expect(saidText(snapshot('arome', { snowfall: null, weatherCode: null }), 'snow')).toBe(
      'non noté',
    );
  });

  it('brouillard : la visibilité en m sous 1 km, en km au-delà ; sans valeur, le symbole seul', () => {
    expect(plain(saidText(snapshot('icon_d2', { visibility: 400 }), 'fog'))).toBe(
      'du brouillard (visibilité 400 m)',
    );
    expect(plain(saidText(snapshot('icon_d2', { visibility: 15000 }), 'fog'))).toBe(
      'pas de brouillard (visibilité 15 km)',
    );
    expect(plain(saidText(snapshot('icon_d2', { visibility: null, weatherCode: 45 }), 'fog'))).toBe(
      'du brouillard',
    );
  });

  it('neige : la chute en cm ; sans valeur, le symbole seul', () => {
    expect(plain(saidText(snapshot('arpege', { snowfall: 0.6 }), 'snow'))).toBe(
      'de la neige (0,6 cm)',
    );
    expect(plain(saidText(snapshot('arpege', { snowfall: 0 }), 'snow'))).toBe(
      'pas de neige (0 cm)',
    );
    expect(plain(saidText(snapshot('arpege', { snowfall: null, weatherCode: 73 }), 'snow'))).toBe(
      'de la neige',
    );
  });
});

describe('savedSentence', () => {
  it('dit ce que vous avez vu et ce que chaque modèle prévoyait, nommé, sans valeur inventée', () => {
    const sentence = plain(
      savedSentence(
        observation('rain', [
          snapshot('arome', { precipitation: 0.8 }),
          snapshot('arpege', { precipitation: 0 }),
          snapshot('ecmwf', { precipitation: null }),
        ]),
      ),
    );
    expect(sentence).toBe(
      'Noté : il pleut. Ce que les modèles prévoyaient pour 16h : AROME : de la pluie (0,8 mm) ; ARPEGE : pas de pluie (0 mm) ; ECMWF IFS : non noté.',
    );
  });

  it('une espace insécable précède les deux-points', () => {
    expect(savedSentence(observation('dry', [snapshot('arome')]))).toContain(' :');
  });
});

describe('tallyCell', () => {
  it('« k sur n », ou un tiret quand rien de cette nature n’a été noté', () => {
    expect(tallyCell({ right: 3, wrong: 1 })).toBe('3 sur 4');
    expect(tallyCell({ right: 0, wrong: 2 })).toBe('0 sur 2');
    expect(tallyCell({ right: 0, wrong: 0 })).toBe('–');
  });
});

describe('summaryHeadline', () => {
  const rainy = (index: number, wet: readonly ModelId[], dry: readonly ModelId[]) =>
    observation(
      'rain',
      [
        ...wet.map((model) => snapshot(model, { precipitation: 0.6 })),
        ...dry.map((model) => snapshot(model, { precipitation: 0 })),
      ],
      `2026-10-0${index + 1}T16:00`,
    );
  const summarize = (list: readonly QuickObservation[]): ObservationsSummary =>
    summarizeObservations(list, 'lyon');

  it('sans observation : dit où noter', () => {
    expect(plain(summaryHeadline(summarize([])))).toBe(
      'Aucune observation pour ce lieu : notez ce que vous voyez dehors depuis l’onglet Aujourd’hui.',
    );
  });

  it('avant 8 observations : dit combien il en faut, et ne conclut pas', () => {
    expect(plain(summaryHeadline(summarize([rainy(0, ['arome'], [])])))).toBe(
      '1 observation sur 8 avant de comparer les modèles : rien n’est conclu d’ici là.',
    );
    const three = [0, 1, 2].map((i) => rainy(i, ['arome'], ['arpege']));
    expect(plain(summaryHeadline(summarize(three)))).toBe(
      '3 observations sur 8 avant de comparer les modèles : rien n’est conclu d’ici là.',
    );
  });

  it('à 8 observations : nomme le modèle le plus souvent juste, avec « k sur n »', () => {
    const eight = Array.from({ length: 8 }, (_, i) => rainy(i, ['arome'], ['arpege']));
    expect(plain(summaryHeadline(summarize(eight)))).toBe(
      'Sur 8 observations, AROME a le plus souvent vu juste : 8 sur 8.',
    );
  });

  it('dit l’égalité quand deux modèles ont le même score', () => {
    const eight = Array.from({ length: 8 }, (_, i) => rainy(i, ['arome', 'icon_d2'], ['arpege']));
    expect(plain(summaryHeadline(summarize(eight)))).toBe(
      'Sur 8 observations, AROME et ICON-D2 sont à égalité pour avoir le plus souvent vu juste : 8 sur 8.',
    );
  });

  it('à 8 observations sans modèle assez lisible : le dit, sans classer', () => {
    const eight = Array.from({ length: 8 }, (_, i) =>
      observation('rain', [snapshot('arome', { precipitation: null })], `2026-10-0${i + 1}T16:00`),
    );
    expect(plain(summaryHeadline(summarize(eight)))).toBe(
      '8 observations, mais aucun modèle n’a assez de valeurs lisibles (8 au moins) pour être comparé.',
    );
  });
});

describe('observationLine', () => {
  it('dit le jour, l’heure et ce qui a été vu', () => {
    expect(plain(observationLine(observation('fog', [snapshot('arome')])))).toBe(
      'samedi 3 octobre 2026, 16h : brouillard',
    );
  });
});

describe('verdictsLine', () => {
  it('dit, en mots et pour chaque modèle, juste, faux ou non noté', () => {
    const line = plain(
      verdictsLine(
        observation('rain', [
          snapshot('arome', { precipitation: 0.8 }),
          snapshot('arpege', { precipitation: 0 }),
          snapshot('ecmwf', { precipitation: null }),
        ]),
      ),
    );
    expect(line).toBe('AROME : juste ; ARPEGE : faux ; ECMWF IFS : non noté');
  });
});
