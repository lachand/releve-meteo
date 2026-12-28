import { describe, expect, it } from 'vitest';
import { formulaClimate } from '../../tests/fixtures/climateFormula';
import type { ClimateDaily } from './normals';
import { NORMALS } from './normals';
import { RECORDS, comparableDays, standingOf } from './records';
import type { ClimateSeries } from './records';

interface Reference {
  readonly monthDay: string;
  readonly series: ClimateSeries;
  readonly value: number;
  readonly samples: number;
  readonly years: number;
  readonly below: number;
  readonly equal: number;
  readonly above: number;
  readonly lowest: { readonly value: number; readonly date: string };
  readonly highest: { readonly value: number; readonly date: string };
}

// Recalcule en Python, hors du depot, avec la formule de `tests/fixtures/climateFormula.ts` : fenetre de 3 jours de part et d'autre, 29 fevrier ignore, egalites
// d'extremes departagees par la date la plus recente.
const FORMULA = formulaClimate();

const REFERENCES: readonly Reference[] = [
  {
    monthDay: '06-15',
    series: 'tempMax',
    value: 20,
    samples: 210,
    years: 30,
    below: 103,
    equal: 6,
    above: 101,
    lowest: { value: 5, date: '2020-06-17' },
    highest: { value: 35, date: '2014-06-14' },
  },
  {
    monthDay: '06-15',
    series: 'tempMax',
    value: 40,
    samples: 210,
    years: 30,
    below: 210,
    equal: 0,
    above: 0,
    lowest: { value: 5, date: '2020-06-17' },
    highest: { value: 35, date: '2014-06-14' },
  },
  {
    monthDay: '06-15',
    series: 'tempMax',
    value: 4,
    samples: 210,
    years: 30,
    below: 0,
    equal: 0,
    above: 210,
    lowest: { value: 5, date: '2020-06-17' },
    highest: { value: 35, date: '2014-06-14' },
  },
  {
    monthDay: '01-01',
    series: 'tempMax',
    value: 17,
    samples: 210,
    years: 30,
    below: 83,
    equal: 7,
    above: 120,
    lowest: { value: 5, date: '2014-12-29' },
    highest: { value: 35, date: '2020-01-02' },
  },
  {
    monthDay: '01-01',
    series: 'tempMin',
    value: 7,
    samples: 210,
    years: 30,
    below: 63,
    equal: 8,
    above: 139,
    lowest: { value: -3, date: '2006-12-31' },
    highest: { value: 29, date: '2019-12-31' },
  },
  {
    monthDay: '02-29',
    series: 'tempMin',
    value: 12,
    samples: 210,
    years: 30,
    below: 104,
    equal: 0,
    above: 106,
    lowest: { value: -3, date: '2000-03-03' },
    highest: { value: 29, date: '2006-03-03' },
  },
  {
    monthDay: '12-30',
    series: 'tempMax',
    value: 25,
    samples: 210,
    years: 30,
    below: 135,
    equal: 7,
    above: 68,
    lowest: { value: 5, date: '2014-12-29' },
    highest: { value: 35, date: '2020-01-02' },
  },
  {
    monthDay: '09-28',
    series: 'tempMax',
    value: 20.5,
    samples: 210,
    years: 30,
    below: 108,
    equal: 0,
    above: 102,
    lowest: { value: 5, date: '2014-09-27' },
    highest: { value: 35, date: '2019-09-29' },
  },
  {
    monthDay: '09-28',
    series: 'tempMin',
    value: 10,
    samples: 210,
    years: 30,
    below: 81,
    equal: 8,
    above: 121,
    lowest: { value: -3, date: '1996-10-01' },
    highest: { value: 29, date: '2002-10-01' },
  },
];

describe('comparableDays et standingOf, contre un recalcul independant', () => {
  it.each(REFERENCES)(
    '$monthDay $series $value : $below plus bas, $equal egaux, $above plus haut',
    (ref) => {
      const days = comparableDays(FORMULA, ref.monthDay, ref.series);
      expect(days).not.toBeNull();
      expect(days?.values).toHaveLength(ref.samples);
      expect(days?.years).toBe(ref.years);
      expect(days?.lowest).toEqual(ref.lowest);
      expect(days?.highest).toEqual(ref.highest);
      const standing = days === null ? null : standingOf(days, ref.value);
      expect(standing).toEqual({
        samples: ref.samples,
        below: ref.below,
        equal: ref.equal,
        above: ref.above,
        share: (ref.below + ref.equal / 2) / ref.samples,
      });
    },
  );
});

/** Une serie de `years` annees (de 2001 a 2000 + years), les valeurs choisies jour par jour. */
function climate(
  years: number,
  value: (date: string) => { max: number | null; min: number | null },
): ClimateDaily {
  const dates: string[] = [];
  for (let year = 2001; year <= 2000 + years; year += 1) {
    for (let day = 1; day <= 366; day += 1) {
      const date = new Date(Date.UTC(year, 0, day));
      if (date.getUTCFullYear() === year) {
        dates.push(date.toISOString().slice(0, 10));
      }
    }
  }
  return {
    dates,
    tempMax: dates.map((date) => value(date).max),
    tempMin: dates.map((date) => value(date).min),
  };
}

describe('comparableDays', () => {
  it('ne retient que les jours de la fenetre des normales, une valeur par jour', () => {
    const data = climate(25, (date) => ({ max: date.slice(5) === '09-30' ? 30 : 10, min: 0 }));
    const days = comparableDays(data, '09-28', 'tempMax');
    expect(days?.values).toHaveLength(25 * (2 * NORMALS.halfWindowDays + 1));
    expect(days?.highest).toEqual({ value: 30, date: '2025-09-30' });
  });

  it('departage des extremes egaux par la date la plus recente', () => {
    const data = climate(22, (date) => ({
      max: date.slice(5) === '09-26' || date.slice(5) === '09-29' ? 33 : 12,
      min: 5,
    }));
    // Le plus haut (33) revient chaque annee a deux dates : le plus recent est le 29 septembre 2022.
    expect(comparableDays(data, '09-28', 'tempMax')?.highest).toEqual({
      value: 33,
      date: '2022-09-29',
    });
    // Le plus bas (12) est partage par tous les autres jours : la date la plus recente de la fenetre est 2022-10-01.
    expect(comparableDays(data, '09-28', 'tempMax')?.lowest).toEqual({
      value: 12,
      date: '2022-10-01',
    });
  });

  it('lit la serie demandee : le minimum ne se confond pas avec le maximum', () => {
    const data = climate(22, () => ({ max: 20, min: 3 }));
    expect(comparableDays(data, '09-28', 'tempMin')?.highest.value).toBe(3);
    expect(comparableDays(data, '09-28', 'tempMax')?.highest.value).toBe(20);
  });

  it('ne compte pas une valeur absente, ni comme zero ni comme un jour', () => {
    const data = climate(22, (date) => ({
      max: date.slice(5) === '09-28' ? null : 20,
      min: 10,
    }));
    const days = comparableDays(data, '09-28', 'tempMax');
    expect(days?.values).toHaveLength(22 * (2 * NORMALS.halfWindowDays + 1) - 22);
    expect(days?.lowest.value).toBe(20);
  });

  it('ne dit rien sans assez d annees ni assez de valeurs, ni pour une date illisible', () => {
    expect(
      comparableDays(
        climate(NORMALS.minYears - 1, () => ({ max: 20, min: 10 })),
        '09-28',
        'tempMax',
      ),
    ).toBeNull();
    expect(
      comparableDays(
        climate(NORMALS.minYears, () => ({ max: 20, min: 10 })),
        '09-28',
        'tempMax',
      ),
    ).not.toBeNull();
    // 20 annees mais presque toutes les valeurs absentes : moins de RECORDS.minSamples valeurs.
    const sparse = climate(25, (date) => ({
      max: date.slice(5) === '09-28' ? 20 : null,
      min: 10,
    }));
    expect(
      sparse.dates.filter((date) => date.slice(5) === '09-28').length < RECORDS.minSamples,
    ).toBe(true);
    expect(comparableDays(sparse, '09-28', 'tempMax')).toBeNull();
    expect(comparableDays(FORMULA, 'automne', 'tempMax')).toBeNull();
    expect(comparableDays({ dates: [], tempMax: [], tempMin: [] }, '09-28', 'tempMax')).toBeNull();
  });
});

describe('standingOf', () => {
  const days = comparableDays(
    climate(22, (date) => ({ max: Number(date.slice(8, 10)) % 5, min: 0 })),
    '09-28',
    'tempMax',
  );

  it('compte les valeurs plus basses, egales et plus hautes, et le rang moyen', () => {
    expect(days).not.toBeNull();
    if (days === null) {
      return;
    }
    // Jours 25 a 31 : 0, 1, 2, 3, 4, 0, 1 (de la fin septembre au 1er octobre : 25 -> 0, 26 -> 1, 27 -> 2, 28 -> 3, 29 -> 4, 30 -> 0, 1er -> 1).
    const standing = standingOf(days, 2);
    expect(standing.samples).toBe(days.values.length);
    expect(standing.below + standing.equal + standing.above).toBe(standing.samples);
    expect(standing.share).toBeCloseTo((standing.below + standing.equal / 2) / standing.samples);
  });

  it('une valeur au-dessus de toutes (ou au-dessous de toutes) n est ni 0 ni 1 par un arrondi cache', () => {
    if (days === null) {
      throw new Error('serie attendue');
    }
    const above = standingOf(days, 99);
    expect(above).toMatchObject({ below: days.values.length, equal: 0, above: 0, share: 1 });
    const below = standingOf(days, -99);
    expect(below).toMatchObject({ below: 0, equal: 0, above: days.values.length, share: 0 });
  });
});
