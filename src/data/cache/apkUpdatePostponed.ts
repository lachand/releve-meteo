/*
 * La derniere version de l'application que l'utilisateur a repoussee (« Plus tard »), pour ne pas
 * lui redire la meme chose a chaque ouverture : le bandeau ne revient que pour une version plus
 * recente. Une cle a part, comme le dernier lieu : ce n'est pas un reglage, rien n'est irremplacable
 * ici, donc rien n'entre dans la sauvegarde ; la purge des donnees locales l'efface.
 */

const STORAGE_KEY = 'meteo-fr:apk-update-postponed';
const MAX_VERSION_CODE = 2_100_000_000;

// Repli en memoire quand localStorage est indisponible (mode prive strict, quota).
let memoryFallback: number | null = null;

function readableCode(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= MAX_VERSION_CODE
    ? value
    : null;
}

/** Le numero de la version repoussee, ou null si aucune (ou si la valeur gardee est illisible). */
export function readPostponedApk(): number | null {
  if (memoryFallback !== null) {
    return memoryFallback;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? null : readableCode(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writePostponedApk(code: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(code));
    memoryFallback = null;
  } catch {
    memoryFallback = code;
  }
}

/** Oublie la version repoussee, y compris la copie gardee en memoire quand le stockage est ferme. */
export function clearPostponedApk(): void {
  memoryFallback = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Rien a effacer : le stockage est ferme, la copie en memoire l'est deja.
  }
}

/** Reinitialise le repli memoire. Utilise par les tests. */
export function resetMemoryPostponedApkForTests(): void {
  memoryFallback = null;
}
