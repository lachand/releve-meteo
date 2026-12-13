import { describe, expect, it } from 'vitest';
import {
  PAUSE_TOMORROW_HOUR,
  hourOfTime,
  hoursInclude,
  isLive,
  isPaused,
  isValidHours,
  pauseUntilUtcMs,
} from './alertSchedule';
import type { AlertHours, WeatherAlertRule } from './types';

// 15 h 27 locale le 28 septembre 2026.
const NOW = new Date('2026-09-28T13:27:00Z');
const HOUR_MS = 3600 * 1000;

function rule(overrides: Partial<WeatherAlertRule> = {}): WeatherAlertRule {
  return {
    id: 'r1',
    placeId: 'lyon',
    variable: 'temperature',
    comparator: 'lt',
    threshold: 2,
    enabled: true,
    ...overrides,
  };
}

function withHours(fromHour: number, toHour: number): WeatherAlertRule {
  return rule({ hours: { fromHour, toHour } });
}

function at(hour: number): string {
  return `2026-09-29T${String(hour).padStart(2, '0')}:00`;
}

describe('isValidHours', () => {
  it.each<[number, number]>([
    [7, 22],
    [22, 7],
    [0, 6],
    [18, 0],
    [23, 1],
  ])('accepte de %i h à %i h', (fromHour, toHour) => {
    expect(isValidHours({ fromHour, toHour })).toBe(true);
  });

  it.each<[string, unknown]>([
    ['deux bornes égales (jour entier ou vide : ambigu)', { fromHour: 7, toHour: 7 }],
    ['une borne décimale', { fromHour: 7.5, toHour: 22 }],
    ['une heure négative', { fromHour: -1, toHour: 22 }],
    ['24 h (minuit se dit 0)', { fromHour: 7, toHour: 24 }],
    ['du texte', { fromHour: '7', toHour: '22' }],
    ['un champ absent', { fromHour: 7 }],
    ['null', null],
    ['un nombre', 7],
    ['des bornes non finies', { fromHour: Number.NaN, toHour: 22 }],
  ])('refuse %s', (_label, value) => {
    expect(isValidHours(value)).toBe(false);
  });
});

describe('hourOfTime', () => {
  it('lit l’heure murale d’un point de la série', () => {
    expect(hourOfTime('2026-09-28T07:00')).toBe(7);
    expect(hourOfTime('2026-09-28T00:00')).toBe(0);
    expect(hourOfTime('2026-09-28T23:00')).toBe(23);
  });
});

describe('hoursInclude', () => {
  it('compte toutes les heures sans plage', () => {
    for (const hour of [0, 6, 12, 23]) {
      expect(hoursInclude(rule(), at(hour))).toBe(true);
    }
  });

  it('de 7 h à 22 h : 7 h compte, 22 h ne compte plus', () => {
    const daytime = withHours(7, 22);
    expect(hoursInclude(daytime, at(6))).toBe(false);
    expect(hoursInclude(daytime, at(7))).toBe(true);
    expect(hoursInclude(daytime, at(21))).toBe(true);
    expect(hoursInclude(daytime, at(22))).toBe(false);
  });

  it('de 22 h à 7 h : la plage passe minuit', () => {
    const night = withHours(22, 7);
    expect(hoursInclude(night, at(21))).toBe(false);
    expect(hoursInclude(night, at(22))).toBe(true);
    expect(hoursInclude(night, at(23))).toBe(true);
    expect(hoursInclude(night, at(0))).toBe(true);
    expect(hoursInclude(night, at(6))).toBe(true);
    expect(hoursInclude(night, at(7))).toBe(false);
  });

  it('de 18 h à minuit : 0 se lit comme la fin de la journée', () => {
    const evening = withHours(18, 0);
    expect(hoursInclude(evening, at(17))).toBe(false);
    expect(hoursInclude(evening, at(18))).toBe(true);
    expect(hoursInclude(evening, at(23))).toBe(true);
    expect(hoursInclude(evening, at(0))).toBe(false);
  });

  it('de minuit à 7 h : une plage du début de la journée', () => {
    const dawn = withHours(0, 7);
    expect(hoursInclude(dawn, at(0))).toBe(true);
    expect(hoursInclude(dawn, at(6))).toBe(true);
    expect(hoursInclude(dawn, at(7))).toBe(false);
  });

  it('ne fait jamais taire une règle par erreur : deux bornes égales comptent toutes les heures', () => {
    const broken = rule({ hours: { fromHour: 9, toHour: 9 } });
    for (const hour of [0, 9, 12, 23]) {
      expect(hoursInclude(broken, at(hour))).toBe(true);
    }
  });
});

describe('isPaused et isLive', () => {
  const later = (hours: number) => NOW.getTime() + hours * HOUR_MS;

  it('une règle sans pause n’est pas en pause', () => {
    expect(isPaused(rule(), NOW)).toBe(false);
  });

  it('est en pause jusqu’à l’instant dit', () => {
    expect(isPaused(rule({ pausedUntilUtcMs: later(2) }), NOW)).toBe(true);
  });

  it('reprend à l’instant même de la fin de pause', () => {
    expect(isPaused(rule({ pausedUntilUtcMs: NOW.getTime() }), NOW)).toBe(false);
  });

  it('une pause échue ne compte plus', () => {
    expect(isPaused(rule({ pausedUntilUtcMs: later(-1) }), NOW)).toBe(false);
  });

  it('isLive : activée et hors pause', () => {
    expect(isLive(rule(), NOW)).toBe(true);
    expect(isLive(rule({ enabled: false }), NOW)).toBe(false);
    expect(isLive(rule({ pausedUntilUtcMs: later(5) }), NOW)).toBe(false);
    expect(isLive(rule({ pausedUntilUtcMs: later(-5) }), NOW)).toBe(true);
    expect(isLive(rule({ enabled: false, pausedUntilUtcMs: later(-5) }), NOW)).toBe(false);
  });
});

describe('pauseUntilUtcMs', () => {
  it('« 24 heures » : un jour plein à partir de maintenant', () => {
    expect(pauseUntilUtcMs('day', NOW)).toBe(NOW.getTime() + 24 * HOUR_MS);
  });

  it('« une semaine » : sept jours pleins', () => {
    expect(pauseUntilUtcMs('week', NOW)).toBe(NOW.getTime() + 7 * 24 * HOUR_MS);
  });

  it(`« jusqu’à demain » : demain à ${PAUSE_TOMORROW_HOUR} h, heure du lieu`, () => {
    // 15 h 27 à Paris le 28 : demain 7 h CEST, soit 5 h UTC.
    expect(pauseUntilUtcMs('tomorrow', NOW)).toBe(Date.UTC(2026, 8, 29, 5, 0));
  });

  it('« jusqu’à demain » passé minuit : c’est le jour d’après qui compte, pas la fin de la nuit', () => {
    // 0 h 30 à Paris le 29 : « demain » est le 30.
    const justAfterMidnight = new Date('2026-09-28T22:30:00Z');
    expect(pauseUntilUtcMs('tomorrow', justAfterMidnight)).toBe(Date.UTC(2026, 8, 30, 5, 0));
  });

  it('« jusqu’à demain » à travers le passage à l’heure d’hiver', () => {
    // Samedi 24 octobre 2026, 20 h CEST ; le 25 à 3 h on recule d’une heure : 7 h est en CET, 6 h UTC.
    const saturday = new Date('2026-10-24T18:00:00Z');
    expect(pauseUntilUtcMs('tomorrow', saturday)).toBe(Date.UTC(2026, 9, 25, 6, 0));
  });

  it('« jusqu’à demain » à travers le passage à l’heure d’été', () => {
    // Samedi 27 mars 2027, 21 h CET ; le 28 à 2 h on avance d’une heure : 7 h est en CEST, 5 h UTC.
    const saturday = new Date('2027-03-27T20:00:00Z');
    expect(pauseUntilUtcMs('tomorrow', saturday)).toBe(Date.UTC(2027, 2, 28, 5, 0));
  });
});

describe('AlertHours', () => {
  it('se décrit par deux heures entières', () => {
    const hours: AlertHours = { fromHour: 7, toHour: 22 };
    expect(isValidHours(hours)).toBe(true);
  });
});
