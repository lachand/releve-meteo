/*
 * Les couleurs des widgets d'Android pour chaque style visuel, en clair et en sombre. Les widgets sont dessines
 * en Kotlin, hors de la page : ils ne lisent pas le CSS. Leurs couleurs sont donc un fichier genere
 * (android/.../WidgetLookData.kt) a partir des jetons de tokens.css et de directions.css, jamais recopiees a la
 * main. Pour les essais seulement : aucune page ne l'importe.
 *
 * Chaque role a son jeton : le papier, le fond de la colonne du jour, les filets, l'encre, l'encre faible, le
 * filet de marge et l'alerte viennent des jetons de meme nom ; les sept teintes des pictogrammes viennent des
 * jetons --picto-*, comme sur la page. Deux exceptions, dites ici plutot que cachees :
 *  - la pluie ecrite (quantites, barres) garde la teinte de son pictogramme quand elle se lit comme du texte,
 *    sinon prend la couleur du modele AROME (un bleu plus profond) ;
 *  - le carnet garde a l'identique les trois couleurs des widgets d'avant les styles (colonne du jour, filets,
 *    pluie) et son alerte rouge de marge : rien ne change pour qui reste au carnet.
 */
import { DESIGN_DIRECTIONS } from '../../domain/designDirections';
import type { DesignDirection } from '../../domain/designDirections';
import { blockOf, hexTokens } from './themeBlocks';

export const WIDGET_LOOK_DATA_FILE =
  'android/app/src/main/kotlin/fr/releve/meteo/WidgetLookData.kt';

/** Les roles de couleur d'un widget, dans l'ordre des tableaux du fichier genere. */
export const WIDGET_ROLES = [
  'paper',
  'panel',
  'line',
  'ink',
  'faint',
  'margin',
  'alert',
  'rain',
  'sun',
  'moon',
  'cloud',
  'cloudDark',
  'drop',
  'flake',
  'bolt',
] as const;
export type WidgetRole = (typeof WIDGET_ROLES)[number];
export type WidgetColors = Readonly<Record<WidgetRole, string>>;

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Le contraste WCAG de deux couleurs hexadecimales (`#rrggbb`). */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Le contraste minimal d'un texte : 7:1 dans le style « lisible » (comme sur la page), 4,5:1 ailleurs. */
export function textTarget(direction: DesignDirection): number {
  return direction === 'lisible' ? 7 : 4.5;
}

/** Les couleurs du carnet des widgets d'avant les styles, gardees telles quelles (voir l'en-tete). */
const CARNET_LEGACY = {
  light: { panel: '#e8e0ce', line: '#d3cab5', rain: '#2f5d8a' },
  dark: { panel: '#1d2630', line: '#2b3642', rain: '#8db4db' },
} as const;

/** Tous les jetons de couleur d'un style dans un mode : le bloc sombre surcharge le bloc clair. */
function tokensOf(direction: DesignDirection, dark: boolean): Readonly<Record<string, string>> {
  const light = hexTokens(blockOf(direction, 'light'));
  return dark ? { ...light, ...hexTokens(blockOf(direction, 'darkForced')) } : light;
}

function token(tokens: Readonly<Record<string, string>>, name: string): string {
  const value = tokens[name];
  if (value === undefined) {
    throw new Error(`jeton --${name} absent`);
  }
  return value;
}

/** Le fond de la colonne du jour : du papier « haut » ou « creux », celui qui se detache le mieux du papier. */
function panelOf(tokens: Readonly<Record<string, string>>): string {
  const paper = token(tokens, 'papier');
  const high = token(tokens, 'papier-haut');
  const hollow = token(tokens, 'papier-creux');
  return contrast(hollow, paper) > contrast(high, paper) ? hollow : high;
}

/** Les couleurs d'un widget pour un style, en clair ou en sombre. */
export function widgetColors(direction: DesignDirection, dark: boolean): WidgetColors {
  const t = tokensOf(direction, dark);
  const paper = token(t, 'papier');
  const margin = token(t, 'marge');
  if (direction === 'carnet') {
    const legacy = CARNET_LEGACY[dark ? 'dark' : 'light'];
    return {
      paper,
      panel: legacy.panel,
      line: legacy.line,
      ink: token(t, 'encre'),
      faint: token(t, 'encre-faible'),
      margin,
      alert: margin,
      rain: legacy.rain,
      ...pictograms(t),
    };
  }
  const panel = panelOf(t);
  const target = textTarget(direction);
  const dropTone = token(t, 'picto-pluie');
  const dropReadsAsText =
    contrast(dropTone, paper) >= target && contrast(dropTone, panel) >= target;
  return {
    paper,
    panel,
    line: token(t, 'grille'),
    ink: token(t, 'encre'),
    faint: token(t, 'encre-faible'),
    margin,
    alert: token(t, 'alerte'),
    rain: dropReadsAsText ? dropTone : token(t, 'arome'),
    ...pictograms(t),
  };
}

function pictograms(
  t: Readonly<Record<string, string>>,
): Pick<WidgetColors, 'sun' | 'moon' | 'cloud' | 'cloudDark' | 'drop' | 'flake' | 'bolt'> {
  return {
    sun: token(t, 'picto-soleil'),
    moon: token(t, 'picto-lune'),
    cloud: token(t, 'picto-nuage'),
    cloudDark: token(t, 'picto-nuage-sombre'),
    drop: token(t, 'picto-pluie'),
    flake: token(t, 'picto-neige'),
    bolt: token(t, 'picto-eclair'),
  };
}

function argb(hex: string): string {
  return `0xFF${hex.slice(1).toUpperCase()}.toInt()`;
}

function arrayName(direction: DesignDirection, dark: boolean): string {
  return `${direction.toUpperCase()}_${dark ? 'DARK' : 'LIGHT'}`;
}

/** Le fichier Kotlin genere : un tableau de couleurs ARGB par style et par mode, dans l'ordre de WIDGET_ROLES. */
export function renderWidgetLookData(): string {
  const lines: string[] = [
    'package fr.releve.meteo',
    '',
    '/*',
    ' * FICHIER GENERE : ne pas le modifier a la main. Les couleurs des widgets pour chaque style visuel, lues dans',
    ' * src/ui/styles/tokens.css et directions.css par src/ui/styles/widgetLooks.ts. Pour le regenerer apres un',
    ' * changement de jeton :',
    ' *   UPDATE_WIDGET_LOOKS=1 npx vitest run tests/widgetLooks.test.ts',
    ' */',
    'internal object WidgetLookData {',
    "    /** Les roles de couleur, dans l'ordre des tableaux ci-dessous. */",
    `    val ROLES: List<String> = listOf(${WIDGET_ROLES.map((role) => `"${role}"`).join(', ')})`,
    '',
    "    /** Les couleurs (ARGB) d'un style dans un mode, ou null pour un style inconnu. */",
    '    fun colors(style: String, dark: Boolean): IntArray? =',
    '        when (style) {',
  ];
  for (const direction of DESIGN_DIRECTIONS) {
    lines.push(
      `            "${direction}" -> if (dark) ${arrayName(direction, true)} else ${arrayName(direction, false)}`,
    );
  }
  lines.push('            else -> null', '        }', '');
  for (const direction of DESIGN_DIRECTIONS) {
    for (const dark of [false, true]) {
      const colors = widgetColors(direction, dark);
      lines.push(`    private val ${arrayName(direction, dark)} =`, '        intArrayOf(');
      for (const role of WIDGET_ROLES) {
        lines.push(`            ${argb(colors[role])}, // ${role} ${colors[role]}`);
      }
      lines.push('        )', '');
    }
  }
  lines.pop();
  lines.push('}', '');
  return lines.join('\n');
}
