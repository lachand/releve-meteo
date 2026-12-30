import { httpStatusOf } from '../data/clients/http';
import type { HttpFailure, HttpResult } from '../data/clients/http';
import { STATION_LIST_DETAIL } from '../data/clients/stationObs';
import { hasSnow } from '../domain/soil';
import { STATION_OBS, altitudeGapMetres, isOld, readingAgeMinutes } from '../domain/stationObs';
import type {
  GroundStateCode,
  ObsCandidate,
  SoilTemperatures,
  StationObsData,
  StationReading,
} from '../domain/stationObs';
import { localIsoFromUtc } from '../domain/time';
import { KEY_REFUSED_SENTENCE } from './avalanchePresentation';
import { formatCompact, formatDuration, formatHour, formatInteger } from './format';
import { depthLabel, temperatureCell } from './soilPresentation';
import { STATION_OBS_API_NAME } from './stationObsView';

/*
 * Les phrases du bloc « Mesuré à une station de Météo-France » (K3b), dans le feuillet « Sol, neige et eau ».
 * Ce sont des MESURES de la station citée, jamais melangees aux previsions d'ICON du reste du feuillet : chaque
 * valeur porte la provenance `observed`. Une valeur absente est dite « non mesuree », jamais montree comme un
 * zero ; un zero publie est cite comme tel. Aucune phrase ne dit qu'un sol est « trop sec » ou « a arroser » :
 * rien ici n'est un conseil.
 */

const NBSP = '\u00a0';

export { STATION_OBS_API_NAME };
export const STATION_OBS_TITLE = 'Mesuré à une station de Météo-France';
export const STATION_OBS_LOADING = 'Lecture de la station de mesure…';
export const STATION_OBS_STALE_NOTE =
  'Copie enregistrée : le service ne répond pas, cette mesure n’est peut-être plus à jour.';
export const STATION_OBS_NO_KEY =
  'Météo-France mesure aussi le sol et la neige dans ses stations. Relevé peut citer la mesure de la station la plus proche avec votre clé personnelle et gratuite de l’API « Données d’observation », à saisir dans les réglages ; sans clé propre à cette API, la clé du bulletin d’avalanche est essayée. Aucune demande n’est faite sans clé.';
export const STATION_OBS_KEY_BUTTON = 'Régler la clé';
export const STATION_OBS_SOURCE_NOTE =
  'Mesures du réseau sol de Météo-France (API « Données d’observation », licence ouverte Etalab 2.0), publiées par la station citée : elles valent pour son emplacement, pas pour le lieu lui-même, dont l’altitude, l’exposition et le couvert peuvent changer le sol et la neige sur de courtes distances. Ce sont des mesures : elles ne sont pas mêlées à la prévision d’ICON ci-dessus.';
export const STATION_OBS_KELVIN_NOTE =
  'Météo-France publie ces températures en kelvins ; Relevé les convertit en degrés Celsius, sans autre calcul.';
export const STATION_OBS_TEMPERATURE_LABEL = 'Température du sol mesurée, par profondeur';
export const STATION_OBS_TEMPERATURE_MISSING =
  'Température du sol : non mesurée par cette station.';

/** « 5,2 km » : l'espace entre le nombre et l'unite ne se coupe pas en fin de ligne. */
function kilometres(distanceKm: number): string {
  return `${formatCompact(distanceKm)}${NBSP}km`;
}

/** « 2 h 30 », « 27 min » : une duree ne se coupe pas en fin de ligne (DESIGN.md, espaces insecables). */
function duration(minutes: number): string {
  return formatDuration(minutes).replace(/ /g, NBSP);
}

function altitudeText(station: ObsCandidate, elevation: number): string {
  if (station.altitude === null) {
    return ', altitude non indiquée';
  }
  const own = `${Math.round(station.altitude)}${NBSP}m`;
  // Un lieu ouvert sans altitude vaut 0 m : un ecart calcule depuis ce zero serait faux.
  const placeKnown = Number.isFinite(elevation) && elevation > 0;
  const gap = placeKnown ? altitudeGapMetres(station, elevation) : null;
  if (gap === null) {
    return `, à ${own} d’altitude`;
  }
  if (gap === 0) {
    return `, à ${own} d’altitude, comme le lieu`;
  }
  return `, à ${own} d’altitude (${Math.abs(gap)}${NBSP}m ${gap > 0 ? 'plus haut' : 'plus bas'} que le lieu)`;
}

/** La station lue : son nom tel que publie, son numero (pour la retrouver), sa distance et son altitude. */
export function stationLine(station: ObsCandidate, elevation: number): string {
  const label =
    station.name === '' ? `Station ${station.id}` : `${station.name} (station ${station.id})`;
  return `${label}, à ${kilometres(station.distanceKm)} du lieu${altitudeText(station, elevation)}.`;
}

function ageText(ageMinutes: number): string {
  return ageMinutes < 1 ? 'à l’instant' : `il y a ${duration(ageMinutes)}`;
}

/** « Mesure de 14h, il y a 30 min. » : l'heure locale de la mesure et son age. */
export function measuredSentence(reading: StationReading, now: Date): string {
  const hour = formatHour(localIsoFromUtc(reading.validityMs));
  return `Mesure de ${hour}, ${ageText(readingAgeMinutes(reading, now))}.`;
}

/** La derniere mesure a plus d'une heure et demie : la station publie une mesure par heure. */
export function oldSentence(reading: StationReading, now: Date): string | null {
  return isOld(reading, now)
    ? `Mesure ancienne : la station publie une mesure par heure et n’a rien publié depuis plus de ${duration(STATION_OBS.oldAfterMinutes)}.`
    : null;
}

/** Une mesure gardee qui a depasse trois heures : elle ne dit plus l'etat du sol maintenant, on ne la montre plus. */
export function tooOldSentence(station: ObsCandidate, reading: StationReading, now: Date): string {
  return `La dernière mesure de ${station.name === '' ? `la station ${station.id}` : station.name} date de ${duration(readingAgeMinutes(reading, now))} : trop ancienne pour dire l’état du sol et de la neige maintenant, Relevé ne la montre pas.`;
}

export interface TemperatureRow {
  readonly key: keyof SoilTemperatures;
  readonly label: string;
  readonly text: string;
}

const DEPTHS: readonly { readonly key: keyof SoilTemperatures; readonly cm: number }[] = [
  { key: 'cm10', cm: 10 },
  { key: 'cm20', cm: 20 },
  { key: 'cm50', cm: 50 },
  { key: 'cm100', cm: 100 },
];

/** Une ligne par profondeur ; une profondeur sans mesure montre un tiret, jamais zero. */
export function temperatureRows(soil: SoilTemperatures): TemperatureRow[] {
  return DEPTHS.map(({ key, cm }) => ({
    key,
    label: depthLabel(cm),
    text: temperatureCell(soil[key]),
  }));
}

export function hasTemperatures(soil: SoilTemperatures): boolean {
  return DEPTHS.some(({ key }) => soil[key] !== null);
}

/** Les libelles de la table officielle de l'etat du sol (descriptif technique de Météo-France), cites tels quels. */
const GROUND_STATE_LABELS: Readonly<Record<GroundStateCode, string>> = {
  0: 'surface du sol sèche (sans fissure et sans poussière ni sable meuble en quantité appréciable)',
  1: 'surface du sol humide',
  2: 'surface du sol mouillée (eau stagnante en mares, petites ou grandes, à la surface)',
  3: 'inondé',
  4: 'surface du sol gelée',
  5: 'verglas au sol',
  6: 'poussière ou sable meuble sec ne couvrant pas complètement le sol',
  7: 'couche fine de poussière ou de sable meuble couvrant complètement le sol',
  8: 'couche épaisse ou d’épaisseur moyenne de poussière ou de sable meuble couvrant complètement le sol',
  9: 'très sec avec fissures',
};

export function groundStateSentence(code: GroundStateCode | null): string {
  return code === null
    ? 'État du sol : non indiqué par cette station.'
    : `État du sol : ${GROUND_STATE_LABELS[code]} (code ${code} de Météo-France).`;
}

/** Une hauteur en centimetres : entiere des un centimetre, au dixieme en dessous (« 0,3 cm »), jamais « -0 ». */
function centimetres(metres: number): string {
  const cm = metres * 100;
  const text = cm >= 1 ? String(Math.round(cm)) : formatCompact(Math.round(cm * 10) / 10);
  return `${text}${NBSP}cm`;
}

/**
 * La neige au sol telle que la station la publie. Un zero publie est cite (« la station publie 0 cm »), pas
 * traduit en « pas de neige » tout seul ; une hauteur d'une trace (sous un demi-centimetre) est dite sans neige
 * avec sa valeur ; une absence est dite « non mesuree ».
 */
export function snowSentence(depthMetres: number | null): string {
  if (depthMetres === null) {
    return 'Neige au sol : non mesurée par cette station.';
  }
  return hasSnow(depthMetres)
    ? `Neige au sol : ${centimetres(depthMetres)}.`
    : `Neige au sol : aucune, la station publie ${centimetres(depthMetres)}.`;
}

/** Les stations plus proches que celle lue, qui n'ont pas servi. */
export function passedOverSentence(passedOver: number): string {
  const subject =
    passedOver === 1 ? 'Une station plus proche n’a' : `${passedOver} stations plus proches n’ont`;
  return `${subject} pas de mesure récente du sol ni de la neige : celle-ci est la plus proche qui en donne.`;
}

/** Aucune station ne donne de mesure : aucune dans le rayon, ou aucune des plus proches qui ont ete lues. */
export function noStationSentence(data: StationObsData): string {
  const { nearby, passedOver, radiusKm } = data;
  if (nearby === 0) {
    return `Aucune station du réseau de Météo-France à moins de ${radiusKm}${NBSP}km de ce lieu.`;
  }
  if (passedOver >= nearby) {
    return nearby === 1
      ? `La seule station du réseau de Météo-France à moins de ${radiusKm}${NBSP}km n’a pas de mesure récente du sol ni de la neige.`
      : `Les ${nearby} stations du réseau de Météo-France à moins de ${radiusKm}${NBSP}km n’ont pas de mesure récente du sol ni de la neige.`;
  }
  return `Les ${passedOver} stations les plus proches, sur ${nearby} à moins de ${radiusKm}${NBSP}km, n’ont pas de mesure récente du sol ni de la neige. Relevé ne lit que les ${STATION_OBS.probeCount} plus proches.`;
}

/** Une cle refusee (401) ou une API non souscrite (403) se corrigent dans les reglages : le bloc offre le bouton. */
export function refusesKey(failure: HttpFailure): boolean {
  const status = httpStatusOf(failure);
  return status === 401 || status === 403;
}

/**
 * Le resultat de « Tester la clé » des stations : la liste des stations lue (avec son nombre), ou pourquoi elle
 * ne l'a pas ete. Un refus, un quota et une panne se disent comme pour la mesure ; le reste parle de la liste,
 * jamais d'une mesure ni du bulletin d'avalanche. Aucune phrase ne cite la cle ni une position.
 */
export function stationKeyTestSentence(result: HttpResult<readonly unknown[]>): string {
  if (result.ok) {
    const count = result.value.length;
    return `Clé acceptée par Météo-France : la liste de ses stations d’observation a été lue (${formatInteger(count)} ${count === 1 ? 'station' : 'stations'}).`;
  }
  const { failure } = result;
  const status = httpStatusOf(failure);
  if (
    status === 401 ||
    status === 403 ||
    failure.kind === 'rate_limited' ||
    failure.kind === 'server_error'
  ) {
    return failureSentence(failure);
  }
  if (failure.kind === 'network' || failure.kind === 'timeout' || failure.kind === 'aborted') {
    return 'Le réseau ne répond pas : la clé n’a pas pu être essayée.';
  }
  const where = status === null ? '' : ` (HTTP ${status})`;
  const detail =
    failure.kind === 'malformed' && status === null ? ` Détail : ${failure.detail}.` : '';
  return `Météo-France n’a pas rendu la liste des stations comme Relevé l’attend${where} : la clé n’a pas pu être confirmée.${detail}`;
}

/**
 * Pourquoi la mesure n'a pas pu etre lue, en une phrase. Elle ne cite jamais la cle : elle ne la connait pas
 * (le client ne rend que le code HTTP de l'echec).
 */
export function failureSentence(failure: HttpFailure): string {
  const status = httpStatusOf(failure);
  if (status === 401) {
    return KEY_REFUSED_SENTENCE;
  }
  if (status === 403) {
    return `Météo-France refuse l’accès (réponse 403) : l’application liée à la clé n’est peut-être pas souscrite à l’API « ${STATION_OBS_API_NAME} », ou sa souscription est terminée. Souscrivez-la sur le portail avec l’application liée à cette clé, ou saisissez la clé d’une application qui l’est.`;
  }
  if (status === 404) {
    return 'Météo-France n’a publié aucune mesure pour la station la plus proche (réponse 404).';
  }
  if (failure.kind === 'rate_limited') {
    return 'Météo-France limite le nombre de demandes de cette clé : réessayez dans quelques minutes.';
  }
  if (failure.kind === 'server_error') {
    return `Le service de Météo-France ne répond pas correctement pour l’instant (erreur ${failure.status}).`;
  }
  if (failure.kind === 'network' || failure.kind === 'timeout' || failure.kind === 'aborted') {
    return 'Le réseau ne répond pas : la mesure de la station n’a pas pu être lue.';
  }
  if (status !== null) {
    return `Météo-France a répondu par une erreur (HTTP ${status}) : la mesure n’a pas pu être lue.`;
  }
  // Le detail (les intitules vus, ou ce qui manquait) est dit : sans lui, « signalez-le au projet » ne dirait
  // pas quoi corriger. Il ne porte ni la cle ni la position (voir `clients/stationObs.ts`).
  const detail = failure.kind === 'malformed' ? ` Détail : ${failure.detail}.` : '';
  // La liste des stations et la mesure horaire ont toutes deux ete lues pour de vrai le 29 decembre 2026 : si
  // l'une change, c'est le service. La mesure horaire, elle, n'a ete lue que pour TROIS stations (Lyon-Bron, qui
  // mesure le sol, Lyon Tete d'Or, qui ne le mesure pas, et Aiguilles Rouges-Nivose, qui ne mesure que la neige) :
  // une autre peut la publier autrement, on ne pretend pas le contraire.
  const basis =
    failure.kind === 'malformed' && failure.detail.startsWith(STATION_LIST_DETAIL)
      ? 'La liste des stations a été vérifiée sur une vraie réponse le 29 décembre 2026 : le service a peut-être changé. Signalez-le au projet.'
      : 'La mesure horaire a été vérifiée sur de vraies réponses de trois stations le 29 décembre 2026 : le service a peut-être changé, ou cette station publie autrement. Signalez-le au projet.';
  return `Météo-France a répondu autrement que Relevé ne l’attend : la mesure n’a pas pu être lue. ${basis}${detail}`;
}
