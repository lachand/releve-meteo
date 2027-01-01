import { useEffect } from 'react';
import { DEFAULT_DESIGN_DIRECTION } from '../../domain/designDirections';
import type { DesignDirection } from '../../domain/designDirections';

/**
 * Applique la direction visuelle choisie dans les reglages sur `<html>` (styles/directions.css).
 * Le carnet, l'aspect d'origine, ne pose aucun attribut : ce sont les jetons de `:root`.
 */
export function useAppliedDirection(direction: DesignDirection): void {
  useEffect(() => {
    if (direction === DEFAULT_DESIGN_DIRECTION) {
      delete document.documentElement.dataset.direction;
    } else {
      document.documentElement.dataset.direction = direction;
    }
  }, [direction]);
}
