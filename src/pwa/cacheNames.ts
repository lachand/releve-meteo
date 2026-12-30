/**
 * Noms et constantes de cache partages entre le service worker (bundle
 * separe, voir SERVICE_WORKER.md section 2) et le code cote page qui gere
 * le quota de stockage (`pwa/storage.ts`) et garde les tuiles de carte
 * (`pwa/tileCache.ts`). Les caches de tuiles sont volontairement versionnes
 * a la main, jamais sur `__BUILD_ID__` : ils doivent survivre aux
 * deploiements (section 2).
 */
export const CACHE_PREFIX = 'meteo-fr';

/**
 * Le fond de carte (OpenStreetMap). Il ne change pas d'un jour a l'autre : on le garde sept jours sans
 * retourner au reseau (la politique d'usage des tuiles d'OpenStreetMap demande de garder les tuiles
 * localement selon l'en-tete d'expiration, ou sept jours au moins) et, quand le reseau manque, on sert
 * la copie meme perimee. Le plafond tient plusieurs semaines de navigation sur les zones regardees.
 */
export const TILES_CACHE_NAME = `${CACHE_PREFIX}-tiles-v1`;
export const BASE_TILE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const BASE_TILE_MAX_ENTRIES = 1500;

/**
 * Les images du radar (RainViewer) : une adresse par image et par instant, qui ne servira plus une heure
 * plus tard. Un cache a part, petit et court, pour qu'elles ne chassent jamais le fond de carte (elles le
 * faisaient dans l'ancien cache unique de 300 entrees).
 */
export const RADAR_CACHE_NAME = `${CACHE_PREFIX}-radar-v1`;
export const RADAR_TILE_TTL_MS = 15 * 60 * 1000;
export const RADAR_TILE_MAX_ENTRIES = 300;

/** Sous pression de stockage (plus de 80 % du quota) : on garde ce nombre de tuiles du fond de carte, le radar est vide. */
export const BASE_TILE_PRESSURE_ENTRIES = 600;
