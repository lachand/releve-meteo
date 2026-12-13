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
