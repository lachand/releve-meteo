import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BASE_TILES,
  CACHED_AT_HEADER,
  RADAR_TILES,
  TileHttpError,
  cacheFirstWithExpiry,
  loadTileBlob,
  resetTileCacheForTests,
  tilePolicyFor,
  trimCache,
} from './tileCache';
import type { TilePolicy } from './tileCache';
import { FakeCacheStorage } from '../../tests/fakeCacheStorage';

const URL_A = 'https://tile.openstreetmap.org/6/33/22.png';
const URL_B = 'https://tile.openstreetmap.org/6/34/22.png';
const POLICY: TilePolicy = { cacheName: 'meteo-fr-essai', ttlMs: 60_000, maxEntries: 5 };
const T0 = 1_800_000_000_000;

function tile(url: string): Request {
  return new Request(url, { mode: 'cors', credentials: 'omit' });
}

function png(text = 'tuile'): Response {
  return new Response(text, { status: 200, headers: { 'content-type': 'image/png' } });
}

function setup(answer: () => Response | Promise<Response> = () => png()) {
  const caches = new FakeCacheStorage();
  const fetcher = vi.fn(async (_request: Request) => answer());
  let clock = T0;
  const env = {
    caches: caches as unknown as CacheStorage,
    fetcher,
    now: () => clock,
  };
  return {
    caches,
    fetcher,
    env,
    advance(ms: number) {
      clock += ms;
    },
  };
}

afterEach(() => {
  resetTileCacheForTests();
  vi.unstubAllGlobals();
});

describe('politiques de tuiles', () => {
  it('garde le fond de carte sept jours, le radar un quart d’heure, dans deux caches separes', () => {
    expect(BASE_TILES.ttlMs).toBe(7 * 24 * 60 * 60 * 1000);
    expect(RADAR_TILES.ttlMs).toBe(15 * 60 * 1000);
    expect(BASE_TILES.cacheName).toBe('meteo-fr-tiles-v1');
    expect(RADAR_TILES.cacheName).toBe('meteo-fr-radar-v1');
    // Le fond de carte tient bien plus d'entrees que le radar : ses tuiles ne se renouvellent pas.
    expect(BASE_TILES.maxEntries).toBeGreaterThanOrEqual(1000);
    expect(RADAR_TILES.maxEntries).toBeLessThanOrEqual(300);
  });

  it('range chaque hote de tuiles dans sa politique, et ignore les autres', () => {
    expect(tilePolicyFor('tile.openstreetmap.org')).toBe(BASE_TILES);
    expect(tilePolicyFor('tilecache.rainviewer.com')).toBe(RADAR_TILES);
    expect(tilePolicyFor('api.open-meteo.com')).toBeNull();
    expect(tilePolicyFor('tile.openstreetmap.org.example.org')).toBeNull();
  });
});

describe('cacheFirstWithExpiry', () => {
  it('lit le reseau a la premiere demande, garde une copie horodatee, puis ne retourne plus au reseau tant qu’elle est fraiche', async () => {
    const { caches, fetcher, env, advance } = setup();
    const first = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(await first.text()).toBe('tuile');
    expect(fetcher).toHaveBeenCalledTimes(1);

    const stored = caches.store(POLICY.cacheName).entries.get(URL_A);
    expect(stored?.headers.get(CACHED_AT_HEADER)).toBe(String(T0));
    expect(stored?.headers.get('content-type')).toBe('image/png');

    advance(POLICY.ttlMs - 1);
    const second = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(await second.text()).toBe('tuile');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('relit le reseau quand la copie est perimee, et remplace la copie par la neuve', async () => {
    let version = 0;
    const { caches, fetcher, env, advance } = setup(() => png(`v${(version += 1)}`));
    await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    advance(POLICY.ttlMs);
    const again = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(await again.text()).toBe('v2');
    expect(fetcher).toHaveBeenCalledTimes(2);
    const stored = caches.store(POLICY.cacheName).entries.get(URL_A);
    expect(stored?.headers.get(CACHED_AT_HEADER)).toBe(String(T0 + POLICY.ttlMs));
    expect(await stored?.clone().text()).toBe('v2');
  });

  it('sert la copie perimee quand le reseau manque : une carte deja vue reste lisible hors ligne', async () => {
    let online = true;
    const { fetcher, env, advance } = setup(() => {
      if (!online) {
        throw new TypeError('Failed to fetch');
      }
      return png('vue');
    });
    await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    advance(30 * POLICY.ttlMs);
    online = false;
    const offline = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(await offline.text()).toBe('vue');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rend l’erreur du reseau quand il n’y a aucune copie : une tuile jamais vue ne s’invente pas', async () => {
    const { env } = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(cacheFirstWithExpiry(tile(URL_A), POLICY, env)).rejects.toThrow('Failed to fetch');
  });

  it('sert la copie perimee quand le serveur limite ou tombe en panne (429, 5xx), mais pas quand la tuile n’existe pas (404)', async () => {
    let status = 200;
    const { fetcher, env, advance } = setup(
      () =>
        new Response(status === 200 ? 'vue' : 'erreur', {
          status,
          headers: { 'content-type': 'image/png' },
        }),
    );
    await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    advance(2 * POLICY.ttlMs);

    for (const refused of [429, 500, 503]) {
      status = refused;
      const served = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
      expect(served.status, String(refused)).toBe(200);
      expect(await served.text()).toBe('vue');
    }
    status = 404;
    const missing = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(missing.status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it('ne garde pas une erreur du serveur et la rend telle quelle quand il n’y a pas de copie', async () => {
    const { caches, env } = setup(() => new Response('limite', { status: 429 }));
    const answer = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(answer.status).toBe(429);
    expect(caches.store(POLICY.cacheName).entries.size).toBe(0);
  });

  it('cherche la copie sans tenir compte de Vary : une tuile gardee par un <img> reste trouvee par un fetch', async () => {
    const { caches, env } = setup();
    const cache = await caches.open(POLICY.cacheName);
    const match = vi.spyOn(cache, 'match');
    await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(match).toHaveBeenCalledWith(expect.anything(), { ignoreVary: true });
  });

  it('ne garde pas une reponse qui n’est pas une image : une page d’erreur en 200 resterait sept jours', async () => {
    const { caches, env } = setup(
      () =>
        new Response('<html>portail</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    );
    const answer = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    // La page voit la reponse (elle jugera si c'est une image), mais le cache ne la garde pas.
    expect(await answer.text()).toBe('<html>portail</html>');
    expect(caches.store(POLICY.cacheName).entries.size).toBe(0);
  });

  it('n’ecrit rien quand le service worker de la page garde deja la reponse (store: false)', async () => {
    const { caches, env } = setup();
    const answer = await cacheFirstWithExpiry(tile(URL_A), POLICY, { ...env, store: false });
    expect(await answer.text()).toBe('tuile');
    expect(caches.store(POLICY.cacheName).puts).toBe(0);
  });

  it('garde telle quelle une reponse opaque, sans horodatage (un hote de tuiles sans CORS)', async () => {
    const opaque = {
      ok: false,
      type: 'opaque',
      status: 0,
      clone: () => opaque,
    } as unknown as Response;
    const { caches, env } = setup(() => opaque);
    const answer = await cacheFirstWithExpiry(tile(URL_A), POLICY, env);
    expect(answer).toBe(opaque);
    expect(caches.store(POLICY.cacheName).entries.get(URL_A)).toBe(opaque);
  });

  it('montre quand meme la tuile quand le Cache Storage est refuse ou plein : la carte ne depend pas de lui', async () => {
    const refused = setup();
    refused.caches.refuseOpen = true;
    const direct = await cacheFirstWithExpiry(tile(URL_A), POLICY, refused.env);
    expect(await direct.text()).toBe('tuile');

    const full = setup();
    (await full.caches.open(POLICY.cacheName)).failPut = true;
    const shown = await cacheFirstWithExpiry(tile(URL_B), POLICY, full.env);
    expect(await shown.text()).toBe('tuile');
  });

  it('plafonne le cache : au-dela de maxEntries, les plus anciennes tuiles partent, les recentes restent', async () => {
    const { caches, env } = setup();
    const urls = Array.from(
      { length: 12 },
      (_, index) => `https://tile.openstreetmap.org/6/${index}/22.png`,
    );
    for (const url of urls) {
      await cacheFirstWithExpiry(tile(url), POLICY, env);
    }
    const kept = [...caches.store(POLICY.cacheName).entries.keys()];
    expect(kept.length).toBeLessThanOrEqual(POLICY.maxEntries);
    expect(kept.length).toBeGreaterThanOrEqual(POLICY.maxEntries - 1);
    // Les dernieres tuiles lues sont gardees, les premieres ont ete retirees.
    expect(kept).toContain(urls[11]);
    expect(kept).not.toContain(urls[0]);
  });
});

describe('trimCache', () => {
  it('retire les plus anciennes entrees jusqu’a la borne, et ne fait rien en dessous', async () => {
    const caches = new FakeCacheStorage();
    const cache = await caches.open('meteo-fr-essai');
    for (let index = 0; index < 6; index += 1) {
      await cache.put(`https://tile.openstreetmap.org/6/${index}/22.png`, png());
    }
    await trimCache('meteo-fr-essai', 10, caches as unknown as CacheStorage);
    expect(cache.entries.size).toBe(6);
    await trimCache('meteo-fr-essai', 4, caches as unknown as CacheStorage);
    expect([...cache.entries.keys()]).toEqual([
      'https://tile.openstreetmap.org/6/2/22.png',
      'https://tile.openstreetmap.org/6/3/22.png',
      'https://tile.openstreetmap.org/6/4/22.png',
      'https://tile.openstreetmap.org/6/5/22.png',
    ]);
  });
});

describe('loadTileBlob', () => {
  it('rend l’image de la tuile', async () => {
    const { env } = setup(() => png('octets'));
    const blob = await loadTileBlob(URL_A, BASE_TILES, env);
    expect(blob.type).toBe('image/png');
    expect(await blob.text()).toBe('octets');
  });

  it('refuse une tuile que le serveur n’a pas donnee, au lieu d’en faire une image', async () => {
    const { env } = setup(() => new Response('absente', { status: 404 }));
    await expect(loadTileBlob(URL_A, BASE_TILES, env)).rejects.toThrow('HTTP 404');
  });

  it('dit le statut du serveur dans l’erreur : la page sait que le serveur a repondu et ne redemande pas', async () => {
    const { env } = setup(() => new Response('trop', { status: 429 }));
    const error = await loadTileBlob(URL_A, BASE_TILES, env).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(TileHttpError);
    expect((error as TileHttpError).status).toBe(429);
  });

  it('laisse passer l’erreur du reseau telle quelle : ce n’est pas une reponse du serveur', async () => {
    const { env } = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    const error = await loadTileBlob(URL_A, BASE_TILES, env).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(TileHttpError);
    expect(error).toBeInstanceOf(TypeError);
  });

  it('lit le Cache Storage et le reseau globaux quand on ne lui donne rien', async () => {
    const caches = new FakeCacheStorage();
    vi.stubGlobal('caches', caches);
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (request: Request) => {
      fetched.push(request.url);
      return png('global');
    });
    const blob = await loadTileBlob(URL_A, BASE_TILES);
    expect(await blob.text()).toBe('global');
    expect(fetched).toEqual([URL_A]);
    expect(caches.store(BASE_TILES.cacheName).entries.has(URL_A)).toBe(true);
  });
});
