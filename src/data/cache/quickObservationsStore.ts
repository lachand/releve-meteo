import { isQuickObservation } from '../../domain/quickObservation';
import type { QuickObservation } from '../../domain/quickObservation';

/*
 * Vos observations rapides (« il pleut ici »), sur cet appareil. Une cle a part, pas dans les
 * preferences : ce sont vos temoignages, pas un reglage, et une lecture ratee ne doit jamais toucher
 * aux favoris. Elles sont dans la sauvegarde (backup.ts) : rien ne peut les recalculer, et ce que
 * disaient les modeles a ce moment-la ne se relit plus.
 */

const STORAGE_KEY = 'meteo-fr:quick-observations';

// Repli en memoire quand localStorage est indisponible (mode prive strict, quota).
let memoryFallback: readonly QuickObservation[] | null = null;

export function readQuickObservations(): readonly QuickObservation[] {
  if (memoryFallback !== null) {
    return memoryFallback;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    // Un enregistrement abime est ecarte seul, jamais toute la liste.
    return Array.isArray(parsed) ? parsed.filter(isQuickObservation) : [];
  } catch {
    return [];
  }
}

export function writeQuickObservations(observations: readonly QuickObservation[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(observations));
    memoryFallback = null;
  } catch {
    memoryFallback = observations;
  }
}

/** Oublie les observations : « Purger les donnees locales » efface aussi ce que l'utilisateur a saisi. */
export function clearQuickObservations(): void {
  memoryFallback = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Stockage ferme : il n'y a rien d'ecrit a retirer, la copie en memoire est deja videe.
  }
}

/** Reinitialise le repli memoire. Utilise par les tests. */
export function resetMemoryQuickObservationsForTests(): void {
  memoryFallback = null;
}
