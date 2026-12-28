import { BASELINES } from '../domain/baselines';
import type {
  BaselineKind,
  BaselineTable,
  ErrorKind,
  ErrorLine,
  RainLine,
} from '../domain/baselines';
import { formatOneDecimal } from './format';

/*
 * Les phrases et les chiffres du feuillet « se comparer a une regle simple » (K6). Tout est ecrit ici,
 * sans React : le composant ne fait que poser ces textes dans un tableau. Aucune formule de verdict :
 * l'ecran donne les chiffres de chaque ligne et souligne le plus bas (ou, pour la pluie, le plus haut),
 * y compris quand c'est une regle simple qui gagne.
 */

const NBSP = '\u00a0';

const TITLES: Readonly<Record<BaselineKind, string>> = {
  tempMax: 'Température maximale du jour',
  tempMin: 'Température minimale du jour',
  wind: 'Vent moyen du jour',
  rain: `Pluie${NBSP}: jours de pluie ou secs bien annoncés`,
};

export function tableTitle(kind: BaselineKind): string {
  return TITLES[kind];
}

export function tableUnit(kind: ErrorKind): string {
  return kind === 'wind' ? 'km/h' : '°C';
}

export type ErrorColumn = 'model' | 'persistence' | 'normal';
export type RainColumn = 'model' | 'persistence' | 'majority';

const tenths = (value: number): number => Math.round(value * 10);

export interface ErrorCells {
  readonly model: string;
  readonly persistence: string;
  /** null : pas de normale dans cette ligne (le vent, ou le climat n'est pas charge). */
  readonly normal: string | null;
  /** Les colonnes a l'erreur la plus basse, sur ce que l'ecran affiche (a une decimale). */
  readonly best: readonly ErrorColumn[];
}

/** Les trois erreurs d'une ligne prete, ecrites, ou null en collecte. */
export function errorCells(line: ErrorLine): ErrorCells | null {
  if (line.status === 'collecting') {
    return null;
  }
  const values: [ErrorColumn, number][] = [
    ['model', line.model],
    ['persistence', line.persistence],
  ];
  if (line.normal !== null) {
    values.push(['normal', line.normal]);
  }
  const lowest = Math.min(...values.map(([, value]) => tenths(value)));
  return {
    model: formatOneDecimal(line.model),
    persistence: formatOneDecimal(line.persistence),
    normal: line.normal === null ? null : formatOneDecimal(line.normal),
    best: values.filter(([, value]) => tenths(value) === lowest).map(([column]) => column),
  };
}

const days = (count: number, singular: string, plural: string): string =>
  `${count}${NBSP}${count > 1 ? plural : singular}`;

/** Pourquoi une ligne n'a aucun chiffre : combien de jours comparables, combien il en faut. Null si elle en a. */
export function collectingText(line: ErrorLine | RainLine): string | null {
  if (line.status === 'ready') {
    return null;
  }
  if (line.kind === 'rain' && line.reason === 'few-cases') {
    const dry = line.days - line.rainyDays;
    return `en collecte${NBSP}: ${days(line.rainyDays, 'jour', 'jours')} de pluie et ${days(dry, 'jour sec', 'jours secs')} sur ${line.days}, il en faut ${BASELINES.minEachRainCase} au moins de chaque`;
  }
  return `en collecte${NBSP}: ${days(line.days, 'jour comparable', 'jours comparables')} sur ${BASELINES.minDays} au moins`;
}

export interface RainCells {
  readonly model: string;
  readonly persistence: string;
  readonly majority: string;
  /** Les colonnes qui ont annonce le plus de jours justes. */
  readonly best: readonly RainColumn[];
}

const outOf = (count: number, total: number): string => `${count} sur ${total}`;

/** Les jours bien annonces d'une ligne prete, « N sur M », ou null en collecte. */
export function rainCells(line: RainLine): RainCells | null {
  if (line.status === 'collecting') {
    return null;
  }
  const values: [RainColumn, number][] = [
    ['model', line.model],
    ['persistence', line.persistence],
    ['majority', line.majority.correct],
  ];
  const highest = Math.max(...values.map(([, value]) => value));
  const label = line.majority.case === 'rain' ? 'pluie' : 'sec';
  return {
    model: outOf(line.model, line.days),
    persistence: outOf(line.persistence, line.days),
    majority: `«${NBSP}${label}${NBSP}»${NBSP}: ${outOf(line.majority.correct, line.days)}`,
    best: values.filter(([, value]) => value === highest).map(([column]) => column),
  };
}

/** Les jours comparables d'une ligne de pluie et, dedans, les jours de pluie : « 28 (dont 9 de pluie) ». */
export function rainDaysText(line: RainLine): string {
  return `${line.days} (dont ${line.rainyDays} de pluie)`;
}

/** Les phrases sous un tableau : d'ou vient la regle, et ce qu'elle a de flatteur ou de manquant. */
export function tableNotes(table: BaselineTable): readonly string[] {
  if (table.kind === 'rain') {
    return [
      `Un jour est «${NBSP}de pluie${NBSP}» à partir de 1${NBSP}mm sur la journée.`,
      `«${NBSP}Toujours la situation la plus fréquente${NBSP}» est choisie sur ces mêmes jours : elle connaît d’avance les jours qu’elle devine, donc elle est avantagée par rapport à une vraie prévision ; à égalité, elle dit «${NBSP}sec${NBSP}».`,
    ];
  }
  if (table.kind === 'wind') {
    return [
      `Pas de normale pour le vent${NBSP}: l’application n’en charge pas, seule «${NBSP}demain comme aujourd’hui${NBSP}» sert de règle.`,
    ];
  }
  if (table.normal === 'unavailable') {
    return [
      `La normale de ce lieu n’est pas chargée pour l’instant${NBSP}: le modèle et «${NBSP}demain comme aujourd’hui${NBSP}» restent comparés.`,
    ];
  }
  const extreme = table.kind === 'tempMax' ? 'maximales' : 'minimales';
  return [
    `La normale est la moyenne 1991-2020 des ${extreme} autour de ce jour, tirée de la réanalyse ERA5${NBSP}: une estimation, jamais une mesure.`,
  ];
}

/** La limite de l'echantillon, dite une fois pour tout le feuillet. */
export const SAMPLE_NOTE = `Une erreur moyenne sur au plus 30 jours bouge vite${NBSP}: quelques jours de plus ou de moins peuvent changer l’ordre. Un jour compte s’il a au moins 22 heures communes au modèle et à la mesure, et si la veille a une mesure. Seule la prévision émise la veille (J+1) est comparée${NBSP}: «${NBSP}demain comme aujourd’hui${NBSP}» n’a pas de sens plus loin. Les erreurs portent sur le maximum, le minimum ou la moyenne de chaque journée, pas heure par heure comme dans le tableau des échéances${NBSP}: les deux ne se comparent pas.`;
