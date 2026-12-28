import { useEffect } from 'react';
import type { Preferences } from '../../domain/types';
import { androidApp } from '../../pwa/androidApp';

/*
 * Dans l'application Android 15 et plus, les barres du systeme (heure, icones, geste de retour) sont
 * transparentes : ce qu'on voit derriere est une couleur peinte par l'application native, et seule la page
 * sait laquelle (son fond change avec le theme, clair ou sombre, choisi dans les reglages ou suivi du
 * systeme). Elle la dit au pont a chaque changement ; dans un navigateur, ou une version de l'application
 * qui ne sait pas peindre les barres, rien ne se passe.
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

/** Dit a l'application Android la couleur du fond de la page, pour les barres du systeme. */
export function useAndroidBars(theme: Preferences['theme']): void {
  useEffect(() => {
    const bridge = androidApp();
    if (bridge === null || bridge.setBarsColor === undefined) {
      return undefined;
    }
    const report = (): void => {
      const hex = cssColorToHex(getComputedStyle(document.body).backgroundColor);
      if (hex !== null) {
        bridge.setBarsColor?.(hex);
      }
    };
    report();
    // Le theme « automatique » suit le systeme : la couleur change sans que le reglage change.
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener('change', report);
    return () => media?.removeEventListener('change', report);
    // `theme` ne sert pas dans le corps : un changement de reglage relit la couleur (le fond a change).
  }, [theme]);
}
