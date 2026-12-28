import { thunderCells } from '../domain/grid';
import type { ForecastGrid } from '../domain/grid';
import { snowTotals, windCells } from '../domain/gridLayers';
import type { Preferences } from '../domain/types';
import { formatCompact, formatInteger, formatTemperature } from './format';
import {
  RAIN_THRESHOLDS,
  SNOW_THRESHOLDS_CM,
  SPREAD_THRESHOLDS,
  gustColor,
  rainColor,
  snowColor,
  spreadColor,
  temperatureColor,
  thunderColor,
  windColor,
} from './mapScales';
import { windStrength } from './symbols/windStrength';
import { convertWindSpeed } from './windUnit';

/*
 * Ce que la carte de prevision peint dans chaque case a une echeance : sa couleur, le texte ecrit en
 * son centre et, pour le vent, le cap de la fleche. Pur, pour se tester sans carte : le composant ne
 * fait que poser ce que ce module decide. Une case sans valeur est dite manquante (contour pointille) :
 * jamais peinte comme un zero, ni pour la pluie, ni pour le vent, ni pour un cumul de neige.
 */

/** Les grandeurs de la carte, de la plus courante a la plus rare (l'ordre des boutons). */
export const LAYER_ORDER = ['pluie', 'neige', 'temperature', 'vent', 'rafales', 'orage'] as const;
export type ForecastLayer = (typeof LAYER_ORDER)[number];

type WindUnit = Preferences['units']['wind'];

export interface CellPaint {
  /** Le modele ne donne rien pour cette case : contour pointille, ni couleur ni texte. */
  readonly missing: boolean;
  /** Couleur de remplissage ; null : case connue mais sans couleur (sous le premier seuil). */
  readonly fill: string | null;
  /** Texte ecrit dans la case ; vide : rien. */
  readonly text: string;
  /** Cap de la fleche de vent, degres (ou va le vent) ; null : pas de fleche. */
  readonly heading: number | null;
}

const MISSING_CELL: CellPaint = { missing: true, fill: null, text: '', heading: null };

/** Une case connue : couleur et texte, sans fleche. */
function known(fill: string | null, text: string): CellPaint {
  return { missing: false, fill, text, heading: null };
}

/** En deca, la pluie ne colore pas la case et n'est pas etiquetee. */
export const RAIN_MIN_MM = RAIN_THRESHOLDS[0];
/** En deca, la neige est des traces : ni couleur ni texte. */
export const SNOW_MIN_CM = SNOW_THRESHOLDS_CM[0];

export interface PaintInput {
  readonly grid: ForecastGrid;
  /** Echeance (index de ligne de la grille) ; pour la neige, debut des 24 heures du cumul. */
  readonly index: number;
  readonly layer: ForecastLayer;
  /** Carte du desaccord : la grille porte des ecarts entre modeles, pas des valeurs. */
  readonly isSpread: boolean;
  /** Echelle de la temperature, sur toute la periode de la carte ; null avant qu'elle soit connue. */
  readonly temperatureRange: { readonly min: number; readonly max: number } | null;
  readonly windUnit: WindUnit;
}

/** Cap de la fleche : le vent souffle d'ou il vient, la fleche pointe ou il va ; rien par vent calme. */
function arrowHeading(speedKmh: number, direction: number | null): number | null {
  if (direction === null || windStrength(speedKmh) === 'calm') {
    return null;
  }
  return (direction + 180) % 360;
}

/** Une entree par point de la grille, dans l'ordre de `grid.points`. */
export function paintCells(input: PaintInput): readonly CellPaint[] {
  const { grid, index, layer, isSpread } = input;
  if (isSpread) {
    const variable = layer === 'pluie' ? 'rain' : 'temperature';
    const values = (layer === 'pluie' ? grid.precipitation : grid.temperature)[index] ?? [];
    const first = SPREAD_THRESHOLDS[variable][0];
    return grid.points.map((_, point) => {
      const value = values[point] ?? null;
      if (value === null) {
        return MISSING_CELL;
      }
      return known(
        spreadColor(value, variable),
        value >= first ? formatCompact(Math.round(value * 10) / 10) : '',
      );
    });
  }
  switch (layer) {
    case 'orage':
      return thunderCells(grid, index).map((storm) => {
        if (storm === null) {
          return MISSING_CELL;
        }
        const text =
          storm.risk === null
            ? ''
            : storm.cape === null
              ? 'orage'
              : formatCompact(Math.round(storm.cape));
        return known(thunderColor(storm.risk?.level ?? null), text);
      });
    case 'vent':
      return windCells(grid, index).map((cell) => {
        if (cell.speed === null) {
          return MISSING_CELL;
        }
        return {
          missing: false,
          fill: windColor(cell.speed),
          text: formatInteger(convertWindSpeed(cell.speed, input.windUnit)),
          heading: arrowHeading(cell.speed, cell.direction),
        };
      });
    case 'rafales':
      return windCells(grid, index).map((cell) =>
        cell.gust === null
          ? MISSING_CELL
          : known(gustColor(cell.gust), formatInteger(convertWindSpeed(cell.gust, input.windUnit))),
      );
    case 'neige':
      return snowTotals(grid, index).map((total) =>
        total === null
          ? MISSING_CELL
          : known(snowColor(total), total >= SNOW_MIN_CM ? formatCompact(total) : ''),
      );
    case 'pluie': {
      const values = grid.precipitation[index] ?? [];
      return grid.points.map((_, point) => {
        const value = values[point] ?? null;
        return value === null
          ? MISSING_CELL
          : known(rainColor(value), value >= RAIN_MIN_MM ? formatCompact(value) : '');
      });
    }
    case 'temperature': {
      const values = grid.temperature[index] ?? [];
      return grid.points.map((_, point) => {
        const value = values[point] ?? null;
        return value === null
          ? MISSING_CELL
          : known(
              temperatureColor(value, input.temperatureRange ?? { min: value, max: value }),
              formatTemperature(value),
            );
      });
    }
  }
}
