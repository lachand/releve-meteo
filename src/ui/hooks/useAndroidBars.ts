import { useEffect } from 'react';
import type { DesignDirection } from '../../domain/designDirections';
import type { Preferences } from '../../domain/types';
import { androidApp } from '../../pwa/androidApp';
import { watchPageBackground } from './pageBackground';

/*
 * Dans l'application Android 15 et plus, les barres du systeme (heure, icones, geste de retour) sont
 * transparentes : ce qu'on voit derriere est une couleur peinte par l'application native, et seule la page
 * sait laquelle (son fond change avec le theme, clair ou sombre, choisi dans les reglages ou suivi du
 * systeme, et avec la direction visuelle). Elle la dit au pont a chaque changement ; dans un navigateur, ou
 * une version de l'application qui ne sait pas peindre les barres, rien ne se passe.
 */

/** Dit a l'application Android la couleur du fond de la page, pour les barres du systeme. */
export function useAndroidBars(theme: Preferences['theme'], direction: DesignDirection): void {
  useEffect(() => {
    const bridge = androidApp();
    if (bridge === null || bridge.setBarsColor === undefined) {
      return undefined;
    }
    return watchPageBackground((hex) => bridge.setBarsColor?.(hex));
    // `theme` et `direction` ne servent pas dans le corps : un changement de reglage relit la couleur (le fond
    // a change).
  }, [theme, direction]);
}
