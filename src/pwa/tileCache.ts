import {
  BASE_TILE_MAX_ENTRIES,
  BASE_TILE_TTL_MS,
  RADAR_CACHE_NAME,
  RADAR_TILE_MAX_ENTRIES,
  RADAR_TILE_TTL_MS,
  TILES_CACHE_NAME,
} from './cacheNames';

/*
 * Garde des tuiles de carte dans le Cache Storage, partagee par le service worker (regle 7 de
 * SERVICE_WORKER.md) et par la page (calque du fond de carte, `ui/mapBase.ts`). La page a besoin de sa
 * propre voie : dans l'application Android (une WebView), le service worker ne tourne pas, et sans lui rien
 * ne se gardait. Le Cache Storage, lui, existe dans la page : les deux ecrivent donc dans les memes caches,
 * avec le meme horodatage, et une tuile lue par l'un sert a l'autre.
 *
 * Cache d'abord, avec expiration ; hors ligne, ou quand le serveur limite ou tombe (429, 5xx), la copie
 * perimee est servie plutot que rien : une carte deja regardee reste lisible. Un Cache Storage refuse ou plein
 * ne fait jamais perdre la tuile : on la lit alors sur le reseau, comme sans cache.
 */

/** Combien de temps une tuile se sert sans retourner au reseau, dans quel cache, et combien le cache en garde. */
export interface TilePolicy {
  readonly cacheName: string;
  readonly ttlMs: number;
  readonly maxEntries: number;
}

export const BASE_TILES: TilePolicy = {
  cacheName: TILES_CACHE_NAME,
  ttlMs: BASE_TILE_TTL_MS,
  maxEntries: BASE_TILE_MAX_ENTRIES,
};

export const RADAR_TILES: TilePolicy = {
  cacheName: RADAR_CACHE_NAME,
  ttlMs: RADAR_TILE_TTL_MS,
  maxEntries: RADAR_TILE_MAX_ENTRIES,
};

export const OSM_HOST = 'tile.openstreetmap.org';
export const RAINVIEWER_HOST = 'tilecache.rainviewer.com';

/** La politique d'un hote de tuiles, ou `null` pour tout autre hote (qui n'est pas du ressort de ce module). */
export function tilePolicyFor(hostname: string): TilePolicy | null {
  if (hostname === OSM_HOST) {
    return BASE_TILES;
  }
  return hostname === RAINVIEWER_HOST ? RADAR_TILES : null;
}

/** L'instant de la mise en cache, en millisecondes, que l'on ajoute a la reponse gardee. */
export const CACHED_AT_HEADER = 'x-meteo-fr-cached-at';

/** Ce dont la lecture depend ; les valeurs par defaut sont celles du contexte (page ou service worker). */
export interface TileEnv {
  readonly caches: CacheStorage;
  readonly fetcher: (request: Request) => Promise<Response>;
  readonly now: () => number;
  /** `false` : le service worker qui controle la page garde deja la reponse, on ne l'ecrit pas deux fois. */
  readonly store?: boolean;
}

function defaultEnv(): TileEnv {
  return {
    caches: globalThis.caches,
    fetcher: (request) => fetch(request),
    now: () => Date.now(),
  };
}

/** Une copie de la reponse portant l'instant de sa mise en cache. */
function stamped(response: Response, at: number): Response {
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT_HEADER, String(at));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Retire les plus anciennes entrees jusqu'a `keep`, et rend ce qui reste. */
async function trimTo(cache: Cache, keep: number): Promise<number> {
  const keys = await cache.keys();
  const excess = keys.length - keep;
  for (let i = 0; i < excess; i += 1) {
    const key = keys[i];
    if (key !== undefined) {
      await cache.delete(key);
    }
  }
  return Math.min(keys.length, keep);
}

/**
 * Le nombre d'entrees de chaque cache, tenu en memoire pour ne pas lister tout le cache a chaque tuile :
 * il est lu une fois (au premier ecrit), puis compte. Une erreur de compte (une tuile remplacee comptee
 * deux fois, un cache vide par ailleurs) se corrige d'elle-meme au prochain plafonnement, qui relit tout.
 */
const knownSizes = new Map<string, number>();

/** Un plafonnement ramene le cache un dixieme sous sa borne : sans cela, chaque tuile suivante le replafonnerait. */
const TRIM_SLACK = 0.1;

async function noteStored(cache: Cache, policy: TilePolicy): Promise<void> {
  const before = knownSizes.get(policy.cacheName);
  const size = before === undefined ? (await cache.keys()).length : before + 1;
  if (size <= policy.maxEntries) {
    knownSizes.set(policy.cacheName, size);
    return;
  }
  knownSizes.set(
    policy.cacheName,
    await trimTo(cache, Math.floor(policy.maxEntries * (1 - TRIM_SLACK))),
  );
}

/** Garde une borne sur les entrees, y compris opaques (piege 1, SERVICE_WORKER.md section 12). */
export async function trimCache(
  cacheName: string,
  maxEntries: number,
  cacheStorage: CacheStorage = globalThis.caches,
): Promise<void> {
  const cache = await cacheStorage.open(cacheName);
  knownSizes.set(cacheName, await trimTo(cache, maxEntries));
}

/** Remet a zero le compte des entrees. Utilise par les tests. */
export function resetTileCacheForTests(): void {
  knownSizes.clear();
}

async function keep(
  cache: Cache,
  request: Request,
  entry: Response,
  policy: TilePolicy,
): Promise<void> {
  try {
    await cache.put(request, entry);
    await noteStored(cache, policy);
  } catch {
    // Quota plein ou refus du navigateur : la tuile est montree quand meme, et relue au prochain passage.
  }
}

/**
 * La tuile demandee : la copie gardee tant qu'elle est fraiche (moins de `policy.ttlMs`), sinon le reseau,
 * dont la reponse est gardee. Reseau coupe, ou serveur qui limite ou tombe (429, 5xx) : la copie perimee
 * s'il y en a une. Une tuile qui n'existe pas (404) est rendue telle quelle, jamais remplacee par une copie.
 */
export async function cacheFirstWithExpiry(
  request: Request,
  policy: TilePolicy,
  given: Partial<TileEnv> = {},
): Promise<Response> {
  const env: TileEnv = { ...defaultEnv(), ...given };
  let cache: Cache | undefined;
  let cached: Response | undefined;
  try {
    cache = await env.caches.open(policy.cacheName);
    cached = await cache.match(request, { ignoreVary: true });
  } catch {
    // Cache Storage refuse (mode prive, politique du navigateur, WebView) : la tuile se lit sans lui.
    cache = undefined;
    cached = undefined;
  }
  if (cached !== undefined) {
    const cachedAt = Number(cached.headers.get(CACHED_AT_HEADER) ?? 0);
    if (env.now() - cachedAt < policy.ttlMs) {
      return cached;
    }
  }
  let response: Response;
  try {
    response = await env.fetcher(request);
  } catch (error) {
    // Hors ligne : une tuile perimee reste utilisable, plutot que rien du tout.
    if (cached !== undefined) {
      return cached;
    }
    throw error;
  }
  if (response.ok) {
    // Seule une image se garde : une page de portail ou d'erreur rendue en 200 resterait sept jours en place d'une tuile.
    const isImage = (response.headers.get('content-type') ?? '').startsWith('image/');
    if (cache !== undefined && env.store !== false && isImage) {
      await keep(cache, request, stamped(response.clone(), env.now()), policy);
    }
  } else if (response.type === 'opaque') {
    // Reponse opaque (cross-origine sans CORS) : status vaut toujours 0 et les en-tetes sont illisibles. Une
    // Response construite avec status 0 leve une RangeError (200 a 599 exiges) : elle est donc gardee telle
    // quelle, sans horodatage ni suivi de fraicheur. Les deux hotes actuels (OSM, RainViewer) envoient
    // Access-Control-Allow-Origin et les calques Leaflet forcent crossOrigin : cette branche ne sert pas
    // aujourd'hui (piege 1).
    if (cache !== undefined && env.store !== false) {
      await keep(cache, request, response.clone(), policy);
    }
  } else if (cached !== undefined && (response.status === 429 || response.status >= 500)) {
    return cached;
  }
  return response;
}

/** Le serveur a repondu, mais pas par une tuile (404, 429, 5xx) : le statut dit pourquoi, et on ne le sollicite pas deux fois. */
export class TileHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`tuile : HTTP ${String(status)}`);
    this.name = 'TileHttpError';
    this.status = status;
  }
}

/**
 * Les octets d'une tuile, pour un calque qui les montre lui-meme (`ui/mapBase.ts`). Une tuile que le serveur
 * n'a pas donnee (404, refus) est une `TileHttpError` : on n'en fait pas une image. Une panne du reseau (ou de
 * `fetch` lui-meme) reste l'erreur d'origine, que l'appelant distingue d'une reponse du serveur.
 */
export async function loadTileBlob(
  url: string,
  policy: TilePolicy,
  env: Partial<TileEnv> = {},
): Promise<Blob> {
  const response = await cacheFirstWithExpiry(
    new Request(url, { mode: 'cors', credentials: 'omit' }),
    policy,
    env,
  );
  if (!response.ok) {
    throw new TileHttpError(response.status);
  }
  return response.blob();
}
