/*
 * Les blocs de jetons de chaque direction visuelle, lus dans tokens.css (le carnet) et directions.css (les
 * autres). Pour les essais seulement : aucune page ne l'importe.
 *
 * Une direction s'ecrit en trois blocs : clair, sombre automatique (le systeme est sombre et le theme n'est
 * pas force au clair) et sombre force (`data-theme='dark'`). Chacun porte aussi le selecteur de l'apercu des
 * reglages (`[data-preview-direction]`), qui reprend les memes jetons sur un petit element.
 */
import { DESIGN_DIRECTIONS } from '../../domain/designDirections';
import type { DesignDirection } from '../../domain/designDirections';
import { parseCssRules } from './cssRules';
import type { CssRule } from './cssRules';
import directionsCss from './directions.css?raw';
import tokensCss from './tokens.css?raw';

export const DARK_AUTO_MEDIA = 'screen and (prefers-color-scheme: dark)';
export const DARK_FORCED_MEDIA = 'screen';

export type Mode = 'light' | 'darkAuto' | 'darkForced';
export const MODES: readonly Mode[] = ['light', 'darkAuto', 'darkForced'];

const RULES: readonly CssRule[] = [...parseCssRules(tokensCss), ...parseCssRules(directionsCss)];

/** Le carnet est l'aspect d'origine, sur `:root` sans attribut ; les autres portent `data-direction`. */
function root(direction: DesignDirection): string {
  return direction === 'carnet' ? ':root' : `:root[data-direction='${direction}']`;
}

export interface BlockSelectors {
  readonly page: string;
  readonly preview: string;
  readonly media: string | null;
}

export function selectorsOf(direction: DesignDirection, mode: Mode): BlockSelectors {
  const base = root(direction);
  const preview = `[data-preview-direction='${direction}']`;
  switch (mode) {
    case 'light':
      return { page: base, preview, media: null };
    case 'darkAuto':
      return {
        page: `${base}:not([data-theme='light'])`,
        preview: `:root:not([data-theme='light']) ${preview}`,
        media: DARK_AUTO_MEDIA,
      };
    case 'darkForced':
      return {
        page: direction === 'carnet' ? ":root[data-theme='dark']" : `${base}[data-theme='dark']`,
        preview: `:root[data-theme='dark'] ${preview}`,
        media: DARK_FORCED_MEDIA,
      };
  }
}

/** Le bloc d'une direction dans un mode : il doit y en avoir exactement un. */
export function blockOf(direction: DesignDirection, mode: Mode): CssRule {
  const { page, media } = selectorsOf(direction, mode);
  const found = RULES.filter(
    (rule) =>
      rule.media === media && rule.selectors.includes(page) && '--papier' in rule.declarations,
  );
  if (found.length !== 1) {
    throw new Error(`${found.length} bloc(s) pour ${direction} (${mode}) : ${page}`);
  }
  return found[0] as CssRule;
}

/** Les jetons dont la valeur est une couleur hexadecimale (`--encre: #1c2733`), en minuscules. */
export function hexTokens(rule: CssRule): Readonly<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(rule.declarations)) {
    if (name.startsWith('--') && /^#[0-9a-fA-F]{6}$/.test(value)) {
      result[name.slice(2)] = value.toLowerCase();
    }
  }
  return result;
}

export const ALL_DIRECTIONS: readonly DesignDirection[] = DESIGN_DIRECTIONS;
export const OTHER_DIRECTIONS: readonly DesignDirection[] = DESIGN_DIRECTIONS.filter(
  (direction) => direction !== 'carnet',
);

export { directionsCss, tokensCss };
