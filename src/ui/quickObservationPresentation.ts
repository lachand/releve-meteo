import {
  OBSERVED_NATURES,
  QUICK_OBSERVATIONS,
  modelSaid,
  verdictOf,
} from '../domain/quickObservation';
import type {
  ModelSnapshot,
  NatureTally,
  ObservationsSummary,
  ObservedNature,
  QuickObservation,
  Verdict,
} from '../domain/quickObservation';
import { formatCompact, formatHour, formatInteger, formatLongDate } from './format';
import { MODEL_LABELS } from './modelLabels';

/*
 * Observation rapide : les mots. Ce que vous avez vu est dit « vu par vous » (observe), ce que les
 * modeles disaient « prevu » : jamais melanges. Une valeur absente se dit « non noté », jamais « sec »,
 * jamais « 0 ». Les seuils sont ceux du domaine (QUICK_OBSERVATIONS) : un cumul de 0,05 mm s'ecrit
 * « 0,05 mm », pas « 0,1 mm », pour ne pas contredire le seuil de 0,1 mm.
 */

const NBSP = '\u00a0';

/** Le libelle des quatre boutons. */
export const NATURE_BUTTONS: Readonly<Record<ObservedNature, string>> = {
  rain: 'Il pleut',
  dry: 'Sec',
  fog: 'Brouillard',
  snow: 'Neige',
};

/** Ce que l'on a vu, dans une phrase : « il pleut », « sec ». */
export const NATURE_NOTED: Readonly<Record<ObservedNature, string>> = {
  rain: 'il pleut',
  dry: 'sec',
  fog: 'brouillard',
  snow: 'neige',
};

/** Les titres de colonne du tableau. */
export const NATURE_COLUMNS: Readonly<Record<ObservedNature, string>> = {
  rain: 'Pluie',
  dry: 'Sec',
  fog: 'Brouillard',
  snow: 'Neige',
};

const smallAmount = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** 0,05 ; 0,8 ; 12 : deux decimales sous 1, une au-dela (le seuil de 0,1 reste lisible). */
function formatAmount(value: number): string {
  return value < 1 ? smallAmount.format(value) : formatCompact(value);
}

function formatVisibility(meters: number): string {
  return meters >= 1000
    ? `${formatCompact(meters / 1000)}${NBSP}km`
    : `${formatInteger(meters)}${NBSP}m`;
}

/** Ce qu'un modele disait de la nature observee, en mots : « de la pluie (0,8 mm) », « non noté ». */
export function saidText(snapshot: ModelSnapshot, nature: ObservedNature): string {
  const said = modelSaid(snapshot, nature);
  if (said === 'unknown') {
    return 'non noté';
  }
  const yes = said === 'yes';
  if (nature === 'rain' || nature === 'dry') {
    const amount =
      snapshot.precipitation === null ? '' : ` (${formatAmount(snapshot.precipitation)}${NBSP}mm)`;
    return `${yes ? 'de la pluie' : 'pas de pluie'}${amount}`;
  }
  if (nature === 'fog') {
    const detail =
      snapshot.visibility === null
        ? ''
        : ` (visibilité${NBSP}${formatVisibility(snapshot.visibility)})`;
    return `${yes ? 'du brouillard' : 'pas de brouillard'}${detail}`;
  }
  const detail = snapshot.snowfall === null ? '' : ` (${formatAmount(snapshot.snowfall)}${NBSP}cm)`;
  return `${yes ? 'de la neige' : 'pas de neige'}${detail}`;
}

/** La confirmation du geste : ce que vous avez vu, et ce que chaque modele disait pour cette heure. */
export function savedSentence(observation: QuickObservation): string {
  const models = observation.models
    .map(
      (snapshot) =>
        `${MODEL_LABELS[snapshot.model]}${NBSP}: ${saidText(snapshot, observation.nature)}`,
    )
    .join(' ; ');
  return `Noté${NBSP}: ${NATURE_NOTED[observation.nature]}. Ce que les modèles prévoyaient pour ${formatHour(observation.hour)}${NBSP}: ${models}.`;
}

/** « 6 sur 8 », ou un tiret quand rien de cette nature n'a ete note pour ce modele. */
export function tallyCell(tally: NatureTally): string {
  const comparable = tally.right + tally.wrong;
  return comparable === 0 ? '–' : `${tally.right} sur ${comparable}`;
}

function plural(count: number, one: string, many: string): string {
  return count > 1 ? many : one;
}

/** Ce que disent les observations du lieu, sans rien conclure avant d'en avoir assez. */
export function summaryHeadline(summary: ObservationsSummary): string {
  if (summary.total === 0) {
    return `Aucune observation pour ce lieu${NBSP}: notez ce que vous voyez dehors depuis l’onglet Aujourd’hui.`;
  }
  const counted = `${summary.total} ${plural(summary.total, 'observation', 'observations')}`;
  if (summary.remaining > 0) {
    return `${counted} sur ${summary.needed} avant de comparer les modèles${NBSP}: rien n’est conclu d’ici là.`;
  }
  const [top] = summary.ranked;
  if (top === undefined) {
    return `${counted}, mais aucun modèle n’a assez de valeurs lisibles (${QUICK_OBSERVATIONS.minToConclude} au moins) pour être comparé.`;
  }
  const leaders = summary.ranked.filter(
    (entry) => entry.right === top.right && entry.comparable === top.comparable,
  );
  if (leaders.length === 1) {
    return `Sur ${counted}, ${MODEL_LABELS[top.model]} a le plus souvent vu juste${NBSP}: ${top.right} sur ${top.comparable}.`;
  }
  const names = leaders.map((entry) => MODEL_LABELS[entry.model]);
  const last = names.pop();
  return `Sur ${counted}, ${names.join(', ')} et ${last ?? ''} sont à égalité pour avoir le plus souvent vu juste${NBSP}: ${top.right} sur ${top.comparable}.`;
}

/** « samedi 3 octobre, 16h : il pleut » : une ligne de la liste. */
export function observationLine(observation: QuickObservation): string {
  return `${formatLongDate(observation.hour.slice(0, 10))}, ${formatHour(observation.hour)}${NBSP}: ${NATURE_NOTED[observation.nature]}`;
}

export const NATURES_IN_ORDER: readonly ObservedNature[] = OBSERVED_NATURES;

const VERDICT_WORDS: Readonly<Record<Verdict, string>> = {
  right: 'juste',
  wrong: 'faux',
  not_noted: 'non noté',
};

/** « AROME : juste ; ARPEGE : faux ; ECMWF IFS : non noté » : ce que valait chaque modèle ce jour-là, en mots. */
export function verdictsLine(observation: QuickObservation): string {
  return observation.models
    .map(
      (snapshot) =>
        `${MODEL_LABELS[snapshot.model]}${NBSP}: ${VERDICT_WORDS[verdictOf(snapshot, observation.nature)]}`,
    )
    .join(' ; ');
}
