import { RIVER, hourlySamples } from '../domain/river';
import type {
  RiverCandidate,
  RiverMethod,
  RiverNeighbourReading,
  RiverPoint,
  RiverQuantity,
  RiverReading,
  RiverStatus,
} from '../domain/river';
import { localIsoFromUtc } from '../domain/time';
import { formatCompact, formatDayHour, formatDayShort, formatDuration, formatHour } from './format';

/*
 * Les phrases du feuillet « Cours d'eau » (K1). Le service ne donne aucun seuil : aucune phrase ne dit
 * qu'un niveau est haut, bas ou dangereux, et l'ecran renvoie vers Vigicrues, la vigilance officielle.
 * Une hausse ou une baisse est un ecart mesure entre deux mesures, dit en chiffres. Chaque mesure dit son
 * age, son etat (brute tant que le producteur ne l'a pas validee) et comment elle a ete obtenue (mesuree
 * ou calculee). Une valeur absente n'y devient jamais un zero.
 */

const NBSP = '\u00a0';
const MINUS = '\u2212';
const CUBIC_METRE_PER_SECOND = 'm\u00b3/s';
const MINUTE_MS = 60_000;

export const VIGICRUES_URL = 'https://www.vigicrues.gouv.fr/';

export const RIVER_CLOSED_NOTE =
  'Ce feuillet lit les stations de mesure des cours d’eau quand vous l’ouvrez.';
export const RIVER_LOADING = 'Lecture des stations de mesure…';
export const RIVER_ERROR = 'Stations de mesure indisponibles pour l’instant.';
export const RIVER_STALE_NOTE =
  'Copie enregistrée : le service ne répond pas, ces mesures ne sont peut-être plus à jour.';
export const RIVER_SOURCE_NOTE =
  'Mesures des stations hydrométriques françaises, diffusées par Hub’Eau (Eaufrance). Les valeurs récentes sont brutes : le producteur peut les corriger ou les valider ensuite.';
export const RIVER_NO_THRESHOLD_NOTE =
  'Ce service ne donne aucun seuil : rien ici ne dit qu’un niveau est haut, bas ou dangereux.';
export const RIVER_HEIGHT_NOTE =
  'La hauteur est lue à l’échelle de la station : ce n’est pas la profondeur du cours d’eau, et le zéro de l’échelle est propre à chaque station.';

const decimals = [0, 1, 2].map(
  (digits) =>
    new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }),
);

/** Un nombre a `digits` decimales (0, 1 ou 2), sans « -0 » et avec le signe moins typographique. */
function fixed(value: number, digits: 0 | 1 | 2): string {
  const factor = 10 ** digits;
  // Arrondi avant l'ecriture : « -0,001 » donnerait « -0,00 » ; un zero (meme negatif) n'a pas de signe.
  const rounded = Math.round(value * factor) / factor;
  const formatter = decimals[digits] as Intl.NumberFormat;
  return `${rounded < 0 ? MINUS : ''}${formatter.format(Math.abs(rounded))}`;
}

/** Comment une grandeur s'ecrit : son unite, le facteur depuis le SI et le nombre de decimales. */
export interface RiverScale {
  readonly unit: string;
  readonly factor: number;
  readonly decimals: 0 | 1 | 2;
}

/**
 * La hauteur est en metres. Un debit s'ecrit selon l'ordre de grandeur de `reference` : en litres par
 * seconde sous 1 m3/s (un ruisseau), avec une decimale sous 10 m3/s, entier au-dela (un fleuve).
 */
function scaleOf(quantity: RiverQuantity, reference: number): RiverScale {
  if (quantity === 'height') {
    return { unit: 'm', factor: 1, decimals: 2 };
  }
  const magnitude = Math.abs(reference);
  if (magnitude < 1) {
    return { unit: 'l/s', factor: 1000, decimals: 0 };
  }
  return { unit: CUBIC_METRE_PER_SECOND, factor: 1, decimals: magnitude < 10 ? 1 : 0 };
}

function scaled(value: number, scale: RiverScale): string {
  return fixed(value * scale.factor, scale.decimals);
}

export function formatHeight(metres: number): string {
  return `${scaled(metres, scaleOf('height', metres))}${NBSP}m`;
}

export function formatDischarge(cubicMetresPerSecond: number): string {
  const scale = scaleOf('discharge', cubicMetresPerSecond);
  // Un debit positif que l'arrondi ferait tomber a zero n'est pas nul : on le dit.
  if (cubicMetresPerSecond > 0 && scale.unit === 'l/s' && cubicMetresPerSecond * 1000 < 0.5) {
    return `moins de 1${NBSP}l/s`;
  }
  return `${scaled(cubicMetresPerSecond, scale)}${NBSP}${scale.unit}`;
}

export function formatReading(quantity: RiverQuantity, value: number): string {
  return quantity === 'height' ? formatHeight(value) : formatDischarge(value);
}

export function quantityLabel(quantity: RiverQuantity): string {
  return quantity === 'height' ? 'Hauteur d’eau' : 'Débit';
}

/** « 5,2 km » : l'espace entre le nombre et l'unite ne se coupe pas en fin de ligne. */
function kilometres(distanceKm: number): string {
  return `${formatCompact(distanceKm)}${NBSP}km`;
}

/** « 2 h 30 », « 27 min » : une duree ne se coupe pas en fin de ligne (DESIGN.md, espaces insecables). */
function duration(minutes: number): string {
  return formatDuration(minutes).replace(/ /g, NBSP);
}

/** La station lue, sa distance au lieu et son code (pour la retrouver sur les portails officiels). */
export function stationSentence(station: RiverCandidate): string {
  return `${station.name}, à ${kilometres(station.distanceKm)} du lieu (station ${station.code}).`;
}

function ageText(ageMinutes: number): string {
  return ageMinutes < 1 ? 'à l’instant' : `il y a ${duration(ageMinutes)}`;
}

/** « Mesure de 07h, il y a 30 min. » : l'heure locale de la mesure et son age. */
export function measuredSentence(reading: RiverReading): string {
  const hour = formatHour(localIsoFromUtc(reading.timeMs));
  return `Mesure de ${hour}, ${ageText(reading.ageMinutes)}.`;
}

/** La derniere mesure a plus de deux heures : la station transmet avec du retard. */
export function oldSentence(reading: RiverReading): string | null {
  return reading.old
    ? `Mesure ancienne : la station n’a rien transmis depuis plus de ${duration(RIVER.oldAfterMinutes)}.`
    : null;
}

/**
 * L'ecart entre la derniere mesure et celle d'environ trois heures plus tot, dit en chiffres. « Stable »
 * veut dire que l'ecart s'arrondit a zero dans l'unite affichee (le centimetre, pour une hauteur).
 */
export function trendSentence(reading: RiverReading): string {
  const { trend } = reading;
  if (trend === null) {
    return `Évolution sur ${duration(RIVER.trendHours * 60)} : pas assez de mesures pour la dire.`;
  }
  const since = duration(trend.windowMinutes);
  const size = Math.abs(trend.delta);
  let amount: string | null;
  if (reading.quantity === 'height') {
    const centimetres = Math.round(size * 100);
    if (centimetres === 0) {
      amount = null;
    } else {
      amount = centimetres >= 100 ? formatHeight(size) : `${centimetres}${NBSP}cm`;
    }
  } else {
    const scale = scaleOf('discharge', reading.value);
    amount =
      Math.round(size * scale.factor * 10 ** scale.decimals) === 0
        ? null
        : `${scaled(size, scale)}${NBSP}${scale.unit}`;
  }
  if (amount === null) {
    return `Stable depuis ${since}.`;
  }
  return `${trend.delta > 0 ? 'En hausse' : 'En baisse'} de ${amount} depuis ${since}.`;
}

type ValuedPoint = RiverPoint & { readonly value: number };

function valued(points: readonly RiverPoint[]): ValuedPoint[] {
  return points.filter((point): point is ValuedPoint => point.value !== null);
}

/** « 48 h » ; en minutes sous l'heure. */
function spanText(minutes: number): string {
  return minutes >= 60 ? `${Math.round(minutes / 60)}${NBSP}h` : duration(minutes);
}

/** Les extremes de la serie lue, et ce qu'elle couvre : de la premiere a la derniere mesure qui a une valeur. */
export function rangeSentence(reading: RiverReading): string | null {
  const points = valued(reading.points);
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined || last.timeMs <= first.timeMs) {
    return null;
  }
  const span = spanText((last.timeMs - first.timeMs) / MINUTE_MS);
  const scale = scaleOf(reading.quantity, reading.max);
  const low = scaled(reading.min, scale);
  const high = scaled(reading.max, scale);
  if (low === high) {
    return `Sur ${span} : ${low}${NBSP}${scale.unit}, sans variation.`;
  }
  return `Sur ${span} : de ${low} à ${high}${NBSP}${scale.unit}.`;
}

const STATUS_SENTENCES: Readonly<Record<RiverStatus, string>> = {
  raw: 'Donnée brute, pas encore validée.',
  corrected: 'Donnée corrigée par le producteur, pas encore validée.',
  prevalidated: 'Donnée pré-validée par le producteur.',
  validated: 'Donnée validée par le producteur.',
  none: 'État de la donnée non précisé par le service.',
  unknown: 'État de la donnée non précisé par le service.',
};

const METHOD_SENTENCES: Readonly<Record<RiverReading['method'], string>> = {
  measured: 'Valeur mesurée par la station.',
  computed:
    'Valeur calculée par le producteur à partir d’autres mesures (la hauteur, par exemple), pas mesurée directement.',
  reconstituted: 'Valeur reconstituée par le producteur, pas mesurée directement.',
  interpolated: 'Valeur interpolée par le producteur entre deux mesures.',
  unknown: 'Méthode d’obtention non précisée par le service.',
};

/** L'etat de la donnee (brute, corrigee, validee) et la maniere dont elle a ete obtenue. */
export function statusSentence(reading: RiverReading): string {
  return `${STATUS_SENTENCES[reading.status]} ${METHOD_SENTENCES[reading.method]}`;
}

export type RiverProvenance = 'observed' | 'estimated';

/**
 * « observed » d'une valeur mesuree par la station ; « estimated » de toute autre : calculee,
 * reconstituee, interpolee, ou dont la methode n'est pas connue (dans le doute, on ne dit pas mesure).
 */
export function methodProvenance(method: RiverMethod): RiverProvenance {
  return method === 'measured' ? 'observed' : 'estimated';
}

export function readingProvenance(reading: RiverReading): RiverProvenance {
  return methodProvenance(reading.method);
}

export function noneSentence(): string {
  return `Aucune station de mesure de cours d’eau n’est en service à moins de ${RIVER.radiusKm}${NBSP}km de ce lieu.`;
}

export function quietSentence(nearest: RiverCandidate): string {
  return `Les stations proches n’ont rien transmis depuis plus de ${duration(RIVER.usableUntilMinutes)}. La plus proche : ${nearest.name}, à ${kilometres(nearest.distanceKm)}.`;
}

export function skippedSentence(skipped: RiverCandidate): string {
  return `La station la plus proche, ${skipped.name} (à ${kilometres(skipped.distanceKm)}), n’a rien transmis depuis plus de ${duration(RIVER.usableUntilMinutes)} : celle-ci est la plus proche qui l’a fait.`;
}

/** Une station voisine : son nom et sa distance, avant ses mesures. */
export function neighbourHead(station: RiverCandidate): string {
  return `${station.name}, à ${kilometres(station.distanceKm)} :`;
}

const NEIGHBOUR_METHOD_WORDS: Readonly<Record<RiverMethod, string | null>> = {
  measured: null,
  computed: 'calculé par le producteur',
  reconstituted: 'reconstitué par le producteur',
  interpolated: 'interpolé par le producteur',
  unknown: 'méthode non précisée',
};

/** Une mesure d'une station voisine, avec son age et, si elle n'est pas mesurée, comment elle a été obtenue. */
export function neighbourReadingText(reading: RiverNeighbourReading): string {
  const how = NEIGHBOUR_METHOD_WORDS[reading.method];
  const value = `${quantityLabel(reading.quantity).toLowerCase()} ${formatReading(reading.quantity, reading.value)}`;
  return `${value}${how === null ? '' : `, ${how}`} (${ageText(reading.ageMinutes)})`;
}

/** L'unite et le facteur du graphique et de son tableau : ceux du maximum de la serie. */
export function chartScale(reading: RiverReading): RiverScale {
  return scaleOf(reading.quantity, reading.max);
}

/** Le jour et l'heure locale d'un instant : « lun. 28 00h », « mar. 29 07h20 ». */
export function chartLabel(timeMs: number): string {
  const iso = localIsoFromUtc(timeMs);
  return `${formatDayShort(iso.slice(0, 10))} ${formatHour(iso)}`;
}

/** Sur l'axe : l'heure de la graduation, et le jour a minuit (plus utile que « 00h » sur deux jours). */
export function tickLabel(timeMs: number): string {
  const iso = localIsoFromUtc(timeMs);
  return iso.endsWith('T00:00') ? formatDayShort(iso.slice(0, 10)) : formatHour(iso);
}

const HOUR_MS = 3_600_000;

/**
 * Les graduations de l'axe du temps : des heures pleines locales, espacees de 12 h sur deux jours, de 6 h
 * sur une demi-journee, de 3 h puis d'une heure sur une serie plus courte. Les decalages horaires de la
 * France sont des heures entieres : l'heure pleine locale est aussi une heure pleine UTC.
 */
export function chartTicks(startMs: number, endMs: number): number[] {
  const spanHours = (endMs - startMs) / HOUR_MS;
  if (spanHours <= 0) {
    return [];
  }
  let step = 1;
  if (spanHours >= 30) {
    step = 12;
  } else if (spanHours >= 12) {
    step = 6;
  } else if (spanHours >= 6) {
    step = 3;
  }
  const ticks: number[] = [];
  for (let time = Math.ceil(startMs / HOUR_MS) * HOUR_MS; time <= endMs; time += HOUR_MS) {
    const hour = Number(localIsoFromUtc(time).slice(11, 13));
    if (hour % step === 0) {
      ticks.push(time);
    }
  }
  return ticks;
}

const STATE_WORDS: Readonly<Record<RiverStatus, string | null>> = {
  raw: 'brute',
  corrected: 'corrigée',
  prevalidated: 'pré-validée',
  validated: 'validée',
  none: null,
  unknown: null,
};

export interface RiverTableRow {
  readonly key: number;
  readonly time: string;
  /** null : aucune mesure a cette heure. */
  readonly value: string | null;
  readonly state: string | null;
  readonly provenance: RiverProvenance;
}

/**
 * Les lignes du tableau « Voir les valeurs » : une par heure pleine, une heure sans mesure reste sans
 * valeur (et prend la provenance de la serie lue).
 */
export function hourlyRows(reading: RiverReading): RiverTableRow[] {
  const scale = chartScale(reading);
  return hourlySamples(reading.points).map((sample) => ({
    key: sample.timeMs,
    time: formatDayHour(localIsoFromUtc(sample.timeMs)),
    value: sample.value === null ? null : `${scaled(sample.value, scale)}${NBSP}${scale.unit}`,
    state: sample.value === null ? null : STATE_WORDS[sample.status],
    provenance:
      sample.value === null ? readingProvenance(reading) : methodProvenance(sample.method),
  }));
}
