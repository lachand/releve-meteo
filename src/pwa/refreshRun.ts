import { readRefreshState, saveRefreshRecord } from '../data/cache/refreshStore';
import { getForecast } from '../data/forecastRepository';
import { MODEL_ORDER } from '../domain/models';
import { refreshPlaces } from '../domain/refresh';
import type { RefreshRecord } from '../domain/refresh';
import type { WatchEntry } from '../domain/watch';

/*
 * Actualisation des previsions application fermee : pour chaque lieu veille (favoris d'abord, cinq au plus),
 * la lecture de la page est refaite et gardee dans son cache. A l'ouverture, l'ecran est deja a jour et
 * n'attend aucune requete. Aucun acces au service worker ici : testable tel quel.
 *
 * Prudente avec le quota gratuit du service : elle s'arrete a la premiere limite d'appels ou au premier
 * echec de reseau (les lieux suivants echoueraient de meme, et une rafale hors ligne vide la batterie),
 * et la veille suivante reessaiera. Une reponse illisible d'un lieu ne bloque pas les autres.
 */

export interface RefreshRun {
  /** Pourquoi rien n'a ete lu : actualisation coupee par l'utilisateur, ou aucun lieu a actualiser. */
  readonly skipped: 'off' | 'no-places' | null;
  readonly tried: number;
  readonly ok: number;
  /** Le service a demande d'attendre : la limite d'appels est atteinte. */
  readonly limited: boolean;
}

/** Ces echecs touchent tous les lieux de la meme facon : inutile d'insister. */
const STOPPING_FAILURES: ReadonlySet<string> = new Set([
  'rate_limited',
  'network',
  'timeout',
  'aborted',
  'server_error',
]);

export async function refreshWatchedForecasts(
  entries: readonly WatchEntry[],
  now: Date,
  source: RefreshRecord['source'],
): Promise<RefreshRun> {
  const { hours } = await readRefreshState();
  if (hours === 0) {
    return { skipped: 'off', tried: 0, ok: 0, limited: false };
  }
  const places = refreshPlaces(entries.map((entry) => entry.place));
  if (places.length === 0) {
    return { skipped: 'no-places', tried: 0, ok: 0, limited: false };
  }
  let tried = 0;
  let ok = 0;
  let limited = false;
  for (const place of places) {
    tried += 1;
    const result = await getForecast({ place, models: MODEL_ORDER, forceRefresh: true, now });
    // Une copie perimee servie a la place n'est pas une lecture : la page la dira datee.
    if (result.ok && !result.value.stale) {
      ok += 1;
      continue;
    }
    const failure = result.ok ? result.value.failure : result.failure;
    if (failure !== undefined && STOPPING_FAILURES.has(failure.kind)) {
      limited = failure.kind === 'rate_limited';
      break;
    }
  }
  await saveRefreshRecord({ atMs: now.getTime(), source, tried, ok, limited }, now);
  return { skipped: null, tried, ok, limited };
}
