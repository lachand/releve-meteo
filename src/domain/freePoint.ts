import { isWithinMetropolitanFrance } from './terrain';
import type { Place } from './types';

/*
 * Lieu libre : un point de la carte, ouvert par un appui long, un clic droit ou le bouton « au centre
 * de la carte », sans nom de commune. Pur : aucune lecture de la carte ici, les coordonnees sont des
 * parametres.
 */

export const FREE_POINT = {
  /** Un centieme de degre, environ 1,1 km : la maille des modeles ne distingue rien de plus fin. */
  decimals: 2,
} as const;

const SCALE = 10 ** FREE_POINT.decimals;

/**
 * Ramene une longitude dans [-180, 180[ : Leaflet en rend de plus grandes (365, -355...) quand le
 * monde est repete a l'ecran, et la France y a plusieurs copies.
 */
export function wrapLongitude(longitude: number): number {
  // Une longitude deja dans l'intervalle est rendue telle quelle : le calcul ci-dessous y ajouterait
  // une erreur d'arrondi (4,84 deviendrait 4,840000000000032).
  if (longitude >= -180 && longitude < 180) {
    return longitude;
  }
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function round(value: number): number {
  // `|| 0` : −0,004 arrondi donne −0, que `toFixed` et l'egalite stricte traiteraient autrement que 0.
  return Math.round(value * SCALE) / SCALE || 0;
}

function degrees(value: number, positive: string, negative: string): string {
  return `${Math.abs(value).toFixed(FREE_POINT.decimals).replace('.', ',')}° ${value >= 0 ? positive : negative}`;
}

/**
 * Le lieu d'un point de la carte, ou null : coordonnees non numeriques, ou point hors de la France
 * metropolitaine (aucune prevision a lui offrir, comme pour un lien partage). Le point est arrondi
 * d'abord, puis juge : c'est celui que l'on ouvre.
 *
 * L'identifiant suit celui des lieux partages (quatre decimales) : un lien vers les memes
 * coordonnees rouvre le meme lieu. L'altitude vaut 0, valeur que le mapper Open-Meteo remplace par
 * celle de la reponse du modele : elle n'est jamais inventee ici.
 */
export function freePlace(latitude: number, longitude: number): Place | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  const lat = round(latitude);
  const lon = round(wrapLongitude(longitude));
  if (!isWithinMetropolitanFrance(lat, lon)) {
    return null;
  }
  return {
    id: `${lat.toFixed(4)}:${lon.toFixed(4)}`,
    name: `Point ${degrees(lat, 'N', 'S')}, ${degrees(lon, 'E', 'O')}`,
    latitude: lat,
    longitude: lon,
    elevation: 0,
    admin: null,
    alias: null,
  };
}
