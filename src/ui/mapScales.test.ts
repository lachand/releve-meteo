import { describe, expect, it } from 'vitest';
import {
  GUST_COLORS,
  GUST_THRESHOLDS,
  RAIN_COLORS,
  SNOW_COLORS,
  SNOW_THRESHOLDS_CM,
  SPREAD_COLORS,
  SPREAD_THRESHOLDS,
  TEMPERATURE_GRADIENT,
  THUNDER_COLORS,
  WIND_COLORS,
  WIND_THRESHOLDS,
  gustColor,
  rainClass,
  rainColor,
  snowColor,
  spreadColor,
  temperatureColor,
  thunderColor,
  windColor,
} from './mapScales';
import { PHENOMENON_THRESHOLDS } from '../domain/phenomena';
import { WIND_STRENGTH_KMH } from './symbols/windStrength';

describe('rainClass', () => {
  it('laisse sans couleur une case seche ou sans valeur, jamais comme zero', () => {
    expect(rainClass(null)).toBeNull();
    expect(rainClass(0)).toBeNull();
    expect(rainClass(0.09)).toBeNull();
    expect(rainColor(null)).toBeNull();
  });

  it('classe la pluie par seuils croissants', () => {
    expect(rainClass(0.1)).toBe(0);
    expect(rainClass(0.49)).toBe(0);
    expect(rainClass(0.5)).toBe(1);
    expect(rainClass(2)).toBe(2);
    expect(rainClass(7)).toBe(3);
    expect(rainClass(10)).toBe(4);
    expect(rainClass(60)).toBe(4);
    expect(rainColor(3)).toBe(RAIN_COLORS[2]);
  });
});

describe('temperatureColor', () => {
  const range = { min: 10, max: 30 };

  it('va du bleu au rouge sur la plage de la carte', () => {
    expect(temperatureColor(10, range)).toBe('#2f5f8f');
    expect(temperatureColor(30, range)).toBe('#a8392c');
  });

  it('borne les valeurs hors plage', () => {
    expect(temperatureColor(-5, range)).toBe('#2f5f8f');
    expect(temperatureColor(45, range)).toBe('#a8392c');
  });

  it('interpole entre deux reperes', () => {
    // 10 % de la plage : a mi-chemin entre les deux premiers reperes.
    expect(temperatureColor(12, range)).toBe('#5783aa');
  });

  it('prend le milieu de l echelle quand toute la carte a la meme temperature', () => {
    expect(temperatureColor(18, { min: 18, max: 18 })).toBe(temperatureColor(20, range));
  });

  it('expose le degrade de la legende', () => {
    expect(TEMPERATURE_GRADIENT).toMatch(/^linear-gradient\(to right, #2f5f8f, .*#a8392c\)$/);
  });
});

describe('spreadColor', () => {
  it('laisse sans couleur un accord, ou un ecart absent, jamais comme zero', () => {
    expect(spreadColor(null, 'temperature')).toBeNull();
    expect(spreadColor(0, 'temperature')).toBeNull();
    expect(spreadColor(0.4, 'temperature')).toBeNull();
    expect(spreadColor(0.05, 'rain')).toBeNull();
  });

  it('colore selon les seuils de la grandeur, du plus clair au plus fonce', () => {
    expect(spreadColor(0.5, 'temperature')).toBe(SPREAD_COLORS[0]);
    expect(spreadColor(2.5, 'temperature')).toBe(SPREAD_COLORS[2]);
    expect(spreadColor(12, 'temperature')).toBe(SPREAD_COLORS[4]);
    expect(spreadColor(0.5, 'rain')).toBe(SPREAD_COLORS[1]);
    expect(SPREAD_THRESHOLDS.temperature).toHaveLength(SPREAD_COLORS.length);
    expect(SPREAD_THRESHOLDS.rain).toHaveLength(SPREAD_COLORS.length);
  });
});

describe('thunderColor', () => {
  it('ne colore que les cases ou un orage est prevu', () => {
    expect(thunderColor(null)).toBeNull();
    expect(thunderColor('low')).toBe(THUNDER_COLORS.low);
    expect(thunderColor('high')).toBe(THUNDER_COLORS.high);
  });
});

describe('echelles du vent, des rafales et de la neige', () => {
  it('laissent sans couleur une case sans valeur ou sous le premier seuil, jamais comme zero', () => {
    expect(windColor(null)).toBeNull();
    expect(windColor(0)).toBeNull();
    expect(windColor(19.9)).toBeNull();
    expect(gustColor(null)).toBeNull();
    expect(gustColor(39.9)).toBeNull();
    expect(snowColor(null)).toBeNull();
    expect(snowColor(0)).toBeNull();
    expect(snowColor(0.4)).toBeNull();
  });

  it('classent par seuils croissants, le dernier ouvert vers le haut', () => {
    expect(windColor(20)).toBe(WIND_COLORS[0]);
    expect(windColor(39.9)).toBe(WIND_COLORS[0]);
    expect(windColor(40)).toBe(WIND_COLORS[1]);
    expect(windColor(79)).toBe(WIND_COLORS[2]);
    expect(windColor(80)).toBe(WIND_COLORS[3]);
    expect(windColor(200)).toBe(WIND_COLORS[3]);
    expect(gustColor(40)).toBe(GUST_COLORS[0]);
    expect(gustColor(100)).toBe(GUST_COLORS[3]);
    expect(snowColor(0.5)).toBe(SNOW_COLORS[0]);
    expect(snowColor(4.9)).toBe(SNOW_COLORS[1]);
    expect(snowColor(20)).toBe(SNOW_COLORS[4]);
    expect(snowColor(80)).toBe(SNOW_COLORS[4]);
  });

  it('ont autant de couleurs que de seuils, des seuils croissants', () => {
    for (const [thresholds, colors] of [
      [WIND_THRESHOLDS, WIND_COLORS],
      [GUST_THRESHOLDS, GUST_COLORS],
      [SNOW_THRESHOLDS_CM, SNOW_COLORS],
    ] as const) {
      expect(colors).toHaveLength(thresholds.length);
      expect([...thresholds]).toEqual([...thresholds].sort((a, b) => a - b));
    }
  });

  it('reprennent les seuils deja publies : force du vent de la fleche, vent fort des alertes', () => {
    // Un seul vocabulaire : la carte ne dit pas « fort » ailleurs qu'a l'ecran de l'alerte.
    expect([...WIND_THRESHOLDS].slice(0, 3)).toEqual([...WIND_STRENGTH_KMH]);
    const { lowGustKmh, moderateGustKmh, highGustKmh } = PHENOMENON_THRESHOLDS.strongWind;
    expect([...GUST_THRESHOLDS].slice(1)).toEqual([lowGustKmh, moderateGustKmh, highGustKmh]);
  });
});
