import type { ImageArea } from '../../domain/imageArea';
import { SATELLITE, satellitePlan, satelliteProduct } from '../../domain/satellite';
import type { SatelliteProductId } from '../../domain/satellite';
import { buildImageUrl, capabilitiesUrl, parseLatestFrameTime } from './eumetview';
import { requestText } from './http';
import type { HttpResult } from './http';

/*
 * Satellite observe : images infrarouges et « type de nuage » du satellite Meteosat (MTG, imageur
 * FCI), diffusees par le service WMS EUMETView d'EUMETSAT (voir eumetview.ts). Une image toutes les
 * 10 minutes ; l'instant de la derniere est lu dans les capacites de la couche, jamais deduit de
 * l'horloge locale. Le choix des images a demander (soleil assez haut pour un produit en lumiere du
 * jour) est dans domain/satellite.ts.
 */

export interface SatelliteFrame {
  /** Instant de l'image, epoch ms UTC. */
  readonly time: number;
  readonly imageUrl: string;
}

export interface SatelliteFrames {
  readonly product: SatelliteProductId;
  readonly area: ImageArea;
  /** Instant (epoch ms) de la derniere image publiee, meme si elle n'est pas demandee. */
  readonly latest: number;
  /** Les images a poser, de la plus ancienne a la plus recente ; vide si le soleil est trop bas. */
  readonly frames: readonly SatelliteFrame[];
  /** Images de la boucle ecartees faute de soleil. */
  readonly withheld: number;
  /** Hauteur du soleil au lieu a l'instant de la derniere image, degres ; null pour l'infrarouge. */
  readonly sunElevation: number | null;
}

/** Les images des deux dernieres heures d'un produit autour du lieu. */
export async function fetchSatelliteFrames(
  productId: SatelliteProductId,
  center: { readonly latitude: number; readonly longitude: number },
  signal?: AbortSignal,
): Promise<HttpResult<SatelliteFrames>> {
  const product = satelliteProduct(productId);
  const result = await requestText(capabilitiesUrl(product.layer), { signal, retries: 1 });
  if (!result.ok) {
    return result;
  }
  const latest = parseLatestFrameTime(result.value);
  if (latest === null) {
    return {
      ok: false,
      failure: {
        kind: 'malformed',
        detail: `satellite : instant de la derniere image absent (${product.layer})`,
      },
    };
  }
  const plan = satellitePlan({ product, center, latest });
  return {
    ok: true,
    value: {
      product: product.id,
      area: plan.area,
      latest,
      frames: plan.times.map((time) => ({
        time,
        imageUrl: buildImageUrl({
          layer: product.layer,
          format: SATELLITE.format,
          time,
          area: plan.area,
        }),
      })),
      withheld: plan.withheld,
      sunElevation: plan.sunElevation,
    },
  };
}
