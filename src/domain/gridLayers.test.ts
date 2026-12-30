import { describe, expect, it } from 'vitest';
import type { AerodromeReport } from './aerodromes';
import { gridPoints } from './grid';
import type { ForecastGrid, GridSeries } from './grid';
import {
  SNOW_DONORS,
  SNOW_WINDOW_HOURS,
  gridObservations,
  hasSnowfall,
  lastSnowStart,
  snowDonorOf,
  snowTotals,
  windCells,
  withBorrowedSnow,
} from './gridLayers';
import { MODEL_SPECS } from './models';
import type { ModelId } from './types';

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

describe('hasSnowfall', () => {
  it('dit faux quand toute la serie est absente : le modele ne fournit pas la neige', () => {
    expect(hasSnowfall(gridOf(3))).toBe(false);
  });

  it('dit faux sans aucune echeance', () => {
    expect(hasSnowfall(gridOf(0))).toBe(false);
  });

  it('dit vrai des qu’une valeur est connue, et un zero est une valeur', () => {
    const zeroes = gridOf(3, {
      snowfall: rows(3, (row, point) => (row === 2 && point === 4 ? 0 : null)),
    });
    expect(hasSnowfall(zeroes)).toBe(true);
    expect(hasSnowfall(gridOf(2, { snowfall: rows(2, () => 0.4) }))).toBe(true);
  });
});

describe('snowDonorOf', () => {
  it('donne AROME France a AROME : sa neige arrive entierement a null (reponse reelle du 29 decembre 2026)', () => {
    expect(snowDonorOf('arome')).toBe('arome_france');
  });

  it('ne donne rien aux modeles qui fournissent eux-memes la neige', () => {
    const others: readonly ModelId[] = [
      'arome_france',
      'arpege',
      'icon_d2',
      'icon_eu',
      'ecmwf',
      'gfs',
    ];
    for (const model of others) {
      expect(snowDonorOf(model)).toBeNull();
    }
  });

  it('ne s’appuie que sur des modeles que la fiche dit capables : meme producteur, meme domaine, neige fournie', () => {
    for (const [model, donor] of Object.entries(SNOW_DONORS) as [ModelId, ModelId][]) {
      expect(MODEL_SPECS[model].missingHourly).toContain('snowfall');
      expect(MODEL_SPECS[donor].missingHourly).not.toContain('snowfall');
      expect(MODEL_SPECS[donor].producer).toBe(MODEL_SPECS[model].producer);
      expect(MODEL_SPECS[donor].domain).toBe(MODEL_SPECS[model].domain);
      // Un emprunt ne s'enchaine pas : le prete n'emprunte lui-meme rien.
      expect(snowDonorOf(donor)).toBeNull();
    }
  });
});

describe('withBorrowedSnow', () => {
  const donorSnow = rows(4, (row, point) => (point === 8 ? null : 0.1 * (row + 1)));

  it('pose la neige du voisin a la place de celle du modele, et nomme le voisin', () => {
    const main = gridOf(4, { temperature: rows(4, () => 12), windGusts: rows(4, () => 30) });
    const donor = gridOf(4, {
      model: 'arome_france',
      snowfall: donorSnow,
      temperature: rows(4, () => 99),
    });
    const merged = withBorrowedSnow(main, donor);
    expect(merged).not.toBeNull();
    expect(merged?.snowfall).toEqual(donorSnow);
    expect(merged?.snowfallFrom).toBe('arome_france');
    // Le reste est celui du modele de la carte, pas du voisin.
    expect(merged?.model).toBe('arome');
    expect(merged?.temperature).toBe(main.temperature);
    expect(merged?.windGusts).toBe(main.windGusts);
    expect(merged?.times).toBe(main.times);
    expect(merged?.provenance).toBe('forecast');
    // Rien n'est modifie en place.
    expect(main.snowfall).not.toBe(donorSnow);
    expect(main.snowfallFrom).toBeUndefined();
  });

  it('aligne les heures par leur date, jamais par leur rang', () => {
    const main = gridOf(4);
    const shifted = gridOf(4, {
      model: 'arome_france',
      // Le voisin commence une heure plus tard : sa premiere ligne est celle de la deuxieme heure du modele.
      times: main.times.slice(1).concat('2026-09-28T16:00'),
      snowfall: rows(4, (row) => 1 + row),
    });
    const merged = withBorrowedSnow(main, shifted);
    // La premiere heure du modele n'existe pas chez le voisin : null, pas la premiere ligne du voisin.
    expect(merged?.snowfall[0]?.[0]).toBeNull();
    // Les suivantes retrouvent leur propre date : 13 h est la premiere ligne du voisin, 14 h la deuxieme...
    expect(merged?.snowfall[1]?.[0]).toBe(1);
    expect(merged?.snowfall[2]?.[0]).toBe(2);
    expect(merged?.snowfall[3]?.[0]).toBe(3);
    // 16 h, la derniere ligne du voisin, n'est pas une heure de la grille du modele : elle est ecartee.
    expect(merged?.snowfall).toHaveLength(4);
  });

  it('laisse null une heure que le voisin ne donne pas, sans la completer par un zero', () => {
    const main = gridOf(3);
    const donor = gridOf(2, {
      model: 'arome_france',
      times: main.times.slice(1),
      snowfall: rows(2, () => 0.5),
    });
    const merged = withBorrowedSnow(main, donor);
    expect(merged?.snowfall[0]).toEqual(Array.from({ length: 9 }, () => null));
    expect(merged?.snowfall[1]?.[0]).toBe(0.5);
    expect(merged?.snowfall[2]?.[0]).toBe(0.5);
  });

  it('garde un zero du voisin comme un zero et une valeur absente comme absente', () => {
    const main = gridOf(1);
    const donor = gridOf(1, { model: 'arome_france', snowfall: [[0, null, 0, 0, 0, 0, 0, 0, 0]] });
    const row = withBorrowedSnow(main, donor)?.snowfall[0];
    expect(row?.[0]).toBe(0);
    expect(row?.[1]).toBeNull();
  });

  it('refuse deux grilles qui ne se superposent pas : autre nombre de points ou autres coordonnees', () => {
    const main = gridOf(2);
    const smaller = { ...gridOf(2, { model: 'arome_france' }), points: main.points.slice(0, 4) };
    expect(withBorrowedSnow(main, smaller)).toBeNull();
    const moved = gridOf(2, {
      model: 'arome_france',
      points: gridPoints({ latitude: 46, longitude: 5 }, 3, STEP),
    });
    expect(withBorrowedSnow(main, moved)).toBeNull();
  });
});
