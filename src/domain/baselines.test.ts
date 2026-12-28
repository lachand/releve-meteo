import { describe, expect, it } from 'vitest';
import {
  BASELINES,
  BASELINE_KINDS,
  baselineTables,
  compareErrors,
  compareRain,
  dayPairs,
  normalLookup,
  referenceDays,
} from './baselines';
import type { BaselineData, DayPair, DaySummary } from './baselines';
import type { ClimateDaily } from './normals';
import type { VerificationPair } from './reliability';
import type { ModelId } from './types';

const hour = (date: string, h: number): string => `${date}T${String(h).padStart(2, '0')}:00`;

/** Les heures d'un jour : prevu et reel donnes par l'heure, null pour une heure absente. */
function dayOfPairs(
  date: string,
  predicted: (h: number) => number | null,
  observed: (h: number) => number | null,
  hours = 24,
): VerificationPair[] {
  return Array.from({ length: hours }, (_, h) => ({
    time: hour(date, h),
    predicted: predicted(h),
    observed: observed(h),
  }));
}

/** Les heures d'une serie de reference, une valeur par heure. */
function hoursOf(date: string, value: (h: number) => number, hours = 24): Map<string, number> {
  return new Map(Array.from({ length: hours }, (_, h) => [hour(date, h), value(h)] as const));
}

/** 'AAAA-09-JJ' pour le jour `n` de septembre 2026. */
const sept = (n: number): string => `2026-09-${String(n).padStart(2, '0')}`;

describe('referenceDays', () => {
  it('resume chaque jour : maximum, minimum, moyenne et cumul', () => {
    const series = hoursOf(sept(1), (h) => h);
    expect(referenceDays(series, 'tempMax')).toEqual([{ date: sept(1), value: 23 }]);
    expect(referenceDays(series, 'tempMin')).toEqual([{ date: sept(1), value: 0 }]);
    expect(referenceDays(series, 'wind')).toEqual([{ date: sept(1), value: 11.5 }]);
    expect(referenceDays(series, 'rain')).toEqual([{ date: sept(1), value: 276 }]);
  });

  it('ne compte pas un jour qui a moins de 22 heures, et compte celui qui en a 22', () => {
    const series = new Map([
      ...hoursOf(sept(1), () => 10, 21),
      ...hoursOf(sept(2), () => 10, 22),
      ...hoursOf(sept(3), () => 10, 23),
    ]);
    expect(referenceDays(series, 'tempMax').map((d) => d.date)).toEqual([sept(2), sept(3)]);
    expect(BASELINES.minHours).toBe(22);
  });

  it('garde les jours de la plage demandee, du plus ancien au plus recent', () => {
    const series = new Map([
      ...hoursOf(sept(5), () => 1),
      ...hoursOf(sept(3), () => 2),
      ...hoursOf(sept(4), () => 3),
      ...hoursOf(sept(9), () => 4),
    ]);
    const days = referenceDays(series, 'tempMax', { from: sept(3), to: sept(5) });
    expect(days.map((d) => d.date)).toEqual([sept(3), sept(4), sept(5)]);
  });

  it('ne rend rien pour une serie vide', () => {
    expect(referenceDays(new Map(), 'tempMax')).toEqual([]);
  });
});

describe('dayPairs', () => {
  it('resume le prevu et le reel du meme jour, sur les memes heures', () => {
    const pairs = dayOfPairs(
      sept(2),
      (h) => 10 + h / 2,
      (h) => 9 + h / 2,
    );
    expect(dayPairs(pairs, 'tempMax')).toEqual([{ date: sept(2), forecast: 21.5, observed: 20.5 }]);
    expect(dayPairs(pairs, 'tempMin')).toEqual([{ date: sept(2), forecast: 10, observed: 9 }]);
  });

  it('ne compare que les heures ou le prevu et le reel existent, jamais une heure lue comme zero', () => {
    // La derniere heure (la plus chaude) n'a pas de prevu : elle sort aussi du reel.
    const pairs = dayOfPairs(
      sept(2),
      (h) => (h === 23 ? null : 10 + h / 2),
      (h) => 9 + h / 2,
    );
    expect(dayPairs(pairs, 'tempMax')).toEqual([{ date: sept(2), forecast: 21, observed: 20 }]);
  });

  it('ecarte un jour sous 22 heures communes', () => {
    const missing = (h: number): number | null => (h < 3 ? null : 12);
    expect(
      dayPairs(
        dayOfPairs(sept(2), missing, () => 12),
        'wind',
      ),
    ).toEqual([]);
    const twoMissing = (h: number): number | null => (h < 2 ? null : 12);
    expect(
      dayPairs(
        dayOfPairs(sept(2), twoMissing, () => 12),
        'wind',
      ),
    ).toEqual([{ date: sept(2), forecast: 12, observed: 12 }]);
  });

  it('ignore une paire sans heure ou sans reel', () => {
    const pairs: VerificationPair[] = [
      ...dayOfPairs(
        sept(2),
        () => 5,
        () => 5,
      ),
      { predicted: 99, observed: 99 },
      { time: hour(sept(2), 5), predicted: 5, observed: null },
    ];
    expect(dayPairs(pairs, 'tempMax')).toEqual([{ date: sept(2), forecast: 5, observed: 5 }]);
  });

  it('cumule la pluie des heures communes et moyenne le vent', () => {
    const pairs = dayOfPairs(
      sept(2),
      () => 0.5,
      (h) => (h < 12 ? 1 : 0),
    );
    expect(dayPairs(pairs, 'rain')).toEqual([{ date: sept(2), forecast: 12, observed: 12 }]);
    expect(dayPairs(pairs, 'wind')).toEqual([{ date: sept(2), forecast: 0.5, observed: 0.5 }]);
  });

  it('cumule la pluie au centieme de mm : dix heures a 0,1 mm font bien 1 mm, un jour de pluie', () => {
    // 0,1 ajoute dix fois donne 0,9999999999999999 : sans arrondi, le jour passerait pour sec.
    const tenths = (h: number): number => (h < 10 ? 0.1 : 0);
    const [day] = dayPairs(dayOfPairs(sept(2), tenths, tenths), 'rain');
    expect(day).toEqual({ date: sept(2), forecast: 1, observed: 1 });
    const reference = hoursOf(sept(1), tenths);
    expect(referenceDays(reference, 'rain')).toEqual([{ date: sept(1), value: 1 }]);
  });

  it('range les jours du plus ancien au plus recent', () => {
    const pairs = [
      ...dayOfPairs(
        sept(4),
        () => 1,
        () => 1,
      ),
      ...dayOfPairs(
        sept(2),
        () => 1,
        () => 1,
      ),
    ];
    expect(dayPairs(pairs, 'tempMax').map((d) => d.date)).toEqual([sept(2), sept(4)]);
  });
});

/** Douze jours (2 au 13 septembre) : reel 20 + i, prevu a 0,5 pres, et le reel de la veille en reference. */
function twelveDays(errors: readonly number[] = Array.from({ length: 12 }, () => 0.5)): {
  pairs: DayPair[];
  reference: DaySummary[];
} {
  const pairs = errors.map((error, i): DayPair => ({
    date: sept(2 + i),
    forecast: 20 + i + error,
    observed: 20 + i,
  }));
  const reference: DaySummary[] = Array.from({ length: 13 }, (_, j) => ({
    date: sept(1 + j),
    value: 19 + j,
  }));
  return { pairs, reference };
}

describe('compareErrors', () => {
  it('compare le modele, « demain comme aujourd hui » et la normale sur les memes jours', () => {
    const { pairs, reference } = twelveDays();
    const line = compareErrors({ kind: 'tempMax', pairs, reference, normalOf: () => 18 });
    expect(line.status).toBe('ready');
    expect(line.days).toBe(12);
    expect(line.model).toBeCloseTo(0.5, 10);
    // Le reel gagne 1 degre par jour : la veille se trompe d'un degre.
    expect(line.persistence).toBeCloseTo(1, 10);
    // Le reel va de 20 a 31 : l'ecart a 18 va de 2 a 13, moyenne 7,5.
    expect(line.normal).toBeCloseTo(7.5, 10);
    expect(line.reason).toBeNull();
  });

  it('ecarte, pour les trois, un jour dont la veille manque (la regle n existe pas ce jour-la)', () => {
    // Le 5 septembre se trompe de 5 degres : s'il comptait, l'erreur du modele ne vaudrait pas 0,5.
    const { pairs, reference } = twelveDays([
      0.5, 0.5, 0.5, 5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5,
    ]);
    const withoutEve = reference.filter((d) => d.date !== sept(4));
    const line = compareErrors({
      kind: 'tempMax',
      pairs,
      reference: withoutEve,
      normalOf: () => 18,
    });
    expect(line.days).toBe(11);
    expect(line.model).toBeCloseTo(0.5, 10);
    expect(line.persistence).toBeCloseTo(1, 10);
    // Les deux regles et le modele portent sur les memes onze jours (reel de 20 a 31 sauf 23).
    expect(line.normal).toBeCloseTo((7.5 * 12 - 5) / 11, 10);
  });

  it('ecarte un jour sans normale quand une normale est demandee, et ne s en passe pas autrement', () => {
    const { pairs, reference } = twelveDays();
    const holes = compareErrors({
      kind: 'tempMin',
      pairs,
      reference,
      normalOf: (date) => (date === sept(7) ? null : 18),
    });
    expect(holes.days).toBe(11);
    expect(holes.normal).not.toBeNull();
    const none = compareErrors({ kind: 'tempMin', pairs, reference, normalOf: null });
    expect(none.days).toBe(12);
    expect(none.normal).toBeNull();
  });

  it('ne donne aucun chiffre sous le nombre de jours exige, et le dit', () => {
    const { pairs, reference } = twelveDays();
    const short = compareErrors({
      kind: 'wind',
      pairs: pairs.slice(0, BASELINES.minDays - 1),
      reference,
      normalOf: null,
    });
    expect(short.status).toBe('collecting');
    expect(short.days).toBe(BASELINES.minDays - 1);
    expect(short.reason).toBe('few-days');
    expect(short.model).toBeNull();
    expect(short.persistence).toBeNull();
    expect(short.normal).toBeNull();
    const enough = compareErrors({
      kind: 'wind',
      pairs: pairs.slice(0, BASELINES.minDays),
      reference,
      normalOf: null,
    });
    expect(enough.status).toBe('ready');
    expect(enough.model).not.toBeNull();
  });

  it('compte zero jour quand rien ne se recoupe', () => {
    const line = compareErrors({ kind: 'wind', pairs: [], reference: [], normalOf: null });
    expect(line).toMatchObject({ status: 'collecting', days: 0, model: null, reason: 'few-days' });
  });
});

/** Douze jours de pluie : le cumul observe et prevu de chaque jour, la veille du premier etant seche. */
function rainDays(observed: readonly number[], forecast: readonly number[]) {
  const pairs = observed.map((value, i): DayPair => ({
    date: sept(2 + i),
    forecast: forecast[i] ?? 0,
    observed: value,
  }));
  const reference: DaySummary[] = [
    { date: sept(1), value: 0 },
    ...observed.map((value, i): DaySummary => ({ date: sept(2 + i), value })),
  ];
  return { pairs, reference };
}

const OBSERVED = [2.0, 0.0, 5.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.3, 0.0, 12.0, 0.0];
const FORECAST = [1.2, 0.0, 0.0, 3.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 9.0, 0.0];

describe('compareRain', () => {
  it('compte les jours bien annonces, pluie ou sec, pour le modele et pour les deux regles', () => {
    const { pairs, reference } = rainDays(OBSERVED, FORECAST);
    const line = compareRain({ pairs, reference });
    expect(line.status).toBe('ready');
    expect(line.days).toBe(12);
    // Quatre jours de pluie observes : le 2, le 4, le 7 et le 12 (1,0 mm compte, 0,3 mm non).
    expect(line.rainyDays).toBe(4);
    expect(line.model).toBe(10);
    expect(line.persistence).toBe(4);
    expect(line.majority).toEqual({ case: 'dry', correct: 8 });
    expect(line.reason).toBeNull();
  });

  it('prend 1 mm pour seuil d un jour de pluie, pour le prevu comme pour le reel', () => {
    expect(BASELINES.rainDayMm).toBe(1);
    // 0,99 mm : sec ; 1,0 mm : pluie. Le modele annonce 1,0 le jour ou il tombe 0,99 : un jour manque.
    const observed = [0.99, 1.0, 1.0, 1.0, 0, 0, 0, 0, 0, 0];
    const forecast = [1.0, 1.0, 1.0, 1.0, 0, 0, 0, 0, 0, 0];
    const { pairs, reference } = rainDays(observed, forecast);
    const line = compareRain({ pairs, reference });
    expect(line.rainyDays).toBe(3);
    expect(line.model).toBe(9);
  });

  it('prend « toujours sec » a egalite entre jours de pluie et jours secs', () => {
    const observed = [2, 2, 2, 2, 2, 2, 0, 0, 0, 0, 0, 0];
    const { pairs, reference } = rainDays(observed, observed);
    const line = compareRain({ pairs, reference });
    expect(line.majority).toEqual({ case: 'dry', correct: 6 });
  });

  it('prend « toujours pluvieux » quand la pluie est la situation la plus frequente', () => {
    const observed = [2, 2, 2, 2, 2, 2, 2, 2, 0, 0, 0, 2];
    const { pairs, reference } = rainDays(observed, observed);
    const line = compareRain({ pairs, reference });
    expect(line.rainyDays).toBe(9);
    expect(line.majority).toEqual({ case: 'rain', correct: 9 });
  });

  it('ne compare pas la frequence quand un cas est trop rare (trois jours au moins de chaque)', () => {
    expect(BASELINES.minEachRainCase).toBe(3);
    // Deux jours de pluie seulement.
    const fewRain = rainDays([2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], FORECAST);
    const rare = compareRain(fewRain);
    expect(rare.status).toBe('collecting');
    expect(rare.reason).toBe('few-cases');
    expect(rare.model).toBeNull();
    expect(rare.persistence).toBeNull();
    expect(rare.majority).toBeNull();
    expect(rare.days).toBe(12);
    expect(rare.rainyDays).toBe(2);
    // Trois jours de pluie : cela suffit ; deux jours secs seulement : cela ne suffit pas.
    expect(compareRain(rainDays([2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0], FORECAST)).status).toBe(
      'ready',
    );
    expect(compareRain(rainDays([2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 0, 0], FORECAST)).reason).toBe(
      'few-cases',
    );
  });

  it('ne compare rien sous le nombre de jours exige', () => {
    const { pairs, reference } = rainDays(OBSERVED.slice(0, 9), FORECAST.slice(0, 9));
    const line = compareRain({ pairs, reference });
    expect(line.status).toBe('collecting');
    expect(line.reason).toBe('few-days');
    expect(line.days).toBe(9);
    expect(line.model).toBeNull();
  });

  it('ecarte un jour dont la veille manque', () => {
    const { pairs, reference } = rainDays(OBSERVED, FORECAST);
    const line = compareRain({ pairs, reference: reference.filter((d) => d.date !== sept(1)) });
    expect(line.days).toBe(11);
  });
});

/** 25 annees de maxima 20 et minima 10 autour de septembre : la normale est lisible. */
function septemberClimate(years = 25): ClimateDaily {
  const dates: string[] = [];
  for (let year = 1996; year < 1996 + years; year += 1) {
    for (let day = 1; day <= 30; day += 1) {
      dates.push(`${year}-09-${String(day).padStart(2, '0')}`);
    }
  }
  return { dates, tempMax: dates.map(() => 20), tempMin: dates.map(() => 10) };
}

describe('normalLookup', () => {
  it('lit la normale du jour, maximale ou minimale, d apres le jour et le mois', () => {
    const climate = septemberClimate();
    expect(normalLookup(climate, 'tempMax')?.(sept(12))).toBe(20);
    expect(normalLookup(climate, 'tempMin')?.(sept(12))).toBe(10);
  });

  it('repond la meme chose a une seconde demande du meme jour', () => {
    const lookup = normalLookup(septemberClimate(), 'tempMax');
    expect(lookup?.(sept(12))).toBe(20);
    expect(lookup?.(sept(12))).toBe(20);
  });

  it('dit null pour un jour sans normale, jamais zero', () => {
    // Trois annees ne font pas une normale (vingt au moins).
    expect(normalLookup(septemberClimate(3), 'tempMax')?.(sept(12))).toBeNull();
  });

  it('ne rend rien sans climat', () => {
    expect(normalLookup(null, 'tempMax')).toBeNull();
  });
});

function dataFor(models: readonly ModelId[]): BaselineData {
  const { pairs, reference } = twelveDays();
  const rain = rainDays(OBSERVED, FORECAST);
  const window = { startDate: sept(2), endDate: sept(13) };
  return {
    references: [
      { kind: 'tempMax', provenance: 'observed', window, days: reference },
      { kind: 'wind', provenance: 'estimated', window, days: reference },
      { kind: 'rain', provenance: 'observed', window, days: rain.reference },
    ],
    models: models.flatMap((model) => [
      { model, kind: 'tempMax' as const, days: pairs },
      { model, kind: 'wind' as const, days: pairs },
      { model, kind: 'rain' as const, days: rain.pairs },
    ]),
  };
}

describe('baselineTables', () => {
  it('rend un tableau par grandeur qui a une reference, avec sa provenance, dans l ordre des grandeurs', () => {
    const tables = baselineTables(dataFor(['arome']), septemberClimate());
    expect(tables.map((t) => t.kind)).toEqual(['tempMax', 'wind', 'rain']);
    expect(tables.map((t) => t.provenance)).toEqual(['observed', 'estimated', 'observed']);
    expect(BASELINE_KINDS).toEqual(['tempMax', 'tempMin', 'wind', 'rain']);
  });

  it('range les modeles dans l ordre du catalogue, le plus fin d abord', () => {
    const tables = baselineTables(dataFor(['gfs', 'arome', 'icon_d2']), septemberClimate());
    expect(tables[0]?.rows.map((row) => row.model)).toEqual(['arome', 'icon_d2', 'gfs']);
  });

  it('applique la normale aux temperatures et jamais au vent', () => {
    const tables = baselineTables(dataFor(['arome']), septemberClimate());
    const [temperature, wind, rain] = tables;
    expect(temperature?.kind === 'tempMax' && temperature.normal).toBe('ready');
    expect(wind?.kind === 'wind' && wind.normal).toBe('none');
    const row = temperature?.rows[0];
    expect(row !== undefined && 'normal' in row.line && row.line.normal).not.toBeNull();
    expect(rain?.kind).toBe('rain');
  });

  it('dit la normale indisponible quand le climat ne l a pas (et garde le modele et la veille)', () => {
    const tables = baselineTables(dataFor(['arome']), null);
    const temperature = tables[0];
    expect(temperature?.kind === 'tempMax' && temperature.normal).toBe('unavailable');
    const row = temperature?.rows[0];
    expect(row !== undefined && 'normal' in row.line && row.line.normal).toBeNull();
    expect(row?.line.status).toBe('ready');
  });

  it('n invente aucun tableau sans reference, ni aucune ligne sans jours', () => {
    const data = dataFor(['arome']);
    const withoutWind: BaselineData = {
      references: data.references.filter((r) => r.kind !== 'wind'),
      models: data.models,
    };
    expect(baselineTables(withoutWind, null).map((t) => t.kind)).toEqual(['tempMax', 'rain']);
    expect(baselineTables({ references: [], models: [] }, null)).toEqual([]);
    const noRows: BaselineData = { references: data.references, models: [] };
    expect(baselineTables(noRows, null)).toEqual([]);
  });
});
