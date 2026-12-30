/*
 * Les cartes d'explication du premier lancement que l'utilisateur a fermees, pour ne pas les lui
 * remontrer a chaque ouverture. Une cle a part, comme la version d'application repoussee : ce n'est pas
 * un reglage, rien n'est irremplacable ici, donc rien n'entre dans la sauvegarde ; la purge des donnees
 * locales l'efface, et les cartes reviennent alors comme au premier lancement.
 *
 * On garde la liste des cartes FERMEES, pas un drapeau « vu » : fermer une carte ne ferme pas les autres,
 * et une carte ajoutee un jour ne se montre qu'a qui ne l'a jamais fermee.
 */

const STORAGE_KEY = 'meteo-fr:welcome-closed';
const MAX_IDS = 16;
const MAX_ID_LENGTH = 32;

// Repli en memoire quand localStorage est indisponible (mode prive strict, quota).
let memoryFallback: readonly string[] | null = null;

/** Les identifiants lisibles d'une valeur gardee : courts, non vides, sans doublon, en nombre borne. */
function readableIds(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const ids: string[] = [];
  for (const entry of value) {
    if (
      ids.length < MAX_IDS &&
      typeof entry === 'string' &&
      entry.length > 0 &&
      entry.length <= MAX_ID_LENGTH &&
      !ids.includes(entry)
    ) {
      ids.push(entry);
    }
  }
  return ids;
}

/** Les cartes fermees, dans l'ordre ou elles l'ont ete ; vide sur un appareil neuf ou si la valeur gardee est illisible. */
export function readWelcomeClosed(): readonly string[] {
  if (memoryFallback !== null) {
    return memoryFallback;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? [] : readableIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function writeWelcomeClosed(ids: readonly string[]): void {
  const clean = readableIds(ids);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    memoryFallback = null;
  } catch {
    memoryFallback = clean;
  }
}

/** Oublie les cartes fermees, y compris la copie gardee en memoire quand le stockage est ferme. */
export function clearWelcomeClosed(): void {
  memoryFallback = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Rien a effacer : le stockage est ferme, la copie en memoire l'est deja.
  }
}

/** Reinitialise le repli memoire. Utilise par les tests. */
export function resetMemoryWelcomeForTests(): void {
  memoryFallback = null;
}
