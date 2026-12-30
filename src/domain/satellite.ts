import { frameTimes, squareImageArea } from './imageArea';
import type { ImageArea } from './imageArea';
import { sunElevation, sunIsHighEnough } from './sun';

/*
 * Satellite observe : images de Meteosat (MTG, imageur FCI) diffusees par le service WMS EUMETView
 * d'EUMETSAT, une image toutes les 10 minutes. Cette couche ne calcule que le decoupage : produits
 * proposes, instants des images, zone demandee, et quelles images ont de quoi montrer quelque
 * chose (un produit en lumiere du jour est noir la nuit). Le temps courant est un parametre.
 */

export type SatelliteProductId = 'infrared' | 'cloudType';

export interface SatelliteProduct {
  readonly id: SatelliteProductId;
  /** Nom de la couche dans l'espace de travail `mtg_fd` d'EUMETView. */
  readonly layer: string;
  /** Vrai si le produit est fait de lumiere du soleil : noir la nuit, peu fiable soleil bas. */
  readonly needsSunlight: boolean;
}

const INFRARED: SatelliteProduct = { id: 'infrared', layer: 'ir105_hrfi', needsSunlight: false };
const CLOUD_TYPE: SatelliteProduct = {
  id: 'cloudType',
  layer: 'rgb_cloudtype',
  needsSunlight: true,
};

/** Les produits proposes, dans l'ordre d'affichage : l'infrarouge d'abord, qui vaut de jour comme de nuit. */
export const SATELLITE_PRODUCTS: readonly SatelliteProduct[] = [INFRARED, CLOUD_TYPE];

const PRODUCTS_BY_ID: Record<SatelliteProductId, SatelliteProduct> = {
  infrared: INFRARED,
  cloudType: CLOUD_TYPE,
};

export function satelliteProduct(id: SatelliteProductId): SatelliteProduct {
  return PRODUCTS_BY_ID[id];
}

export const SATELLITE = {
  /** Images de la boucle : deux heures a 10 minutes. */
  frames: 13,
  stepMinutes: 10,
  /** Demi-cote de la zone, km : 800 km de cote, de la Bretagne a la Mediterranee depuis Lyon. */
  halfExtentKm: 400,
  /** Largeur de l'image demandee, pixels : un peu plus d'un kilometre par pixel. */
  width: 640,
  /** Le centre de la zone est arrondi a cette grille, degres : voir `satelliteArea`. */
  gridDegrees: 0.5,
  /**
   * Les images n'ont pas de transparence : en jpeg elles pesent de 24 a 54 ko au lieu de 105 a
   * 672 ko en png (mesure le 13 decembre 2026 autour de Lyon).
   */
  format: 'image/jpeg',
} as const;

function snapToGrid(value: number): number {
  return Math.round(value / SATELLITE.gridDegrees) * SATELLITE.gridDegrees;
}

/**
 * Zone carree autour du lieu. Son centre est arrondi au demi-degre : deux lieux voisins demandent
 * les memes images (le navigateur les garde sept jours), et le service ne recoit pas la position
 * exacte. Le lieu reste a moins d'un quart de degre du centre, tres loin des bords de la zone.
 */
export function satelliteArea(center: {
  readonly latitude: number;
  readonly longitude: number;
}): ImageArea {
  return squareImageArea(
    { latitude: snapToGrid(center.latitude), longitude: snapToGrid(center.longitude) },
    SATELLITE.halfExtentKm,
    SATELLITE.width,
  );
}

export interface SatellitePlan {
  readonly area: ImageArea;
  /** Instant (epoch ms) de la derniere image publiee par le service. */
  readonly latest: number;
  /** Instants des images a demander, du plus ancien au plus recent. */
  readonly times: readonly number[];
  /** Images de la boucle qu'on ne demande pas : soleil trop bas pour un produit en lumiere du jour. */
  readonly withheld: number;
  /** Hauteur du soleil au lieu a l'instant de la derniere image publiee, degres ; null si le produit n'en depend pas. */
  readonly sunElevation: number | null;
}

/**
 * Images d'un produit autour d'un lieu. La hauteur du soleil est celle du lieu (pas du centre
 * arrondi de la zone) a l'instant de chaque image : un produit en lumiere du jour perd les images
 * de la nuit et du crepuscule, au lieu de montrer un carre noir.
 */
export function satellitePlan(input: {
  readonly product: SatelliteProduct;
  readonly center: { readonly latitude: number; readonly longitude: number };
  /** Instant (epoch ms) de la derniere image publiee, lu dans les capacites du service. */
  readonly latest: number;
}): SatellitePlan {
  const { product, center, latest } = input;
  const area = satelliteArea(center);
  const all = frameTimes(latest, SATELLITE.frames, SATELLITE.stepMinutes);
  if (!product.needsSunlight) {
    return { area, latest, times: all, withheld: 0, sunElevation: null };
  }
  const lit = all.filter((time) =>
    sunIsHighEnough(sunElevation(center.latitude, center.longitude, time)),
  );
  return {
    area,
    latest,
    times: lit,
    withheld: all.length - lit.length,
    sunElevation: sunElevation(center.latitude, center.longitude, latest),
  };
}
