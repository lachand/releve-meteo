import { describe, expect, it } from 'vitest';
import { buildHourlyTimeline, hourlyPoint } from '../../tests/factories';
import type { AlertPoint } from './alerts';
import {
  COMPARISON_HOURS,
  DIGEST_HOURS,
  comparisonHours,
  comparisonPhase,
  dayDigest,
} from './dayDigest';

// Lundi 28 septembre 2026, 10 h 12 locales.
const NOW = new Date('2026-09-28T08:12:00Z');
const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 72);

function points(
  hour: (index: number) => {
    temperature?: number | null;
    rain?: number | null;
    snow?: number | null;
    code?: number | null;
    gust?: number | null;
  },
): AlertPoint[] {
  return TIMELINE.map((time, index) => {
    const over = hour(index);
    return {
      ...hourlyPoint(time, {
        temperature: 'temperature' in over ? (over.temperature ?? null) : 15,
        precipitation: 'rain' in over ? (over.rain ?? null) : 0,
        snowfall: 'snow' in over ? (over.snow ?? null) : 0,
        weatherCode: 'code' in over ? (over.code ?? null) : 1,
        windGust: 'gust' in over ? (over.gust ?? null) : 20,
      }),
      model: 'arome' as const,
    };
  });
}

describe('dayDigest', () => {
  it('resume les 24 heures a venir : extremes de temperature, cumul de pluie, rafale maximale', () => {
    const digest = dayDigest({
      points: points((i) => ({
        temperature: 10 + (i % 24),
        rain: i === 12 || i === 13 ? 0.6 : 0,
        gust: i === 20 ? 62 : 25,
      })),
      now: NOW,
    });
    // Heures 10 (a partir de l'heure courante) a 34 : temperatures 10..23 puis 0..10.
    expect(digest).toEqual({
      tempMin: 10,
      tempMax: 33,
      rainMm: 1.2,
      snowCm: 0,
      phase: 'rain',
      gustMax: 62,
    });
  });

  it('dit neige quand l eau tombe en neige, avec la hauteur de neige en centimetres', () => {
    // Heures 12 et 13 : 1 mm d eau et 0,7 cm de neige, soit toute l eau en neige.
    const digest = dayDigest({
      points: points((i) => ({
        rain: i === 12 || i === 13 ? 1 : 0,
        snow: i === 12 || i === 13 ? 0.7 : 0,
      })),
      now: NOW,
    });
    expect(digest?.rainMm).toBe(2);
    expect(digest?.snowCm).toBeCloseTo(1.4);
    expect(digest?.phase).toBe('snow');
  });

  it('dit melange quand la pluie et la neige tombent dans les 24 heures', () => {
    const digest = dayDigest({
      points: points((i) => ({
        rain: i === 12 || i === 20 ? 1 : 0,
        snow: i === 20 ? 0.7 : 0,
      })),
      now: NOW,
    });
    expect(digest?.rainMm).toBe(2);
    expect(digest?.snowCm).toBeCloseTo(0.7);
    expect(digest?.phase).toBe('mixed');
  });

  it('ne dit pas pluie quand rien ne dit ce qui tombe : phase inconnue, neige null', () => {
    const digest = dayDigest({
      points: points((i) => ({ rain: i === 12 ? 1 : 0, snow: null, code: 3 })),
      now: NOW,
    });
    expect(digest?.rainMm).toBe(1);
    expect(digest?.snowCm).toBeNull();
    expect(digest?.phase).toBe('unknown');
  });

  it('ignore ce qui depasse la fenetre de 24 h ou precede l heure courante', () => {
    const digest = dayDigest({
      points: points((i) => ({
        rain: i < 9 || i > 10 + DIGEST_HOURS ? 50 : 0,
        gust: i < 9 || i > 10 + DIGEST_HOURS ? 120 : 20,
      })),
      now: NOW,
    });
    expect(digest?.rainMm).toBe(0);
    expect(digest?.gustMax).toBe(20);
  });

  it('dit null, jamais 0, pour une grandeur sans aucune valeur', () => {
    const digest = dayDigest({
      points: points(() => ({ temperature: null, rain: null, gust: null })),
      now: NOW,
    });
    expect(digest).toEqual({
      tempMin: null,
      tempMax: null,
      rainMm: null,
      snowCm: 0,
      phase: 'unknown',
      gustMax: null,
    });
    // Sans aucune neige annoncee non plus : null, pas 0.
    const bare = dayDigest({
      points: points(() => ({ temperature: null, rain: null, snow: null, gust: null })),
      now: NOW,
    });
    expect(bare?.snowCm).toBeNull();
  });

  it('ne rend rien sans point a venir', () => {
    expect(dayDigest({ points: [], now: NOW })).toBeNull();
  });
});

describe('comparisonHours', () => {
  it('rend les 48 prochaines heures, de l heure courante a +48 h, avec le modele de chacune', () => {
    const series = points((i) => ({ temperature: i, rain: i === 12 ? 0.6 : 0 }));
    const hours = comparisonHours({ points: series, now: NOW });
    // 10 h 12 : l'heure courante (10 h) est gardee, jusqu'a +48 h (10 h le 30).
    expect(hours[0]).toEqual({
      time: '2026-09-28T10:00',
      temperature: 10,
      precipitation: 0,
      snowfall: 0,
      weatherCode: 1,
      model: 'arome',
    });
    expect(hours.at(-1)?.time).toBe('2026-09-30T10:00');
    expect(hours).toHaveLength(COMPARISON_HOURS + 1);
    expect(hours.find((h) => h.time === '2026-09-28T12:00')?.precipitation).toBe(0.6);
  });

  it('garde une valeur absente a null, jamais a zero', () => {
    const series = points((i) => ({
      temperature: i === 11 ? null : 12,
      rain: i === 12 ? null : 0,
    }));
    const hours = comparisonHours({ points: series, now: NOW });
    expect(hours.find((h) => h.time === '2026-09-28T11:00')?.temperature).toBeNull();
    expect(hours.find((h) => h.time === '2026-09-28T12:00')?.precipitation).toBeNull();
  });

  it('accepte une fenetre plus courte, et rend une liste vide sans heure a venir', () => {
    expect(comparisonHours({ points: points(() => ({})), now: NOW, hours: 6 })).toHaveLength(7);
    expect(comparisonHours({ points: [], now: NOW })).toEqual([]);
  });
});

describe('comparisonHours : la neige et le temps de chaque heure', () => {
  it('porte la neige et le code de temps, pour dire ce qui tombe dans chaque lieu', () => {
    const series = points((i) => ({
      rain: i === 12 ? 1.4 : 0,
      snow: i === 12 ? 1 : 0,
      code: i === 12 ? 73 : 1,
    }));
    const hours = comparisonHours({ points: series, now: NOW });
    expect(hours.find((h) => h.time === '2026-09-28T12:00')).toMatchObject({
      precipitation: 1.4,
      snowfall: 1,
      weatherCode: 73,
    });
  });

  it('garde une neige ou un code absents a null, jamais a zero', () => {
    const series = points((i) => ({ snow: i === 12 ? null : 0, code: i === 12 ? null : 1 }));
    const hour = comparisonHours({ points: series, now: NOW }).find(
      (h) => h.time === '2026-09-28T12:00',
    );
    expect(hour?.snowfall).toBeNull();
    expect(hour?.weatherCode).toBeNull();
  });
});

describe('comparisonPhase : ce qui tombe, dit une fois pour deux lieux', () => {
  type Over = { rain?: number | null; snow?: number | null; code?: number | null };
  const window = (hour: (index: number) => Over) =>
    comparisonHours({ points: points(hour), now: NOW });
  const dry = window(() => ({}));
  const rainy = window((i) => ({ rain: i === 12 ? 1 : 0, code: i === 12 ? 61 : 1 }));
  const snowy = window((i) => ({
    rain: i === 12 ? 1.4 : 0,
    snow: i === 12 ? 1 : 0,
    code: i === 12 ? 73 : 1,
  }));

  it('dit sec, puis pluie, tant que les deux lieux n ont que du sec ou de la pluie', () => {
    expect(comparisonPhase(dry, dry)).toBe('dry');
    expect(comparisonPhase(rainy, dry)).toBe('rain');
    expect(comparisonPhase(rainy, rainy)).toBe('rain');
  });

  it('dit neige quand un lieu en annonce et que l autre est sec', () => {
    expect(comparisonPhase(snowy, dry)).toBe('snow');
  });

  it('dit melange quand un lieu a de la pluie et l autre de la neige', () => {
    expect(comparisonPhase(rainy, snowy)).toBe('mixed');
  });

  it('ne tranche pas quand une heure mouillee n a pas de phase connue', () => {
    const unknown = window((i) => ({ rain: i === 12 ? 1 : 0, snow: null, code: null }));
    expect(comparisonPhase(rainy, unknown)).toBe('unknown');
  });

  it('ne dit pas sec quand aucun lieu n a d heure', () => {
    expect(comparisonPhase([], [])).toBe('unknown');
    expect(comparisonPhase()).toBe('unknown');
  });
});
