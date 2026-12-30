import { describe, expect, it } from 'vitest';
import { gridPoints } from '../domain/grid';
import type { ForecastGrid, GridSeries } from '../domain/grid';
import { cellWhere, mapCellsLists } from './mapCellsPresentation';

const STEP = 10;
/** Les espaces insécables (avant une unité, entre milliers) ne comptent pas pour la lecture du test. */
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');
const plainAll = (items: readonly string[] | undefined): string[] => (items ?? []).map(plain);

function gridOf(
  over: Partial<Record<'temperature' | 'precipitation' | 'cape' | 'weatherCode', GridSeries>>,
): ForecastGrid {
  const empty: GridSeries = [Array.from({ length: 9 }, () => null)];
  return {
    model: 'arome',
    provenance: 'forecast',
    points: gridPoints({ latitude: 45, longitude: 5 }, 3, STEP),
    stepKm: STEP,
    times: ['2026-09-28T12:00'],
    temperature: empty,
    precipitation: empty,
    windSpeed: empty,
    windDirection: empty,
    windGusts: empty,
    snowfall: empty,
    cape: empty,
    weatherCode: empty,
    ...over,
  };
}

const BASE = { index: 0, rainMinMm: 0.1, spreadMin: 0.5 };

describe('cellWhere', () => {
  it('situe une case par sa distance et sa direction, ou sur le lieu', () => {
    expect(plain(cellWhere({ distanceKm: 10, direction: 'N' }))).toBe('À 10 km au nord');
    expect(plain(cellWhere({ distanceKm: 14.142, direction: 'NE' }))).toBe('À 14 km au nord-est');
    expect(plain(cellWhere({ distanceKm: 10, direction: 'O' }))).toBe('À 10 km à l’ouest');
    expect(plain(cellWhere({ distanceKm: 10, direction: 'E' }))).toBe('À 10 km à l’est');
    expect(plain(cellWhere({ distanceKm: 14.142, direction: 'SO' }))).toBe('À 14 km au sud-ouest');
    expect(plain(cellWhere({ distanceKm: 0, direction: null }))).toBe('Sur le lieu');
  });
});

describe('mapCellsLists, pluie', () => {
  const precipitation: GridSeries = [[0, 4, 0.05, null, 1.2, 0, 0, 0, 9]];

  it('liste les cases les plus arrosées, avec leur place, et compte les cases sans valeur à part', () => {
    const result = mapCellsLists({
      ...BASE,
      grid: gridOf({ precipitation }),
      layer: 'pluie',
      isSpread: false,
    });
    expect(result.lists).toHaveLength(1);
    expect(result.lists[0]?.title).toBe('Cases les plus arrosées (prévu)');
    expect(plainAll(result.lists[0]?.items)).toEqual([
      `À 14 km au sud-est : 9 mm en une heure`,
      `À 10 km au nord : 4 mm en une heure`,
      `Sur le lieu : 1,2 mm en une heure`,
    ]);
    // 0,05 mm est sous le seuil de la carte : connue, pas marquante ; une case sans valeur est dite.
    expect(result.note).toBe('1 case sans valeur n’est pas classée.');
  });

  it('ne liste rien quand il ne pleut sur aucune case, sans inventer de pluie', () => {
    const dry: GridSeries = [[0, 0, 0, 0, 0, 0, 0, 0, 0]];
    const result = mapCellsLists({
      ...BASE,
      grid: gridOf({ precipitation: dry }),
      layer: 'pluie',
      isSpread: false,
    });
    expect(plainAll(result.lists[0]?.items)).toEqual([]);
    expect(result.note).toBeNull();
  });
});

describe('mapCellsLists, température', () => {
  const temperature: GridSeries = [[10, 12, 14, 9, 11, 13, 15, 16, 8]];

  it('donne les trois cases les plus chaudes et les trois plus fraîches', () => {
    const result = mapCellsLists({
      ...BASE,
      grid: gridOf({ temperature }),
      layer: 'temperature',
      isSpread: false,
    });
    expect(result.lists.map((list) => list.title)).toEqual([
      'Cases les plus chaudes (prévu)',
      'Cases les plus fraîches (prévu)',
    ]);
    expect(plainAll(result.lists[0]?.items)).toEqual([
      `À 10 km au sud : 16 °C`,
      `À 14 km au sud-ouest : 15 °C`,
      `À 14 km au nord-est : 14 °C`,
    ]);
    expect(plainAll(result.lists[1]?.items)).toEqual([
      `À 14 km au sud-est : 8 °C`,
      `À 10 km à l’ouest : 9 °C`,
      `À 14 km au nord-ouest : 10 °C`,
    ]);
    expect(result.note).toBeNull();
  });

  it('signe un moins typographique pour le gel', () => {
    const cold: GridSeries = [[-3, 1, 2, 1, 1, 1, 1, 1, 1]];
    const result = mapCellsLists({
      ...BASE,
      grid: gridOf({ temperature: cold }),
      layer: 'temperature',
      isSpread: false,
    });
    expect(plain(result.lists[1]?.items[0] ?? '')).toBe(`À 14 km au nord-ouest : −3 °C`);
  });
});

describe('mapCellsLists, orage', () => {
  const cape: GridSeries = [[null, 2400, 1200, null, 100, null, null, null, null]];
  const precipitation: GridSeries = [[null, 2, 1, null, 0, null, null, null, null]];
  const weatherCode: GridSeries = [[null, null, 95, null, null, null, null, null, null]];

  it('liste les cases d’orage, le niveau dit en mots, la CAPE quand elle existe', () => {
    const result = mapCellsLists({
      ...BASE,
      grid: gridOf({ cape, precipitation, weatherCode }),
      layer: 'orage',
      isSpread: false,
    });
    expect(result.lists[0]?.title).toBe('Cases d’orage les plus fortes (prévu)');
    expect(plainAll(result.lists[0]?.items)).toEqual([
      `À 10 km au nord : orage fort, CAPE 2 400 J/kg`,
      `À 14 km au nord-est : orage probable, CAPE 1 200 J/kg`,
    ]);
    // Sept cases sans CAPE ni code : rien n'y est dit, ni orage ni absence d'orage.
    expect(result.note).toBe('6 cases sans CAPE ni code météo : rien n’y est dit.');
  });

  it('dit un orage codé par le modèle sans CAPE', () => {
    const code: GridSeries = [[null, 96, null, null, null, null, null, null, null]];
    const result = mapCellsLists({
      ...BASE,
      grid: gridOf({ weatherCode: code }),
      layer: 'orage',
      isSpread: false,
    });
    expect(plainAll(result.lists[0]?.items)).toEqual([
      'À 10 km au nord : orage fort, code du modèle',
    ]);
  });
});

describe('mapCellsLists, désaccord entre modèles', () => {
  it('liste les cases où les modèles s’écartent le plus, en pluie comme en température', () => {
    const spreadRain: GridSeries = [[0, 3.2, 0.1, null, 0, 0, 0, 0, 1.4]];
    const rain = mapCellsLists({
      ...BASE,
      grid: gridOf({ precipitation: spreadRain }),
      layer: 'pluie',
      isSpread: true,
    });
    expect(rain.lists[0]?.title).toBe('Cases où les modèles s’écartent le plus, pluie');
    expect(plainAll(rain.lists[0]?.items)).toEqual([
      `À 10 km au nord : 3,2 mm d’écart`,
      `À 14 km au sud-est : 1,4 mm d’écart`,
    ]);
    expect(rain.note).toBe('1 case sans valeur n’est pas classée.');

    const spreadTemp: GridSeries = [[0.2, 2.5, 0.8, 0, 0, 0, 0, 0, 0]];
    const temperature = mapCellsLists({
      ...BASE,
      grid: gridOf({ temperature: spreadTemp }),
      layer: 'temperature',
      isSpread: true,
    });
    expect(temperature.lists[0]?.title).toBe(
      'Cases où les modèles s’écartent le plus, température',
    );
    expect(plainAll(temperature.lists[0]?.items)).toEqual([
      `À 10 km au nord : 2,5 °C d’écart`,
      `À 14 km au nord-est : 0,8 °C d’écart`,
    ]);
  });
});

describe('mapCellsLists, vent, rafales et neige', () => {
  const HOURS = 26;
  const rows = (values: readonly (number | null)[]): GridSeries =>
    Array.from({ length: HOURS }, () => [...values]);
  const calm = rows([0, 0, 0, 0, 0, 0, 0, 0, 0]);

  function windGrid(
    over: Partial<Record<'windSpeed' | 'windDirection' | 'windGusts' | 'snowfall', GridSeries>>,
  ) {
    return {
      ...gridOf({}),
      times: Array.from(
        { length: HOURS },
        (_, h) => `2026-09-${28 + Math.floor(h / 24)}T${String(h % 24).padStart(2, '0')}:00`,
      ),
      windSpeed: calm,
      windDirection: rows([200, 200, 200, 200, 200, 200, 200, 200, 200]),
      windGusts: calm,
      snowfall: calm,
      ...over,
    } satisfies ForecastGrid;
  }

  it('liste les cases les plus ventees avec la direction d’ou vient le vent, dans l’unite choisie', () => {
    const grid = windGrid({
      windSpeed: rows([10, 45, 25, null, 5, 30, 0, 80, 22]),
      windDirection: rows([null, 270, 200, 90, 90, 45, 90, 315, 0]),
    });
    const kmh = mapCellsLists({ ...BASE, grid, layer: 'vent', isSpread: false });
    expect(kmh.lists[0]?.title).toBe('Cases les plus ventées (prévu)');
    expect(plainAll(kmh.lists[0]?.items)).toEqual([
      'À 10 km au sud : 80 km/h du NO',
      'À 10 km au nord : 45 km/h du O',
      'À 10 km à l’est : 30 km/h du NE',
      'À 14 km au nord-est : 25 km/h du S',
      'À 14 km au sud-est : 22 km/h du N',
    ]);
    expect(kmh.note).toBe('1 case sans valeur n’est pas classée.');

    const knots = mapCellsLists({ ...BASE, grid, layer: 'vent', isSpread: false, windUnit: 'kt' });
    expect(plainAll(knots.lists[0]?.items)[0]).toBe('À 10 km au sud : 43 kt du NO');
  });

  it('n’ajoute pas de direction quand le modèle n’en donne pas', () => {
    const grid = windGrid({
      windSpeed: rows([40, 0, 0, 0, 0, 0, 0, 0, 0]),
      windDirection: rows([null, null, null, null, null, null, null, null, null]),
    });
    const result = mapCellsLists({ ...BASE, grid, layer: 'vent', isSpread: false });
    expect(plainAll(result.lists[0]?.items)).toEqual(['À 14 km au nord-ouest : 40 km/h']);
  });

  it('ne liste rien par vent faible : la carte non plus ne colore pas', () => {
    const grid = windGrid({ windSpeed: rows([19, 10, 5, 0, 3, 12, 15, 8, 1]) });
    const result = mapCellsLists({ ...BASE, grid, layer: 'vent', isSpread: false });
    expect(plainAll(result.lists[0]?.items)).toEqual([]);
    expect(result.note).toBeNull();
  });

  it('liste les rafales les plus fortes, sans les confondre avec le vent moyen', () => {
    const grid = windGrid({
      windSpeed: rows([90, 90, 90, 90, 90, 90, 90, 90, 90]),
      windGusts: rows([null, 55, 130, 39, 60, 0, 0, 0, 0]),
    });
    const result = mapCellsLists({ ...BASE, grid, layer: 'rafales', isSpread: false });
    expect(result.lists[0]?.title).toBe('Cases aux rafales les plus fortes (prévu)');
    expect(plainAll(result.lists[0]?.items)).toEqual([
      'À 14 km au nord-est : rafales de 130 km/h',
      'Sur le lieu : rafales de 60 km/h',
      'À 10 km au nord : rafales de 55 km/h',
    ]);
    expect(result.note).toBe('1 case sans valeur n’est pas classée.');
  });

  it('liste les cases ou il tombe le plus de neige en 24 heures, une heure manquante rendant le cumul incalculable', () => {
    const grid = windGrid({
      snowfall: Array.from({ length: HOURS }, (_, hour) => [
        hour === 12 ? null : 0.1,
        0.5,
        1,
        0,
        0.02,
        0.25,
        0,
        0,
        0.02,
      ]),
    });
    const result = mapCellsLists({ ...BASE, grid, layer: 'neige', isSpread: false });
    expect(result.lists[0]?.title).toBe('Cases où il tombe le plus de neige (prévu)');
    expect(plainAll(result.lists[0]?.items)).toEqual([
      'À 14 km au nord-est : 24 cm en 24 h',
      'À 10 km au nord : 12 cm en 24 h',
      'À 10 km à l’est : 6 cm en 24 h',
    ]);
    expect(result.note).toBe(
      '1 case sans cumul calculable (il manque au moins une heure) n’est pas classée.',
    );
  });

  it('dit quand la grille ne couvre pas 24 heures après l’échéance, sans cumul inventé', () => {
    const grid = windGrid({ snowfall: rows([1, 1, 1, 1, 1, 1, 1, 1, 1]) });
    const result = mapCellsLists({ ...BASE, grid, layer: 'neige', isSpread: false, index: 5 });
    expect(plainAll(result.lists[0]?.items)).toEqual([]);
    expect(result.note).toBe(
      '9 cases sans cumul calculable (il manque au moins une heure) ne sont pas classées.',
    );
  });
});
