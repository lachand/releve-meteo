import { describe, expect, it } from 'vitest';
import { gridPoints } from './grid';
import type { ForecastGrid, GridSeries } from './grid';
import { markedCells, markedStorms } from './markedCells';

/*
 * Les cases les plus marquees d'une carte, en mots : ce que la carte montre par la couleur, pour
 * qui ne la voit pas. Une case sans valeur n'est jamais un zero : comptee a part.
 */

const STEP = 10;

/** Grille 3 x 3 autour de (45, 5), un seul instant. Cases lues ligne par ligne, du nord-ouest au sud-est. */
function gridOf(
  over: Partial<Record<'temperature' | 'precipitation' | 'cape' | 'weatherCode', GridSeries>> = {},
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

describe('markedCells', () => {
  //   nord-ouest 1,0   nord 4,0   nord-est 2,0
  //   ouest      0,0   lieu 0,2   est      null
  //   sud-ouest  0,0   sud 9,0    sud-est  4,0
  const values = [1, 4, 2, 0, 0.2, null, 0, 9, 4];

  it('classe les cases de la plus marquée à la moins marquée, la plus proche d’abord à égalité', () => {
    const result = markedCells({ grid: gridOf(), values, order: 'highest', count: 4 });
    expect(result.cells.map((cell) => [cell.row, cell.col, cell.value])).toEqual([
      [2, 1, 9],
      // 4 mm au nord (10 km) avant 4 mm au sud-est (14 km).
      [0, 1, 4],
      [2, 2, 4],
      [0, 2, 2],
    ]);
  });

  it('dit où est chaque case : distance et direction depuis le lieu', () => {
    const result = markedCells({ grid: gridOf(), values, order: 'highest', count: 9 });
    const at = (row: number, col: number) =>
      result.cells.find((cell) => cell.row === row && cell.col === col);
    expect(at(0, 1)).toMatchObject({ distanceKm: 10, direction: 'N' });
    expect(at(2, 1)).toMatchObject({ distanceKm: 10, direction: 'S' });
    expect(at(1, 0)).toMatchObject({ distanceKm: 10, direction: 'O' });
    expect(at(0, 2)?.direction).toBe('NE');
    expect(at(0, 2)?.distanceKm).toBeCloseTo(14.142, 3);
    expect(at(2, 2)?.direction).toBe('SE');
    expect(at(2, 0)?.direction).toBe('SO');
    expect(at(0, 0)?.direction).toBe('NO');
    // La case du lieu : à zéro kilomètre, sans direction.
    expect(at(1, 1)).toMatchObject({ distanceKm: 0, direction: null, value: 0.2 });
  });

  it('compte à part les cases sans valeur, jamais comme un zéro', () => {
    const result = markedCells({ grid: gridOf(), values, order: 'highest', count: 9 });
    expect(result.known).toBe(8);
    expect(result.missing).toBe(1);
    expect(result.cells.some((cell) => cell.row === 1 && cell.col === 2)).toBe(false);
    // Une valeur absente de la série (série trop courte) est aussi une case sans valeur.
    const short = markedCells({ grid: gridOf(), values: [3], order: 'highest', count: 9 });
    expect(short.known).toBe(1);
    expect(short.missing).toBe(8);
  });

  it('ne retient que les valeurs qui comptent (la pluie sous le seuil n’est pas une pluie)', () => {
    const result = markedCells({
      grid: gridOf(),
      values,
      order: 'highest',
      count: 9,
      qualifies: (value) => value >= 1,
    });
    expect(result.cells.map((cell) => cell.value)).toEqual([9, 4, 4, 2, 1]);
    // Les cases à 0 et 0,2 mm ont une valeur : connues, simplement pas marquantes.
    expect(result.known).toBe(8);
  });

  it('classe aussi du plus bas au plus haut, pour la température la plus fraîche', () => {
    const result = markedCells({ grid: gridOf(), values, order: 'lowest', count: 3 });
    expect(result.cells.map((cell) => cell.value)).toEqual([0, 0, 0.2]);
    // À égalité (0 et 0), la plus proche du lieu d'abord : 10 km à l'ouest avant 14 km au sud-ouest.
    expect(result.cells.map((cell) => [cell.row, cell.col])).toEqual([
      [1, 0],
      [2, 0],
      [1, 1],
    ]);
  });

  it('départage deux cases égales et à la même distance : la plus à l’ouest d’abord', () => {
    const tie = [null, null, null, 5, null, 5, null, null, null];
    const result = markedCells({ grid: gridOf(), values: tie, order: 'highest', count: 2 });
    expect(result.cells.map((cell) => [cell.row, cell.col, cell.direction])).toEqual([
      [1, 0, 'O'],
      [1, 2, 'E'],
    ]);
  });

  it('ne rend rien sans valeur ou sans case demandée', () => {
    const none = markedCells({ grid: gridOf(), values: [], order: 'highest', count: 3 });
    expect(none).toEqual({ cells: [], known: 0, missing: 9 });
    expect(markedCells({ grid: gridOf(), values, order: 'highest', count: 0 }).cells).toEqual([]);
  });
});

describe('markedStorms', () => {
  // CAPE et pluie : quatre cases orageuses de niveaux différents, une sans orage, le reste sans donnée.
  const cape: GridSeries = [[null, 2400, 1200, null, 100, 700, null, 2400, null]];
  const precipitation: GridSeries = [[null, 2, 1, null, 0, 1, null, 3, null]];
  const weatherCode: GridSeries = [[null, null, null, null, null, null, null, null, null]];

  it('classe les orages du plus fort au plus faible, puis par CAPE, puis par proximité', () => {
    const result = markedStorms({
      grid: gridOf({ cape, precipitation, weatherCode }),
      index: 0,
      count: 5,
    });
    expect(result.cells.map((cell) => [cell.row, cell.col, cell.level, cell.cape])).toEqual([
      [0, 1, 'high', 2400],
      [2, 1, 'high', 2400],
      [0, 2, 'moderate', 1200],
      [1, 2, 'low', 700],
    ]);
    expect(result.cells[0]).toMatchObject({ distanceKm: 10, direction: 'N' });
  });

  it('distingue l’absence de donnée de l’absence d’orage', () => {
    const result = markedStorms({
      grid: gridOf({ cape, precipitation, weatherCode }),
      index: 0,
      count: 5,
    });
    // Cinq cases avec CAPE (dont une sans orage : 100 J/kg, pas de pluie), quatre sans donnée du tout.
    expect(result.known).toBe(5);
    expect(result.missing).toBe(4);
    expect(result.cells).toHaveLength(4);
  });

  it('retient un orage codé par le modèle même sans CAPE, et place la CAPE absente après la présente', () => {
    const code: GridSeries = [[null, 95, 95, null, null, null, null, null, null]];
    const withCape: GridSeries = [[null, null, 800, null, null, null, null, null, null]];
    const result = markedStorms({
      grid: gridOf({ weatherCode: code, cape: withCape }),
      index: 0,
      count: 5,
    });
    expect(result.cells.map((cell) => [cell.row, cell.col, cell.level, cell.cape])).toEqual([
      // Code 95 sans CAPE élevée : orage probable ; avec 800 J/kg, aussi : la CAPE connue passe devant.
      [0, 2, 'moderate', 800],
      [0, 1, 'moderate', null],
    ]);
  });

  it('ne rend rien quand le modèle ne fournit ni CAPE ni code', () => {
    const result = markedStorms({ grid: gridOf(), index: 0, count: 5 });
    expect(result).toEqual({ cells: [], known: 0, missing: 9 });
    expect(
      markedStorms({ grid: gridOf({ cape, precipitation, weatherCode }), index: 7, count: 5 }),
    ).toEqual({
      cells: [],
      known: 0,
      missing: 9,
    });
  });
});
