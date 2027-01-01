/*
 * La couleur du fond de la page, telle que le navigateur la calcule : c'est elle que les barres du systeme
 * (application Android) et la barre du navigateur (balises theme-color) doivent reprendre. Elle change avec le
 * theme (clair, sombre, ou celui du systeme) et avec la direction visuelle, donc on la relit au lieu de la
 * recopier dans une table qui se desynchroniserait des jetons de styles/.
 */

const CHANNEL = /^(?:rgba?)\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+))?\s*\)$/;

/**
 * « rgb(19, 25, 32) » (la couleur calculee d'un fond) en « #131920 ». null pour un fond transparent ou
 * translucide, ou pour tout ce qui n'est pas un rgb entier lisible : ce n'est pas la couleur de la page.
 */
export function cssColorToHex(css: string): string | null {
  const match = CHANNEL.exec(css.trim());
  if (match === null) {
    return null;
  }
  const alpha = match[4];
  if (alpha !== undefined && Number(alpha) !== 1) {
    return null;
  }
  let hex = '#';
  for (const index of [1, 2, 3]) {
    const value = Number(match[index]);
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      return null;
    }
    hex += value.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Rend la couleur du fond de la page a `apply`, tout de suite puis a chaque fois que le systeme change de theme
 * (le theme « automatique » le suit : la couleur change sans qu'aucun reglage change). Un fond qui n'est pas une
 * couleur lisible n'est pas rendu. Renvoie de quoi cesser d'ecouter.
 *
 * Un changement de reglage (theme, direction) se gere chez l'appelant : il rappelle cette fonction, car c'est
 * lui qui sait quand il a change.
 */
export function watchPageBackground(apply: (hex: string) => void): () => void {
  const report = (): void => {
    const hex = cssColorToHex(getComputedStyle(document.body).backgroundColor);
    if (hex !== null) {
      apply(hex);
    }
  };
  report();
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  media?.addEventListener('change', report);
  return () => media?.removeEventListener('change', report);
}
