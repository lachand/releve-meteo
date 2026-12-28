import { describe, expect, it } from 'vitest';
import type { MoonState, TwilightKind, TwilightTimes } from '../domain/astro';
import type { CloudLevel, NightClouds, NightRun } from '../domain/nightSky';
import {
  CLOUD_LEVEL_LABEL,
  MOON_PHASE_LABEL,
  clockText,
  illuminationPercent,
  moonRiseText,
  moonSentence,
  moonSetText,
  nightHeadline,
  nightModelText,
  nightRunText,
  phaseDateText,
  twilightNote,
  twilightRows,
} from './astroPresentation';
import { MISSING } from './format';
import { MODEL_LABELS } from './modelLabels';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

// Septembre : heure d'ete, 2 h d'ecart avec UTC.
const at = (hour: number, minute: number, second = 0): number =>
  Date.UTC(2026, 8, 28, hour - 2, minute, second);

function moon(phase: MoonState['phase'], illumination: number): MoonState {
  return { phase, illumination, elongation: 0, waxing: true };
}

describe('MOON_PHASE_LABEL', () => {
  it('nomme les huit phases en francais', () => {
    expect(MOON_PHASE_LABEL).toEqual({
      new: 'Nouvelle lune',
      'waxing-crescent': 'Premier croissant',
      'first-quarter': 'Premier quartier',
      'waxing-gibbous': 'Gibbeuse croissante',
      full: 'Pleine lune',
      'waning-gibbous': 'Gibbeuse décroissante',
      'last-quarter': 'Dernier quartier',
      'waning-crescent': 'Dernier croissant',
    });
  });
});

describe('clockText', () => {
  it('ecrit l heure de Paris, arrondie a la minute la plus proche', () => {
    expect(clockText(at(20, 39))).toBe('20h39');
    expect(clockText(at(20, 39, 29))).toBe('20h39');
    expect(clockText(at(20, 39, 30))).toBe('20h40');
    expect(clockText(at(7, 0))).toBe('07h');
  });
});

describe('illuminationPercent', () => {
  it.each([
    [0.5, 'first-quarter', 50],
    [0.374, 'waning-crescent', 37],
    [0.9996, 'full', 100],
    [0.9985, 'waxing-gibbous', 99],
    [0.001, 'new', 0],
    [0.004, 'waxing-crescent', 1],
  ] as const)('%f (%s) : %i %%', (illumination, phase, expected) => {
    // Jamais « 100 % » sans etre pleine, jamais « 0 % » sans etre nouvelle : l'arrondi ne contredit pas le nom.
    expect(illuminationPercent(moon(phase, illumination))).toBe(expected);
  });
});

describe('moonSentence', () => {
  it('dit la phase et la part du disque eclairee', () => {
    expect(plain(moonSentence(moon('waning-gibbous', 0.94)))).toBe(
      'Gibbeuse décroissante, 94 % du disque éclairé.',
    );
  });
});

describe('moonRiseText et moonSetText', () => {
  it('ecrivent l heure, ou disent qu il n y en a pas aujourd hui', () => {
    expect(moonRiseText(at(20, 39))).toBe('20h39');
    expect(moonSetText(at(11, 7))).toBe('11h07');
    expect(moonRiseText(null)).toBe('pas de lever aujourd’hui');
    expect(moonSetText(null)).toBe('pas de coucher aujourd’hui');
  });
});

describe('phaseDateText', () => {
  it('ecrit le jour, la date et l heure', () => {
    // 3 janvier 2026, 10 h 02 min 51 s UTC : 11 h 03 a Paris, un samedi.
    expect(phaseDateText(Date.UTC(2026, 0, 3, 10, 2, 51))).toBe('samedi 3 janvier, 11h03');
  });

  it('un instant absent s ecrit par un tiret, jamais par une date inventee', () => {
    expect(phaseDateText(null)).toBe(MISSING);
  });
});

function times(
  overrides: Partial<Record<TwilightKind, TwilightTimes>> = {},
): Record<TwilightKind, TwilightTimes> {
  return {
    civil: { dawn: at(7, 2), dusk: at(19, 56) },
    nautical: { dawn: at(6, 30), dusk: at(20, 28) },
    astronomical: { dawn: at(5, 59), dusk: at(20, 59) },
    ...overrides,
  };
}

describe('twilightRows', () => {
  it('donne, dans l ordre civil, nautique, astronomique, le debut du matin et la fin du soir', () => {
    expect(twilightRows(times()).map((row) => plain(JSON.stringify(row)))).toEqual([
      plain(
        JSON.stringify({
          kind: 'civil',
          label: 'Civil',
          angle: 'soleil à 6° sous l’horizon',
          dawn: '07h02',
          dusk: '19h56',
        }),
      ),
      plain(
        JSON.stringify({
          kind: 'nautical',
          label: 'Nautique',
          angle: 'soleil à 12° sous l’horizon',
          dawn: '06h30',
          dusk: '20h28',
        }),
      ),
      plain(
        JSON.stringify({
          kind: 'astronomical',
          label: 'Astronomique',
          angle: 'soleil à 18° sous l’horizon',
          dawn: '05h59',
          dusk: '20h59',
        }),
      ),
    ]);
  });

  it('un seuil que le soleil ne franchit pas s ecrit « aucun », jamais par une heure', () => {
    const rows = twilightRows(times({ astronomical: { dawn: null, dusk: null } }));
    expect(rows[2]).toMatchObject({ dawn: 'aucun', dusk: 'aucun' });
  });
});

describe('twilightNote', () => {
  it('ne dit rien quand tous les crepuscules existent', () => {
    expect(twilightNote(times())).toBeNull();
  });

  it('explique « aucun » : le soleil ne franchit pas le seuil ce jour-la a cette latitude', () => {
    expect(twilightNote(times({ astronomical: { dawn: null, dusk: null } }))).toBe(
      '« aucun » : le soleil ne franchit pas ce seuil aujourd’hui, à cette latitude.',
    );
    expect(twilightNote(times({ civil: { dawn: at(7, 0), dusk: null } }))).not.toBeNull();
  });
});

function clouds(over: Partial<NightClouds> = {}): NightClouds {
  return {
    hours: [],
    runs: [],
    segments: [{ model: 'icon_d2', start: '2026-09-28T20:00', hours: 11 }],
    fills: [],
    end: '2026-09-29T07:00',
    knownHours: 11,
    meanPercent: 37.6,
    ...over,
  };
}

describe('nightHeadline', () => {
  const window = { from: at(19, 56), to: at(7, 6) + 86_400_000 };

  it('dit la nuit qui vient, son debut, sa fin et la nebulosite moyenne arrondie', () => {
    expect(plain(nightHeadline(window, clouds(), at(15, 27)))).toBe(
      'Cette nuit, de 19h56 à 07h06 : nébulosité moyenne prévue de 38 %.',
    );
  });

  it('en pleine nuit, ne dit que la fin', () => {
    expect(plain(nightHeadline(window, clouds(), at(21, 0)))).toBe(
      'Jusqu’à 07h06 : nébulosité moyenne prévue de 38 %.',
    );
  });

  it('dit pourquoi il n y a rien : pas de nuit, nuit hors des previsions, aucune valeur', () => {
    expect(nightHeadline(null, null, at(12, 0))).toBe(
      'Pas de nuit ici dans les 36 prochaines heures : le soleil ne descend pas à 6° sous l’horizon.',
    );
    expect(nightHeadline(window, null, at(12, 0))).toBe(
      'Les prévisions ne couvrent pas la nuit qui vient.',
    );
    expect(nightHeadline(window, clouds({ knownHours: 0, meanPercent: null }), at(12, 0))).toBe(
      'Aucune valeur de nébulosité pour cette nuit.',
    );
  });
});

const SPAN = {
  start: '2026-09-28T23:00',
  last: '2026-09-29T00:00',
  end: '2026-09-29T01:00',
  hours: 2,
};

function leveled(level: CloudLevel, minPercent: number, maxPercent: number, hours = 2): NightRun {
  return { ...SPAN, hours, level, minPercent, maxPercent };
}

function unknownRun(): NightRun {
  return { ...SPAN, level: null, minPercent: null, maxPercent: null };
}

describe('nightRunText', () => {
  it('dit les heures, le ciel et l etendue de la nebulosite', () => {
    expect(plain(nightRunText(leveled('clear', 10, 20)))).toBe(
      'De 23h à 01h : ciel dégagé, nébulosité de 10 à 20 %.',
    );
    expect(plain(nightRunText(leveled('overcast', 80, 100)))).toBe(
      'De 23h à 01h : ciel couvert, nébulosité de 80 à 100 %.',
    );
    expect(plain(nightRunText(leveled('variable', 30.4, 60.6)))).toBe(
      'De 23h à 01h : ciel variable, nébulosité de 30 à 61 %.',
    );
  });

  it('une seule valeur s ecrit sans etendue', () => {
    expect(plain(nightRunText(leveled('clear', 10, 10, 1)))).toBe(
      'De 23h à 01h : ciel dégagé, nébulosité de 10 %.',
    );
  });

  it('une tranche sans valeur le dit, sans jamais ecrire 0 %', () => {
    expect(nightRunText(unknownRun())).toBe('De 23h à 01h : nébulosité absente.');
  });
});

describe('CLOUD_LEVEL_LABEL', () => {
  it('ne juge rien : un ciel degage, variable ou couvert, pas un « beau » ou un « mauvais » ciel', () => {
    expect(Object.values(CLOUD_LEVEL_LABEL)).toEqual([
      'ciel dégagé',
      'ciel variable',
      'ciel couvert',
    ]);
  });
});

describe('nightModelText', () => {
  it('nomme le modele, sans phrase en plus', () => {
    expect(nightModelText(clouds())).toBe(`Modèle : ${MODEL_LABELS.icon_d2}.`);
  });

  it('nomme chaque modele avec ses heures, et la bascule de l un a l autre', () => {
    const text = nightModelText(
      clouds({
        segments: [
          { model: 'icon_d2', start: '2026-09-28T23:00', hours: 4 },
          { model: 'icon_eu', start: '2026-09-29T03:00', hours: 4 },
        ],
      }),
    );
    expect(text).toBe(
      `Modèles : ${MODEL_LABELS.icon_d2} de 23h à 03h, puis ${MODEL_LABELS.icon_eu} de 03h à 07h.`,
    );
  });

  it('un meme modele retenu complete par plusieurs modeles : une seule phrase, les sources reunies', () => {
    const text = nightModelText(
      clouds({
        fills: [
          { retained: 'arome', source: 'arome_france' },
          { retained: 'arome', source: 'icon_d2' },
          { retained: 'arome', source: 'gfs' },
        ],
      }),
    );
    expect(text).toBe(
      `Modèle : ${MODEL_LABELS.icon_d2}. ${MODEL_LABELS.arome} n’a pas la nébulosité pour ces heures : elle vient d’${MODEL_LABELS.arome_france}, d’${MODEL_LABELS.icon_d2} et de ${MODEL_LABELS.gfs}.`,
    );
  });

  it('dit que le modele retenu n a pas la nebulosite et d ou elle vient, avec l elision', () => {
    const text = nightModelText(
      clouds({
        fills: [
          { retained: 'arome', source: 'icon_d2' },
          { retained: 'arome_france', source: 'gfs' },
        ],
      }),
    );
    expect(text).toBe(
      `Modèle : ${MODEL_LABELS.icon_d2}. ${MODEL_LABELS.arome} n’a pas la nébulosité pour ces heures : elle vient d’${MODEL_LABELS.icon_d2}. ${MODEL_LABELS.arome_france} n’a pas la nébulosité pour ces heures : elle vient de ${MODEL_LABELS.gfs}.`,
    );
  });
});
