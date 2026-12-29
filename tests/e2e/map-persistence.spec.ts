import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { tabByLabel, test } from './fixtures';

/*
 * Cartes en ligne persistantes : les tuiles du fond de carte regardees une fois restent lisibles, hors ligne
 * et d'un lancement a l'autre (sept jours sans retourner au reseau, puis encore tant que le reseau manque).
 *
 * Sans service worker : c'est le cas de l'application Android (une WebView ou il ne tourne pas), et celui de
 * la premiere visite. La page garde alors elle-meme ses tuiles dans le Cache Storage (ui/mapBase.ts,
 * pwa/tileCache.ts). Quand un service worker controle la page, c'est lui qui les garde (sw.ts, regle 7) :
 * ce chemin-la est celui de service-worker.spec.ts.
 */
test.use({ serviceWorkers: 'block' });

const BASE_TILES = '.leaflet-fond-pane img.leaflet-tile';
const LOADED = `${BASE_TILES}.leaflet-tile-loaded`;

interface Network {
  /** Les adresses de tuiles demandees au reseau (une tuile gardee fraiche n'y figure pas). */
  readonly requested: string[];
  online: boolean;
}

/**
 * Compte les tuiles d'OpenStreetMap qui partent vraiment vers le reseau, et permet de le couper. A appeler
 * apres `stubApis` : le dernier gestionnaire enregistre passe en premier, puis rend la main au bouchon.
 */
async function watchTiles(page: Page): Promise<Network> {
  const network: Network = { requested: [], online: true };
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    if (!network.online) {
      return route.abort('internetdisconnected');
    }
    network.requested.push(route.request().url());
    return route.fallback();
  });
  return network;
}

async function openRadar(page: Page): Promise<Locator> {
  await page.goto(`${LYON_URL}&vue=carte`);
  const radar = page.getByLabel(/^Carte radar autour de /);
  await expect(radar).toBeVisible({ timeout: 20000 });
  return radar;
}

/**
 * Une seconde visite de la carte. On recharge la page : les tuiles gardees doivent survivre a sa fermeture.
 * Sauf sous WebKit : celui de Playwright vide Cache Storage au rechargement, cache present et entrees
 * absentes, sans qu'aucun code du produit n'agisse (meme limite que service-worker.spec.ts, voir BACKLOG,
 * Ecarts constates). On y quitte l'onglet des cartes et on y revient : la carte est refaite, avec un
 * nouveau calque, et relit ses tuiles dans le cache.
 */
async function visitAgain(page: Page, browserName: string): Promise<void> {
  if (browserName === 'webkit') {
    await tabByLabel(page, 'Aujourd’hui').click();
    await tabByLabel(page, 'Cartes').click();
    return;
  }
  await page.reload();
}

/** Les adresses des tuiles gardees dans le cache du fond de carte. */
function keptTiles(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const cache = await caches.open('meteo-fr-tiles-v1');
    return (await cache.keys()).map((request) => request.url);
  });
}

test('une tuile du fond de carte regardée est gardée, avec son heure, et n’est pas redemandée à la seconde visite', async ({
  page,
  browserName,
}) => {
  await stubApis(page);
  const network = await watchTiles(page);
  const radar = await openRadar(page);
  await expect.poll(() => radar.locator(LOADED).count()).toBeGreaterThan(0);
  await expect.poll(async () => (await keptTiles(page)).length).toBeGreaterThan(0);

  const kept = await keptTiles(page);
  for (const url of kept) {
    expect(url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  }
  // Chaque copie porte l'heure de sa mise en cache : sans elle, elle ne saurait pas quand se renouveler.
  const stamped = await page.evaluate(async () => {
    const cache = await caches.open('meteo-fr-tiles-v1');
    const responses = await Promise.all(
      (await cache.keys()).map((request) => cache.match(request)),
    );
    return responses.every(
      (response) => Number(response?.headers.get('x-meteo-fr-cached-at') ?? 0) > 0,
    );
  });
  expect(stamped).toBe(true);

  // La seconde visite montre la meme carte : aucune tuile deja gardee ne repart vers le reseau.
  const keptBefore = new Set(kept);
  network.requested.length = 0;
  await visitAgain(page, browserName);
  await expect(radar).toBeVisible({ timeout: 20000 });
  await expect.poll(() => radar.locator(LOADED).count()).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
  expect(network.requested.filter((url) => keptBefore.has(url))).toEqual([]);
});

test('hors ligne et bien après sept jours, une carte déjà vue reste affichée', async ({
  page,
  browserName,
}) => {
  await stubApis(page);
  const network = await watchTiles(page);
  const radar = await openRadar(page);
  await expect.poll(() => radar.locator(LOADED).count()).toBeGreaterThan(0);
  await expect.poll(async () => (await keptTiles(page)).length).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');

  // Les copies datent de trente jours : perimees, le fond de carte ne se garde frais que sept jours.
  await page.evaluate(async () => {
    const cache = await caches.open('meteo-fr-tiles-v1');
    const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (response === undefined) {
        continue;
      }
      const headers = new Headers(response.headers);
      headers.set('x-meteo-fr-cached-at', String(monthAgo));
      await cache.put(request, new Response(await response.blob(), { status: 200, headers }));
    }
  });

  // Plus de reseau : les copies perimees servent plutot qu'une carte vide.
  network.online = false;
  network.requested.length = 0;
  await visitAgain(page, browserName);
  await expect(radar).toBeVisible({ timeout: 20000 });
  await expect.poll(() => radar.locator(LOADED).count()).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
  // Toute tuile posee sur la carte radar est affichee : aucune ne reste vide.
  await expect(radar.locator(`${BASE_TILES}:not(.leaflet-tile-loaded)`)).toHaveCount(0);
});

test('une tuile jamais vue reste vide hors ligne, et la page ne casse pas', async ({ page }) => {
  await stubApis(page);
  const network = await watchTiles(page);
  network.online = false;
  const radar = await openRadar(page);
  // Rien n'a ete garde et le reseau est coupe : la carte est la, ses tuiles sont vides, son titre et ses boutons restent.
  await expect(radar.locator('.leaflet-fond-pane')).toBeAttached();
  await page.waitForLoadState('networkidle');
  expect(await radar.locator(LOADED).count()).toBe(0);
  expect(await keptTiles(page)).toEqual([]);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
});
