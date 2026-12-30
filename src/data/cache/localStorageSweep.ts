/*
 * Toute cle du stockage local que l'application a ecrite commence par `meteo-fr:`. « Purger les donnees
 * locales » balaie ce prefixe en dernier, apres les effacements propres a chaque module : une cle ajoutee
 * un jour sans que la purge la connaisse est effacee quand meme, et la page de confidentialite
 * (public/confidentialite.html) peut promettre que la purge efface tout. Les cles des autres applications
 * du meme navigateur ne sont jamais touchees.
 */

const PREFIX = 'meteo-fr:';

/** Retire du stockage local toute cle de l'application. Sans effet quand le stockage est ferme. */
export function clearAppLocalStorage(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key !== null && key.startsWith(PREFIX)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  } catch {
    // Stockage ferme (mode prive strict) : il n'y a rien d'ecrit a retirer.
  }
}
