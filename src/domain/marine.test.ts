import { describe, expect, it } from 'vitest';
import dunkerque from '../../tests/fixtures/live/marine-dunkerque.json';
import marseille from '../../tests/fixtures/live/marine-marseille.json';
import { SEA_LEVEL, WAVE_FORMS, seaLevelOutlook, waveForm, waveOutlook } from './marine';
import type { MarineHourly } from './marine';

// 10 h 12 locales le 28 septembre 2026.
const NOW = new Date('2026-09-28T08:12:00Z');
const timeline = Array.from(
  { length: 8 },
  (_, i) => `2026-09-28T${String(8 + i).padStart(2, '0')}:00`,
) as MarineHourly['timeline'];

function series(overrides: Partial<MarineHourly> = {}): MarineHourly {
  return {
    timeline,
    waveHeight: [0.5, 0.6, 0.8, 1.4, 2.1, 1.8, 1.0, 0.7],
    wavePeriod: [6, 6, 7, 8, 9, 8, 7, 6],
    waveDirection: [270, 270, 280, 290, 300, 300, 290, 280],
    swellHeight: [0.3, 0.4, 0.5, 0.9, 1.6, 1.4, 0.8, 0.5],
    swellPeriod: [9, 9, 9, 10, 10, 10, 9, 9],
    swellDirection: [250, 250, 255, 260, 260, 260, 255, 250],
    windWaveHeight: [0.4, 0.5, 0.6, 1.0, 1.3, 1.1, 0.6, 0.5],
    windWavePeriod: [3, 3, 3, 4, 4, 4, 3, 3],
    windWaveDirection: [300, 300, 310, 320, 320, 320, 310, 300],
    seaTemperature: [17, 17, 17.1, 17.1, 17.2, 17.2, 17.3, 17.3],
    seaLevel: [0.2, 0.5, 0.9, 1.2, 1.3, 1.1, 0.8, 0.4],
    ...overrides,
  };
}

/** Les series d'une reponse enregistree d'Open-Meteo Marine, au format de l'application. */
function recorded(raw: typeof marseille): MarineHourly {
  const { hourly } = raw;
  return {
    timeline: hourly.time as MarineHourly['timeline'],
    waveHeight: hourly.wave_height,
    wavePeriod: hourly.wave_period,
    waveDirection: hourly.wave_direction,
    swellHeight: hourly.swell_wave_height,
    swellPeriod: hourly.swell_wave_period,
    swellDirection: hourly.swell_wave_direction,
    windWaveHeight: hourly.wind_wave_height,
    windWavePeriod: hourly.wind_wave_period,
    windWaveDirection: hourly.wind_wave_direction,
    seaTemperature: hourly.sea_surface_temperature,
    seaLevel: hourly.sea_level_height_msl,
  };
}

// 10 h 12 locales le 13 décembre 2026 : l'heure de la capture enregistrée.
const DECEMBER_NOW = new Date('2026-12-13T09:12:00Z');

describe('waveOutlook', () => {
  it('donne l heure courante et le pic des prochaines heures, avec sa periode', () => {
    const outlook = waveOutlook({ series: series(), now: NOW, hours: 24 });
    expect(outlook?.current).toMatchObject({
      time: '2026-09-28T10:00',
      height: 0.8,
      period: 7,
      direction: 280,
    });
    expect(outlook?.peak).toEqual({ time: '2026-09-28T12:00', height: 2.1, period: 9 });
    expect(outlook?.hours.map((h) => h.time)).toHaveLength(6);
  });

  it('ne compte pas une hauteur absente comme une mer plate', () => {
    const outlook = waveOutlook({
      series: series({ waveHeight: [null, null, null, null, null, null, null, null] }),
      now: NOW,
    });
    expect(outlook).toBeNull();
    const partial = waveOutlook({
      series: series({ waveHeight: [0.5, 0.6, null, 1.4, 0.9, 0.8, 1.0, 0.7] }),
      now: NOW,
    });
    expect(partial?.current).toBeNull();
    expect(partial?.peak?.height).toBe(1.4);
  });

  it('respecte la fenetre, et laisse periode et direction a null quand elles manquent', () => {
    const outlook = waveOutlook({
      series: series({ wavePeriod: [], waveDirection: [] }),
      now: NOW,
      hours: 1,
    });
    expect(outlook?.hours).toHaveLength(2);
    expect(outlook?.current).toMatchObject({ period: null, direction: null });
    expect(outlook?.peak).toMatchObject({ period: null });
  });

  it('se tait sans heure a venir', () => {
    expect(waveOutlook({ series: series({ timeline: [] }), now: NOW })).toBeNull();
  });
});

describe('waveForm', () => {
  it('nomme l etat de la mer selon l echelle de Douglas, par la hauteur', () => {
    expect(WAVE_FORMS.length).toBeGreaterThan(5);
    expect(waveForm(0.05)).toBe('calme');
    expect(waveForm(0.3)).toBe('ridée');
    expect(waveForm(0.8)).toBe('belle');
    expect(waveForm(1.8)).toBe('agitée');
    expect(waveForm(3)).toBe('forte');
    expect(waveForm(5)).toBe('très forte');
    expect(waveForm(7)).toBe('grosse');
    expect(waveForm(12)).toBe('énorme');
  });
});

describe('waveOutlook : houle, clapot, eau et niveau', () => {
  it('porte, à chaque heure, la houle et le clapot avec leur propre période et direction', () => {
    const outlook = waveOutlook({ series: series(), now: NOW, hours: 24 });
    expect(outlook?.hours[0]).toEqual({
      time: '2026-09-28T10:00',
      height: 0.8,
      period: 7,
      direction: 280,
      swell: { height: 0.5, period: 9, direction: 255 },
      windWave: { height: 0.6, period: 3, direction: 310 },
      seaTemperature: 17.1,
      seaLevel: 0.9,
    });
  });

  it('laisse null ce que la réponse ne donne pas, sans jamais le changer en mer plate ou en 0 °C', () => {
    const outlook = waveOutlook({
      series: series({
        swellHeight: [],
        swellPeriod: [],
        swellDirection: [],
        windWaveHeight: [null, null, null, null, null, null, null, null],
        seaTemperature: [],
        seaLevel: [],
      }),
      now: NOW,
    });
    expect(outlook?.hours[0]).toMatchObject({
      swell: { height: null, period: null, direction: null },
      windWave: { height: null },
      seaTemperature: null,
      seaLevel: null,
    });
  });

  it('lit la réponse enregistrée de Marseille : une eau à 15,9 °C et des vagues de moins d’un mètre', () => {
    const outlook = waveOutlook({ series: recorded(marseille), now: DECEMBER_NOW });
    const hour = outlook?.hours[0];
    expect(hour?.time).toBe('2026-12-13T10:00');
    expect(hour?.seaTemperature).toBe(15.9);
    // La hauteur totale combine la houle et le clapot : elle n'est pas leur somme (0,34 + 0,42 = 0,76).
    expect(hour?.swell.height).toBe(0.34);
    expect(hour?.windWave.height).toBe(0.42);
    expect(hour?.height).toBe(0.56);
  });
});

describe('seaLevelOutlook : une marée qui se voit', () => {
  it('dit les pleines et basses mers à venir sur la réponse enregistrée de Dunkerque', () => {
    const outlook = seaLevelOutlook({ series: recorded(dunkerque), now: DECEMBER_NOW });
    expect(outlook?.significant).toBe(true);
    expect(outlook?.range).toBeCloseTo(4.87, 2);
    // Les deux jours à venir : quatre pleines mers et quatre basses mers, à tour de rôle.
    expect(outlook?.extremes.map((extreme) => extreme.kind)).toEqual([
      'high',
      'low',
      'high',
      'low',
      'high',
      'low',
      'high',
      'low',
    ]);
    expect(outlook?.extremes[0]).toEqual({ kind: 'high', time: '2026-12-13T15:00', level: 2.27 });
    expect(outlook?.extremes[1]).toEqual({ kind: 'low', time: '2026-12-13T22:00', level: -1.99 });
    expect(outlook?.extremes.at(-1)).toEqual({
      kind: 'low',
      time: '2026-12-15T10:00',
      level: -2.21,
    });
  });

  it('dit si le niveau monte ou descend, d’après l’heure suivante', () => {
    // 10 h 12 : -1,99 m puis -1,39 m ; 16 h 12 : 1,84 m puis 1,19 m.
    expect(seaLevelOutlook({ series: recorded(dunkerque), now: DECEMBER_NOW })).toMatchObject({
      current: -1.99,
      trend: 'rising',
    });
    const afternoon = new Date('2026-12-13T15:12:00Z');
    expect(seaLevelOutlook({ series: recorded(dunkerque), now: afternoon })).toMatchObject({
      current: 1.84,
      trend: 'falling',
    });
  });

  it('ne parle pas de marée là où le niveau varie à peine : Marseille', () => {
    const outlook = seaLevelOutlook({ series: recorded(marseille), now: DECEMBER_NOW });
    expect(outlook?.significant).toBe(false);
    expect(outlook?.range).toBeCloseTo(0.24, 2);
    expect(outlook?.current).toBe(-0.43);
    // Pas de pleine mer ni de basse mer à annoncer pour quelques centimètres, ni de tendance.
    expect(outlook?.extremes).toEqual([]);
    expect(outlook?.trend).toBeNull();
  });

  it('fixe le seuil de la marée sensible, borne comprise', () => {
    expect(SEA_LEVEL.significantRange).toBe(0.5);
    const rising = (top: number) =>
      seaLevelOutlook({
        series: series({ seaLevel: [0, 0.1, 0.2, top, 0.2, 0.1, 0, 0.1] }),
        now: NOW,
        hours: 24,
      });
    expect(rising(0.5)?.significant).toBe(true);
    expect(rising(0.49)?.significant).toBe(false);
  });

  it('ne compte pas une pleine mer déjà passée', () => {
    // 15 h 30 : la pleine mer de 15 h est passée, la suivante est la basse mer de 22 h.
    const late = new Date('2026-12-13T14:30:00Z');
    const outlook = seaLevelOutlook({ series: recorded(dunkerque), now: late });
    expect(outlook?.extremes[0]).toMatchObject({ kind: 'low', time: '2026-12-13T22:00' });
  });

  it('ne dit un extremum que s’il est confirmé des deux côtés, sans niveau inconnu autour', () => {
    const levels: (number | null)[] = [0, 0.4, 0.9, 1.4, 1.9, 1.4, 0.9, 0.4, 0, 0.4];
    const times = Array.from(
      { length: levels.length },
      (_, i) => `2026-09-28T${String(8 + i).padStart(2, '0')}:00`,
    ) as MarineHourly['timeline'];
    const make = (seaLevel: (number | null)[]) =>
      seaLevelOutlook({
        series: series({
          timeline: times,
          waveHeight: levels.map(() => 1),
          seaLevel,
        }),
        now: NOW,
        hours: 24,
      });
    // Pleine mer à 12 h (1,9 m), ses trois heures de part et d'autre connues.
    expect(make(levels)?.extremes).toEqual([
      { kind: 'high', time: '2026-09-28T12:00', level: 1.9 },
    ]);
    // Un niveau inconnu à 14 h : on ne sait pas si la pleine mer de 12 h en est une.
    expect(make(levels.map((level, i) => (i === 6 ? null : level)))?.extremes).toEqual([]);
    // Une série qui finit trop tôt pour confirmer l'extremum (moins de trois heures après).
    expect(make(levels.slice(0, 7))?.extremes).toEqual([]);
  });

  it('ne confirme pas un extremum trop près du début de la série : il manque ses heures d’avant', () => {
    // 8 h 12 : la fenêtre commence à 8 h, et le niveau y culmine à 9 h (index 1), trop tôt pour
    // regarder trois heures en arrière.
    const early = new Date('2026-09-28T06:12:00Z');
    const outlook = seaLevelOutlook({
      series: series({ seaLevel: [0.2, 1.5, 1.2, 0.9, 0.6, 0.3, 0.1, 0] }),
      now: early,
      hours: 24,
    });
    expect(outlook?.significant).toBe(true);
    expect(outlook?.extremes).toEqual([]);
  });

  it('ne dit pas si le niveau monte quand l’heure suivante est inconnue', () => {
    const outlook = seaLevelOutlook({
      series: series({ seaLevel: [0.2, 0.5, 0.9, null, 1.3, 1.1, 0.8, 0.4] }),
      now: NOW,
    });
    expect(outlook?.current).toBe(0.9);
    expect(outlook?.trend).toBeNull();
  });

  it('ne rapporte qu’une fois un palier de deux niveaux égaux', () => {
    const levels = [0, 0.4, 0.9, 1.4, 1.9, 1.9, 1.4, 0.9, 0.4, 0];
    const times = Array.from(
      { length: levels.length },
      (_, i) => `2026-09-28T${String(8 + i).padStart(2, '0')}:00`,
    ) as MarineHourly['timeline'];
    const outlook = seaLevelOutlook({
      series: series({ timeline: times, waveHeight: levels.map(() => 1), seaLevel: levels }),
      now: NOW,
      hours: 24,
    });
    expect(outlook?.extremes).toEqual([{ kind: 'high', time: '2026-09-28T12:00', level: 1.9 }]);
  });

  it('se tait sans niveau connu, ou avec un seul : une absence n’est pas un niveau de zéro', () => {
    const none = series({ seaLevel: [null, null, null, null, null, null, null, null] });
    expect(seaLevelOutlook({ series: none, now: NOW })).toBeNull();
    expect(seaLevelOutlook({ series: series({ seaLevel: [] }), now: NOW })).toBeNull();
    const one = series({ seaLevel: [null, null, 0.9, null, null, null, null, null] });
    expect(seaLevelOutlook({ series: one, now: NOW })).toBeNull();
    expect(seaLevelOutlook({ series: series({ timeline: [] }), now: NOW })).toBeNull();
  });

  it('rend un niveau courant inconnu quand l’heure courante n’a pas de valeur', () => {
    const outlook = seaLevelOutlook({
      series: series({ seaLevel: [0.2, 0.5, null, 1.2, 1.3, 1.1, 0.8, 0.4] }),
      now: NOW,
    });
    expect(outlook?.current).toBeNull();
    expect(outlook?.trend).toBeNull();
  });
});
