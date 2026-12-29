import { httpStatusOf } from '../data/clients/http';
import type { HttpFailure, HttpResult } from '../data/clients/http';
import { AVALANCHE_INDEX_NAMES } from '../domain/avalanche';
import type {
  AvalancheBand,
  AvalancheIndex,
  AvalancheScope,
  SlopeOrientation,
} from '../domain/avalanche';
import type { MassifZone } from '../domain/massif';
import { localIsoFromUtc } from '../domain/time';
import { formatDayMonth, formatHour } from './format';
import { bulletinDatePhrase, bulletinTimePhrase, dayWord } from './vigilancePresentation';

/*
 * Les mots du bulletin d'avalanche. Relevé CITE le bulletin de Météo-France tel qu'il est publié : ces
 * fonctions ne font que ranger ses valeurs en phrases francaises, jamais les interpreter. Aucune ne dit
 * si un risque est « acceptable », ne lui donne une couleur ni ne resume le bulletin.
 */

/** Le nom de l'API a souscrire sur le portail de Météo-France (sa description technique l'ecrit ainsi). */
export const AVALANCHE_API_NAME = 'DonneesPubliquesBRA';
export const METEOFRANCE_PORTAL_URL = 'https://portail-api.meteofrance.fr';

const NBSP = '\u00a0';

const ZONE_SLUGS: Readonly<Record<MassifZone, string>> = {
  'Alpes du Nord': 'alpes-du-nord',
  'Alpes du Sud': 'alpes-du-sud',
  Corse: 'corse',
  Pyrénées: 'pyrenees',
};

/** La page officielle des risques d'avalanche de la zone du massif, sur meteofrance.com. */
export function officialBulletinUrl(zone: MassifZone): string {
  return `https://meteofrance.com/meteo-montagne/${ZONE_SLUGS[zone]}/risques-avalanche`;
}

/** « 3 (marqué) » : le chiffre de l'echelle europeenne et son nom officiel. */
export function indexLabel(index: AvalancheIndex): string {
  return `${index} (${AVALANCHE_INDEX_NAMES[index]})`;
}

const SIDE_LABELS = { E: 'est', S: 'sud', O: 'ouest', N: 'nord' } as const;

/** Ou une tranche s'applique, comme le bulletin le dit ; une indication illisible est citee telle quelle. */
export function scopeLabel(scope: AvalancheScope): string {
  switch (scope.kind) {
    case 'massif':
      return 'Tout le massif';
    case 'below':
      return `Sous ${scope.altitudeM}${NBSP}m`;
    case 'above':
      return `Au-dessus de ${scope.altitudeM}${NBSP}m`;
    case 'direction':
      return `Partie ${SIDE_LABELS[scope.side]} du massif`;
    case 'unknown':
      return `Zone « ${scope.raw} » (telle que publiée)`;
  }
}

export interface BandRow {
  readonly key: string;
  readonly scope: string;
  readonly risk: string;
  /** « évoluant en 1 (faible) », ou null quand le bulletin n'annonce pas d'evolution. */
  readonly evolution: string | null;
}

export function bandRows(bands: readonly AvalancheBand[]): BandRow[] {
  return bands.map((band, position) => ({
    key: String(position),
    scope: scopeLabel(band.scope),
    risk: indexLabel(band.index),
    evolution: band.evolution === null ? null : `évoluant en ${indexLabel(band.evolution)}`,
  }));
}

/** Les orientations en abreviations francaises (le bulletin les note a l'anglaise : SW, W, NW). */
const ORIENTATION_LABELS: Readonly<Record<SlopeOrientation, string>> = {
  N: 'N',
  NE: 'NE',
  E: 'E',
  SE: 'SE',
  S: 'S',
  SW: 'SO',
  W: 'O',
  NW: 'NO',
};

const ALL_ORIENTATIONS = 8;

export function slopesSentence(orientations: readonly SlopeOrientation[]): string {
  if (orientations.length === 0) {
    return 'Le bulletin ne désigne aucune orientation de pente.';
  }
  if (orientations.length === ALL_ORIENTATIONS) {
    return 'Pentes signalées : toutes les orientations.';
  }
  return `Pentes signalées : ${orientations.map((orientation) => ORIENTATION_LABELS[orientation]).join(', ')}.`;
}

/**
 * L'altitude du lieu, a cote des tranches du bulletin, sans verdict : le bulletin vaut pour tout le
 * massif, Relevé ne dit pas laquelle de ses tranches s'applique au lieu.
 */
export function placeAltitudeSentence(elevation: number): string {
  if (!Number.isFinite(elevation) || elevation <= 0) {
    return 'Altitude du lieu : non lue.';
  }
  return `Altitude du lieu : ${Math.round(elevation)}${NBSP}m (lue dans la prévision).`;
}

/**
 * Ce qui est dit a cote des tranches d'altitude : le bulletin vaut pour tout le massif, et Relevé ne
 * choisit pas a la place du lecteur la tranche qui s'applique a son lieu.
 */
export const AVALANCHE_ALTITUDE_NOTE =
  'Les tranches d’altitude valent pour l’ensemble du massif, pas pour un point précis : Relevé ne dit pas laquelle s’applique à votre lieu, l’altitude est donnée pour que vous en jugiez.';

/** Qui parle : les previsionnistes de Meteo-France, jamais Relevé. */
export const AVALANCHE_SOURCE_NOTE =
  'Bulletin d’estimation du risque d’avalanche de Météo-France, rédigé par ses prévisionnistes pour tout le massif. Ce n’est pas un calcul de Relevé, qui n’en tire ni résumé, ni conseil, ni couleur, et ne dit pas si une sortie est raisonnable. Les textes sont cités tels que publiés.';

/** La page de Meteo-France qui reunit les bulletins de montagne, quand on ne sait pas dans quel massif on est. */
export const MOUNTAIN_BULLETINS_URL = 'https://meteofrance.com/meteo-montagne';

/** « Bulletin de hier 16h » : l'heure d'emission, en heure de Paris, comme la vigilance. */
export function issuedSentence(issuedUtcMs: number, now: Date): string {
  return `Bulletin de ${bulletinTimePhrase(issuedUtcMs, now)}`;
}

/** « valable jusqu’à demain 18h ». */
export function validUntilSentence(validUntilUtcMs: number, now: Date): string {
  const iso = localIsoFromUtc(validUntilUtcMs);
  const today = localIsoFromUtc(now.getTime()).slice(0, 10);
  return `valable jusqu’à ${dayWord(iso.slice(0, 10), today)} ${formatHour(iso)}`;
}

/** Un bulletin dont l'echeance est passee : dit avec sa date entiere, jamais presente comme celui du jour. */
export function expiredSentence(validUntilUtcMs: number): string {
  return `Le dernier bulletin lu pour ce massif a pris fin le ${bulletinDatePhrase(validUntilUtcMs)} (heure de Paris) : il n’est plus en vigueur, Relevé ne l’affiche pas. Consultez le bulletin officiel.`;
}

/** « Tendance pour le 29 décembre » depuis la date murale du bulletin ('2026-12-29T00:00:00'). */
export function nextDayHeading(dateWall: string | null): string {
  const date = dateWall === null ? null : /^(\d{4}-\d{2}-\d{2})T/.exec(dateWall)?.[1];
  return date === undefined || date === null
    ? 'Tendance pour le lendemain'
    : `Tendance pour le ${formatDayMonth(date)}`;
}

/** Le refus d'une cle (401), dit pareil pour toutes les API de Météo-France lues avec elle (bulletin, observations). */
export const KEY_REFUSED_SENTENCE =
  'Météo-France refuse la clé (réponse 401). Elle est peut-être expirée ou mal recopiée : une clé générée avec la durée proposée par défaut ne vaut qu’une heure. Corrigez-la dans les réglages.';

/**
 * Pourquoi le bulletin n'a pas pu etre lu, en une phrase. Elle ne cite jamais la cle : elle ne la
 * connait pas (le client ne rend que le code HTTP de l'echec).
 */
export function failureSentence(failure: HttpFailure): string {
  const status = httpStatusOf(failure);
  if (status === 401) {
    return KEY_REFUSED_SENTENCE;
  }
  if (status === 403) {
    return `Météo-France refuse l’accès (réponse 403) : l’application liée à la clé n’est peut-être pas souscrite à l’API ${AVALANCHE_API_NAME}, ou sa souscription est terminée.`;
  }
  if (status === 404) {
    return 'Météo-France ne publie pas de bulletin pour ce massif en ce moment (réponse 404). Les bulletins paraissent de début novembre à fin mai, chaque jour vers 16 h.';
  }
  if (failure.kind === 'rate_limited') {
    return 'Météo-France limite le nombre de demandes de cette clé : réessayez dans quelques minutes.';
  }
  if (failure.kind === 'server_error') {
    return `Le service de Météo-France ne répond pas correctement pour l’instant (erreur ${failure.status}).`;
  }
  if (failure.kind === 'network' || failure.kind === 'timeout' || failure.kind === 'aborted') {
    return 'Le réseau ne répond pas : le bulletin n’a pas pu être lu.';
  }
  if (status !== null) {
    return `Météo-France a répondu par une erreur (HTTP ${status}) : le bulletin n’a pas pu être lu.`;
  }
  return 'Météo-France a répondu autrement que prévu : le bulletin n’a pas pu être lu. Consultez le bulletin officiel.';
}

/** Le resultat de « Tester la clé » : un bulletin lu, ou pourquoi il ne l'a pas ete. */
export function keyTestSentence(result: HttpResult<unknown>): string {
  if (result.ok) {
    return 'Clé acceptée par Météo-France : le bulletin du Mont-Blanc a été lu.';
  }
  if (httpStatusOf(result.failure) === 404) {
    return 'Le service de Météo-France répond et ne refuse pas la clé, mais il ne publie pas de bulletin en ce moment : la saison va de début novembre à fin mai. Réessayez à ce moment-là pour la confirmer.';
  }
  return failureSentence(result.failure);
}
