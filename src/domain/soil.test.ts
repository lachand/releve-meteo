import { describe, expect, it } from 'vitest';
import { SNOW_TRACE_M, hasSnow, snowOutlook, soilProfile, waterBalance } from './soil';
import type { SoilHourly } from './soil';
import { addLocalDays } from './time';
import type { LocalIsoHour } from './types';

// 10 h 12 locales le 28 septembre 2026 (UTC+2).
const NOW = new Date('2026-09-28T08:12:00Z');

function hoursOf(date: string): LocalIsoHour[] {
  return Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`);
}

/** `days` jours civils de 24 heures a partir de `startDate` (sans changement d'heure dans la plage). */
function week(startDate: string, days = 7): LocalIsoHour[] {
  return Array.from({ length: days }, (_, day) =>
    hoursOf(addLocalDays(`${startDate}T00:00`, day).slice(0, 10)),
  ).flat();
}

type Values = readonly (number | null)[];

function series(overrides: Partial<SoilHourly> = {}): SoilHourly {
  const timeline = week('2026-09-28');
  const by = (valueAt: (index: number) => number | null): Values =>
    timeline.map((_, index) => valueAt(index));
  return {
    timeline,
    temperature: [0, 6, 18, 54].map((depthCm) => ({
      depthCm,
      values: by((index) => depthCm + index),
    })),
    moisture: [
      { fromCm: 0, toCm: 1 },
      { fromCm: 1, toCm: 3 },
      { fromCm: 3, toCm: 9 },
      { fromCm: 9, toCm: 27 },
      { fromCm: 27, toCm: 81 },
    ].map((layer, index) => ({
      ...layer,
      values: by((hour) => 0.2 + index / 100 + hour / 1000),
    })),
    snowDepth: by(() => 0),
    et0: by(() => 0.05),
    precipitation: by(() => 0.1),
    ...overrides,
  };
}

describe('soilProfile', () => {
  it('donne, pour chaque profondeur, la valeur de l heure courante et le creux et le pic des 48 h', () => {
    const profile = soilProfile({ series: series(), now: NOW });
    expect(profile.time).toBe('2026-09-28T10:00');
    expect(profile.temperature.map((row) => row.depthCm)).toEqual([0, 6, 18, 54]);
    // Heure courante : l'indice 10. Fenetre : de l'indice 10 a 58 (48 h plus tard, a 10 h 12 pres).
    expect(profile.temperature[1]).toEqual({ depthCm: 6, now: 16, min: 16, max: 64 });
    expect(profile.temperature[3]).toEqual({ depthCm: 54, now: 64, min: 64, max: 112 });
    expect(profile.hasTemperature).toBe(true);
  });

  it('range l humidite par couche, de la plus fine a la plus profonde', () => {
    const profile = soilProfile({ series: series(), now: NOW });
    expect(profile.moisture.map((row) => [row.fromCm, row.toCm])).toEqual([
      [0, 1],
      [1, 3],
      [3, 9],
      [9, 27],
      [27, 81],
    ]);
    const first = profile.moisture[0];
    expect(first?.now).toBeCloseTo(0.21, 10);
    expect(first?.max).toBeCloseTo(0.258, 10);
    expect(profile.hasMoisture).toBe(true);
  });

  it('laisse la valeur de l heure a null quand elle manque, sans effacer le creux et le pic', () => {
    const values = week('2026-09-28').map((_, index) => (index === 10 ? null : index));
    const profile = soilProfile({
      series: series({ temperature: [{ depthCm: 6, values }] }),
      now: NOW,
    });
    expect(profile.temperature[0]).toEqual({ depthCm: 6, now: null, min: 11, max: 58 });
  });

  it('dit une profondeur sans aucune valeur par des null, jamais par zero', () => {
    const empty = week('2026-09-28').map(() => null);
    const profile = soilProfile({
      series: series({
        temperature: [
          { depthCm: 0, values: empty },
          { depthCm: 6, values: [] },
        ],
        moisture: [{ fromCm: 0, toCm: 1, values: empty }],
      }),
      now: NOW,
    });
    expect(profile.temperature).toEqual([
      { depthCm: 0, now: null, min: null, max: null },
      { depthCm: 6, now: null, min: null, max: null },
    ]);
    expect(profile.hasTemperature).toBe(false);
    expect(profile.hasMoisture).toBe(false);
  });

  it('traite une valeur non finie comme une valeur absente', () => {
    const values = week('2026-09-28').map((_, index) => (index === 10 ? Number.NaN : index));
    const profile = soilProfile({
      series: series({ temperature: [{ depthCm: 6, values }] }),
      now: NOW,
    });
    expect(profile.temperature[0]?.now).toBeNull();
    expect(profile.temperature[0]?.min).toBe(11);
  });

  it('resserre la fenetre quand on le demande', () => {
    const profile = soilProfile({ series: series(), now: NOW, hours: 6 });
    // Les heures 10 a 16 : 6 h plus tard, a 10 h 12 pres, est encore dans la fenetre.
    expect(profile.temperature[1]).toEqual({ depthCm: 6, now: 16, min: 16, max: 22 });
  });

  it('ne cherche pas l heure courante dans une serie qui s est arretee avant', () => {
    const later = new Date('2026-10-06T08:00:00Z');
    const profile = soilProfile({ series: series(), now: later });
    expect(profile.time).toBeNull();
    expect(profile.temperature.every((row) => row.now === null && row.max === null)).toBe(true);
    expect(profile.hasTemperature).toBe(false);
  });

  it('ne donne pas pour courante une heure qui n a pas encore commence', () => {
    const early = new Date('2026-09-27T20:00:00Z'); // 22 h le 27, avant le debut de la serie
    const profile = soilProfile({ series: series(), now: early });
    expect(profile.time).toBeNull();
    expect(profile.temperature[1]?.now).toBeNull();
    // La fenetre commence plus tard, mais les heures qui suivent restent dites.
    expect(profile.temperature[1]?.min).toBe(6);
  });

  it('choisit l heure qui a commence il y a moins d une heure, pas celle d avant', () => {
    const onTheHour = new Date('2026-09-28T08:00:00Z'); // 10 h pile
    expect(soilProfile({ series: series(), now: onTheHour }).time).toBe('2026-09-28T10:00');
    const justBefore = new Date('2026-09-28T07:59:00Z'); // 9 h 59
    expect(soilProfile({ series: series(), now: justBefore }).time).toBe('2026-09-28T09:00');
  });
});

describe('snowOutlook', () => {
  it('donne la hauteur de l heure courante et le plus haut des heures a venir, avec son heure', () => {
    const snowDepth = week('2026-09-28').map((_, index) => {
      if (index === 5) return 0.4; // avant l'heure courante : ignore
      if (index === 40) return 0.12;
      if (index === 41) return 0.12; // egalite : la plus proche gagne
      return index >= 10 ? 0.02 : 0;
    });
    const outlook = snowOutlook({ series: series({ snowDepth }), now: NOW });
    expect(outlook.time).toBe('2026-09-28T10:00');
    expect(outlook.current).toBe(0.02);
    expect(outlook.peak).toEqual({ time: '2026-09-29T16:00', depth: 0.12 });
  });

  it('dit une hauteur nulle quand la serie dit zero (pas de neige au sol), pas une absence', () => {
    const outlook = snowOutlook({ series: series(), now: NOW });
    expect(outlook.current).toBe(0);
    expect(outlook.peak).toEqual({ time: '2026-09-28T10:00', depth: 0 });
    expect(outlook.current !== null && hasSnow(outlook.current)).toBe(false);
  });

  it('dit l absence de hauteur de neige par des null', () => {
    const none = snowOutlook({
      series: series({ snowDepth: week('2026-09-28').map(() => null) }),
      now: NOW,
    });
    expect(none).toEqual({ time: '2026-09-28T10:00', current: null, peak: null });
    const missing = snowOutlook({ series: series({ snowDepth: [] }), now: NOW });
    expect(missing.current).toBeNull();
    expect(missing.peak).toBeNull();
  });

  it('garde un pic a venir quand la hauteur de l heure courante manque', () => {
    const snowDepth = week('2026-09-28').map((_, index) => (index === 10 ? null : 0.03));
    const outlook = snowOutlook({ series: series({ snowDepth }), now: NOW });
    expect(outlook.current).toBeNull();
    expect(outlook.peak).toEqual({ time: '2026-09-28T11:00', depth: 0.03 });
  });

  it('ne dit rien d une serie arretee avant maintenant', () => {
    const outlook = snowOutlook({ series: series(), now: new Date('2026-10-07T08:00:00Z') });
    expect(outlook).toEqual({ time: null, current: null, peak: null });
  });

  it('ne donne pas pour courante une heure qui n a pas encore commence', () => {
    const outlook = snowOutlook({ series: series(), now: new Date('2026-09-27T20:00:00Z') });
    expect(outlook.time).toBeNull();
    expect(outlook.current).toBeNull();
    expect(outlook.peak?.time).toBe('2026-09-28T00:00');
  });
});

describe('hasSnow', () => {
  it('compte une trace de moins d un demi-centimetre pour pas de neige au sol', () => {
    expect(SNOW_TRACE_M).toBe(0.005);
    expect(hasSnow(0)).toBe(false);
    expect(hasSnow(0.004)).toBe(false);
    expect(hasSnow(0.005)).toBe(true);
    expect(hasSnow(0.4)).toBe(true);
  });
});

describe('waterBalance', () => {
  it('somme la pluie et l ET0 de chacun des sept jours civils, puis leur bilan', () => {
    const balance = waterBalance({ series: series(), now: NOW });
    expect(balance.days).toHaveLength(7);
    expect(balance.days[0]).toEqual({
      date: '2026-09-28',
      precipitation: 2.4,
      et0: 1.2,
      balance: 1.2,
    });
    expect(balance.days[6]?.date).toBe('2026-10-04');
    expect(balance.total).toEqual({ precipitation: 16.8, et0: 8.4, balance: 8.4 });
  });

  it('donne un bilan negatif quand l ET0 depasse la pluie', () => {
    const balance = waterBalance({
      series: series({
        precipitation: week('2026-09-28').map(() => 0),
        et0: week('2026-09-28').map(() => 0.2),
      }),
      now: NOW,
    });
    expect(balance.days[0]).toEqual({
      date: '2026-09-28',
      precipitation: 0,
      et0: 4.8,
      balance: -4.8,
    });
    expect(balance.total).toEqual({ precipitation: 0, et0: 33.6, balance: -33.6 });
  });

  it('arrondit chaque jour au dixieme avant de sommer : le tableau s additionne', () => {
    const balance = waterBalance({
      series: series({
        precipitation: week('2026-09-28').map(() => 0.0333),
        et0: week('2026-09-28').map(() => 0.0291),
      }),
      now: NOW,
    });
    // 24 x 0,0333 = 0,7992 -> 0,8 ; 24 x 0,0291 = 0,6984 -> 0,7 ; bilan du jour 0,1.
    expect(balance.days[0]).toEqual({
      date: '2026-09-28',
      precipitation: 0.8,
      et0: 0.7,
      balance: 0.1,
    });
    expect(balance.total).toEqual({ precipitation: 5.6, et0: 4.9, balance: 0.7 });
  });

  it('laisse un jour a null quand une heure manque, et ne donne alors aucun total', () => {
    const precipitation = week('2026-09-28').map((_, index) => (index === 30 ? null : 0.1));
    const balance = waterBalance({ series: series({ precipitation }), now: NOW });
    const second = balance.days[1];
    expect(second).toEqual({ date: '2026-09-29', precipitation: null, et0: 1.2, balance: null });
    expect(balance.days[0]?.balance).toBe(1.2);
    expect(balance.total).toBeNull();
  });

  it('garde la pluie d un jour dont l ET0 manque', () => {
    const et0 = week('2026-09-28').map((_, index) => (index === 3 ? Number.NaN : 0.05));
    const first = waterBalance({ series: series({ et0 }), now: NOW }).days[0];
    expect(first).toEqual({ date: '2026-09-28', precipitation: 2.4, et0: null, balance: null });
  });

  it('traite une serie plus courte que l axe du temps comme des heures absentes', () => {
    const balance = waterBalance({
      series: series({
        precipitation: week('2026-09-28')
          .map(() => 0.1)
          .slice(0, 60),
      }),
      now: NOW,
    });
    expect(balance.days[0]?.precipitation).toBe(2.4);
    expect(balance.days[2]?.precipitation).toBeNull(); // heures 48 a 71 : la serie s'arrete a 60
    expect(balance.total).toBeNull();
  });

  it('ne liste que les jours que la serie couvre, et ne donne pas de total sous sept jours', () => {
    const balance = waterBalance({
      series: series({
        timeline: week('2026-09-28', 5),
        precipitation: Array.from({ length: 120 }, () => 0.1),
        et0: Array.from({ length: 120 }, () => 0.05),
      }),
      now: NOW,
    });
    expect(balance.days.map((day) => day.date)).toEqual([
      '2026-09-28',
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
    ]);
    expect(balance.days.every((day) => day.balance === 1.2)).toBe(true);
    expect(balance.total).toBeNull();
  });

  it('ne compte pas pour complet un jour dont la serie s arrete en cours de route', () => {
    const timeline = [...week('2026-09-28', 6), ...hoursOf('2026-10-04').slice(0, 10)];
    const balance = waterBalance({
      series: series({
        timeline,
        precipitation: timeline.map(() => 0.1),
        et0: timeline.map(() => 0.05),
      }),
      now: NOW,
    });
    expect(balance.days).toHaveLength(7);
    expect(balance.days[6]).toEqual({
      date: '2026-10-04',
      precipitation: null,
      et0: null,
      balance: null,
    });
    expect(balance.total).toBeNull();
  });

  it('commence au jour civil de maintenant, pas a celui de la premiere heure de la serie', () => {
    const timeline = week('2026-09-27', 8);
    const balance = waterBalance({
      series: series({
        timeline,
        precipitation: timeline.map(() => 0.1),
        et0: timeline.map(() => 0.05),
      }),
      now: NOW,
    });
    expect(balance.days[0]?.date).toBe('2026-09-28');
    expect(balance.days[6]?.date).toBe('2026-10-04');
    expect(balance.total).toEqual({ precipitation: 16.8, et0: 8.4, balance: 8.4 });
  });

  it('lit le jour civil de Paris, pas celui de l UTC', () => {
    // 22 h 30 UTC le 28 : 0 h 30 le 29 a Paris.
    const balance = waterBalance({ series: series(), now: new Date('2026-09-28T22:30:00Z') });
    expect(balance.days[0]?.date).toBe('2026-09-29');
    expect(balance.days).toHaveLength(6);
    expect(balance.total).toBeNull();
  });

  it('compte vingt-cinq heures le jour du retour a l heure d hiver', () => {
    // Le 25 octobre 2026 : a 3 h on revient a 2 h, la journee a vingt-cinq heures.
    const autumnDay = [...hoursOf('2026-10-25').slice(0, 3), ...hoursOf('2026-10-25').slice(2)];
    expect(autumnDay).toHaveLength(25);
    const timeline = [...week('2026-10-24', 1), ...autumnDay, ...week('2026-10-26', 5)];
    const balance = waterBalance({
      series: series({
        timeline,
        precipitation: timeline.map(() => 0.1),
        et0: timeline.map(() => 0.04),
      }),
      now: new Date('2026-10-24T08:00:00Z'),
    });
    expect(balance.days[1]).toEqual({
      date: '2026-10-25',
      precipitation: 2.5,
      et0: 1,
      balance: 1.5,
    });
    expect(balance.total).toEqual({ precipitation: 16.9, et0: 7, balance: 9.9 });
    // La meme journee a vingt-quatre heures est une journee a laquelle il manque une heure.
    const short = [...week('2026-10-24', 1), ...hoursOf('2026-10-25'), ...week('2026-10-26', 5)];
    const incomplete = waterBalance({
      series: series({
        timeline: short,
        precipitation: short.map(() => 0.1),
        et0: short.map(() => 0.04),
      }),
      now: new Date('2026-10-24T08:00:00Z'),
    });
    expect(incomplete.days[1]?.precipitation).toBeNull();
    expect(incomplete.total).toBeNull();
  });

  it('compte vingt-trois heures le jour du passage a l heure d ete', () => {
    // Le 29 mars 2026 : a 2 h on passe a 3 h, la journee a vingt-trois heures.
    const springDay = hoursOf('2026-03-29').filter((time) => !time.endsWith('T02:00'));
    expect(springDay).toHaveLength(23);
    const timeline = [...week('2026-03-28', 1), ...springDay, ...week('2026-03-30', 5)];
    const balance = waterBalance({
      series: series({
        timeline,
        precipitation: timeline.map(() => 0.1),
        et0: timeline.map(() => 0.04),
      }),
      now: new Date('2026-03-28T08:00:00Z'),
    });
    expect(balance.days[1]).toEqual({
      date: '2026-03-29',
      precipitation: 2.3,
      et0: 0.9,
      balance: 1.4,
    });
    expect(balance.total).not.toBeNull();
  });
});
