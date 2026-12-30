import { describe, expect, it } from 'vitest';
import { gridPoints } from '../domain/grid';
import type { ForecastGrid, GridSeries } from '../domain/grid';
import { LAYER_ORDER, paintCells } from './forecastPaint';
import { GUST_COLORS, RAIN_COLORS, SNOW_COLORS, WIND_COLORS } from './mapScales';

/*
 * Ce que la carte de prevision peint dans chaque case a une echeance : couleur, texte, fleche. Une
 * case sans valeur est dite manquante (contour pointille), jamais peinte comme un zero.
 */

const STEP = 10;
const HOURS = 30;
const MISSING_CELL = { missing: true, fill: null, text: '', heading: null };

function rows(fill: (row: number, point: number) => number | null, count = HOURS): GridSeries {
  return Array.from({ length: count }, (_, row) =>
    Array.from({ length: 9 }, (_, point) => fill(row, point)),
  );
}

function gridOf(over: Partial<ForecastGrid> = {}): ForecastGrid {
  const empty = rows(() => null);
  return {
    model: 'arome',
    provenance: 'forecast',
    points: gridPoints({ latitude: 45, longitude: 5 }, 3, STEP),
    stepKm: STEP,
    times: Array.from(
      { length: HOURS },
      (_, hour) => `2026-09-${28 + Math.floor(hour / 24)}T${String(hour % 24).padStart(2, '0')}:00`,
    ),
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

/** Valeur du point dans la liste (null compris), puis `rest` au-dela : un null de la liste reste null. */
const byPoint =
  (list: readonly (number | null)[], rest: number | null) =>
  (_row: number, point: number): number | null =>
    point < list.length ? (list[point] ?? null) : rest;

const BASE = { index: 0, isSpread: false, temperatureRange: null, windUnit: 'kmh' } as const;
/** Les espaces insecables ne comptent pas pour la lecture du test. */
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

describe('LAYER_ORDER', () => {
  it('range les couches de la plus courante a la plus rare, sans doublon', () => {
    expect(LAYER_ORDER).toEqual(['pluie', 'neige', 'temperature', 'vent', 'rafales', 'orage']);
  });
});

describe('paintCells, pluie', () => {
  const grid = gridOf({ precipitation: rows(byPoint([null, 0, 0.05, 0.4, 3], 12)) });

  it('peint la pluie par seuils et ecrit la valeur des cases qui en ont', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'pluie' });
    // Sec : ni couleur ni texte, mais une valeur (contour plein).
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '', heading: null });
    expect(cells[2]).toEqual({ missing: false, fill: null, text: '', heading: null });
    expect(cells[3]).toEqual({ missing: false, fill: RAIN_COLORS[0], text: '0,4', heading: null });
    expect(cells[4]).toEqual({ missing: false, fill: RAIN_COLORS[2], text: '3', heading: null });
    expect(cells[8]).toEqual({ missing: false, fill: RAIN_COLORS[4], text: '12', heading: null });
  });

  it('dit manquante une case sans valeur, jamais seche', () => {
    expect(paintCells({ ...BASE, grid, layer: 'pluie' })[0]).toEqual(MISSING_CELL);
  });
});

describe('paintCells, temperature', () => {
  const grid = gridOf({ temperature: rows((_, point) => (point === 0 ? null : point - 4)) });

  it('ecrit la temperature arrondie, avec le vrai signe moins, sur l echelle de la carte', () => {
    const cells = paintCells({
      ...BASE,
      grid,
      layer: 'temperature',
      temperatureRange: { min: -3, max: 4 },
    });
    expect(cells[1]?.text).toBe('\u22123');
    expect(cells[5]?.text).toBe('1');
    expect(cells[1]?.fill).toMatch(/^#[0-9a-f]{6}$/);
    expect(cells[0]).toEqual(MISSING_CELL);
  });

  it('prend une echelle d un seul point quand la carte n en a pas encore', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'temperature' });
    expect(cells[2]?.fill).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('paintCells, vent', () => {
  const grid = gridOf({
    windSpeed: rows(byPoint([null, 0, 3, 12, 25, 50, 65, 90, 200], null)),
    windDirection: rows((_, point) => (point === 5 ? null : 200)),
  });

  it('ecrit la vitesse, la colore des 20 km/h et tourne la fleche vers ou va le vent', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'vent' });
    expect(cells[3]).toEqual({ missing: false, fill: null, text: '12', heading: 20 });
    expect(cells[4]).toEqual({ missing: false, fill: WIND_COLORS[0], text: '25', heading: 20 });
    expect(cells[6]).toEqual({ missing: false, fill: WIND_COLORS[2], text: '65', heading: 20 });
    expect(cells[8]).toEqual({ missing: false, fill: WIND_COLORS[3], text: '200', heading: 20 });
  });

  it('ne dessine pas de fleche par vent calme ni sans direction, mais ecrit la valeur', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'vent' });
    // 0 et 3 km/h : calme (moins de 5 km/h).
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '0', heading: null });
    expect(cells[2]).toEqual({ missing: false, fill: null, text: '3', heading: null });
    // 50 km/h sans direction connue.
    expect(cells[5]).toEqual({ missing: false, fill: WIND_COLORS[1], text: '50', heading: null });
  });

  it('dit manquante une case sans vitesse', () => {
    expect(paintCells({ ...BASE, grid, layer: 'vent' })[0]).toEqual(MISSING_CELL);
  });

  it('ecrit la vitesse dans l unite choisie, sans changer la couleur', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'vent', windUnit: 'kt' });
    // 50 km/h = 27 nœuds ; la case reste de la meme classe.
    expect(cells[5]?.text).toBe('27');
    expect(cells[5]?.fill).toBe(WIND_COLORS[1]);
    expect(cells[4]?.text).toBe('13');
  });

  it('prend le cap de la fleche modulo 360 : un vent du nord va vers le sud', () => {
    const north = gridOf({
      windSpeed: rows(() => 30),
      windDirection: rows(byPoint([0, 90, 180, 270, 350], 45)),
    });
    const headings = paintCells({ ...BASE, grid: north, layer: 'vent' }).map((c) => c.heading);
    expect(headings.slice(0, 5)).toEqual([180, 270, 0, 90, 170]);
  });
});

describe('paintCells, rafales', () => {
  const grid = gridOf({
    windSpeed: rows(() => 30),
    windDirection: rows(() => 200),
    windGusts: rows(byPoint([null, 20, 45, 70, 120], 85)),
  });

  it('colore des 40 km/h, ecrit la rafale et ne dessine pas de fleche', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'rafales' });
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '20', heading: null });
    expect(cells[2]).toEqual({ missing: false, fill: GUST_COLORS[0], text: '45', heading: null });
    expect(cells[4]).toEqual({ missing: false, fill: GUST_COLORS[3], text: '120', heading: null });
  });

  it('dit manquante une case sans rafale : la vitesse moyenne ne la remplace pas', () => {
    expect(paintCells({ ...BASE, grid, layer: 'rafales' })[0]).toEqual(MISSING_CELL);
  });

  it('ecrit la rafale en nœuds quand l utilisateur les prefere', () => {
    expect(paintCells({ ...BASE, grid, layer: 'rafales', windUnit: 'kt' })[3]?.text).toBe('38');
  });
});

describe('paintCells, neige', () => {
  const grid = gridOf({
    snowfall: rows(byPoint([null, 0, 0, 0.01, 0.1, 0.5, 1, 4, 10], 0)),
  });

  it('cumule les 24 heures qui suivent et colore des 0,5 cm', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'neige' });
    // Point 1 : rien ne tombe. Valeur connue, case seche.
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '', heading: null });
    // Point 3 : 24 x 0,01 cm = 0,24 : des traces, ni couleur ni texte.
    expect(cells[3]).toEqual({ missing: false, fill: null, text: '', heading: null });
    // Point 5 : 24 x 0,5 cm = 12 cm.
    expect(cells[5]).toEqual({ missing: false, fill: SNOW_COLORS[3], text: '12', heading: null });
    expect(cells[8]?.text).toBe('240');
    expect(cells[8]?.fill).toBe(SNOW_COLORS[4]);
  });

  it('dit manquante une case dont une heure manque, jamais un cumul a zero', () => {
    expect(paintCells({ ...BASE, grid, layer: 'neige' })[0]).toEqual(MISSING_CELL);
  });

  it('dit toutes les cases manquantes quand la grille ne couvre pas 24 heures apres l echeance', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'neige', index: 10 });
    expect(cells.every((cell) => cell.missing)).toBe(true);
  });
});

describe('paintCells, orage', () => {
  const grid = gridOf({
    cape: rows(byPoint([null, 100, 600, 1200, 2200], null)),
    precipitation: rows(() => 1),
    weatherCode: rows((_, point) => (point === 5 ? 96 : point === 6 ? 3 : null)),
  });

  it('ecrit la CAPE des cases d orage et le mot « orage » quand seul le code le dit', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'orage' });
    expect(plain(cells[4]?.text ?? '')).toBe('2 200');
    expect(cells[4]?.fill).not.toBeNull();
    expect(cells[5]).toMatchObject({ missing: false, text: 'orage' });
    // CAPE faible, pas d'orage : case connue, sans couleur ni texte.
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '', heading: null });
  });

  it('dit manquante une case sans CAPE ni code', () => {
    expect(paintCells({ ...BASE, grid, layer: 'orage' })[0]).toEqual(MISSING_CELL);
    expect(paintCells({ ...BASE, grid, layer: 'orage' })[7]).toEqual(MISSING_CELL);
  });
});

describe('paintCells, ecart entre modeles', () => {
  const grid = gridOf({
    precipitation: rows(byPoint([null, 0, 0.2, 0.7, 1.26], 5)),
    temperature: rows(byPoint([null, 0.2, 0.7, 1.84], 6)),
  });

  it('peint l ecart de pluie et n ecrit que ce qui franchit le premier seuil', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'pluie', isSpread: true });
    expect(cells[0]).toEqual(MISSING_CELL);
    // Ecart nul : les modeles s'accordent, case connue sans couleur.
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '', heading: null });
    expect(cells[2]?.text).toBe('0,2');
    expect(cells[2]?.fill).not.toBeNull();
    expect(cells[4]?.text).toBe('1,3');
  });

  it('peint l ecart de temperature', () => {
    const cells = paintCells({ ...BASE, grid, layer: 'temperature', isSpread: true });
    expect(cells[1]).toEqual({ missing: false, fill: null, text: '', heading: null });
    expect(cells[2]?.text).toBe('0,7');
    expect(cells[3]?.text).toBe('1,8');
  });
});

describe('paintCells, hors de la grille', () => {
  it('dit tout manquant pour une echeance qui n existe pas', () => {
    const grid = gridOf({ windSpeed: rows(() => 30) });
    const cells = paintCells({ ...BASE, grid, layer: 'vent', index: 99 });
    expect(cells).toHaveLength(9);
    expect(cells.every((cell) => cell.missing)).toBe(true);
  });
});
