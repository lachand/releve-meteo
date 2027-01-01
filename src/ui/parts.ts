/*
 * Reperes de structure : les seuls points d'accroche que les directions visuelles (styles/directions.css)
 * ont dans la page. Les classes des feuilles de style de composant sont hachees et ne se visent pas de
 * l'exterieur ; un repere `data-part` est un nom stable, ecrit ici une fois.
 *
 * Un repere ne change rien a l'aspect du carnet, la direction d'origine : aucune regle ne le cible. Il dit
 * seulement ce qu'est l'element (l'en-tete, la barre d'onglets, un feuillet), pour qu'une direction puisse
 * le placer, le redimensionner ou le redessiner sans que le composant connaisse les directions.
 *
 * Deux essais tiennent la liste : chaque repere ecrit dans directions.css existe ici, et chaque repere d'ici
 * est pose quelque part dans src/ui (ui/parts.test.ts).
 */
export const PARTS = [
  'page',
  'masthead',
  'brand',
  'actions',
  'search',
  'buttons',
  'action',
  'action-label',
  'place',
  'place-name',
  'place-meta',
  'dateline',
  'tabs',
  'tablist',
  'tab',
  'tab-icon',
  'tab-name',
  'tab-label',
  'settings',
  'main',
  'stack',
  'sheet',
  'sheet-head',
  'sheet-title',
  'now-main',
  'now-temperature',
  'now-readings',
  'now-margin',
  'stamp',
  'footer',
] as const;

export type Part = (typeof PARTS)[number];

/**
 * Feuillets que les directions traitent a part (`data-sheet`) : le feuillet « Maintenant », qui est le
 * grand chiffre de la page, n'est pas un feuillet comme les autres ; un feuillet « large » porte un
 * contenu qui ne tient pas dans une demi-largeur (un tableau, une liste de jours) ; un feuillet
 * « repliable » (`fold`) peut devenir aussi haut que la page une fois ouvert. Les directions qui rangent
 * les feuillets en colonnes (console, gazette, ciel) laissent les trois sur toute la largeur : un bloc
 * insecable plus haut que la moitie de la pile rend l'equilibrage des colonnes de Chromium tres lent
 * (7 s a chaque mise en page dans la vue Fiabilite), et un accordeon qui s'ouvre ne doit pas faire
 * sauter les autres feuillets d'une colonne a l'autre.
 */
export const SHEETS = ['now', 'wide', 'fold'] as const;

export type Sheet = (typeof SHEETS)[number];

/** Attribut a poser sur un element : `<header {...part('masthead')}>`. */
export function part(name: Part): { readonly 'data-part': Part } {
  return { 'data-part': name };
}
