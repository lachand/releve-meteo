import { comparisonPhase } from '../domain/dayDigest';
import type { ComparisonHour } from '../domain/dayDigest';
import type { RainOutlookHour, TemperatureSpaghetti } from '../domain/ensemble';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import type { DailyError } from '../domain/reliability';
import type { SolarOutlook } from '../domain/solarOutlook';
import type { LocalIsoHour, ModelId } from '../domain/types';
import {
  MISSING,
  formatCompact,
  formatDayHour,
  formatDayMonth,
  formatHour,
  formatOneDecimal,
  formatPercent,
} from './format';
import { MODEL_LABELS } from './modelLabels';
import {
  precipitationHeading,
  precipitationReadingLabel,
  waterUnit,
  wetNoun,
  wetPartitive,
} from './precipitationPresentation';

/*
 * « Voir les valeurs » : le tableau de ce qu'un graphique dessine, pour les graphiques qui n'en
 * avaient pas. Des données pures (une légende, des colonnes, des lignes) que `ValuesTable` rend ;
 * la provenance (prévue, estimée, mesurée) est dans la légende, une valeur absente est « – ».
 */

export interface ValuesRow {
  readonly key: string;
  /** L'en-tête de la ligne : l'heure ou le jour. */
  readonly header: string;
  readonly cells: readonly string[];
}

export interface ValuesData {
  readonly caption: string;
  /** La première colonne est celle des en-têtes de ligne. */
  readonly columns: readonly string[];
  readonly rows: readonly ValuesRow[];
}

const NBSP = ' ';

function degrees(value: number | null): string {
  return value === null ? MISSING : `${formatOneDecimal(value)}${NBSP}°C`;
}

function millimetres(value: number | null, unit = 'mm'): string {
  return value === null ? MISSING : `${formatOneDecimal(value)}${NBSP}${unit}`;
}

/** Plus bas et plus haut des valeurs connues ; null quand aucune. */
function extremes(values: readonly (number | null)[]): {
  readonly low: number | null;
  readonly high: number | null;
} {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0
    ? { low: null, high: null }
    : { low: Math.min(...known), high: Math.max(...known) };
}

export function spaghettiValues(spaghetti: TemperatureSpaghetti): ValuesData {
  const hours = spaghetti.times.length;
  return {
    caption: `Température de l’ensemble ECMWF, heure par heure sur ${hours} heures (prévue) : médiane, neuf membres sur dix et extrêmes des ${spaghetti.members.length} membres`,
    columns: [
      'Heure',
      'Médiane',
      'Neuf membres sur dix, au moins',
      'Neuf membres sur dix, au plus',
      'Membre le plus froid',
      'Membre le plus chaud',
    ],
    rows: spaghetti.times.map((time, index) => {
      const { low, high } = extremes(spaghetti.members.map((member) => member[index] ?? null));
      return {
        key: time,
        header: formatDayHour(time),
        cells: [
          degrees(spaghetti.median[index] ?? null),
          degrees(spaghetti.p10[index] ?? null),
          degrees(spaghetti.p90[index] ?? null),
          degrees(low),
          degrees(high),
        ],
      };
    }),
  };
}

/**
 * La probabilite de pluie de l'ensemble. Ses membres ne disent pas ce qui tombe : `phase` vient de la
 * prevision deterministe, et le tableau parle de « précipitations », en millimetres d'eau, des qu'elle
 * annonce de la neige, un melange ou une phase inconnue.
 */
export function rainOutlookValues(
  hours: readonly RainOutlookHour[],
  memberCount: number,
  phase: PrecipitationPhase = 'dry',
): ValuesData {
  const unit = waterUnit([phase]);
  return {
    caption: `Probabilité de ${wetNoun(phase)} heure par heure sur ${hours.length} heures, ensemble ECMWF de ${memberCount} membres (prévue)`,
    columns: [
      'Heure',
      `Membres annonçant ${wetPartitive(phase)}`,
      'Cumul probable',
      'Cumul dans 1 cas sur 10',
    ],
    rows: hours.map((hour) => ({
      key: hour.time,
      header: formatDayHour(hour.time),
      cells: [
        formatPercent(hour.probability),
        millimetres(hour.median, unit),
        millimetres(hour.p90, unit),
      ],
    })),
  };
}

export function solarValues(outlook: SolarOutlook, peakKwp: number): ValuesData {
  return {
    caption: `Puissance solaire estimée heure par heure sur 48 heures, pour ${formatOneDecimal(peakKwp)} kWc (estimation, pas une mesure)`,
    columns: ['Heure', 'Puissance estimée'],
    rows: outlook.hours.map((hour) => ({
      key: hour.time,
      header: formatDayHour(hour.time),
      cells: [hour.kw === null ? MISSING : `${formatOneDecimal(hour.kw)}${NBSP}kW`],
    })),
  };
}

interface PlaceSeries {
  readonly name: string;
  readonly hours: readonly ComparisonHour[];
}

export function placeComparisonValues(
  variable: 'temperature' | 'rain',
  first: PlaceSeries,
  second: PlaceSeries,
): ValuesData {
  // Les deux lieux n'ont pas forcement la meme phase : le mot est celui de la pluie tant qu'aucun des deux
  // n'annonce de neige, « précipitations » sinon, et les millimetres sont alors des millimetres d'eau.
  const phase = comparisonPhase(first.hours, second.hours);
  const label =
    variable === 'temperature' ? 'Température' : `${precipitationReadingLabel(phase)} par heure`;
  const unit = waterUnit([phase]);
  const read = (hour: ComparisonHour | undefined): string[] => {
    if (hour === undefined) {
      return [MISSING, MISSING];
    }
    const value = variable === 'temperature' ? hour.temperature : hour.precipitation;
    return [
      variable === 'temperature' ? degrees(value) : millimetres(value, unit),
      MODEL_LABELS[hour.model],
    ];
  };
  const times: readonly LocalIsoHour[] = first.hours.map((hour) => hour.time);
  return {
    caption: `${label}, ${first.name} et ${second.name}, 48 heures (prévue)`,
    columns: [
      'Heure',
      first.name,
      `Modèle de ${first.name}`,
      second.name,
      `Modèle de ${second.name}`,
    ],
    rows: times.map((time) => ({
      key: time,
      header: formatDayHour(time),
      cells: [
        ...read(first.hours.find((hour) => hour.time === time)),
        ...read(second.hours.find((hour) => hour.time === time)),
      ],
    })),
  };
}

export function reliabilityHistoryValues(
  rows: readonly { readonly model: ModelId; readonly daily: readonly DailyError[] }[],
): ValuesData {
  const dates = [...new Set(rows.flatMap((row) => row.daily.map((day) => day.date)))].sort();
  return {
    caption:
      'Erreur absolue moyenne de la température prévue la veille, jour par jour et par modèle, face à la station (prévue contre mesurée)',
    columns: ['Jour', ...rows.map((row) => MODEL_LABELS[row.model])],
    rows: dates.map((date) => ({
      key: date,
      header: formatDayMonth(date),
      // Un jour sans assez de mesures reste un trou, jamais un zéro.
      cells: rows.map((row) => degrees(row.daily.find((day) => day.date === date)?.mae ?? null)),
    })),
  };
}

export function nowcastValues(
  steps: readonly { readonly time: LocalIsoHour; readonly value: number | null }[],
  phase: PrecipitationPhase = 'dry',
): ValuesData {
  const heading = precipitationHeading(phase);
  const unit = waterUnit([phase]);
  return {
    caption: `${heading} au quart d’heure sur deux heures (prévue, AROME 1,3 km)`,
    columns: ['Heure', heading],
    rows: steps.map((step) => ({
      key: step.time,
      header: formatHour(step.time),
      cells: [step.value === null ? MISSING : `${formatCompact(step.value)}${NBSP}${unit}`],
    })),
  };
}
