import { describe, expect, it } from 'vitest';
import type { AerodromeReport } from './aerodromes';
import { gridPoints } from './grid';
import type { ForecastGrid, GridSeries } from './grid';
import {
  SNOW_WINDOW_HOURS,
  gridObservations,
  lastSnowStart,
  snowTotals,
  windCells,
} from './gridLayers';

/*
 * Ce que les couches vent, rafales et neige de la carte de prevision tirent de la grille, et les
 * aerodromes que la carte pose a leur place. Une valeur absente reste null : jamais un zero, ni dans
 * un cumul (un cumul auquel il manque une heure n'est pas calculable), ni dans une case de vent.
 */

const STEP = 10;
const CENTER = { latitude: 45, longitude: 5 };
const NOW = new Date('2026-09-28T13:30:00Z');

function rows(count: number, fill: (row: number, point: number) => number | null): GridSeries {
  return Array.from({ length: count }, (_, row) =>
    Array.from({ length: 9 }, (_, point) => fill(row, point)),
  );
}

/** Grille 3 x 3 de `hours` heures ; les series se reglent par recouvrement. */
function gridOf(hours: number, over: Partial<ForecastGrid> = {}): ForecastGrid {
  const empty = rows(hours, () => null);
  return {
    model: 'arome',
    provenance: 'forecast',
    points: gridPoints(CENTER, 3, STEP),
    stepKm: STEP,
    times: Array.from(
      { length: hours },
      (_, hour) => `2026-09-28T${String(12 + hour).padStart(2, '0')}:00`,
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

describe('windCells', () => {
  it('rend une entree par case, avec vent moyen, rafale et direction d’ou il vient', () => {
    const grid = gridOf(2, {
      windSpeed: rows(2, (row, point) => 10 * row + point),
      windGusts: rows(2, (row, point) => 20 * row + point),
      windDirection: rows(2, (_, point) => point * 40),
    });
    const cells = windCells(grid, 1);
    expect(cells).toHaveLength(9);
    expect(cells[0]).toEqual({ speed: 10, gust: 20, direction: 0 });
    expect(cells[8]).toEqual({ speed: 18, gust: 28, direction: 320 });
  });

  it('garde une valeur absente a null, jamais zero, et ne confond pas calme et absent', () => {
    const grid = gridOf(1, {
      windSpeed: [[0, null, 12, 12, 12, 12, 12, 12, 12]],
      windGusts: [[0, null, null, 20, 20, 20, 20, 20, 20]],
      windDirection: [[null, null, 90, 90, 90, 90, 90, 90, 90]],
    });
    const cells = windCells(grid, 0);
    // Calme plat : 0 est une valeur, et sa direction n'existe pas.
    expect(cells[0]).toEqual({ speed: 0, gust: 0, direction: null });
    // Aucune des trois valeurs : la case est vide, pas calme.
    expect(cells[1]).toEqual({ speed: null, gust: null, direction: null });
    // Pas de rafale fournie : null, pas la vitesse moyenne.
    expect(cells[2]).toEqual({ speed: 12, gust: null, direction: 90 });
  });

  it('rend des cases vides pour une echeance qui n’existe pas', () => {
    const grid = gridOf(2, { windSpeed: rows(2, () => 5) });
    const cells = windCells(grid, 7);
    expect(cells).toHaveLength(9);
    expect(cells.every((cell) => cell.speed === null && cell.gust === null)).toBe(true);
  });
});

describe('lastSnowStart', () => {
  it('est le dernier depart dont les 24 heures suivantes sont toutes dans la grille', () => {
    expect(SNOW_WINDOW_HOURS).toBe(24);
    expect(lastSnowStart(47)).toBe(23);
    expect(lastSnowStart(24)).toBe(0);
    // Sous 24 heures couvertes, aucun depart n'a sa fenetre complete.
    expect(lastSnowStart(10)).toBeLessThan(0);
  });
});

describe('snowTotals', () => {
  it('additionne les 24 heures qui suivent l’echeance, heure ecoulee comprise a l’arrivee', () => {
    // 0,1 cm chaque heure sur 30 heures : de l'heure 0, les heures 1 a 24 donnent 2,4 cm.
    const grid = gridOf(30, { snowfall: rows(30, () => 0.1) });
    const totals = snowTotals(grid, 0);
    expect(totals).toHaveLength(9);
    expect(totals.every((total) => total === 2.4)).toBe(true);
  });

  it('ne compte pas l’heure de depart : elle est deja ecoulee a l’echeance', () => {
    const snowfall = rows(26, (row) => (row === 0 ? 50 : 1));
    const grid = gridOf(26, { snowfall });
    // De 12 h a 12 h le lendemain : 24 heures a 1 cm, sans les 50 cm de l'heure 0.
    expect(snowTotals(grid, 0)[0]).toBe(24);
  });

  it('arrondit au centieme : 0,1 plus 0,2 ne donne pas 0,30000000000000004', () => {
    const snowfall = rows(25, (row) => (row === 1 ? 0.1 : row === 2 ? 0.2 : 0));
    expect(snowTotals(gridOf(25, { snowfall }), 0)[0]).toBe(0.3);
  });

  it('dit zero pour une case ou le modele donne chaque heure sans neige', () => {
    const grid = gridOf(25, { snowfall: rows(25, () => 0) });
    expect(snowTotals(grid, 0)[0]).toBe(0);
  });

  it('laisse null une case a laquelle il manque une heure : un cumul incomplet n’est pas un cumul', () => {
    const snowfall = rows(25, (row, point) => (point === 4 && row === 12 ? null : 0.5));
    const totals = snowTotals(gridOf(25, { snowfall }), 0);
    expect(totals[4]).toBeNull();
    expect(totals[3]).toBe(12);
  });

  it('laisse tout a null quand la fenetre depasse la grille, sans la completer par des zeros', () => {
    const grid = gridOf(24, { snowfall: rows(24, () => 1) });
    // L'heure 0 et ses 24 heures suivantes demandent 25 lignes : il n'y en a que 24.
    expect(snowTotals(grid, 0).every((total) => total === null)).toBe(true);
    expect(snowTotals(grid, 5).every((total) => total === null)).toBe(true);
  });

  it('laisse tout a null quand le modele ne fournit pas la neige', () => {
    const grid = gridOf(30);
    expect(snowTotals(grid, 0).every((total) => total === null)).toBe(true);
  });
});

function report(over: Partial<AerodromeReport> & { readonly id: string }): AerodromeReport {
  return {
    name: over.id,
    latitude: 45,
    longitude: 5,
    elevation: 200,
    observedAtMs: NOW.getTime() - 20 * 60_000,
    temperature: 12,
    dewPoint: 8,
    windDirection: 180,
    windVariable: false,
    windSpeed: 20,
    windGust: null,
    pressure: 1015,
    visibility: 10000,
    weather: null,
    sky: 'FEW',
    bulletin: null,
    ...over,
  };
}

describe('gridObservations', () => {
  const grid = gridOf(2);

  it('pose un aerodrome dans la case qui le contient, avec son age', () => {
    // Case du lieu : centre (45, 5). Un aerodrome a 2 km au nord y reste.
    const near = report({ id: 'LFAA', latitude: 45.018 });
    const found = gridObservations({ grid, origin: CENTER, reports: [near], now: NOW });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ pointIndex: 4, ageMinutes: 20, old: false });
    expect(found[0]?.report.id).toBe('LFAA');
  });

  it('classe une case voisine par sa position, du nord-ouest au sud-est', () => {
    // 10 km au nord (une case) : rang 0, colonne 1 = point 1.
    const north = report({ id: 'LFAN', latitude: 45 + STEP / 111.32 });
    expect(
      gridObservations({ grid, origin: CENTER, reports: [north], now: NOW })[0]?.pointIndex,
    ).toBe(1);
  });

  it('ecarte un aerodrome hors de la zone de la carte', () => {
    const far = report({ id: 'LFFA', latitude: 46.5 });
    expect(gridObservations({ grid, origin: CENTER, reports: [far], now: NOW })).toEqual([]);
  });

  it('ecarte un bulletin trop ancien pour dire le temps de maintenant', () => {
    const stale = report({ id: 'LFOLD', observedAtMs: NOW.getTime() - 181 * 60_000 });
    const usable = report({ id: 'LFOK', observedAtMs: NOW.getTime() - 180 * 60_000 });
    const found = gridObservations({ grid, origin: CENTER, reports: [stale, usable], now: NOW });
    expect(found.map((item) => item.report.id)).toEqual(['LFOK']);
  });

  it('dit ancien un bulletin de plus d’une heure et demie, sans l’ecarter', () => {
    const old = report({ id: 'LFOLD', observedAtMs: NOW.getTime() - 100 * 60_000 });
    expect(gridObservations({ grid, origin: CENTER, reports: [old], now: NOW })[0]).toMatchObject({
      ageMinutes: 100,
      old: true,
    });
  });

  it('trie par code OACI pour un ordre stable d’un rendu a l’autre', () => {
    const b = report({ id: 'LFBB' });
    const a = report({ id: 'LFAA', latitude: 45.02 });
    const found = gridObservations({ grid, origin: CENTER, reports: [b, a], now: NOW });
    expect(found.map((item) => item.report.id)).toEqual(['LFAA', 'LFBB']);
  });

  it('garde l’ordre d’arrivee de deux bulletins du meme code (tri stable, rien n’est perdu)', () => {
    const first = report({ id: 'LFAA', temperature: 11 });
    const second = report({ id: 'LFAA', temperature: 12 });
    const found = gridObservations({ grid, origin: CENTER, reports: [first, second], now: NOW });
    expect(found.map((item) => item.report.temperature)).toEqual([11, 12]);
  });

  it('ne rend rien sans fichier de releve', () => {
    expect(gridObservations({ grid, origin: CENTER, reports: [], now: NOW })).toEqual([]);
  });

  it('dit la distance et la direction de l’aerodrome depuis le lieu', () => {
    // Un degre de latitude : environ 111 km ; 0,09 degre : environ 10 km, plein nord.
    const north = report({ id: 'LFAN', latitude: 45.09 });
    const east = report({ id: 'LFAE', longitude: 5.127 });
    const here = report({ id: 'LFAH' });
    const found = gridObservations({
      grid,
      origin: CENTER,
      reports: [north, east, here],
      now: NOW,
    });
    const byId = Object.fromEntries(found.map((item) => [item.report.id, item]));
    expect(byId.LFAN?.direction).toBe('N');
    expect(byId.LFAN?.distanceKm).toBeCloseTo(10, 0);
    expect(byId.LFAE?.direction).toBe('E');
    expect(byId.LFAE?.distanceKm).toBeCloseTo(10, 0);
    // Sur le lieu : pas de direction.
    expect(byId.LFAH?.direction).toBeNull();
    expect(byId.LFAH?.distanceKm).toBe(0);
  });

  it('ne compte jamais un bulletin dont l’heure est dans le futur comme plus jeune que zero', () => {
    const future = report({ id: 'LFUT', observedAtMs: NOW.getTime() + 5 * 60_000 });
    expect(
      gridObservations({ grid, origin: CENTER, reports: [future], now: NOW })[0]?.ageMinutes,
    ).toBe(0);
  });
});
