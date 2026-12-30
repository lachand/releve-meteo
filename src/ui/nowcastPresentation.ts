import type { NowcastSummary } from '../domain/nowcast';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { formatCompact, formatDuration } from './format';

/*
 * La phrase du nowcast. Le modele du quart d'heure (AROME 1,3 km) ne donne que de l'eau tombee : ce qui
 * tombe se lit dans la prevision horaire du modele retenu, passee ici en `phase`. Tant que cette
 * prevision ne contient que de la pluie (ou du sec), les phrases sont celles d'avant ; avec de la neige,
 * un melange ou une phase inconnue, elles changent de mot et comptent en millimetres d'eau.
 */

interface Words {
  readonly unavailable: string;
  /** « Pas de pluie attendue » : suivi de « d’ici 2 h ». */
  readonly none: string;
  /** Debut immediat, suivi de « , jusqu’à X par quart d’heure ». */
  readonly startsNow: string;
  /** Debut a venir, suivi d'un delai. */
  readonly startsIn: string;
  /** Precipitations en cours, suivi de « , sans accalmie » ou de « ; fin prévue ». */
  readonly ongoing: string;
  readonly unit: string;
}

const RAIN_WORDS: Words = {
  unavailable: 'Pluie à courte échéance indisponible.',
  none: 'Pas de pluie attendue',
  startsNow: 'La pluie commence',
  startsIn: 'Pluie dans',
  ongoing: 'Il pleut',
  unit: 'mm',
};

const WORDS: Readonly<Record<PrecipitationPhase, Words>> = {
  dry: RAIN_WORDS,
  rain: RAIN_WORDS,
  snow: {
    unavailable: 'Neige à courte échéance indisponible.',
    none: 'Pas de neige attendue',
    startsNow: 'La neige commence',
    startsIn: 'Neige dans',
    ongoing: 'Il neige',
    unit: 'mm d’eau',
  },
  mixed: {
    unavailable: 'Pluie et neige à courte échéance indisponibles.',
    none: 'Pas de précipitations attendues',
    startsNow: 'Pluie et neige mêlées dès maintenant',
    startsIn: 'Pluie et neige mêlées dans',
    ongoing: 'Pluie et neige mêlées',
    unit: 'mm d’eau',
  },
  unknown: {
    unavailable: 'Précipitations à courte échéance indisponibles.',
    none: 'Pas de précipitations attendues',
    startsNow: 'Des précipitations commencent',
    startsIn: 'Précipitations dans',
    ongoing: 'Précipitations en cours',
    unit: 'mm d’eau',
  },
};

export function nowcastSentence(
  summary: NowcastSummary,
  phase: PrecipitationPhase = 'dry',
): string {
  const words = WORDS[phase];
  switch (summary.kind) {
    case 'unavailable':
      return words.unavailable;
    case 'dry':
      return `${words.none} d’ici ${formatDuration(Math.floor(summary.horizonMinutes / 15) * 15)}.`;
    case 'starting': {
      const peak = `jusqu’à ${formatCompact(summary.peakMm)} ${words.unit} par quart d’heure`;
      return summary.inMinutes <= 0
        ? `${words.startsNow}, ${peak}.`
        : `${words.startsIn} ${formatDuration(summary.inMinutes)}, ${peak}.`;
    }
    case 'ongoing':
      return summary.stopsInMinutes === null
        ? `${words.ongoing}, sans accalmie annoncée sur deux heures (jusqu’à ${formatCompact(summary.peakMm)} ${words.unit} par quart d’heure).`
        : `${words.ongoing} ; fin prévue dans ${formatDuration(summary.stopsInMinutes)}.`;
  }
}

const SOURCE_LINE = 'AROME 1,3 km, pas de 15 min';

/**
 * La ligne de source du nowcast. Le modele du quart d'heure ne donne que l'eau tombee, neige comprise : pour la
 * neige ou un melange, la ligne dit que le mot vient de la prevision horaire ; sans phase connue, elle dit
 * qu'on ne sait pas si c'est de la pluie ou de la neige.
 */
export function nowcastSourceLine(phase: PrecipitationPhase = 'dry'): string {
  switch (phase) {
    case 'dry':
    case 'rain':
      return SOURCE_LINE;
    case 'snow':
    case 'mixed':
      return `${SOURCE_LINE}. Le quart d’heure ne donne que l’eau tombée, neige comprise : ce qui tombe se lit dans la prévision horaire du modèle retenu.`;
    case 'unknown':
      return `${SOURCE_LINE}. Le quart d’heure ne donne que l’eau tombée, neige comprise, et la prévision horaire ne dit pas si c’est de la pluie ou de la neige.`;
  }
}
