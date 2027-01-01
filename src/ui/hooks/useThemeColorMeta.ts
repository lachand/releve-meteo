import { useEffect } from 'react';
import type { DesignDirection } from '../../domain/designDirections';
import type { Preferences } from '../../domain/types';
import { watchPageBackground } from './pageBackground';

/*
 * La couleur de la barre du navigateur (Chrome sur mobile, application web installee) suit le fond de la page.
 * index.html en declare deux, une par theme du systeme, toutes deux pour le carnet : avec un theme choisi dans
 * les reglages, ou une autre direction visuelle, elles seraient fausses. La page les reecrit avec la couleur
 * reelle de son fond. Les deux balises recoivent la meme couleur : le navigateur choisit encore la balise selon
 * le systeme, mais la couleur est celle de la page.
 *
 * Avant le montage de l'application, ce sont les valeurs de index.html qui valent : sur un theme ou une
 * direction choisis, la barre change donc une fois, au montage (le script de pre-peinture ne peint que la page).
 */
export function useThemeColorMeta(theme: Preferences['theme'], direction: DesignDirection): void {
  useEffect(
    () =>
      watchPageBackground((hex) => {
        for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
          meta.content = hex;
        }
      }),
    // `theme` et `direction` ne servent pas dans le corps : un changement de reglage relit la couleur.
    [theme, direction],
  );
}
