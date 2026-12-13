import { LIGHTNING, lightningArea, lightningFrameTimes } from '../../domain/lightning';
import type { LightningArea } from '../../domain/lightning';
import { buildImageUrl, capabilitiesUrl, parseLatestFrameTime } from './eumetview';
import { requestText } from './http';
import type { HttpResult } from './http';

/*
 * Foudre observee : imageur d'eclairs LI du satellite MTG, produit
 * « Accumulated Flash Area » diffuse par le service WMS EUMETView
 * d'EUMETSAT. Sans cle, avec en-tetes CORS ouverts (constate le 2026-10-01).
 * Une image tous les 5 minutes ; l'instant de la derniere est lu dans les
 * capacites du service, jamais deduit de l'horloge locale.
 */

const LAYER = 'li_afa';

export interface LightningFrame {
  /** Instant de l'image, epoch ms UTC. */
  readonly time: number;
  readonly imageUrl: string;
}

export interface LightningFrames {
  readonly area: LightningArea;
  readonly frames: readonly LightningFrame[];
}

/** Adresse de l'image d'un instant : la zone en Web Mercator, fond transparent. */
export function buildLightningImageUrl(input: {
  readonly time: number;
  readonly area: LightningArea;
}): string {
  return buildImageUrl({ layer: LAYER, format: 'image/png', ...input });
}

/** Les images des deux dernieres heures autour du lieu, de la plus ancienne a la plus recente. */
export async function fetchLightningFrames(
  center: { readonly latitude: number; readonly longitude: number },
  signal?: AbortSignal,
  options: {
    readonly halfExtentKm?: number;
    readonly width?: number;
    /** Nombre d'images, les plus recentes. */
    readonly count?: number;
  } = {},
): Promise<HttpResult<LightningFrames>> {
  const result = await requestText(capabilitiesUrl(LAYER), { signal, retries: 1 });
  if (!result.ok) {
    return result;
  }
  const latest = parseLatestFrameTime(result.value);
  if (latest === null) {
    return {
      ok: false,
      failure: { kind: 'malformed', detail: 'foudre : instant de la derniere image absent' },
    };
  }
  const area = lightningArea(center, options.halfExtentKm ?? LIGHTNING.halfExtentKm, options.width);
  return {
    ok: true,
    value: {
      area,
      frames: lightningFrameTimes(latest, options.count).map((time) => ({
        time,
        imageUrl: buildLightningImageUrl({ time, area }),
      })),
    },
  };
}
