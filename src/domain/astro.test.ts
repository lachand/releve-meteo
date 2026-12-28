import { describe, expect, it } from 'vitest';
import {
  ASTRO,
  COMPUTED,
  moonPhaseName,
  moonRiseSet,
  moonState,
  nextPrincipalPhase,
  twilight,
} from './astro';
import type { PrincipalPhase, TwilightKind } from './astro';

/*
 * Valeurs de reference : PyEphem 4.2.1 (bibliotheque astronomique complete), calculees hors du depot pour des
 * instants et des lieux fixes, puis ecrites ici. Aucune n'est issue du code teste. Ecarts mesures sur
 * plusieurs centaines de cas tires au hasard entre 2026 et 2030 en France : eclairement de la lune 0,15 point
 * de pourcentage au plus, lever et coucher de la lune 0,7 minute, crepuscules 0,1 minute (civil et nautique)
 * a 0,4 minute (astronomique), instants des phases principales 3,6 minutes.
 */

const MINUTE = 60_000;

/** [instant ms, eclairement de la lune en %]. */
const ILLUMINATION: ReadonlyArray<readonly [number, number]> = [
  [1767225600000, 91.4],
  [1767536640000, 97.95],
  [1767864960000, 71.84],
  [1768184640000, 36.53],
  [1768504320000, 8.74],
  [1768824000000, 0.52],
  [1769135040000, 18.47],
  [1769463360000, 58.07],
  [1769774400000, 92.11],
  [1770102719000, 97.63],
  [1775105280000, 99.92],
  [1853686080000, 70.92],
];

/** [instant de depart, prochaine nouvelle lune, premier quartier, pleine lune, dernier quartier], en ms. */
const PHASES: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [1767268800000, 1768765915000, 1769402841000, 1767434571000, 1768060101000],
  [1770698880000, 1771329665000, 1771936053000, 1772537870000, 1773221907000],
  [1801863360000, 1801929363000, 1802591905000, 1803165814000, 1803791785000],
  [1870931520000, 1873374121000, 1871495402000, 1872067001000, 1872668879000],
];

type RiseSetRow = readonly [number, number, number, number, number | null, number | null];

/** [latitude, longitude, debut ms, fin ms, premier lever ms ou null, premier coucher ms ou null]. */
const MOON_DAYS: readonly RiseSetRow[] = [
  [45.7578, 4.832, 1767225600000, 1767312000000, 1767274805000, 1767245598000], // Lyon
  [45.7578, 4.832, 1775865600000, 1775952000000, 1775874209000, 1775906529000], // Lyon
  [50.6292, 3.0573, 1784505600000, 1784592000000, 1784547571000, 1784585142000], // Lille
  [48.39, -4.4867, 1793145600000, 1793232000000, 1793210609000, 1793182520000], // Brest
  [42.6887, 2.8948, 1770681600000, 1770768000000, 1770687729000, 1770719670000], // Perpignan
  [48.5734, 7.7521, 1810425600000, 1810512000000, 1810479245000, 1810431388000], // Strasbourg
  [45.7578, 4.832, 1768089600000, 1768176000000, 1768092018000, 1768129081000], // Lyon
  [45.7578, 4.832, 1768176000000, 1768262400000, 1768182424000, 1768216721000], // Lyon
  [45.7578, 4.832, 1768262400000, 1768348800000, 1768272841000, 1768304632000], // Lyon
  [45.7578, 4.832, 1768348800000, 1768435200000, 1768363205000, 1768392939000], // Lyon
];

/** Des jours sans lever ou sans coucher : la lune se leve et se couche environ 50 minutes plus tard chaque jour. */
const MOON_NULL_DAYS: readonly RiseSetRow[] = [
  [45.7578, 4.832, 1768003200000, 1768089600000, null, 1768041609000], // Lyon, no moonrise that day
  [45.7578, 4.832, 1769299200000, 1769385600000, 1769334863000, null], // Lyon, no moonset that day
];

type TwilightRow = readonly [number, number, number, number, number, number | null, number | null];

/** [latitude, longitude, hauteur du soleil, debut ms, fin ms, premiere montee ms ou null, premiere descente ms ou null]. */
const TWILIGHTS: readonly TwilightRow[] = [
  [45.7578, 4.832, -6, 1774137600000, 1774224000000, 1774156231000, 1774203926000], // Lyon
  [45.7578, 4.832, -12, 1774137600000, 1774224000000, 1774154135000, 1774206029000], // Lyon
  [45.7578, 4.832, -18, 1774137600000, 1774224000000, 1774151979000, 1774208195000], // Lyon
  [45.7578, 4.832, -6, 1781913600000, 1782000000000, 1781925140000, 1781986334000], // Lyon
  [45.7578, 4.832, -12, 1781913600000, 1782000000000, 1781922051000, 1781989423000], // Lyon
  [45.7578, 4.832, -18, 1781913600000, 1782000000000, 1781917792000, 1781993685000], // Lyon
  [45.7578, 4.832, -6, 1797897600000, 1797984000000, 1797921877000, 1797957231000], // Lyon
  [45.7578, 4.832, -12, 1797897600000, 1797984000000, 1797919606000, 1797959501000], // Lyon
  [45.7578, 4.832, -18, 1797897600000, 1797984000000, 1797917429000, 1797961678000], // Lyon
  [50.6292, 3.0573, -6, 1781913600000, 1782000000000, 1781923745000, 1781988581000], // Lille
  [50.6292, 3.0573, -12, 1781913600000, 1782000000000, 1781919606000, 1781992722000], // Lille
  [50.6292, 3.0573, -18, 1781913600000, 1782000000000, null, null], // Lille
  [50.6292, 3.0573, -6, 1781049600000, 1781136000000, 1781059836000, 1781124259000], // Lille
  [50.6292, 3.0573, -12, 1781049600000, 1781136000000, 1781055825000, 1781128291000], // Lille
  [50.6292, 3.0573, -18, 1781049600000, 1781136000000, null, null], // Lille
  [42.6887, 2.8948, -6, 1782086400000, 1782172800000, 1782099336000, 1782158717000], // Perpignan
  [42.6887, 2.8948, -12, 1782086400000, 1782172800000, 1782096604000, 1782161448000], // Perpignan
  [42.6887, 2.8948, -18, 1782086400000, 1782172800000, 1782093240000, 1782164811000], // Perpignan
  [48.39, -4.4867, -6, 1768953600000, 1769040000000, 1768980281000, 1769016857000], // Brest
  [48.39, -4.4867, -12, 1768953600000, 1769040000000, 1768977974000, 1769019165000], // Brest
  [48.39, -4.4867, -18, 1768953600000, 1769040000000, 1768975746000, 1769021394000], // Brest
  [48.5734, 7.7521, -6, 1782345600000, 1782432000000, 1782355543000, 1782418647000], // Strasbourg
  [48.5734, 7.7521, -12, 1782345600000, 1782432000000, 1782351971000, 1782422214000], // Strasbourg
  [48.5734, 7.7521, -18, 1782345600000, 1782432000000, 1782431127000, 1782429489000], // Strasbourg
];

const KIND_OF_ANGLE: Readonly<Record<number, TwilightKind>> = {
  [-6]: 'civil',
  [-12]: 'nautical',
  [-18]: 'astronomical',
};

function within(actual: number | null, expected: number | null, toleranceMs: number): void {
  if (expected === null) {
    expect(actual).toBeNull();
    return;
  }
  expect(actual).not.toBeNull();
  expect(Math.abs((actual ?? Number.NaN) - expected)).toBeLessThanOrEqual(toleranceMs);
}

describe('COMPUTED', () => {
  it("est l'etiquette des valeurs que l'application calcule elle-meme : ni observee, ni estimee, ni prevue", () => {
    expect(COMPUTED).toBe('computed');
  });
});

describe('moonState', () => {
  it.each(ILLUMINATION)('eclairement de la lune a %i : %f %% a 0,3 point pres', (at, percent) => {
    expect(Math.abs(moonState(at).illumination * 100 - percent)).toBeLessThanOrEqual(0.3);
  });

  it('dit croissante avant la pleine lune et decroissante apres, avec le bon nom de phase', () => {
    // 1er janvier 2026 : 91 %, la pleine lune est le 3.
    expect(moonState(1_767_225_600_000)).toMatchObject({ waxing: true, phase: 'waxing-gibbous' });
    // 12 janvier 2026 : 37 %, deux jours apres le dernier quartier.
    expect(moonState(1_768_184_640_000)).toMatchObject({ waxing: false, phase: 'waning-crescent' });
  });

  it("donne l'elongation entre 0 et 360 degres", () => {
    for (const [at] of ILLUMINATION) {
      const { elongation } = moonState(at);
      expect(elongation).toBeGreaterThanOrEqual(0);
      expect(elongation).toBeLessThan(360);
    }
  });
});

describe('moonPhaseName', () => {
  it.each([
    [0, 'new'],
    [3, 'new'],
    [ASTRO.principalPhaseDegrees, 'new'],
    [6.01, 'waxing-crescent'],
    [45, 'waxing-crescent'],
    [83.99, 'waxing-crescent'],
    [84, 'first-quarter'],
    [90, 'first-quarter'],
    [96, 'first-quarter'],
    [96.01, 'waxing-gibbous'],
    [135, 'waxing-gibbous'],
    [173.99, 'waxing-gibbous'],
    [174, 'full'],
    [180, 'full'],
    [186, 'full'],
    [186.01, 'waning-gibbous'],
    [225, 'waning-gibbous'],
    [263.99, 'waning-gibbous'],
    [264, 'last-quarter'],
    [270, 'last-quarter'],
    [276, 'last-quarter'],
    [276.01, 'waning-crescent'],
    [315, 'waning-crescent'],
    [353.99, 'waning-crescent'],
    [354, 'new'],
    [359.9, 'new'],
  ] as const)('elongation %f : %s', (elongation, name) => {
    expect(moonPhaseName(elongation)).toBe(name);
  });
});

describe('nextPrincipalPhase', () => {
  const KINDS: readonly [PrincipalPhase, number][] = [
    ['new', 1],
    ['first-quarter', 2],
    ['full', 3],
    ['last-quarter', 4],
  ];

  it.each(PHASES)('depuis %i, retrouve les quatre prochaines phases a 6 minutes pres', (...row) => {
    const start = row[0];
    for (const [phase, column] of KINDS) {
      const expected = row[column] as number;
      within(nextPrincipalPhase(start, phase), expected, 6 * MINUTE);
    }
  });

  it("cherche toujours apres l'instant donne, meme juste apres une phase", () => {
    const [, newMoon] = PHASES[0] as (typeof PHASES)[number];
    const next = nextPrincipalPhase(newMoon + 10 * MINUTE, 'new');
    expect(next).not.toBeNull();
    // Une lunaison dure de 29,2 a 29,9 jours.
    expect(((next ?? 0) - newMoon) / 86_400_000).toBeGreaterThan(29);
    expect(((next ?? 0) - newMoon) / 86_400_000).toBeLessThan(30);
  });
});

describe('moonRiseSet', () => {
  it.each([...MOON_DAYS, ...MOON_NULL_DAYS])(
    'a (%f, %f) entre %i et %i : lever et coucher a 2 minutes pres, ou aucun',
    (latitude, longitude, from, to, rise, set) => {
      const found = moonRiseSet(latitude, longitude, from, to);
      within(found.rise, rise, 2 * MINUTE);
      within(found.set, set, 2 * MINUTE);
    },
  );

  it("ne rend rien pour une fenetre vide ou a l'envers", () => {
    expect(moonRiseSet(45.76, 4.83, 1_768_089_600_000, 1_768_089_600_000)).toEqual({
      rise: null,
      set: null,
    });
    expect(moonRiseSet(45.76, 4.83, 1_768_176_000_000, 1_768_089_600_000)).toEqual({
      rise: null,
      set: null,
    });
  });

  it("garde le premier lever et le premier coucher d'une fenetre de plusieurs jours", () => {
    const day = MOON_DAYS[5] as RiseSetRow;
    const oneDay = moonRiseSet(day[0], day[1], day[2], day[3]);
    const threeDays = moonRiseSet(day[0], day[1], day[2], day[2] + 3 * 86_400_000);
    expect(threeDays).toEqual(oneDay);
  });
});

describe('twilight', () => {
  it.each(TWILIGHTS)(
    'a (%f, %f), soleil a %i degres entre %i et %i : matin et soir a 2 minutes pres, ou aucun',
    (latitude, longitude, angle, from, to, dawn, dusk) => {
      const kind = KIND_OF_ANGLE[angle] as TwilightKind;
      const found = twilight(latitude, longitude, kind, from, to);
      within(found.dawn, dawn, 2 * MINUTE);
      within(found.dusk, dusk, 2 * MINUTE);
    },
  );

  it("ne rend rien pour une fenetre vide ou a l'envers", () => {
    expect(twilight(45.76, 4.83, 'civil', 1_774_137_600_000, 1_774_137_600_000)).toEqual({
      dawn: null,
      dusk: null,
    });
    expect(twilight(45.76, 4.83, 'civil', 1_774_224_000_000, 1_774_137_600_000)).toEqual({
      dawn: null,
      dusk: null,
    });
  });

  it("garde la premiere montee et la premiere descente d'une fenetre de plusieurs jours", () => {
    const row = TWILIGHTS[0] as TwilightRow;
    const oneDay = twilight(row[0], row[1], 'civil', row[3], row[4]);
    const threeDays = twilight(row[0], row[1], 'civil', row[3], row[3] + 3 * 86_400_000);
    expect(threeDays).toEqual(oneDay);
  });

  it("les crepuscules s'emboitent : civil, puis nautique, puis astronomique, le matin comme le soir", () => {
    const [latitude, longitude, , from, to] = TWILIGHTS[0] as TwilightRow;
    const civil = twilight(latitude, longitude, 'civil', from, to);
    const nautical = twilight(latitude, longitude, 'nautical', from, to);
    const astronomical = twilight(latitude, longitude, 'astronomical', from, to);
    expect(astronomical.dawn).toBeLessThan(nautical.dawn ?? Number.NaN);
    expect(nautical.dawn).toBeLessThan(civil.dawn ?? Number.NaN);
    expect(civil.dusk).toBeLessThan(nautical.dusk ?? Number.NaN);
    expect(nautical.dusk).toBeLessThan(astronomical.dusk ?? Number.NaN);
  });
});
