import { describe, expect, it } from 'vitest';
import { hourlyPoint } from '../../tests/factories';
import type { AlertPoint } from './alerts';
import { NIGHT, cloudLevel, nightClouds, nightWindow } from './nightSky';
import { utcMsFromLocalIso } from './time';
import type { LocalIsoHour, ModelId } from './types';

const MINUTE = 60_000;

describe('nightWindow', () => {
  // PyEphem 4.2.1, Lyon : [maintenant, debut de la nuit, fin de la nuit], crepuscule civil (soleil a 6 degres sous l'horizon).
  const LYON = { latitude: 45.7578, longitude: 4.832 } as const;
  const DAYTIME = [1_790_602_020_000, 1_790_618_187_000, 1_790_658_396_000] as const;
  const NIGHT_NOW = [1_790_643_600_000, 1_790_643_600_000, 1_790_658_397_000] as const;

  it('en plein jour, la nuit va de la fin du crepuscule du soir a son debut le matin suivant', () => {
    const [now, from, to] = DAYTIME;
    const found = nightWindow(LYON.latitude, LYON.longitude, now);
    expect(found).not.toBeNull();
    expect(Math.abs((found?.from ?? Number.NaN) - from)).toBeLessThanOrEqual(2 * MINUTE);
    expect(Math.abs((found?.to ?? Number.NaN) - to)).toBeLessThanOrEqual(2 * MINUTE);
  });

  it('en pleine nuit, elle commence maintenant et finit au crepuscule du matin', () => {
    const [now, from, to] = NIGHT_NOW;
    const found = nightWindow(LYON.latitude, LYON.longitude, now);
    expect(found?.from).toBe(from);
    expect(Math.abs((found?.to ?? Number.NaN) - to)).toBeLessThanOrEqual(2 * MINUTE);
  });

  it('ne rend rien quand le soleil ne descend jamais assez bas (nuits blanches)', () => {
    // 70 degres nord, 21 juin 2026 a midi UTC : soleil de minuit.
    expect(nightWindow(70, 25, Date.UTC(2026, 5, 21, 12))).toBeNull();
  });
});

describe('cloudLevel', () => {
  it.each([
    [0, 'clear'],
    [NIGHT.clearMaxPercent, 'clear'],
    [25.01, 'variable'],
    [50, 'variable'],
    [74.99, 'variable'],
    [NIGHT.overcastMinPercent, 'overcast'],
    [100, 'overcast'],
  ] as const)('%f %% : %s', (percent, level) => {
    expect(cloudLevel(percent)).toBe(level);
  });
});

interface Hour {
  readonly cloud: number | null;
  readonly model?: ModelId;
  readonly filledFrom?: AlertPoint['filledFrom'];
}

/** Des points toutes les heures a partir de `first` (heure locale), un par entree de `hours`. */
function pointsFrom(first: LocalIsoHour, hours: readonly Hour[]): AlertPoint[] {
  const start = utcMsFromLocalIso(first);
  return hours.map((hour, index) => {
    const time = localLabel(start + index * 3_600_000);
    return {
      ...hourlyPoint(time, { cloudCover: hour.cloud }),
      model: hour.model ?? 'icon_d2',
      ...(hour.filledFrom === undefined ? {} : { filledFrom: hour.filledFrom }),
    };
  });
}

function localLabel(ms: number): LocalIsoHour {
  // Septembre : heure d'ete (UTC+2), les etiquettes de la timeline sont en heure murale.
  const shifted = new Date(ms + 2 * 3_600_000);
  return `${shifted.toISOString().slice(0, 13)}:00`;
}

// Nuit de 22 h 30 a 6 h 30 le 28 au 29 septembre 2026 (heure d'ete) : les heures 23 h a 06 h comptent, 22 h et 07 h non.
const WINDOW = {
  from: utcMsFromLocalIso('2026-09-28T22:30'),
  to: utcMsFromLocalIso('2026-09-29T06:30'),
};
const EVENING = '2026-09-28T21:00';

describe('nightClouds', () => {
  it("ne rend rien quand aucune heure de la nuit n'est dans les previsions", () => {
    const points = pointsFrom('2026-09-29T08:00', [{ cloud: 10 }, { cloud: 20 }]);
    expect(nightClouds(points, WINDOW)).toBeNull();
    expect(nightClouds([], WINDOW)).toBeNull();
  });

  it('une heure hors cascade (point null) coupe la tranche et le morceau de modele, jamais un trou comble', () => {
    // 23 h a 06 h, tout au meme niveau et au meme modele ; le point de 02 h manque (aucun modele ne le couvre).
    const full = pointsFrom(
      '2026-09-28T23:00',
      Array.from({ length: 8 }, () => ({ cloud: 10 })),
    );
    const gap = full.map((point, index) => (index === 3 ? null : point));
    const found = nightClouds(gap, WINDOW);
    expect(found?.hours.map((hour) => hour.time)).toEqual([
      '2026-09-28T23:00',
      '2026-09-29T00:00',
      '2026-09-29T01:00',
      '2026-09-29T03:00',
      '2026-09-29T04:00',
      '2026-09-29T05:00',
      '2026-09-29T06:00',
    ]);
    expect(found?.runs.map((run) => [run.start, run.end, run.hours])).toEqual([
      ['2026-09-28T23:00', '2026-09-29T02:00', 3],
      ['2026-09-29T03:00', '2026-09-29T07:00', 4],
    ]);
    expect(found?.segments.map((segment) => [segment.start, segment.hours])).toEqual([
      ['2026-09-28T23:00', 3],
      ['2026-09-29T03:00', 4],
    ]);
    expect(found?.knownHours).toBe(7);
  });

  it('garde les heures de la nuit, la premiere etiquette a partir du debut, la derniere avant la fin', () => {
    // 21 h, 22 h (avant), 23 h a 06 h (dedans), 07 h (apres).
    const clouds = [5, 5, 10, 20, 30, 60, 80, 90, 95, 100, 40, 40];
    const found = nightClouds(
      pointsFrom(
        EVENING,
        clouds.map((cloud) => ({ cloud })),
      ),
      WINDOW,
    );
    expect(found?.hours.map((hour) => hour.time)).toEqual([
      '2026-09-28T23:00',
      '2026-09-29T00:00',
      '2026-09-29T01:00',
      '2026-09-29T02:00',
      '2026-09-29T03:00',
      '2026-09-29T04:00',
      '2026-09-29T05:00',
      '2026-09-29T06:00',
    ]);
    // La fin est l'etiquette de l'heure qui suit la derniere heure de la nuit (6 h : la tranche court jusqu'a 7 h).
    expect(found?.end).toBe('2026-09-29T07:00');
  });

  it("une heure pile au debut est comptee, une heure pile a la fin ne l'est pas", () => {
    const exact = {
      from: utcMsFromLocalIso('2026-09-29T00:00'),
      to: utcMsFromLocalIso('2026-09-29T03:00'),
    };
    const found = nightClouds(
      pointsFrom(
        '2026-09-28T22:00',
        Array.from({ length: 8 }, () => ({ cloud: 10 })),
      ),
      exact,
    );
    expect(found?.hours.map((hour) => hour.time)).toEqual([
      '2026-09-29T00:00',
      '2026-09-29T01:00',
      '2026-09-29T02:00',
    ]);
  });

  it('classe chaque heure, regroupe les heures qui se suivent et donne la moyenne', () => {
    // 23 h a 06 h : 10, 20 (degage), 30, 60 (variable), 80, 90, 95, 100 (couvert).
    const clouds = [10, 20, 30, 60, 80, 90, 95, 100];
    const found = nightClouds(
      pointsFrom(
        '2026-09-28T23:00',
        clouds.map((cloud) => ({ cloud })),
      ),
      WINDOW,
    );
    expect(found?.runs).toEqual([
      {
        level: 'clear',
        start: '2026-09-28T23:00',
        last: '2026-09-29T00:00',
        end: '2026-09-29T01:00',
        hours: 2,
        minPercent: 10,
        maxPercent: 20,
      },
      {
        level: 'variable',
        start: '2026-09-29T01:00',
        last: '2026-09-29T02:00',
        end: '2026-09-29T03:00',
        hours: 2,
        minPercent: 30,
        maxPercent: 60,
      },
      {
        level: 'overcast',
        start: '2026-09-29T03:00',
        last: '2026-09-29T06:00',
        end: '2026-09-29T07:00',
        hours: 4,
        minPercent: 80,
        maxPercent: 100,
      },
    ]);
    expect(found?.knownHours).toBe(8);
    expect(found?.meanPercent).toBeCloseTo(485 / 8, 10);
  });

  it('une valeur absente reste absente : ni degagee, ni comptee, ni zero', () => {
    const found = nightClouds(
      pointsFrom('2026-09-28T23:00', [
        { cloud: 10 },
        { cloud: null },
        { cloud: null },
        { cloud: 90 },
      ]),
      WINDOW,
    );
    expect(found?.hours.map((hour) => hour.percent)).toEqual([10, null, null, 90]);
    expect(found?.hours.map((hour) => hour.level)).toEqual(['clear', null, null, 'overcast']);
    expect(
      found?.runs.map((run) => [run.level, run.hours, run.minPercent, run.maxPercent]),
    ).toEqual([
      ['clear', 1, 10, 10],
      [null, 2, null, null],
      ['overcast', 1, 90, 90],
    ]);
    expect(found?.knownHours).toBe(2);
    expect(found?.meanPercent).toBe(50);
  });

  it('sans aucune valeur, pas de moyenne', () => {
    const found = nightClouds(
      pointsFrom('2026-09-28T23:00', [{ cloud: null }, { cloud: null }]),
      WINDOW,
    );
    expect(found?.knownHours).toBe(0);
    expect(found?.meanPercent).toBeNull();
    expect(found?.runs).toHaveLength(1);
  });

  it('nomme le modele qui a donne chaque valeur, et la bascule entre deux modeles', () => {
    const found = nightClouds(
      pointsFrom('2026-09-28T23:00', [
        { cloud: 10, model: 'icon_d2' },
        { cloud: 20, model: 'icon_d2' },
        { cloud: 30, model: 'icon_eu' },
        { cloud: 40, model: 'icon_eu' },
        { cloud: 50, model: 'icon_eu' },
      ]),
      WINDOW,
    );
    expect(found?.segments).toEqual([
      { model: 'icon_d2', start: '2026-09-28T23:00', hours: 2 },
      { model: 'icon_eu', start: '2026-09-29T01:00', hours: 3 },
    ]);
    expect(found?.fills).toEqual([]);
  });

  it("dit quand le modele retenu n'a pas la nebulosite : une valeur completee par un autre", () => {
    const filled = { cloudCover: 'icon_d2' } as const;
    const found = nightClouds(
      pointsFrom('2026-09-28T23:00', [
        { cloud: 10, model: 'arome', filledFrom: filled },
        { cloud: 20, model: 'arome', filledFrom: filled },
        { cloud: 30, model: 'arome', filledFrom: filled },
        { cloud: 40, model: 'icon_d2' },
      ]),
      WINDOW,
    );
    // La valeur vient d'ICON-D2 sur toute la nuit : une seule tranche, et la paire (retenu, source) dite une fois.
    expect(found?.segments).toEqual([{ model: 'icon_d2', start: '2026-09-28T23:00', hours: 4 }]);
    expect(found?.fills).toEqual([{ retained: 'arome', source: 'icon_d2' }]);
  });

  it('une heure sans valeur chez le modele retenu reste a son nom, sans paire', () => {
    const found = nightClouds(
      pointsFrom('2026-09-28T23:00', [
        { cloud: null, model: 'arome' },
        { cloud: 30, model: 'arome' },
      ]),
      WINDOW,
    );
    expect(found?.segments).toEqual([{ model: 'arome', start: '2026-09-28T23:00', hours: 2 }]);
    expect(found?.fills).toEqual([]);
  });
});
