import { createContext, useContext } from 'react';
import { DEFAULT_DESIGN_DIRECTION } from '../domain/designDirections';
import type { DesignDirection } from '../domain/designDirections';

/**
 * La direction visuelle en cours, pour les rares composants dont le contenu change avec elle : les icones
 * (une famille par direction) et les actions de l'en-tete qui portent leur nom en toutes lettres. Tout le
 * reste de l'aspect est du CSS (styles/directions.css) et ne passe pas par ici.
 *
 * Sans fournisseur (un composant essaye seul), c'est le carnet : son rendu est celui d'origine.
 */
export const DirectionContext = createContext<DesignDirection>(DEFAULT_DESIGN_DIRECTION);

export function useDirection(): DesignDirection {
  return useContext(DirectionContext);
}
