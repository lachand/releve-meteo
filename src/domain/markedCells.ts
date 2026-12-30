import { thunderCells } from './grid';
import type { ForecastGrid } from './grid';
import type { RiskLevel } from './phenomena';

/*
 * Les cases les plus marquees d'une carte de prevision, en mots : ce que la carte dit par la
 * couleur, pour qui ne la voit pas (lecteur d'ecran, basse vision, daltonisme). Chaque case est
 * situee par rapport au lieu (distance et direction), une case sans valeur est comptee a part :
 * elle n'est jamais un zero, ni la plus fraiche, ni la plus seche.
 */

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'] as const;
export type Compass = (typeof COMPASS)[number];

/**
 * Direction, au huitieme de tour, d'un decalage vers le nord et vers l'est (km) ; null quand il est
 * nul : on est sur place, il n'y a pas de direction a dire.
 */
export function compassOfOffset(northKm: number, eastKm: number): Compass | null {
  if (northKm === 0 && eastKm === 0) {
    return null;
  }
  // Cap depuis le nord, dans le sens des aiguilles d'une montre, au huitieme de tour.
  const bearing = (Math.atan2(eastKm, northKm) * 180) / Math.PI;
  const eighth = Math.round((bearing + 360) / 45) % 8;
  // `eighth` est entre 0 et 7 : la case existe toujours.
  return COMPASS[eighth] as Compass;
}

interface Located {
  /** Index du point dans `grid.points` : de quoi retrouver les autres grandeurs de la case. */
  readonly index: number;
  readonly row: number;
  readonly col: number;
  /** Distance du lieu (centre de la grille), km ; 0 pour la case du lieu. */
  readonly distanceKm: number;
  /** Direction de la case vue du lieu ; null pour la case du lieu. */
  readonly direction: Compass | null;
}

export interface MarkedCell extends Located {
  /** Valeur de la case dans la couche affichee (mm, °C, km/h, cm ou ecart). */
  readonly value: number;
}

export interface MarkedCells {
  /** Les cases les plus marquees, la plus marquee d'abord. */
  readonly cells: readonly MarkedCell[];
  /** Cases qui ont une valeur, marquantes ou non. */
  readonly known: number;
  /** Cases sans valeur : jamais comptees comme zero. */
  readonly missing: number;
}

function locate(
  grid: ForecastGrid,
  point: { readonly row: number; readonly col: number },
  index: number,
): Located {
  const centerRow = Math.max(...grid.points.map((p) => p.row)) / 2;
  const centerCol = Math.max(...grid.points.map((p) => p.col)) / 2;
  const north = (centerRow - point.row) * grid.stepKm;
  const east = (point.col - centerCol) * grid.stepKm;
  return {
    index,
    row: point.row,
    col: point.col,
    distanceKm: Math.hypot(east, north),
    direction: compassOfOffset(north, east),
  };
}

/** Deux cases egales en valeur : la plus proche du lieu d'abord, puis la plus au nord-ouest. */
function byProximity(a: Located, b: Located): number {
  return a.distanceKm - b.distanceKm || a.row - b.row || a.col - b.col;
}

/**
 * Les `count` cases les plus marquees d'une serie de valeurs (une par point de la grille, a un
 * instant) : les plus hautes ou les plus basses. `qualifies` ecarte ce qui ne marque pas (une
 * pluie sous le seuil de la carte) ; ces cases restent connues.
 */
export function markedCells(input: {
  readonly grid: ForecastGrid;
  readonly values: readonly (number | null)[];
  readonly order: 'highest' | 'lowest';
  readonly count: number;
  readonly qualifies?: (value: number) => boolean;
}): MarkedCells {
  const { grid, values, order, count } = input;
  const qualifies = input.qualifies ?? (() => true);
  const cells: MarkedCell[] = [];
  let known = 0;
  grid.points.forEach((point, index) => {
    const value = values[index] ?? null;
    if (value === null) {
      return;
    }
    known += 1;
    if (qualifies(value)) {
      cells.push({ ...locate(grid, point, index), value });
    }
  });
  const sign = order === 'highest' ? -1 : 1;
  cells.sort((a, b) => sign * (a.value - b.value) || byProximity(a, b));
  return {
    cells: cells.slice(0, Math.max(0, count)),
    known,
    missing: grid.points.length - known,
  };
}

export interface MarkedStorm extends Located {
  readonly level: RiskLevel;
  /** CAPE de la case, J/kg ; null quand le modele ne la fournit pas (orage code par le modele). */
  readonly cape: number | null;
}

export interface MarkedStorms {
  readonly cells: readonly MarkedStorm[];
  /** Cases pour lesquelles le modele fournit une CAPE ou un code de temps. */
  readonly known: number;
  /** Cases sans CAPE ni code : rien n'est dit, ni orage ni absence d'orage. */
  readonly missing: number;
}

const LEVEL_RANK: Readonly<Record<RiskLevel, number>> = { low: 0, moderate: 1, high: 2 };

/**
 * Les `count` cases d'orage prevu les plus fortes : le niveau d'abord, puis la CAPE (celle qui est
 * connue passe avant celle qui manque), puis la proximite du lieu.
 */
export function markedStorms(input: {
  readonly grid: ForecastGrid;
  readonly index: number;
  readonly count: number;
}): MarkedStorms {
  const { grid, index, count } = input;
  const storms: (MarkedStorm & { readonly capeKey: number })[] = [];
  let known = 0;
  thunderCells(grid, index).forEach((cell, pointIndex) => {
    const point = grid.points[pointIndex];
    if (cell === null || point === undefined) {
      return;
    }
    known += 1;
    if (cell.risk !== null) {
      // Une CAPE absente se classe apres toute CAPE connue (la CAPE n'est jamais negative).
      storms.push({
        ...locate(grid, point, pointIndex),
        level: cell.risk.level,
        cape: cell.cape,
        capeKey: cell.cape === null ? -1 : cell.cape,
      });
    }
  });
  storms.sort(
    (a, b) =>
      LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || b.capeKey - a.capeKey || byProximity(a, b),
  );
  return {
    cells: storms.slice(0, Math.max(0, count)).map(({ capeKey: _key, ...storm }) => storm),
    known,
    missing: grid.points.length - known,
  };
}
