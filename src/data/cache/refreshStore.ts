import { normalizeRefreshHours, normalizeRefreshRecord } from '../../domain/refresh';
import type { RefreshHours, RefreshRecord } from '../../domain/refresh';
import { getDataset, setDataset } from './datasetStore';

/*
 * Le rythme d'actualisation et la derniere actualisation menee en arriere-plan,
 * partages entre la page (qui recopie le reglage) et ce qui tourne sans elle :
 * le service worker et la page sans interface des widgets Android (qui notent
 * leur passage). Chacun relit l'etat juste avant d'ecrire et ne remplace que sa
 * part, comme watchStore.
 */

export interface RefreshState {
  readonly hours: RefreshHours;
  /** La derniere actualisation en arriere-plan, ou null : jamais menee, ou illisible. */
  readonly last: RefreshRecord | null;
}

const REFRESH_ID = 'state';
/** Jamais perime : l'etat n'est pas un cache. */
const NEVER = Number.MAX_SAFE_INTEGER;

export async function readRefreshState(): Promise<RefreshState> {
  const cached = await getDataset<unknown>('refresh', REFRESH_ID);
  const value =
    typeof cached?.value === 'object' && cached.value !== null && !Array.isArray(cached.value)
      ? (cached.value as Record<string, unknown>)
      : {};
  return {
    // Une valeur illisible vaut le rythme par defaut : jamais un « jamais » que personne n'a choisi.
    hours: normalizeRefreshHours(value.hours),
    last: normalizeRefreshRecord(value.last),
  };
}

async function write(state: RefreshState, now: Date): Promise<void> {
  await setDataset('refresh', REFRESH_ID, state, now.getTime(), NEVER);
}

/** Page : le rythme choisi. Ne touche pas a la derniere actualisation. */
export async function saveRefreshHours(hours: RefreshHours, now: Date): Promise<void> {
  const current = await readRefreshState();
  if (current.hours !== hours) {
    await write({ ...current, hours }, now);
  }
}

/** Service worker ou page des widgets : une actualisation vient d'etre menee. Ne touche pas au rythme. */
export async function saveRefreshRecord(record: RefreshRecord, now: Date): Promise<void> {
  const current = await readRefreshState();
  await write({ ...current, last: record }, now);
}
