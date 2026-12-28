import type { ForecastGrid } from '../domain/grid';
import { windCells } from '../domain/gridLayers';
import type { GridObservation } from '../domain/gridLayers';
import type { Preferences } from '../domain/types';
import {
  compassPoint,
  formatCompact,
  formatDuration,
  formatInteger,
  formatTemperature,
} from './format';
import type { ForecastLayer } from './forecastPaint';
import { cellWhere } from './mapCellsPresentation';
import { windStrength } from './symbols/windStrength';
import { convertWindSpeed, windUnitLabel } from './windUnit';

/*
 * Les mesures d'aerodromes (bulletins METAR du relais) posees sur la carte de prevision : une etiquette
 * datee sur la carte, une phrase sous elle pour qui ne la voit pas. Elles ne parlent que de ce que le
 * relais mesure, et seulement a l'heure en cours : temperature, vent moyen, rafales. Une mesure absente du
 * bulletin est dite absente, jamais lue comme un zero ; la mesure (observe) et la case (prevu) restent
 * deux valeurs distinctes, a comparer.
 */

type WindUnit = Preferences['units']['wind'];

const NBSP = '\u00a0';

/** Les couches que le relais mesure aussi. */
function isObservedLayer(layer: ForecastLayer): layer is 'temperature' | 'vent' | 'rafales' {
  return layer === 'temperature' || layer === 'vent' || layer === 'rafales';
}

const speedText = (kmh: number, unit: WindUnit): string =>
  `${formatInteger(convertWindSpeed(kmh, unit))}${NBSP}${windUnitLabel(unit)}`;

const degreesText = (celsius: number): string => `${formatTemperature(celsius)}${NBSP}°C`;

export interface ObservationTag {
  readonly id: string;
  readonly latitude: number;
  readonly longitude: number;
  /** Mesure ecrite avec son unite : « 4 °C », « 18 km/h ». */
  readonly text: string;
  /** Cap de la fleche de vent, degres (ou va le vent) ; null : pas de fleche. */
  readonly heading: number | null;
  /** « 20 min », « 1 h 40 ». */
  readonly age: string;
  /** Plus d'une heure et demie : le bulletin n'a pas ete renouvele. */
  readonly old: boolean;
}

/** Les etiquettes de la couche : une par aerodrome dont le bulletin donne la grandeur affichee. */
export function observationTags(input: {
  readonly observations: readonly GridObservation[];
  readonly layer: ForecastLayer;
  readonly windUnit: WindUnit;
}): readonly ObservationTag[] {
  const { layer, windUnit } = input;
  if (!isObservedLayer(layer)) {
    return [];
  }
  const tags: ObservationTag[] = [];
  for (const { report, ageMinutes, old } of input.observations) {
    let text: string | null = null;
    let heading: number | null = null;
    if (layer === 'temperature' && report.temperature !== null) {
      text = degreesText(report.temperature);
    } else if (layer === 'vent' && report.windSpeed !== null) {
      text = speedText(report.windSpeed, windUnit);
      if (report.windDirection !== null && windStrength(report.windSpeed) !== 'calm') {
        heading = (report.windDirection + 180) % 360;
      }
    } else if (layer === 'rafales' && report.windGust !== null) {
      text = speedText(report.windGust, windUnit);
    }
    if (text !== null) {
      tags.push({
        id: report.id,
        latitude: report.latitude,
        longitude: report.longitude,
        text,
        heading,
        age: formatDuration(ageMinutes),
        old,
      });
    }
  }
  return tags;
}

export interface ObservationItem {
  readonly id: string;
  /** « Lyon-Saint-Exupéry (LFLL), à 15 km à l'est, altitude 250 m ». */
  readonly where: string;
  /** La mesure du bulletin ; null : il ne la donne pas (voir `absent`). */
  readonly measured: string | null;
  /** Ce que veut dire une mesure absente. */
  readonly absent: string;
  readonly age: string;
  readonly old: boolean;
  /** La valeur prevue dans la case qui contient l'aerodrome ; null : la case n'a pas de valeur. */
  readonly forecast: string | null;
}

export interface ObservationList {
  readonly title: string;
  readonly items: readonly ObservationItem[];
  readonly note: string;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** « 9 km/h du SE », « calme », « 3 km/h, direction variable » ; null sans vitesse. */
function windMeasured(report: GridObservation['report'], unit: WindUnit): string | null {
  if (report.windSpeed === null) {
    return null;
  }
  if (report.windSpeed === 0) {
    return 'calme';
  }
  const speed = speedText(report.windSpeed, unit);
  if (report.windDirection !== null) {
    return `${speed} du ${compassPoint(report.windDirection)}`;
  }
  return report.windVariable ? `${speed}, direction variable` : speed;
}

const ABSENT: Readonly<Record<'temperature' | 'vent' | 'rafales', string>> = {
  temperature: 'température non rapportée dans le bulletin',
  vent: 'vent non rapporté dans le bulletin',
  rafales: 'aucune rafale signalée dans le bulletin (ce n’est pas une rafale nulle)',
};

/**
 * La liste ecrite des mesures d'aerodromes de la carte, pour la couche affichee ; null pour les couches
 * que le relais ne mesure pas. Vide, elle dit qu'aucun bulletin recent ne tombe dans la zone.
 */
export function observationList(input: {
  readonly observations: readonly GridObservation[];
  readonly grid: ForecastGrid;
  readonly index: number;
  readonly layer: ForecastLayer;
  readonly windUnit: WindUnit;
}): ObservationList | null {
  const { observations, grid, index, layer, windUnit } = input;
  if (!isObservedLayer(layer)) {
    return null;
  }
  const title = 'Mesures d’aérodromes (observé)';
  if (observations.length === 0) {
    return {
      title,
      items: [],
      note: 'Aucun bulletin d’aérodrome récent dans la zone de la carte.',
    };
  }
  const wind = windCells(grid, index);
  const items = observations.map((item): ObservationItem => {
    const { report } = item;
    const altitude =
      report.elevation === null ? '' : `, altitude ${formatInteger(report.elevation)}${NBSP}m`;
    const cell = wind[item.pointIndex];
    let measured: string | null = null;
    let forecast: string | null = null;
    if (layer === 'temperature') {
      measured = report.temperature === null ? null : degreesText(report.temperature);
      const value = grid.temperature[index]?.[item.pointIndex] ?? null;
      forecast = value === null ? null : degreesText(value);
    } else if (layer === 'vent') {
      measured = windMeasured(report, windUnit);
      const direction = cell?.direction ?? null;
      forecast =
        cell?.speed == null
          ? null
          : `${speedText(cell.speed, windUnit)}${direction === null ? '' : ` du ${compassPoint(direction)}`}`;
    } else {
      measured = report.windGust === null ? null : speedText(report.windGust, windUnit);
      forecast = cell?.gust == null ? null : speedText(cell.gust, windUnit);
    }
    return {
      id: report.id,
      where: `${report.name} (${report.id}), ${lowerFirst(cellWhere(item))}${altitude}`,
      measured,
      absent: ABSENT[layer],
      age: formatDuration(item.ageMinutes),
      old: item.old,
      forecast,
    };
  });
  return {
    title,
    items,
    note: `La case donne la valeur calculée au centre de sa maille de ${formatCompact(grid.stepKm)}${NBSP}km, pas à l’aérodrome : le relief et l’altitude peuvent expliquer un écart.`,
  };
}
