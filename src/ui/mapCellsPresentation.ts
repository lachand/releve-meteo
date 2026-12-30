import type { ForecastGrid } from '../domain/grid';
import { snowTotals } from '../domain/gridLayers';
import { markedCells, markedStorms } from '../domain/markedCells';
import type { Compass, MarkedCell } from '../domain/markedCells';
import type { RiskLevel } from '../domain/phenomena';
import type { Preferences } from '../domain/types';
import { compassPoint, formatCompact, formatInteger, formatTemperature } from './format';
import type { ForecastLayer } from './forecastPaint';
import { SNOW_MIN_CM } from './forecastPaint';
import { GUST_THRESHOLDS, WIND_THRESHOLDS } from './mapScales';
import { convertWindSpeed, windUnitLabel } from './windUnit';

/*
 * Sous une carte de prevision, ce que la couleur dit : les cases les plus marquees, situees par
 * leur distance et leur direction depuis le lieu. Une valeur est toujours « prevue » ; une case
 * sans valeur n'est pas classee et le dit (jamais un zero).
 */

const NBSP = '\u00a0';

const WHERE: Readonly<Record<Compass, string>> = {
  N: 'au nord',
  NE: 'au nord-est',
  E: 'à l’est',
  SE: 'au sud-est',
  S: 'au sud',
  SO: 'au sud-ouest',
  O: 'à l’ouest',
  NO: 'au nord-ouest',
};

/** « À 14 km au nord-est », ou « Sur le lieu ». */
export function cellWhere(cell: {
  readonly distanceKm: number;
  readonly direction: Compass | null;
}): string {
  return cell.direction === null
    ? 'Sur le lieu'
    : `À ${Math.round(cell.distanceKm)}${NBSP}km ${WHERE[cell.direction]}`;
}

export type MapCellsLayer = ForecastLayer;

export interface CellsList {
  readonly title: string;
  /** Une phrase par case, la plus marquée d'abord. */
  readonly items: readonly string[];
}

export interface CellsLists {
  readonly lists: readonly CellsList[];
  /** Les cases sans valeur, dites ; null quand il n'y en a pas. */
  readonly note: string | null;
}

const STORM_WORDS: Readonly<Record<RiskLevel, string>> = {
  low: 'orage possible',
  moderate: 'orage probable',
  high: 'orage fort',
};

/**
 * Nombre de cases listées par couche : cinq pour la pluie, la neige, le vent, les rafales, l'orage et
 * l'écart, trois par sens pour la température.
 */
const LIST_SIZE = 5;
const TEMPERATURE_LIST_SIZE = 3;

type WindUnit = Preferences['units']['wind'];

/** « 34 km/h » ou « 18 kt », espace insécable avant l'unité. */
function windSpeedText(kmh: number, unit: WindUnit): string {
  return `${formatInteger(convertWindSpeed(kmh, unit))}${NBSP}${windUnitLabel(unit)}`;
}

/** Fin de phrase d'une case qui n'est pas classée. */
const notRanked = (many: boolean): string =>
  many ? 'ne sont pas classées.' : 'n’est pas classée.';

function sentences(cells: readonly MarkedCell[], say: (value: number) => string): string[] {
  return cells.map((cell) => `${cellWhere(cell)} : ${say(cell.value)}`);
}

function missingNote(
  missing: number,
  what: string,
  consequence: (many: boolean) => string,
): string | null {
  if (missing === 0) {
    return null;
  }
  return `${missing} ${missing > 1 ? 'cases' : 'case'} ${what} ${consequence(missing > 1)}`;
}

/**
 * Les cases les plus marquees de l'image affichee. `rainMinMm` est le seuil sous lequel la carte ne
 * colore plus la pluie, `spreadMin` celui du premier niveau de l'ecart entre modeles : la liste
 * suit la carte, case pour case.
 */
export function mapCellsLists(input: {
  readonly grid: ForecastGrid;
  readonly index: number;
  readonly layer: MapCellsLayer;
  readonly isSpread: boolean;
  readonly rainMinMm: number;
  readonly spreadMin: number;
  /** Unité du vent de l'utilisateur ; km/h par défaut. */
  readonly windUnit?: WindUnit;
}): CellsLists {
  const { grid, index, layer, isSpread } = input;
  const windUnit = input.windUnit ?? 'kmh';
  if (layer === 'orage' && !isSpread) {
    const storms = markedStorms({ grid, index, count: LIST_SIZE });
    return {
      lists: [
        {
          title: 'Cases d’orage les plus fortes (prévu)',
          items: storms.cells.map((cell) => {
            const cape =
              cell.cape === null
                ? 'code du modèle'
                : `CAPE ${formatCompact(Math.round(cell.cape))}${NBSP}J/kg`;
            return `${cellWhere(cell)} : ${STORM_WORDS[cell.level]}, ${cape}`;
          }),
        },
      ],
      note: missingNote(storms.missing, 'sans CAPE ni code météo :', (many) =>
        many ? 'rien n’y est dit.' : 'rien n’y est dit.',
      ),
    };
  }
  if (!isSpread && layer === 'vent') {
    const found = markedCells({
      grid,
      values: grid.windSpeed[index] ?? [],
      order: 'highest',
      count: LIST_SIZE,
      qualifies: (value) => value >= WIND_THRESHOLDS[0],
    });
    const directions = grid.windDirection[index] ?? [];
    return {
      lists: [
        {
          title: 'Cases les plus ventées (prévu)',
          items: found.cells.map((cell) => {
            const direction = directions[cell.index] ?? null;
            const from = direction === null ? '' : ` du ${compassPoint(direction)}`;
            return `${cellWhere(cell)} : ${windSpeedText(cell.value, windUnit)}${from}`;
          }),
        },
      ],
      note: missingNote(found.missing, 'sans valeur', notRanked),
    };
  }
  if (!isSpread && layer === 'rafales') {
    const found = markedCells({
      grid,
      values: grid.windGusts[index] ?? [],
      order: 'highest',
      count: LIST_SIZE,
      qualifies: (value) => value >= GUST_THRESHOLDS[0],
    });
    return {
      lists: [
        {
          title: 'Cases aux rafales les plus fortes (prévu)',
          items: sentences(found.cells, (value) => `rafales de ${windSpeedText(value, windUnit)}`),
        },
      ],
      note: missingNote(found.missing, 'sans valeur', notRanked),
    };
  }
  if (!isSpread && layer === 'neige') {
    const found = markedCells({
      grid,
      values: snowTotals(grid, index),
      order: 'highest',
      count: LIST_SIZE,
      qualifies: (value) => value >= SNOW_MIN_CM,
    });
    return {
      lists: [
        {
          title: 'Cases où il tombe le plus de neige (prévu)',
          items: sentences(
            found.cells,
            (value) => `${formatCompact(value)}${NBSP}cm en 24${NBSP}h`,
          ),
        },
      ],
      note: missingNote(
        found.missing,
        'sans cumul calculable (il manque au moins une heure)',
        notRanked,
      ),
    };
  }
  const series = (layer === 'pluie' ? grid.precipitation : grid.temperature)[index] ?? [];
  const note = (missing: number) => missingNote(missing, 'sans valeur', notRanked);
  if (isSpread) {
    const found = markedCells({
      grid,
      values: series,
      order: 'highest',
      count: LIST_SIZE,
      qualifies: (value) => value >= input.spreadMin,
    });
    const unit = layer === 'pluie' ? 'mm' : '°C';
    return {
      lists: [
        {
          title: `Cases où les modèles s’écartent le plus, ${layer === 'pluie' ? 'pluie' : 'température'}`,
          items: sentences(
            found.cells,
            (value) => `${formatCompact(Math.round(value * 10) / 10)}${NBSP}${unit} d’écart`,
          ),
        },
      ],
      note: note(found.missing),
    };
  }
  if (layer === 'pluie') {
    const found = markedCells({
      grid,
      values: series,
      order: 'highest',
      count: LIST_SIZE,
      qualifies: (value) => value >= input.rainMinMm,
    });
    return {
      lists: [
        {
          title: 'Cases les plus arrosées (prévu)',
          items: sentences(found.cells, (value) => `${formatCompact(value)}${NBSP}mm en une heure`),
        },
      ],
      note: note(found.missing),
    };
  }
  const warmest = markedCells({
    grid,
    values: series,
    order: 'highest',
    count: TEMPERATURE_LIST_SIZE,
  });
  const coolest = markedCells({
    grid,
    values: series,
    order: 'lowest',
    count: TEMPERATURE_LIST_SIZE,
  });
  const degrees = (value: number) => `${formatTemperature(value)}${NBSP}°C`;
  return {
    lists: [
      { title: 'Cases les plus chaudes (prévu)', items: sentences(warmest.cells, degrees) },
      { title: 'Cases les plus fraîches (prévu)', items: sentences(coolest.cells, degrees) },
    ],
    note: note(warmest.missing),
  };
}
