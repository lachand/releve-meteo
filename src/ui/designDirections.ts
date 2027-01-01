import type { DesignDirection } from '../domain/designDirections';

/**
 * Nom et description des directions visuelles, tels que les reglages les montrent. Les identifiants
 * (domain/designDirections.ts) sont ceux de `data-direction` (styles/directions.css).
 */
export const DIRECTION_TEXTS: Readonly<
  Record<DesignDirection, { readonly name: string; readonly description: string }>
> = {
  carnet: {
    name: 'Carnet',
    description:
      'Papier crème, encre bleu-noir, titres en Garamond, onglets de classeur : le carnet du météorologue, l’aspect d’origine.',
  },
  console: {
    name: 'Console',
    description:
      'Poste de pilotage dense : tuiles sur une grille, rail d’icônes à gauche, traits fins, chiffres en chasse fixe.',
  },
  gazette: {
    name: 'Gazette',
    description:
      'Le bulletin de presse : noir, blanc et un rouge, titres en Playfair, rubriques en texte, aucune icône.',
  },
  ciel: {
    name: 'Ciel',
    description:
      'Douce et arrondie, aux couleurs du ciel : cartes très arrondies, barre flottante en bas, chiffre géant et fin.',
  },
  lisible: {
    name: 'Lisible',
    description:
      'Grand format et contraste maximal : gros caractères, gros boutons avec un mot, une valeur par ligne.',
  },
};

/**
 * Les icones d'une direction. Le carnet garde ses glyphes d'en-tete (★ ☆ ⚙) et ses pictogrammes au trait fin
 * arrondi ; la console les dessine au trait carre ; le ciel en deux tons, a plat ; la gazette n'en a aucune
 * (des mots) ; le lisible reprend le trait arrondi, mais epais.
 */
export type IconFamily = 'glyphe' | 'fin' | 'carre' | 'doux' | 'aucune';

export interface DirectionTraits {
  readonly icons: IconFamily;
  /** Epaisseur du trait des icones au trait, sur la grille de 24. */
  readonly stroke: number;
  /** Les actions de l'en-tete (favori, partager, imprimer, reglages) portent leur nom a cote de l'icone. */
  readonly actionLabels: boolean;
}

export const DIRECTION_TRAITS: Readonly<Record<DesignDirection, DirectionTraits>> = {
  carnet: { icons: 'glyphe', stroke: 1.6, actionLabels: false },
  console: { icons: 'carre', stroke: 1.5, actionLabels: false },
  gazette: { icons: 'aucune', stroke: 1.6, actionLabels: true },
  ciel: { icons: 'doux', stroke: 2, actionLabels: false },
  lisible: { icons: 'fin', stroke: 2.4, actionLabels: true },
};
