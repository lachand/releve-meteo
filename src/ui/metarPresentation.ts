import type { SkyCover } from '../domain/aerodromes';
import { formatCompact, formatInteger } from './format';

/*
 * Les mots du bulletin d'aerodrome (METAR). Le bulletin dit « -RA BR OVC012 » ; la page dit ce que
 * cela signifie, en francais et sans jargon. Ce qu'elle ne sait pas decoder, elle le dit au lieu de
 * le taire : le bulletin complet reste lisible a cote.
 */

interface Term {
  readonly text: string;
  /** Un accord au pluriel de l'intensite : « averses faibles ». */
  readonly plural?: boolean;
}

/** Les codes de deux lettres du temps present. */
const PHENOMENA: Readonly<Record<string, string>> = {
  RA: 'pluie',
  DZ: 'bruine',
  SN: 'neige',
  SG: 'neige en grains',
  IC: 'cristaux de glace',
  PL: 'granules de glace',
  GR: 'grêle',
  GS: 'grésil',
  UP: 'précipitations de nature inconnue',
  BR: 'brume',
  FG: 'brouillard',
  FU: 'fumée',
  VA: 'cendres volcaniques',
  DU: 'poussière',
  SA: 'sable',
  HZ: 'brume sèche',
  PO: 'tourbillons de poussière',
  SQ: 'grains',
  FC: 'tornade ou trombe',
  SS: 'tempête de sable',
  DS: 'tempête de poussière',
};

const PLURAL_PHENOMENA: ReadonlySet<string> = new Set(['IC', 'PL', 'UP', 'VA', 'PO', 'SQ']);

/** Les groupes a descripteur (averses, orage, verglas, bancs) : leur sens n'est pas la somme des mots. */
const GROUPS: Readonly<Record<string, Term>> = {
  TS: { text: 'orage' },
  TSRA: { text: 'orage avec pluie' },
  TSSN: { text: 'orage avec neige' },
  TSGR: { text: 'orage avec grêle' },
  TSGS: { text: 'orage avec grésil' },
  SH: { text: 'averses', plural: true },
  SHRA: { text: 'averses de pluie', plural: true },
  SHSN: { text: 'averses de neige', plural: true },
  SHGR: { text: 'averses de grêle', plural: true },
  SHGS: { text: 'averses de grésil', plural: true },
  FZRA: { text: 'pluie verglaçante' },
  FZDZ: { text: 'bruine verglaçante' },
  FZFG: { text: 'brouillard givrant' },
  MIFG: { text: 'brouillard mince' },
  BCFG: { text: 'bancs de brouillard', plural: true },
  PRFG: { text: 'brouillard partiel' },
  DRSN: { text: 'neige chassée près du sol' },
  BLSN: { text: 'neige soulevée par le vent' },
};

const GROUP_PATTERN = /^(VC|[-+])?([A-Z]+)$/;

function termOf(core: string): Term | null {
  const group = GROUPS[core];
  if (group !== undefined) {
    return group;
  }
  if (core.length % 2 !== 0) {
    return null;
  }
  const codes = core.match(/../g) ?? [];
  const names: string[] = [];
  for (const code of codes) {
    const name = PHENOMENA[code];
    if (name === undefined) {
      return null;
    }
    names.push(name);
  }
  const [only] = codes;
  return {
    text: names.join(' et '),
    plural: codes.length === 1 && PLURAL_PHENOMENA.has(only ?? ''),
  };
}

function describeGroup(token: string): string {
  const match = GROUP_PATTERN.exec(token);
  const term = match === null ? null : termOf(match[2] ?? '');
  if (match === null || term === null) {
    return `phénomène non décodé (${token})`;
  }
  const prefix = match[1];
  if (prefix === 'VC') {
    return `${term.text} à proximité`;
  }
  if (prefix === undefined) {
    return term.text;
  }
  const adjective = prefix === '-' ? 'faible' : 'intense';
  return `${term.text} ${adjective}${term.plural === true ? 's' : ''}`;
}

/**
 * Le temps present d'un bulletin (« -RA BR »), phrase par phrase. Aucun groupe : aucune phrase, ce qui
 * veut dire qu'aucun phenomene n'est rapporte, pas qu'il fait beau.
 */
export function describeWeather(groups: string | null): readonly string[] {
  if (groups === null) {
    return [];
  }
  return groups
    .trim()
    .split(/\s+/)
    .filter((token) => token !== '')
    .map(describeGroup);
}

/** La visibilite du bulletin, en metres (10 000 : dix kilometres ou plus, le plafond du bulletin). */
export function visibilityPhrase(metres: number): string {
  if (metres >= 10000) {
    return '10 km ou plus';
  }
  if (metres <= 0) {
    return 'moins de 50 m';
  }
  return metres < 1000 ? `${formatInteger(metres)} m` : `${formatCompact(metres / 1000)} km`;
}

const SKY_PHRASES: Readonly<Record<SkyCover, string>> = {
  FEW: 'quelques nuages',
  SCT: 'nuages épars',
  BKN: 'ciel très nuageux',
  OVC: 'ciel couvert',
  OVX: 'ciel obscurci',
  CLR: 'ciel dégagé',
  SKC: 'ciel dégagé',
  NSC: 'pas de nuage significatif',
  NCD: 'aucun nuage détecté',
  CAVOK: 'ciel et visibilité dégagés (CAVOK)',
};

export function skyPhrase(cover: SkyCover): string {
  return SKY_PHRASES[cover];
}
