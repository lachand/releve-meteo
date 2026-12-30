import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { formatCompact, formatInteger, formatOneDecimal } from './format';
import { weatherCodeLabel } from './weatherCodePresentation';

/*
 * Les mots de la phase des precipitations. Un millimetre d'Open-Meteo est un millimetre d'EAU : la neige y
 * est comptee en equivalent eau, et sa hauteur se dit en centimetres a part. Tant que la prevision ne
 * contient que de la pluie (ou du sec), les phrases restent celles d'avant ; elles ne changent que
 * lorsque le modele annonce de la neige, un melange, ou ne dit pas ce qui tombe.
 */

export const MIXED_LABEL = 'Pluie et neige mêlées';

/** Ce que veulent dire les millimetres, dit une fois a l'ecran des qu'une neige ou un melange est annonce. */
export const SNOW_WATER_NOTE =
  'Les millimètres sont des millimètres d’eau : la neige y est comptée en équivalent eau. Quand le modèle annonce une hauteur de neige fraîche, elle est donnée en centimètres, au rapport fixe d’Open-Meteo de 0,7 cm par millimètre d’eau : une neige froide et légère en ferait plus, une neige lourde et humide moins.';

const NOUNS: Readonly<Record<PrecipitationPhase, string>> = {
  dry: 'pluie',
  rain: 'pluie',
  snow: 'neige',
  mixed: 'pluie et neige mêlées',
  unknown: 'précipitations',
};

const HEADINGS: Readonly<Record<PrecipitationPhase, string>> = {
  dry: 'Pluie',
  rain: 'Pluie',
  snow: 'Neige',
  mixed: 'Pluie et neige',
  unknown: 'Précipitations',
};

const NOTICE_SUBJECTS: Readonly<Record<PrecipitationPhase, string>> = {
  dry: 'Pluie attendue',
  rain: 'Pluie attendue',
  snow: 'Neige attendue',
  mixed: 'Pluie et neige mêlées attendues',
  unknown: 'Précipitations attendues',
};

const NOTICE_TITLES: Readonly<Record<PrecipitationPhase, string>> = {
  dry: 'Pluie à venir',
  rain: 'Pluie à venir',
  snow: 'Neige à venir',
  mixed: 'Pluie et neige à venir',
  unknown: 'Précipitations à venir',
};

/** Ce qui tombe, au milieu d'une phrase : « pluie », « neige », « pluie et neige mêlées ». */
export function precipitationNoun(phase: PrecipitationPhase): string {
  return NOUNS[phase];
}

/** Ce qui tombe, en tete d'une phrase ou d'un intitule : « Pluie », « Neige », « Pluie et neige ». */
export function precipitationHeading(phase: PrecipitationPhase): string {
  return HEADINGS[phase];
}

/** Intitule d'un releve de l'heure : « Pluie » tant que c'est de la pluie, « Précipitations » sinon. */
export function precipitationReadingLabel(phase: PrecipitationPhase): string {
  return phase === 'dry' || phase === 'rain' ? 'Pluie' : 'Précipitations';
}

/** Intitule de la ligne de millimetres du ruban : « Pluie » tant qu'aucune heure n'est de la neige. */
export function stripRowLabel(phases: readonly PrecipitationPhase[]): string {
  return phases.every((phase) => phase === 'dry' || phase === 'rain') ? 'Pluie' : 'Précip.';
}

const COMPLEMENTS: Readonly<Record<PrecipitationPhase, string>> = {
  dry: 'pluie',
  rain: 'pluie',
  snow: 'neige',
  mixed: 'pluie et de neige',
  unknown: 'précipitations',
};

/** Ce qui tombe apres « de » : « pluie », « neige », « pluie et de neige », « précipitations ». */
export function precipitationComplement(phase: PrecipitationPhase): string {
  return COMPLEMENTS[phase];
}

/** « 6 h de pluie », « 6 h de neige » : la duree des precipitations d'un jour, avec le bon mot. */
export function wetHoursPhrase(hours: number, phase: PrecipitationPhase): string {
  return `${formatInteger(hours)} h de ${COMPLEMENTS[phase]}`;
}

/**
 * Le mot d'une probabilite ou d'un ensemble, dont les membres ne disent pas ce qui tombe : « pluie » tant
 * que la prevision n'annonce que de la pluie (ou du sec), « précipitations » des qu'une neige, un melange
 * ou une phase inconnue s'y trouve. On ne dit jamais « neige » pour une grandeur que les modeles comptent
 * en eau sans en donner la phase.
 */
export function wetNoun(phase: PrecipitationPhase): string {
  return phase === 'dry' || phase === 'rain' ? 'pluie' : 'précipitations';
}

/** Le meme mot avec son article partitif : « de la pluie » ou « des précipitations ». */
export function wetPartitive(phase: PrecipitationPhase): string {
  return phase === 'dry' || phase === 'rain' ? 'de la pluie' : 'des précipitations';
}

/** « mm » tant que tout est de la pluie ou du sec, « mm d’eau » des que la neige ou une phase inconnue s'y trouve. */
export function waterUnit(phases: readonly PrecipitationPhase[]): string {
  return phases.every((phase) => phase === 'dry' || phase === 'rain') ? 'mm' : 'mm d’eau';
}

/** L'etiquette du temps : celle du code, sauf quand les quantites annoncent un melange que le code ne dit pas. */
export function conditionLabel(code: number | null, phase: PrecipitationPhase): string | null {
  return phase === 'mixed' ? MIXED_LABEL : weatherCodeLabel(code);
}

/** « 3 cm » arrondi au dixieme, ou null quand la hauteur est inconnue ou n'atteint pas 0,1 cm. */
function snowHeight(snowCm: number | null): string | null {
  if (snowCm === null) {
    return null;
  }
  const rounded = Math.round(snowCm * 10) / 10;
  return rounded >= 0.1 ? `${formatCompact(rounded)}\u00a0cm` : null;
}

/** « 4,9 cm de neige » : la hauteur de neige fraiche annoncee, ou null quand elle manque ou n'atteint pas 0,1 cm. */
export function snowHeightPhrase(snowCm: number | null): string | null {
  const height = snowHeight(snowCm);
  return height === null ? null : `${height} de neige`;
}

/** Ecrit un cumul en millimetres : une decimale par defaut, ou le formateur de l'ecran qui l'appelle. */
type Mm = (value: number | null) => string;

interface Amount {
  readonly waterMm: number;
  readonly snowCm: number | null;
  readonly phase: PrecipitationPhase;
}

/**
 * Un cumul dit avec ses mots : « 2,4 mm de pluie », « 3 cm de neige (2,1 mm d'eau) », « 3,2 mm d'eau,
 * pluie et neige mêlées (dont 2 cm de neige) ». La neige est dite en centimetres, avec l'eau qu'elle donne
 * fondue : jamais « 2,1 mm de neige ».
 */
export function waterAmountPhrase(input: Amount, format: Mm = formatOneDecimal): string {
  return amountPhrase(input, format, false);
}

/**
 * Comme waterAmountPhrase, mais la pluie reste un cumul nu (« 3,2 mm »), pour les phrases qui disent deja
 * « pluie » avant : « Pluie attendue dès lundi 13h : 3,2 mm sur 24 h. »
 */
export function cumulPhrase(input: Amount, format: Mm = formatOneDecimal): string {
  return amountPhrase(input, format, true);
}

function amountPhrase(input: Amount, format: Mm, bareRain: boolean): string {
  const water = `${format(input.waterMm)}\u00a0mm`;
  const snow = snowHeight(input.snowCm);
  switch (input.phase) {
    case 'snow':
      return snow === null ? `de la neige (${water} d’eau)` : `${snow} de neige (${water} d’eau)`;
    case 'mixed':
      return `${water} d’eau, pluie et neige mêlées${snow === null ? '' : ` (dont ${snow} de neige)`}`;
    case 'unknown':
      return `${water} de précipitations`;
    case 'dry':
    case 'rain':
      return bareRain ? water : `${water} de pluie`;
  }
}

/** « Pluie attendue », « Neige attendue » : le sujet de la notification de precipitations a venir. */
export function rainNoticeSubject(phase: PrecipitationPhase): string {
  return NOTICE_SUBJECTS[phase];
}

/** « Pluie à venir », « Neige à venir » : le titre de cette notification. */
export function rainNoticeTitle(phase: PrecipitationPhase): string {
  return NOTICE_TITLES[phase];
}
