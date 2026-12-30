import { describe, expect, it } from 'vitest';
import {
  WHEN_HORIZON_HOURS,
  WHEN_HOURS,
  lastCoveredIndex,
  whenPicks,
  whenWindow,
} from './whenPicks';
import type { LocalIsoHour } from './types';

/** `count` heures de suite a partir d'une heure murale, sans changement d'heure (pas d'arithmetique de fuseau). */
function hourly(start: LocalIsoHour, count: number): LocalIsoHour[] {
  const [date, time] = start.split('T') as [string, string];
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const hour = Number(time.slice(0, 2));
  return Array.from({ length: count }, (_, offset) => {
    const moment = new Date(Date.UTC(year, month - 1, day, hour + offset));
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${moment.getUTCFullYear()}-${pad(moment.getUTCMonth() + 1)}-${pad(moment.getUTCDate())}T${pad(moment.getUTCHours())}:00`;
  });
}

function labels(timeline: readonly LocalIsoHour[], picks: ReturnType<typeof whenPicks>): string[] {
  return picks.map((pick) => timeline[pick.index] ?? '?');
}

describe('whenWindow', () => {
  it('va de l’heure qui suit maintenant à 72 h plus tard', () => {
    expect(whenWindow({ nowIndex: 4, lastIndex: 400 })).toEqual({ first: 5, last: 4 + 72 });
    expect(WHEN_HORIZON_HOURS).toBe(72);
  });

  it('s’arrête où la cascade s’arrête, et n’invente rien au-delà', () => {
    expect(whenWindow({ nowIndex: 4, lastIndex: 40 })).toEqual({ first: 5, last: 40 });
  });

  it('accepte un autre horizon', () => {
    expect(whenWindow({ nowIndex: 0, lastIndex: 400, horizonHours: 24 })).toEqual({
      first: 1,
      last: 24,
    });
  });

  it('rend null sans heure courante dans la timeline ou sans heure à venir couverte', () => {
    expect(whenWindow({ nowIndex: -1, lastIndex: 100 })).toBeNull();
    expect(whenWindow({ nowIndex: 10, lastIndex: 10 })).toBeNull();
    expect(whenWindow({ nowIndex: 10, lastIndex: 3 })).toBeNull();
    expect(whenWindow({ nowIndex: 10, lastIndex: -1 })).toBeNull();
  });
});

describe('whenPicks', () => {
  // Lundi 28 septembre 2026, 14 h : l'heure courante est l'index 0.
  const timeline = hourly('2026-09-28T14:00', 120);

  it('propose ce soir 20 h, puis 8 h, 14 h et 20 h de chaque jour, jusqu’à 72 h', () => {
    const picks = whenPicks({ timeline, nowIndex: 0, lastIndex: 119 });
    expect(labels(timeline, picks)).toEqual([
      '2026-09-28T20:00',
      '2026-09-29T08:00',
      '2026-09-29T14:00',
      '2026-09-29T20:00',
      '2026-09-30T08:00',
      '2026-09-30T14:00',
      '2026-09-30T20:00',
      '2026-10-01T08:00',
      '2026-10-01T14:00',
    ]);
    expect(picks.map((pick) => pick.index)).toEqual([6, 18, 24, 30, 42, 48, 54, 66, 72]);
    expect(picks.map((pick) => pick.dayOffset)).toEqual([0, 1, 1, 1, 2, 2, 2, 3, 3]);
    expect(picks.map((pick) => pick.hour)).toEqual([20, 8, 14, 20, 8, 14, 20, 8, 14]);
    expect([...WHEN_HOURS]).toEqual([8, 14, 20]);
  });

  it('inclut l’heure exactement 72 h plus tard et exclut la suivante', () => {
    const picks = whenPicks({ timeline, nowIndex: 0, lastIndex: 119 });
    expect(picks.at(-1)?.index).toBe(72);
    expect(picks.some((pick) => pick.index > 72)).toBe(false);
  });

  it('ne propose pas ce qui est déjà passé ni l’heure courante : seulement ce qui suit', () => {
    // Il est 20 h : « ce soir 20 h » est maintenant, pas un horizon a choisir.
    const evening = hourly('2026-09-28T20:00', 120);
    const picks = whenPicks({ timeline: evening, nowIndex: 0, lastIndex: 119 });
    expect(labels(evening, picks)[0]).toBe('2026-09-29T08:00');
    // Il est 19 h : 20 h est a une heure.
    const before = hourly('2026-09-28T19:00', 120);
    expect(labels(before, whenPicks({ timeline: before, nowIndex: 0, lastIndex: 119 }))[0]).toBe(
      '2026-09-28T20:00',
    );
  });

  it('mesure les jours en jours civils de Paris : minuit passé, « demain » change', () => {
    const night = hourly('2026-09-28T23:00', 120);
    const picks = whenPicks({ timeline: night, nowIndex: 0, lastIndex: 119 });
    // 8 h le 29 est « demain » : le jour civil suivant, a 9 h de la.
    expect(picks[0]).toEqual({ index: 9, dayOffset: 1, hour: 8 });
  });

  it('s’arrête à la fin de la cascade : aucune pastille au-delà', () => {
    const picks = whenPicks({ timeline, nowIndex: 0, lastIndex: 30 });
    expect(picks.map((pick) => pick.index)).toEqual([6, 18, 24, 30]);
  });

  it('respecte un horizon plus court', () => {
    const picks = whenPicks({ timeline, nowIndex: 0, lastIndex: 119, horizonHours: 24 });
    expect(picks.map((pick) => pick.index)).toEqual([6, 18, 24]);
  });

  it('part de l’index courant, pas du début de la timeline', () => {
    // La timeline commence la veille : l'index courant est 14.
    const past = hourly('2026-09-28T00:00', 150);
    const nowIndex = past.indexOf('2026-09-28T14:00');
    const picks = whenPicks({ timeline: past, nowIndex, lastIndex: 149 });
    expect(labels(past, picks)[0]).toBe('2026-09-28T20:00');
    expect(picks[0]?.dayOffset).toBe(0);
    expect(picks.every((pick) => pick.index > nowIndex)).toBe(true);
  });

  it('rend une liste vide sans heure courante ou sans heure couverte', () => {
    expect(whenPicks({ timeline, nowIndex: -1, lastIndex: 119 })).toEqual([]);
    expect(whenPicks({ timeline, nowIndex: 5, lastIndex: 5 })).toEqual([]);
    // Un index courant hors de la timeline n'est pas une heure.
    expect(whenPicks({ timeline, nowIndex: 500, lastIndex: 600 })).toEqual([]);
  });

  it('ne dépasse pas la timeline même si la cascade annonce plus loin', () => {
    const short = hourly('2026-09-28T14:00', 10);
    const picks = whenPicks({ timeline: short, nowIndex: 0, lastIndex: 100 });
    expect(picks.map((pick) => pick.index)).toEqual([6]);
  });

  it('ignore ce qui n’est pas pile à 8 h, 14 h ou 20 h', () => {
    const odd: LocalIsoHour[] = [
      '2026-09-28T14:00',
      '2026-09-28T20:30',
      '2026-09-28T21:00',
      '2026-09-29T08:15',
    ];
    expect(whenPicks({ timeline: odd, nowIndex: 0, lastIndex: 3 })).toEqual([]);
  });

  it('ne garde qu’une pastille quand une heure murale apparaît deux fois', () => {
    const doubled: LocalIsoHour[] = [
      '2026-09-28T14:00',
      '2026-09-28T20:00',
      '2026-09-28T20:00',
      '2026-09-28T21:00',
    ];
    expect(whenPicks({ timeline: doubled, nowIndex: 0, lastIndex: 3 }).map((p) => p.index)).toEqual(
      [1],
    );
  });

  describe('changement d’heure', () => {
    it('au printemps (02:00 saute), l’index compte des heures réelles et le libellé reste celui du mur', () => {
      const spring: LocalIsoHour[] = [
        ...hourly('2026-03-28T14:00', 10), // 14 h a 23 h
        '2026-03-29T00:00',
        '2026-03-29T01:00',
        // 02:00 n'existe pas : on passe de 01:00 a 03:00.
        ...hourly('2026-03-29T03:00', 100),
      ];
      const picks = whenPicks({ timeline: spring, nowIndex: 0, lastIndex: spring.length - 1 });
      expect(labels(spring, picks).slice(0, 3)).toEqual([
        '2026-03-28T20:00',
        '2026-03-29T08:00',
        '2026-03-29T14:00',
      ]);
      // 8 h le 29 est a 17 heures reelles de 14 h le 28 (et non 18) : la timeline n'a pas d'heure 02:00.
      expect(picks[1]).toEqual({ index: 17, dayOffset: 1, hour: 8 });
      expect(picks[2]?.index).toBe(23);
    });

    it('à l’automne (02:00 deux fois), chaque pastille est trouvée une seule fois', () => {
      const autumn: LocalIsoHour[] = [
        ...hourly('2026-10-24T14:00', 10),
        '2026-10-25T00:00',
        '2026-10-25T01:00',
        '2026-10-25T02:00',
        '2026-10-25T02:00',
        ...hourly('2026-10-25T03:00', 100),
      ];
      const picks = whenPicks({ timeline: autumn, nowIndex: 0, lastIndex: autumn.length - 1 });
      expect(labels(autumn, picks).slice(0, 3)).toEqual([
        '2026-10-24T20:00',
        '2026-10-25T08:00',
        '2026-10-25T14:00',
      ]);
      // 8 h le 25 est a 19 heures reelles de 14 h le 24 : l'heure repetee compte deux fois.
      expect(picks[1]).toEqual({ index: 19, dayOffset: 1, hour: 8 });
      expect(new Set(labels(autumn, picks)).size).toBe(picks.length);
    });
  });
});

describe('lastCoveredIndex', () => {
  it('rend le dernier index qui a un point, même si des trous le précèdent', () => {
    expect(lastCoveredIndex([null, null, {}, null, {}, null])).toBe(4);
    expect(lastCoveredIndex([{}, {}, {}])).toBe(2);
  });

  it('rend -1 quand la cascade ne couvre rien', () => {
    expect(lastCoveredIndex([])).toBe(-1);
    expect(lastCoveredIndex([null, null])).toBe(-1);
  });
});
