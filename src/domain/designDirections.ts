/*
 * Directions visuelles proposees dans les reglages (DESIGN.md section 10). Une direction n'est pas une
 * simple palette : elle change la mise en page, la navigation, la densite, la typographie, les icones et
 * les formes (ui/styles/directions.css), en clair et en sombre. Rien d'autre ne change : le moteur, les
 * donnees, leur provenance et les encodages de la section 5 de DESIGN.md sont les memes partout.
 *
 * Les identifiants sont la valeur stockee dans les preferences et l'attribut `data-direction` de <html> :
 * minuscules, sans accent. Le libelle et la description affiches sont dans ui/designDirections.ts.
 *
 * Les quatre directions d'un premier essai (atelier, ardoise, terre, contraste), qui ne changeaient que les
 * couleurs, n'ont jamais ete publiees : aucune valeur enregistree ne les porte, et une valeur inconnue
 * retombe de toute facon sur le carnet.
 */
export const DESIGN_DIRECTIONS = ['carnet', 'console', 'gazette', 'ciel', 'lisible'] as const;

export type DesignDirection = (typeof DESIGN_DIRECTIONS)[number];

/** L'aspect d'origine : aucun attribut sur <html>, ce sont les jetons de `:root` (styles/tokens.css). */
export const DEFAULT_DESIGN_DIRECTION: DesignDirection = 'carnet';

export function isDesignDirection(value: unknown): value is DesignDirection {
  return typeof value === 'string' && (DESIGN_DIRECTIONS as readonly string[]).includes(value);
}

/** La direction lue, ou celle d'origine pour toute autre valeur (enregistrement ancien ou abime). */
export function normalizeDesignDirection(value: unknown): DesignDirection {
  return isDesignDirection(value) ? value : DEFAULT_DESIGN_DIRECTION;
}
