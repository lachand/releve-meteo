import { describe, expect, it } from 'vitest';
import type { Slot, SlotSearch } from '../domain/slots';
import { NO_SLOT_THRESHOLDS } from '../domain/slots';
import type { SlotThresholds } from '../domain/types';
import {
  agreementText,
  ensembleStatusOf,
  slotModelText,
  slotTitle,
  slotValueCells,
  slotsHeadline,
  thresholdsSentence,
} from './slotsPresentation';

function plain(text: string): string {
  return text.replace(/\u00a0/g, ' ');
}

const NOW_TIME = '2026-09-28T10:00';

function slotOf(over: Partial<Slot> = {}): Slot {
  return {
    startIndex: 11,
    endIndex: 17,
    start: '2026-09-28T11:00',
    last: '2026-09-28T17:00',
    end: '2026-09-28T18:00',
    hours: 7,
    times: [],
    segments: [{ model: 'arome', start: '2026-09-28T11:00', hours: 7 }],
    filledBy: [],
    values: { rainMaxMm: null, rainPhase: null, gustMaxKmh: null, tempMinC: null, tempMaxC: null },
    ...over,
  };
}

describe('thresholdsSentence', () => {
  it('dit qu aucun seuil n est ecrit, meme avec une plage d heures seule', () => {
    const none = 'Aucun seuil de pluie, de rafales ou de température écrit.';
    expect(thresholdsSentence(NO_SLOT_THRESHOLDS, 'kmh')).toBe(none);
    expect(
      thresholdsSentence({ ...NO_SLOT_THRESHOLDS, hours: { fromHour: 9, toHour: 18 } }, 'kmh'),
    ).toBe(none);
  });

  it('reecrit tous les seuils en toutes lettres', () => {
    const all: SlotThresholds = {
      rainMaxMm: 0.2,
      gustMaxKmh: 40,
      tempMinC: 8,
      tempMaxC: 22.5,
      hours: { fromHour: 9, toHour: 18 },
    };
    expect(plain(thresholdsSentence(all, 'kmh'))).toBe(
      'Vos seuils : pluie d’au plus 0,2 mm par heure, rafales d’au plus 40 km/h, température de 8 à 22,5 °C, de 9 h à 18 h.',
    );
  });

  it('dit « aucune pluie » pour un seuil a zero, et garde les centiemes', () => {
    expect(plain(thresholdsSentence({ ...NO_SLOT_THRESHOLDS, rainMaxMm: 0 }, 'kmh'))).toBe(
      'Vos seuils : aucune pluie.',
    );
    expect(plain(thresholdsSentence({ ...NO_SLOT_THRESHOLDS, rainMaxMm: 0.25 }, 'kmh'))).toBe(
      'Vos seuils : pluie d’au plus 0,25 mm par heure.',
    );
  });

  it('dit les rafales dans l unite choisie', () => {
    expect(plain(thresholdsSentence({ ...NO_SLOT_THRESHOLDS, gustMaxKmh: 46.3 }, 'kt'))).toBe(
      'Vos seuils : rafales d’au plus 25 kt.',
    );
  });

  it('dit un minimum, un maximum ou une plage de temperatures, avec le moins typographique', () => {
    expect(plain(thresholdsSentence({ ...NO_SLOT_THRESHOLDS, tempMinC: -3 }, 'kmh'))).toBe(
      'Vos seuils : température d’au moins \u22123 °C.',
    );
    expect(plain(thresholdsSentence({ ...NO_SLOT_THRESHOLDS, tempMaxC: 4.5 }, 'kmh'))).toBe(
      'Vos seuils : température d’au plus 4,5 °C.',
    );
    expect(
      plain(thresholdsSentence({ ...NO_SLOT_THRESHOLDS, tempMinC: -5, tempMaxC: 0 }, 'kmh')),
    ).toBe('Vos seuils : température de \u22125 à 0 °C.');
  });

  it('dit une plage d heures qui passe minuit', () => {
    expect(
      plain(
        thresholdsSentence(
          { ...NO_SLOT_THRESHOLDS, rainMaxMm: 0, hours: { fromHour: 22, toHour: 6 } },
          'kmh',
        ),
      ),
    ).toBe('Vos seuils : aucune pluie, de 22 h à 6 h.');
  });
});

describe('slotsHeadline', () => {
  const ready = (count: number, horizonHours = 72): SlotSearch => ({
    status: 'ready',
    slots: Array.from({ length: count }, () => slotOf()),
    horizonHours,
  });

  it('invite a ecrire un seuil, ou dit qu il n y a pas de prevision', () => {
    expect(slotsHeadline({ status: 'unset' })).toBe(
      'Écrivez au moins un seuil de pluie, de rafales ou de température : les créneaux apparaîtront ici.',
    );
    expect(slotsHeadline({ status: 'unavailable' })).toBe(
      'Pas de prévision exploitable pour chercher des créneaux, pour le moment.',
    );
  });

  it('compte les creneaux « selon vos seuils », sans verdict', () => {
    expect(plain(slotsHeadline(ready(0)))).toBe(
      'Selon vos seuils, aucun créneau d’au moins 2 heures dans les 72 prochaines heures.',
    );
    expect(plain(slotsHeadline(ready(1)))).toBe(
      'Selon vos seuils, un créneau dans les 72 prochaines heures.',
    );
    expect(plain(slotsHeadline(ready(3, 48)))).toBe(
      'Selon vos seuils, 3 créneaux dans les 48 prochaines heures.',
    );
  });

  it('ne contient jamais un mot de verdict', () => {
    const words = /\b(bon|bonne|ideal|idéal|parfait|conseill|recommand|meilleur|go)\b/i;
    for (const count of [0, 1, 4]) {
      expect(slotsHeadline(ready(count))).not.toMatch(words);
    }
  });
});

describe('slotTitle', () => {
  it('dit le jour et les heures d un creneau d une seule journee', () => {
    expect(plain(slotTitle(slotOf(), NOW_TIME))).toBe('Aujourd’hui, de 11h à 18h (7 heures)');
    const tomorrow = slotOf({
      start: '2026-09-29T09:00',
      last: '2026-09-29T17:00',
      end: '2026-09-29T18:00',
      hours: 9,
    });
    expect(plain(slotTitle(tomorrow, NOW_TIME))).toBe('Demain, de 09h à 18h (9 heures)');
    const afterTomorrow = slotOf({
      start: '2026-09-30T09:00',
      last: '2026-09-30T17:00',
      end: '2026-09-30T18:00',
      hours: 9,
    });
    expect(plain(slotTitle(afterTomorrow, NOW_TIME))).toBe('Après-demain, de 09h à 18h (9 heures)');
    const thursday = slotOf({
      start: '2026-10-01T09:00',
      last: '2026-10-01T09:00',
      end: '2026-10-01T11:00',
      hours: 2,
    });
    expect(plain(slotTitle(thursday, NOW_TIME))).toBe('Jeudi, de 09h à 11h (2 heures)');
  });

  it('garde un creneau qui finit a minuit sur son jour', () => {
    const evening = slotOf({
      start: '2026-09-28T20:00',
      last: '2026-09-28T23:00',
      end: '2026-09-29T00:00',
      hours: 4,
    });
    expect(plain(slotTitle(evening, NOW_TIME))).toBe('Aujourd’hui, de 20h à 00h (4 heures)');
  });

  it('dit les deux jours d un creneau qui passe minuit', () => {
    const night = slotOf({
      start: '2026-09-28T22:00',
      last: '2026-09-29T05:00',
      end: '2026-09-29T06:00',
      hours: 8,
    });
    expect(plain(slotTitle(night, NOW_TIME))).toBe('Aujourd’hui 22h jusqu’à demain 06h (8 heures)');
  });
});

describe('slotModelText', () => {
  it('nomme le modele quand il ne change pas', () => {
    expect(slotModelText(slotOf())).toBe('Modèle : AROME.');
  });

  it('montre la bascule de modele avec l heure ou elle a lieu', () => {
    const switched = slotOf({
      segments: [
        { model: 'arome', start: '2026-09-28T11:00', hours: 3 },
        { model: 'icon_d2', start: '2026-09-28T14:00', hours: 3 },
        { model: 'arpege', start: '2026-09-28T17:00', hours: 1 },
      ],
    });
    expect(slotModelText(switched)).toBe(
      'Modèles : AROME de 11h à 14h, puis ICON-D2 de 14h à 17h, puis ARPEGE de 17h à 18h.',
    );
  });

  it('dit quel modele a complete une valeur absente', () => {
    expect(slotModelText(slotOf({ filledBy: ['icon_d2'] }))).toBe(
      'Modèle : AROME. Valeurs complétées par ICON-D2 : le modèle retenu ne les donnait pas à certaines de ces heures.',
    );
    expect(slotModelText(slotOf({ filledBy: ['icon_d2', 'gfs', 'arpege'] }))).toContain(
      'ICON-D2, GFS et ARPEGE',
    );
  });
});

describe('slotValueCells', () => {
  it('ne montre que les grandeurs qui ont un seuil', () => {
    expect(slotValueCells(slotOf(), 'kmh')).toEqual([]);
    const cells = slotValueCells(
      slotOf({
        values: { rainMaxMm: 0.1, rainPhase: 'rain', gustMaxKmh: 32, tempMinC: 10, tempMaxC: 14.5 },
      }),
      'kmh',
    );
    expect(cells.map((cell) => [cell.key, cell.label, plain(cell.text)])).toEqual([
      ['rain', 'Pluie prévue', 'au plus 0,1 mm par heure'],
      ['gust', 'Rafales prévues', 'au plus 32 km/h'],
      ['temperature', 'Température prévue', 'de 10 à 14,5 °C'],
    ]);
  });

  it('garde pluie et millimetres pour la pluie et le sec, et dit precipitations pour le reste', () => {
    const rainCell = (rainPhase: 'dry' | 'rain' | 'snow' | 'mixed' | 'unknown') =>
      slotValueCells(
        slotOf({
          values: { rainMaxMm: 0.3, rainPhase, gustMaxKmh: null, tempMinC: null, tempMaxC: null },
        }),
        'kmh',
      ).map((cell) => [cell.label, plain(cell.text)]);
    for (const phase of ['dry', 'rain'] as const) {
      expect(rainCell(phase)).toEqual([['Pluie prévue', 'au plus 0,3 mm par heure']]);
    }
    for (const phase of ['snow', 'mixed', 'unknown'] as const) {
      expect(rainCell(phase)).toEqual([
        ['Précipitations prévues', 'au plus 0,3 mm d’eau par heure'],
      ]);
    }
  });

  it('dit les rafales en noeuds quand c est l unite choisie', () => {
    const cells = slotValueCells(
      slotOf({
        values: {
          rainMaxMm: null,
          rainPhase: null,
          gustMaxKmh: 46.3,
          tempMinC: null,
          tempMaxC: null,
        },
      }),
      'kt',
    );
    expect(cells.map((cell) => plain(cell.text))).toEqual(['au plus 25 kt']);
  });

  it('dit une seule temperature quand le minimum et le maximum se confondent, avec le moins typographique', () => {
    const flat = slotValueCells(
      slotOf({
        values: { rainMaxMm: null, rainPhase: null, gustMaxKmh: null, tempMinC: 14, tempMaxC: 14 },
      }),
      'kmh',
    );
    expect(plain(flat[0]?.text ?? '')).toBe('14 °C');
    const cold = slotValueCells(
      slotOf({
        values: { rainMaxMm: null, rainPhase: null, gustMaxKmh: null, tempMinC: -4, tempMaxC: 1 },
      }),
      'kmh',
    );
    expect(plain(cold[0]?.text ?? '')).toBe('de \u22124 à 1 °C');
  });
});

describe('agreementText', () => {
  it('dit la part des membres d accord, en nombre de membres', () => {
    expect(agreementText({ agree: 38, members: 51, total: 51 }, 'ready')).toBe(
      'Ensemble ECMWF : 38 membres sur 51 respectent aussi vos seuils sur tout le créneau.',
    );
    expect(agreementText({ agree: 1, members: 51, total: 51 }, 'ready')).toContain(
      '1 membre sur 51',
    );
    expect(agreementText({ agree: 0, members: 51, total: 51 }, 'ready')).toContain(
      '0 membre sur 51',
    );
  });

  it('dit combien de membres sans toutes les valeurs ne sont pas comptes', () => {
    expect(agreementText({ agree: 30, members: 49, total: 51 }, 'ready')).toContain(
      '2 membres sans toutes les valeurs ne sont pas comptés.',
    );
    expect(agreementText({ agree: 30, members: 50, total: 51 }, 'ready')).toContain(
      '1 membre sans toutes les valeurs n’est pas compté.',
    );
  });

  it('dit pourquoi il n y a pas de part', () => {
    expect(agreementText(null, 'loading')).toBe(
      'Ensemble ECMWF : lecture en cours, la part des membres d’accord viendra.',
    );
    expect(agreementText(null, 'unavailable')).toBe(
      'Ensemble ECMWF indisponible : aucune part de membres d’accord n’est donnée.',
    );
    expect(agreementText(null, 'ready')).toContain('part non calculable pour ce créneau');
  });
});

describe('ensembleStatusOf', () => {
  it('distingue la lecture prete, la lecture en cours et l ensemble indisponible', () => {
    expect(ensembleStatusOf('ready')).toBe('ready');
    expect(ensembleStatusOf('loading')).toBe('loading');
    expect(ensembleStatusOf('idle')).toBe('loading');
    expect(ensembleStatusOf('error')).toBe('unavailable');
  });
});
