import type { ImageArea } from '../../domain/imageArea';

/*
 * EUMETView, le service WMS d'images de satellite d'EUMETSAT (foudre, infrarouge, type de nuage).
 * Sans cle, avec en-tetes CORS ouverts (constate le 2026-10-01 puis le 2026-12-13), `Fees: none` et
 * `AccessConstraints: none` dans ses capacites. Limite annoncee dans ses en-tetes de reponse : 20
 * requetes par seconde, l'exces etant retarde d'une seconde, et 8 requetes simultanees par client.
 * Les images d'un instant passe sont immuables : le service les fait garder sept jours.
 *
 * L'instant de la derniere image est lu dans les capacites de la couche, jamais deduit de
 * l'horloge locale. Ce module ne sert qu'a ecrire les adresses et a lire cet instant ; chaque
 * produit a son client (lightning.ts, satellite.ts).
 */

const WMS_URL = 'https://view.eumetsat.int/geoserver/ows';
const WORKSPACE = 'mtg_fd';

export type ImageFormat = 'image/png' | 'image/jpeg';

/** Capacites d'une seule couche : un document court, plutot que celles de tout le service. */
export function capabilitiesUrl(layer: string): string {
  return `https://view.eumetsat.int/geoserver/${WORKSPACE}/${layer}/ows?service=WMS&version=1.3.0&request=GetCapabilities`;
}

/** Instant (epoch ms) de la derniere image publiee, ou null si les capacites ne le disent pas. */
export function parseLatestFrameTime(capabilities: string): number | null {
  const match = /<Dimension\b[^>]*\bname="time"[^>]*\bdefault="([^"]+)"/.exec(capabilities);
  const time = match?.[1] === undefined ? Number.NaN : Date.parse(match[1]);
  return Number.isFinite(time) ? time : null;
}

/**
 * Adresse de l'image d'une couche a un instant : la zone en Web Mercator. Le png garde la
 * transparence (couches de points comme les eclairs) ; le jpeg ne l'a pas et pese de trois a douze
 * fois moins (couches pleine image comme l'infrarouge).
 */
export function buildImageUrl(input: {
  readonly layer: string;
  readonly format: ImageFormat;
  readonly time: number;
  readonly area: ImageArea;
}): string {
  const { minX, minY, maxX, maxY } = input.area.mercator;
  const url = new URL(WMS_URL);
  url.searchParams.set('service', 'WMS');
  url.searchParams.set('version', '1.3.0');
  url.searchParams.set('request', 'GetMap');
  url.searchParams.set('layers', `${WORKSPACE}:${input.layer}`);
  url.searchParams.set('styles', '');
  url.searchParams.set('format', input.format);
  url.searchParams.set('transparent', input.format === 'image/png' ? 'true' : 'false');
  url.searchParams.set('crs', 'EPSG:3857');
  url.searchParams.set('bbox', [minX, minY, maxX, maxY].map((value) => value.toFixed(1)).join(','));
  url.searchParams.set('width', String(input.area.width));
  url.searchParams.set('height', String(input.area.height));
  url.searchParams.set('time', new Date(input.time).toISOString().replace('.000Z', 'Z'));
  return url.toString();
}
