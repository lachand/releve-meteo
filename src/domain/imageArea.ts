/*
 * Geometrie commune aux images demandees a un service WMS (foudre, satellite) : instants des images
 * d'une boucle, projection Web Mercator et zone carree autour d'un point. Aucun calcul de meteo
 * ici. Le temps courant est un parametre.
 */

const KM_PER_DEGREE_LATITUDE = 111.32;
const EARTH_RADIUS_M = 6378137;

/**
 * Instants des images, du plus ancien au plus recent, en millisecondes UTC. Le dernier est
 * `latestMs` : l'image la plus recente publiee, jamais un instant calcule d'apres l'horloge locale.
 */
export function frameTimes(
  latestMs: number,
  count: number,
  stepMinutes: number,
): readonly number[] {
  return Array.from(
    { length: count },
    (_, index) => latestMs - (count - 1 - index) * stepMinutes * 60_000,
  );
}

/** Position en projection Web Mercator (EPSG:3857), metres. */
export function mercatorPoint(latitude: number, longitude: number): { x: number; y: number } {
  return {
    x: (EARTH_RADIUS_M * longitude * Math.PI) / 180,
    y: EARTH_RADIUS_M * Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)),
  };
}

/** Position geographique d'un point Web Mercator (EPSG:3857), metres. */
export function inverseMercator(x: number, y: number): { latitude: number; longitude: number } {
  return {
    latitude: ((2 * Math.atan(Math.exp(y / EARTH_RADIUS_M)) - Math.PI / 2) * 180) / Math.PI,
    longitude: (x / EARTH_RADIUS_M) * (180 / Math.PI),
  };
}

export interface ImageArea {
  /** Coins geographiques, degres : la zone vue par la carte. */
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
  /** La meme zone en Web Mercator, metres, pour la requete d'image. */
  readonly mercator: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  };
  /** Taille de l'image demandee, pixels : la zone n'est pas carree en Mercator. */
  readonly width: number;
  readonly height: number;
}

/** Zone carree autour du point et taille d'image proportionnelle, `width` pixels de large. */
export function squareImageArea(
  center: { readonly latitude: number; readonly longitude: number },
  halfExtentKm: number,
  width: number,
): ImageArea {
  const halfLat = halfExtentKm / KM_PER_DEGREE_LATITUDE;
  const halfLon =
    halfExtentKm / (KM_PER_DEGREE_LATITUDE * Math.cos((center.latitude * Math.PI) / 180));
  const south = center.latitude - halfLat;
  const north = center.latitude + halfLat;
  const west = center.longitude - halfLon;
  const east = center.longitude + halfLon;
  const lowerLeft = mercatorPoint(south, west);
  const upperRight = mercatorPoint(north, east);
  const mercator = {
    minX: lowerLeft.x,
    minY: lowerLeft.y,
    maxX: upperRight.x,
    maxY: upperRight.y,
  };
  const ratio = (mercator.maxY - mercator.minY) / (mercator.maxX - mercator.minX);
  return { south, west, north, east, mercator, width, height: Math.round(width * ratio) };
}
