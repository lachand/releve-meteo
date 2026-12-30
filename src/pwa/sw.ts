import { markNotified, readWatchState } from '../data/cache/watchStore';
import { CACHE_PREFIX, RADAR_CACHE_NAME, TILES_CACHE_NAME } from './cacheNames';
import { refreshWatchedForecasts } from './refreshRun';
import { recordWatchSnapshots } from './snapshotRun';
import { RAINVIEWER_HOST, cacheFirstWithExpiry, tilePolicyFor } from './tileCache';
import { collectWatchNotifications } from './watchRun';
import { WATCH_DONE_MESSAGE, WATCH_RUN_MESSAGE, WATCH_TAG } from './watchTags';

// Redeclare le global `self` avec le type specifique au service worker : le
// lib "WebWorker" de tsconfig.sw.json le type par defaut en scope generique.
declare const self: ServiceWorkerGlobalScope;

// Injectes au build par le plugin Vite dedie (vite.config.ts), voir
// SERVICE_WORKER.md section 2 et 3.
declare const __BUILD_ID__: string;
declare const __BUILD_MANIFEST_ASSETS__: readonly string[];

const CACHES = {
  shell: `${CACHE_PREFIX}-shell-${__BUILD_ID__}`,
  assets: `${CACHE_PREFIX}-assets-${__BUILD_ID__}`,
  tiles: TILES_CACHE_NAME,
  radar: RADAR_CACHE_NAME,
} as const;

const ALL_CURRENT = new Set<string>(Object.values(CACHES));

const PRECACHE_SHELL: readonly string[] = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/fonts/plex-sans-400.woff2',
  '/fonts/plex-sans-600.woff2',
  '/fonts/plex-sans-condensed-600.woff2',
  '/fonts/plex-mono-400.woff2',
  '/fonts/garamond-400-normal.woff2',
  '/fonts/garamond-400-italic.woff2',
  '/fonts/garamond-600-normal.woff2',
  '/data/coastline-fr.json',
  '/data/stations-fr.json',
  '/data/departements-fr.json',
];

const STATIC_PREFIXES = ['/fonts/', '/icons/', '/data/'];

// Jamais interceptees : chaque reponse est mise en cache par la couche
// donnees (IndexedDB, TTL par jeu de donnees), cf. SERVICE_WORKER.md 7.
const API_HOSTS = new Set([
  'api.open-meteo.com',
  'geocoding-api.open-meteo.com',
  'ensemble-api.open-meteo.com',
  'previous-runs-api.open-meteo.com',
  'archive-api.open-meteo.com',
  'air-quality-api.open-meteo.com',
  'data.meteostat.net',
  // Vigilance Meteo-France : le bucket public ou elle depose ses bulletins officiels. La liste d'un
  // jour se relit a chaque lecture (c'est elle qui dit qu'un bulletin est paru) : jamais de copie du
  // service worker, qui servirait un dossier perime ; la couche donnees garde le bulletin quinze minutes.
  'meteofrance.s3.sbg.io.cloud.ovh.net',
  // Relais des observations d'aerodromes (fichier statique de la branche de donnees du depot) : le
  // fichier change toutes les demi-heures, la couche donnees le garde cinq minutes. Jamais le cache
  // du service worker, qui le servirait perime.
  'raw.githubusercontent.com',
  // Publication de la derniere APK (mises a jour de l'application Android) : une requete anonyme, que
  // la couche donnees garde six heures. Le service worker n'en garde aucune copie.
  'api.github.com',
  // Meteo-France, API a cle saisie par l'utilisateur (bulletin d'avalanche, puis sol et neige mesures a une
  // station) : la cle part dans un en-tete, et la couche donnees garde le bulletin trente minutes, la mesure
  // trente minutes et la liste des stations vingt-quatre heures. Le service worker n'en garde aucune copie :
  // ni des reponses, ni, surtout, d'une requete qui porte la cle.
  'public-api.meteofrance.fr',
  // Hub'Eau (Eaufrance) : stations de mesure des cours d'eau et leurs mesures, lues sans cle a l'ouverture
  // du feuillet « Cours d'eau ». Gardees dix minutes par la couche donnees ; le service worker n'en garde
  // aucune copie (une hauteur d'eau perimee serait pire qu'une absence).
  'hubeau.eaufrance.fr',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(CACHES.shell);
      // addAll est atomique : un seul echec annule tout le precache, un
      // shell partiel est pire que pas de shell (SERVICE_WORKER.md 3).
      await shell.addAll([...PRECACHE_SHELL, ...__BUILD_MANIFEST_ASSETS__]);
      // Pas de skipWaiting ici : voir le protocole de mise a jour, section 6.
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      // Ne purge que les caches prefixes meteo-fr, jamais tout le domaine.
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && !ALL_CURRENT.has(name))
          .map((name) => caches.delete(name)),
      );
      await dropRadarFromBaseCache();
      if ('navigationPreload' in self.registration) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const type = (event.data as { type?: string } | null)?.type;
  if (type === 'SKIP_WAITING') {
    void self.skipWaiting();
  } else if (type === WATCH_RUN_MESSAGE) {
    event.waitUntil(runWatch());
  }
});

/*
 * Veille en arriere-plan (SERVICE_WORKER.md 9) : Periodic Background Sync,
 * au rythme choisi par le navigateur. Rien sans lieu veille ; les
 * notifications demandent en plus la permission, la collecte des
 * instantanes non.
 */
interface PeriodicSyncEvent extends ExtendableEvent {
  readonly tag: string;
}

async function runWatch(): Promise<void> {
  const state = await readWatchState();
  if (state.entries.length === 0) {
    return;
  }
  const now = new Date();
  // La prevision des favoris d'abord, au rythme choisi (reglage « Actualisation ») : l'ecran est a jour a
  // l'ouverture, et les alertes ci-dessous lisent cette meme copie sans seconde requete. Un echec ne doit
  // jamais empecher la veille de notifier.
  await refreshWatchedForecasts(state.entries, now, 'service-worker').catch(() => undefined);
  // Collecte des instantanes de prevision (notes de 1 a 12 h) ensuite : elle
  // ne depend pas de la permission de notification, et rien n'est affiche.
  await recordWatchSnapshots(state.entries, now);
  // Notifications seulement si la permission est accordee.
  const notifications =
    Notification.permission === 'granted' ? await collectWatchNotifications(state, now) : [];
  // Seules les notifications effectivement remises sont notees : si le
  // navigateur en refuse une (permission retiree entre-temps), elle sera
  // retentee a la prochaine veille.
  const shown: string[] = [];
  for (const notification of notifications) {
    try {
      await self.registration.showNotification(notification.title, {
        body: notification.body,
        tag: notification.key,
        lang: 'fr',
        icon: '/icons/icon-192.png',
        data: { url: notification.url },
      });
      shown.push(notification.key);
    } catch {
      // Non remise : reessayee a la prochaine veille.
    }
  }
  await markNotified(shown, now, now.getTime());
  const windows = await self.clients.matchAll({ type: 'window' });
  for (const client of windows) {
    client.postMessage({ type: WATCH_DONE_MESSAGE });
  }
}

self.addEventListener('periodicsync', (event) => {
  const sync = event as PeriodicSyncEvent;
  if (sync.tag === WATCH_TAG) {
    sync.waitUntil(runWatch());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: unknown } | null)?.url;
  // Chemin de la meme origine seulement.
  const target =
    typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows[0];
      if (open === undefined) {
        await self.clients.openWindow(target);
        return;
      }
      try {
        await open.focus();
        await open.navigate(target);
      } catch {
        // Fenetre non controlee par ce service worker : nouvelle fenetre.
        await self.clients.openWindow(target);
      }
    })(),
  );
});

async function cacheFirst(request: Request, cacheName: string): Promise<Response> {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached !== undefined) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
}

/**
 * Avant la separation des caches (29 decembre 2026), les images du radar vivaient avec le fond de carte dans
 * `meteo-fr-tiles-v1` et le chassaient. Elles ont maintenant leur cache : celles qui restent dans l'ancien
 * ne serviraient plus jamais (une adresse par image et par instant), on les retire a l'activation.
 */
async function dropRadarFromBaseCache(): Promise<void> {
  // Sans ce cache (premiere installation, ou purge voulue par l'utilisateur), rien a faire : `open` le recreerait vide.
  if (!(await caches.has(CACHES.tiles))) {
    return;
  }
  // Sans ce cache (premiere installation, ou purge voulue par l'utilisateur), rien a faire : `open` le recreerait vide.
  const base = await caches.open(CACHES.tiles);
  for (const key of await base.keys()) {
    if (new URL(key.url).hostname === RAINVIEWER_HOST) {
      await base.delete(key);
    }
  }
}

async function handleNavigate(event: FetchEvent): Promise<Response> {
  try {
    const preloaded = await event.preloadResponse;
    if (preloaded) {
      return preloaded as Response;
    }
    return await fetch(event.request);
  } catch {
    const shell = await caches.open(CACHES.shell);
    return (
      (await shell.match('/index.html')) ??
      (await shell.match('/offline.html')) ??
      new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain' } })
    );
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Regle 1 : jamais d'interception hors GET.
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  // Piege 5 : ne pas intercepter chrome-extension: ni les schemas non http.
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // Regle 2.
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(event));
    return;
  }

  if (url.origin === self.location.origin) {
    // Regle 3.
    if (url.pathname.startsWith('/assets/')) {
      event.respondWith(cacheFirst(request, CACHES.assets));
      return;
    }
    // Regle 4.
    if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      event.respondWith(cacheFirst(request, CACHES.shell));
      return;
    }
    // Regle 8 : reste meme origine non liste, reseau sans repli.
    return;
  }

  // Regles 5 et 6 : aucune interception des API, voir SERVICE_WORKER.md 7.
  if (API_HOSTS.has(url.hostname)) {
    return;
  }
  // Regle 7 : le fond de carte (OpenStreetMap, sept jours, `tiles`) et le radar (RainViewer, un quart d'heure,
  // `radar`), chacun dans son cache (tileCache.ts, le meme module que le calque de carte de la page).
  const tilePolicy = tilePolicyFor(url.hostname);
  if (tilePolicy !== null) {
    event.respondWith(cacheFirstWithExpiry(request, tilePolicy));
    return;
  }
  // Regle 8 : tout le reste, reseau sans repli.
});
