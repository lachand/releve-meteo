import L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeCacheStorage } from '../../tests/fakeCacheStorage';
import { resetTileCacheForTests } from '../pwa/tileCache';
import { PersistentTileLayer, addPaperBaseLayer, removeMap } from './mapBase';
import { OSM_TILE_URL } from './tileSource';

type Animating = L.Map & { _animatingZoom: boolean; _onZoomTransitionEnd: () => void };

describe('removeMap', () => {
  it('detruit une carte en plein zoom sans erreur quand l animation s acheve ensuite', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const map = L.map(container).setView([45.75, 4.83], 7) as Animating;
    // Leaflet 1.9 acheve l'animation par une minuterie de 250 ms, liee au
    // moment du zoom : elle s'execute meme apres remove().
    map._animatingZoom = true;
    const finishZoom = map._onZoomTransitionEnd.bind(map);
    removeMap(map);
    expect(finishZoom).not.toThrow();
    container.remove();
  });
});

/*
 * Le fond de carte garde ses tuiles. Quand un service worker controle la page, c'est lui qui les garde (sw.ts,
 * regle 7) et le calque est celui de Leaflet. Sinon (application Android, premiere visite, navigateur sans
 * service worker), la page les garde elle-meme dans le meme Cache Storage : une carte deja regardee reste
 * lisible hors ligne et d'un lancement a l'autre. jsdom ne charge pas les images : on joue l'evenement `load`
 * a la main, et `URL.createObjectURL` est remplace.
 */

const PNG_HEADERS = { 'content-type': 'image/png' };
const TILE_URL = /^https:\/\/tile\.openstreetmap\.org\/7\/\d+\/\d+\.png$/;

interface Scene {
  readonly container: HTMLElement;
  readonly map: L.Map;
  readonly layer: L.TileLayer;
  readonly fetched: string[];
  readonly caches: FakeCacheStorage;
  tiles(): HTMLImageElement[];
}

let revoked: string[] = [];
let blobCount = 0;
let toRemove: HTMLElement[] = [];
let toDestroy: L.Map[] = [];

function mountMap(): { container: HTMLElement; map: L.Map } {
  const container = document.createElement('div');
  // jsdom n'a pas de mise en page : sans taille, la carte n'a aucune tuile a poser.
  Object.defineProperty(container, 'clientWidth', { value: 512 });
  Object.defineProperty(container, 'clientHeight', { value: 512 });
  document.body.append(container);
  toRemove.push(container);
  const map = L.map(container).setView([45.75, 4.83], 7);
  toDestroy.push(map);
  return { container, map };
}

function stubServiceWorker(controller: object | null): void {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller },
  });
}

/** Une carte posee avec son fond, Cache Storage et reseau simules (le reseau repond par une image, ou echoue). */
function scene(
  options: { network?: 'image' | 'down' | 'limited'; caches?: FakeCacheStorage } = {},
): Scene {
  const caches = options.caches ?? new FakeCacheStorage();
  const fetched: string[] = [];
  vi.stubGlobal('caches', caches);
  vi.stubGlobal('fetch', async (request: Request) => {
    fetched.push(request.url);
    if (options.network === 'down') {
      throw new TypeError('Failed to fetch');
    }
    if (options.network === 'limited') {
      return new Response('trop de requetes', { status: 429 });
    }
    return new Response('octets', { status: 200, headers: PNG_HEADERS });
  });
  const { container, map } = mountMap();
  const layer = addPaperBaseLayer(map);
  return {
    container,
    map,
    layer,
    fetched,
    caches,
    tiles: () => [
      ...container.querySelectorAll<HTMLImageElement>('.leaflet-fond-pane img.leaflet-tile'),
    ],
  };
}

/** Les tuiles posees ont recu leur image (une adresse `blob:`), ou n'en recevront pas. */
async function settle(count: () => number): Promise<void> {
  await vi.waitFor(() => expect(count()).toBeGreaterThan(0));
}

beforeEach(() => {
  revoked = [];
  blobCount = 0;
  toRemove = [];
  toDestroy = [];
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => {
      blobCount += 1;
      return `blob:tuile-${blobCount}`;
    }),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn((url: string) => {
      revoked.push(url);
    }),
  });
});

afterEach(() => {
  for (const map of toDestroy) {
    removeMap(map);
  }
  for (const container of toRemove) {
    container.remove();
  }
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
  vi.unstubAllGlobals();
  resetTileCacheForTests();
});

describe('addPaperBaseLayer : quel calque', () => {
  it('pose le calque ordinaire de Leaflet quand le navigateur n’a pas de Cache Storage', () => {
    vi.stubGlobal('caches', undefined);
    const { map } = mountMap();
    expect(addPaperBaseLayer(map)).not.toBeInstanceOf(PersistentTileLayer);
  });

  it('pose le calque ordinaire quand un service worker controle la page : c’est lui qui garde les tuiles', () => {
    stubServiceWorker({});
    const { layer } = scene();
    expect(layer).not.toBeInstanceOf(PersistentTileLayer);
  });

  it('pose le calque qui garde ses tuiles quand rien d’autre ne le fait (application Android, premiere visite)', () => {
    stubServiceWorker(null);
    expect(scene().layer).toBeInstanceOf(PersistentTileLayer);
    // Un navigateur sans l'objet `navigator.serviceWorker` (jsdom, WebView) est le meme cas.
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(scene().layer).toBeInstanceOf(PersistentTileLayer);
  });

  it('range le fond dans son volet, sous les couches de donnees, avec la mention d’OpenStreetMap', () => {
    const { map, layer } = scene();
    expect(map.getPane('fond')?.style.zIndex).toBe('150');
    expect(layer.options.attribution).toContain('OpenStreetMap');
    expect(layer.options.maxZoom).toBe(19);
  });
});

describe('PersistentTileLayer', () => {
  it('lit chaque tuile visible une fois, la montre depuis le cache, la garde horodatee et libere son adresse temporaire', async () => {
    const { layer, fetched, caches, tiles } = scene();
    await settle(
      () => tiles().filter((tile) => tile.getAttribute('src')?.startsWith('blob:')).length,
    );

    expect(tiles().length).toBeGreaterThanOrEqual(4);
    expect(fetched.length).toBe(tiles().length);
    for (const url of fetched) {
      expect(url).toMatch(TILE_URL);
    }
    for (const tile of tiles()) {
      // Les tuiles sont decoratives : un lecteur d'ecran les ignore.
      expect(tile.alt).toBe('');
    }

    // Chaque image a fini de se charger : Leaflet la marque posee et l'adresse temporaire est rendue.
    const loaded = vi.fn();
    layer.on('tileload', loaded);
    for (const tile of tiles()) {
      tile.dispatchEvent(new Event('load'));
    }
    expect(loaded).toHaveBeenCalledTimes(tiles().length);
    expect(tiles().every((tile) => tile.classList.contains('leaflet-tile-loaded'))).toBe(true);
    expect(revoked.length).toBe(tiles().length);

    const stored = caches.store('meteo-fr-tiles-v1').entries;
    expect([...stored.keys()].sort()).toEqual([...fetched].sort());
    for (const entry of stored.values()) {
      expect(Number(entry.headers.get('x-meteo-fr-cached-at'))).toBeGreaterThan(0);
    }
  });

  it('remontre les tuiles deja vues sans retourner au reseau, et meme reseau coupe (une carte regardee reste lisible)', async () => {
    const first = scene();
    await settle(() => first.fetched.length);
    await vi.waitFor(() =>
      expect(first.caches.store('meteo-fr-tiles-v1').entries.size).toBe(first.tiles().length),
    );
    removeMap(first.map);
    toDestroy = [];

    // Un second lancement : meme Cache Storage, reseau coupe.
    const second = scene({ network: 'down', caches: first.caches });
    await settle(
      () => second.tiles().filter((tile) => tile.getAttribute('src')?.startsWith('blob:')).length,
    );
    expect(second.tiles().every((tile) => tile.getAttribute('src')?.startsWith('blob:'))).toBe(
      true,
    );
    expect(second.fetched).toEqual([]);
  });

  it('montre une copie perimee quand le reseau manque, au lieu d’une carte vide', async () => {
    const caches = new FakeCacheStorage();
    const first = scene({ caches });
    await vi.waitFor(() =>
      expect(caches.store('meteo-fr-tiles-v1').entries.size).toBe(first.tiles().length),
    );
    removeMap(first.map);
    toDestroy = [];
    // Trente jours plus tard : toutes les copies sont perimees (le fond se garde sept jours).
    const old = new Date('2020-01-01T00:00:00Z').getTime();
    const store = caches.store('meteo-fr-tiles-v1');
    for (const [url, entry] of [...store.entries]) {
      const headers = new Headers(entry.headers);
      headers.set('x-meteo-fr-cached-at', String(old));
      store.entries.set(url, new Response(await entry.clone().blob(), { status: 200, headers }));
    }

    const offline = scene({ network: 'down', caches });
    await settle(
      () => offline.tiles().filter((tile) => tile.getAttribute('src')?.startsWith('blob:')).length,
    );
    expect(offline.tiles().every((tile) => tile.getAttribute('src')?.startsWith('blob:'))).toBe(
      true,
    );
    // Une lecture a ete tentee (la copie est perimee), elle a echoue, la copie a servi.
    expect(offline.fetched.length).toBe(offline.tiles().length);
  });

  it('demande l’image au navigateur, comme un calque ordinaire, quand la lecture par le cache echoue : jamais pire qu’avant', async () => {
    // Reseau coupe et rien de garde : le navigateur essaie lui-meme (il echouera hors ligne, mais reussirait si la
    // lecture par `fetch` etait seule en panne, par exemple dans une WebView qui s'y prend autrement).
    const { layer, tiles } = scene({ network: 'down' });
    await vi.waitFor(() => expect(tiles().every((tile) => tile.hasAttribute('src'))).toBe(true));
    expect(tiles().length).toBeGreaterThanOrEqual(4);
    for (const tile of tiles()) {
      expect(tile.getAttribute('src')).toMatch(TILE_URL);
      // Comme le calque ordinaire (`crossOrigin: true`) : la reponse reste lisible, donc gardable par un service worker.
      expect(tile.hasAttribute('crossorigin')).toBe(true);
    }
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    // L'image arrive : tuile posee. Elle echoue : Leaflet l'apprend.
    const failed = vi.fn();
    layer.on('tileerror', failed);
    const [arrived, refused] = tiles();
    arrived?.dispatchEvent(new Event('load'));
    refused?.dispatchEvent(new Event('error'));
    expect(arrived?.classList.contains('leaflet-tile-loaded')).toBe(true);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(refused?.classList.contains('leaflet-tile-loaded')).toBe(false);
  });

  it('ne redemande pas une tuile que le serveur a refusee (429) : elle reste vide et Leaflet recoit l’erreur', async () => {
    const { layer, tiles, fetched } = scene({ network: 'limited' });
    const failed = vi.fn();
    layer.on('tileerror', failed);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(tiles().length));
    expect(tiles().length).toBeGreaterThanOrEqual(4);
    for (const tile of tiles()) {
      expect(tile.hasAttribute('src')).toBe(false);
    }
    // Une seule lecture par tuile : le serveur a repondu, on ne le sollicite pas deux fois.
    expect(fetched.length).toBe(tiles().length);
  });

  it('declare une tuile en erreur quand l’image est illisible, et rend quand meme son adresse temporaire', async () => {
    const { layer, tiles } = scene();
    await settle(
      () => tiles().filter((tile) => tile.getAttribute('src')?.startsWith('blob:')).length,
    );
    await vi.waitFor(() => expect(tiles().every((tile) => tile.hasAttribute('src'))).toBe(true));
    const failed = vi.fn();
    layer.on('tileerror', failed);
    const [tile] = tiles();
    tile?.dispatchEvent(new Event('error'));
    expect(failed).toHaveBeenCalledTimes(1);
    expect(revoked).toEqual([tile?.getAttribute('src')]);
    expect(tile?.classList.contains('leaflet-tile-loaded')).toBe(false);
  });

  it('n’ecrit pas dans le cache quand le service worker de la page le fait deja', async () => {
    // Le calque est choisi sans service worker, qui prend ensuite la main : les lectures passent par lui.
    const { map, caches } = (() => {
      const stubbed = new FakeCacheStorage();
      vi.stubGlobal('caches', stubbed);
      vi.stubGlobal(
        'fetch',
        async () => new Response('octets', { status: 200, headers: PNG_HEADERS }),
      );
      return { ...mountMap(), caches: stubbed };
    })();
    stubServiceWorker({});
    const layer = new PersistentTileLayer(OSM_TILE_URL, { pane: 'tilePane' }).addTo(map);
    const loaded = vi.fn();
    layer.on('tileloadstart', loaded);
    map.setView([45.76, 4.84], 8);
    await vi.waitFor(() => expect(loaded).toHaveBeenCalled());
    await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(caches.stores.get('meteo-fr-tiles-v1')?.puts ?? 0).toBe(0);
  });
});
