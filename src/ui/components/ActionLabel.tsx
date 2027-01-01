import type { ReactNode } from 'react';
import { DIRECTION_TRAITS } from '../designDirections';
import { useDirection } from '../directionContext';
import { part } from '../parts';

/**
 * Le nom d'une action de l'en-tete, ecrit a cote de son icone dans les directions qui le veulent (la gazette,
 * le lisible : des mots, pas des icones seules). Decoratif : le bouton garde son `aria-label`, qui est son
 * nom pour un lecteur d'ecran ; dans les autres directions, rien n'est rendu.
 */
export function ActionLabel({ children }: { readonly children: ReactNode }) {
  if (!DIRECTION_TRAITS[useDirection()].actionLabels) {
    return null;
  }
  return (
    <span {...part('action-label')} aria-hidden="true">
      {children}
    </span>
  );
}
