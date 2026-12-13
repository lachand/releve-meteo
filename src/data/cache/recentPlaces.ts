import { RECENT_PLACES_KEPT } from '../../domain/recentPlaces';
import type { Place } from '../../domain/types';
import { isStoredPlace } from './lastPlace';

/*
 * Les lieux ouverts ces derniers temps. Une cle a part, comme le dernier lieu : ce n'est pas un
 * reglage, une lecture ratee ne doit jamais toucher aux favoris, et rien n'est irremplacable ici,
 * donc rien n'entre dans la sauvegarde.
 */

const STORAGE_KEY = 'meteo-fr:recent-places';

// Repli en memoire quand localStorage est indisponible (mode prive strict, quota).
let memoryFallback: readonly Place[] | null = null;

/** Une entree mal formee est ecartee seule, un lieu present deux fois ne compte qu'une fois. */
function readablePlaces(value: unknown): readonly Place[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const item of value as unknown[]) {
    if (isStoredPlace(item) && !seen.has(item.id)) {
      seen.add(item.id);
      places.push(item);
    }
  }
  return places.slice(0, RECENT_PLACES_KEPT);
}

export function readRecentPlaces(): readonly Place[] {
  if (memoryFallback !== null) {
    return memoryFallback;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? [] : readablePlaces(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function writeRecentPlaces(places: readonly Place[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(places));
    memoryFallback = null;
  } catch {
    memoryFallback = places;
  }
}

/** Vide la liste, y compris la copie gardee en memoire quand le stockage est ferme. */
export function clearRecentPlaces(): void {
  writeRecentPlaces([]);
}

/** Reinitialise le repli memoire. Utilise par les tests. */
export function resetMemoryRecentPlacesForTests(): void {
  memoryFallback = null;
}
