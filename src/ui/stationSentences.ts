import { STATION_REPORT_HOURS } from '../data/repository';
import { STATION_MATCH } from '../domain/stations';

/*
 * Les phrases du controle au dernier releve qui disent pourquoi il manque, ou pourquoi il faut le
 * lire avec prudence. Une seule source : la ligne de « Maintenant », le detail de Fiabilite et le
 * coup d'oeil de Fiabilite disent exactement la meme chose.
 */

export const STATION_LOADING = 'Lecture du dernier relevé de la station…';

export const STATION_ERROR = 'Relevé de station indisponible pour l’instant.';

/** Aucune station ne represente le lieu : pas de controle au reel, et on dit pourquoi. */
export function noStationSentence(): string {
  return `Aucune station de mesure représentative (moins de ${STATION_MATCH.maxDistanceKm} km et ${STATION_MATCH.maxElevationDeltaM} m de dénivelé) : pas de contrôle au réel pour ce lieu.`;
}

/** La station est connue mais n'a rien publie : un champ vide n'a pas ete mesure, il n'est pas rempli. */
export function noReadingSentence(stationName: string): string {
  return `La station ${stationName} n’a publié aucun relevé de température ces ${STATION_REPORT_HOURS} dernières heures.`;
}

/** Le dernier releve est ancien : l'ecart ne dit rien de la derniere heure. */
export const STATION_STALE_CAVEAT =
  'Relevé ancien : la station publie avec retard, l’écart ne dit rien de la dernière heure.';
