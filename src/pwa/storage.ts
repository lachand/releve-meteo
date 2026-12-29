import { pruneExpiredForecasts } from '../data/cache/forecastStore';
import { BASE_TILE_PRESSURE_ENTRIES, RADAR_CACHE_NAME, TILES_CACHE_NAME } from './cacheNames';
import { trimCache } from './tileCache';

/**
 * Sous pression de stockage : le radar (une image par instant, qui ne servira plus) part en entier, et le fond
 * de carte est ramene a `BASE_TILE_PRESSURE_ENTRIES` tuiles, les plus recentes. Un refus du navigateur sur l'un
 * ne dispense pas de l'autre.
 */
async function trimTileCaches(): Promise<void> {
  if (typeof caches === 'undefined') {
    return;
  }
  try {
    await caches.delete(RADAR_CACHE_NAME);
  } catch {
    // Cache Storage refuse : le fond de carte est tout de meme plafonne.
  }
  await trimCache(TILES_CACHE_NAME, BASE_TILE_PRESSURE_ENTRIES);
}

/**
 * Efface les tuiles de carte gardees (caches `meteo-fr-tiles-v1`, le fond de carte, et `meteo-fr-radar-v1`, le
 * radar) : elles disent quelles zones l'utilisateur a regardees, donc « Purger les donnees locales » les
 * emporte, dans l'application Android comme dans le navigateur. Le cache de l'application (le shell) reste : ce
 * sont les fichiers du site, rien de personnel, et sans lui la page ne demarrerait plus hors ligne. Un
 * navigateur sans Cache Storage, ou qui le refuse, n'arrete pas la purge (il n'y a alors rien a effacer), et un
 * refus sur le premier cache n'empeche pas d'effacer le second.
 */
export async function clearTileCache(): Promise<void> {
  if (typeof caches === 'undefined') {
    return;
  }
  for (const name of [TILES_CACHE_NAME, RADAR_CACHE_NAME]) {
    try {
      await caches.delete(name);
    } catch {
      // Cache Storage refuse (mode prive, politique du navigateur) : la purge des autres donnees continue.
    }
  }
}

/**
 * A appeler au demarrage de l'application et apres chaque ecriture
 * importante (SERVICE_WORKER.md section 8). Ne fait rien tant que le
 * quota reste sous 80 % : la purge a un cout (re-telechargements) qui ne
 * se justifie que sous pression reelle.
 */
export async function ensureStorageHeadroom(now: number): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.storage?.estimate === undefined) {
    return;
  }
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  if (quota > 0 && usage / quota > 0.8) {
    await trimTileCaches();
    await pruneExpiredForecasts(now);
  }
}

let persistRequested = false;

/**
 * A appeler une seule fois, apres que l'utilisateur a enregistre son
 * premier favori (SERVICE_WORKER.md section 8) : demander a froid au
 * premier chargement est refuse par la plupart des navigateurs et
 * gaspille l'unique occasion. Les favoris arrivent au lot 5 ; cette
 * fonction est prete mais son site d'appel n'existe pas encore, cf.
 * BACKLOG.md "Ecarts constates".
 */
export async function requestPersistentStorageOnce(): Promise<void> {
  if (persistRequested) {
    return;
  }
  if (typeof navigator === 'undefined' || navigator.storage?.persist === undefined) {
    return;
  }
  persistRequested = true;
  await navigator.storage.persist();
}

/** Reinitialise le garde-fou d'appel unique. Utilise par les tests. */
export function resetPersistentStorageGuardForTests(): void {
  persistRequested = false;
}
