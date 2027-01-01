import { describe, expect, it } from 'vitest';
import { DESIGN_DIRECTIONS } from '../../domain/designDirections';
import { parseCssRules } from './cssRules';
import {
  ALL_DIRECTIONS,
  OTHER_DIRECTIONS,
  blockOf,
  directionsCss,
  hexTokens,
  selectorsOf,
  tokensCss,
} from './themeBlocks';
import type { Mode } from './themeBlocks';

/*
 * Une direction visuelle est un jeu de jetons (styles/directions.css, DESIGN.md section 10). Ces essais
 * verifient que chacune est COMPLETE et ne change que ce qui peut changer : un jeton oublie heriterait du
 * carnet ou de la direction active, et une page a moitie habillee ne se voit qu'a l'usage.
 */

const MODES: readonly Mode[] = ['light', 'darkAuto', 'darkForced'];

/** Les jetons de couleur d'une direction : ceux du carnet, sauf la vigilance (couleurs officielles). */
const COLOUR_TOKENS = Object.keys(hexTokens(blockOf('carnet', 'light')))
  .filter((name) => !name.startsWith('vigilance-'))
  .sort();

/** Jetons de forme que chaque direction fixe dans son bloc clair (ils valent aussi en sombre). */
const SHAPE_TOKENS = [
  '--font-titre',
  '--font-corps',
  '--font-display',
  '--font-donnee',
  '--font-note',
  '--pas-xs',
  '--pas-s',
  '--pas-m',
  '--pas-l',
  '--pas-xl',
  '--pas-xxl',
  '--u',
  '--rayon',
  '--rayon-feuillet',
  '--filet',
  '--filet-encre',
  '--filet-marge',
  '--ombre-feuillet',
  '--carte-filtre',
  '--largeur-max',
] as const;
/** Les quatre jetons de police dont un texte a besoin : la premiere famille de chacun doit etre auto-hebergee. */
const FONT_TOKENS = [
  '--font-titre',
  '--font-corps',
  '--font-display',
  '--font-donnee',
  '--font-note',
] as const;
/** Ce qui change entre clair et sombre en dehors des couleurs. */
const MODE_TOKENS = ['--ombre-feuillet', '--carte-filtre'] as const;

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('directions visuelles : structure', () => {
  it('toutes les directions de la liste ont leurs trois blocs, aperçu compris', () => {
    for (const direction of ALL_DIRECTIONS) {
      for (const mode of MODES) {
        const rule = blockOf(direction, mode);
        const { page, preview } = selectorsOf(direction, mode);
        // Le meme bloc habille la page et l'apercu des reglages : une seule source pour les valeurs.
        expect(rule.selectors, `${direction} ${mode}`).toEqual(
          expect.arrayContaining([page, preview]),
        );
      }
    }
  });

  it('directions.css ne parle que des directions de la liste, et jamais du carnet (celui de tokens.css)', () => {
    const named = new Set(
      [...directionsCss.matchAll(/data-(?:preview-)?direction='([a-z]+)'/g)].map((m) => m[1]),
    );
    for (const name of named) {
      expect(DESIGN_DIRECTIONS as readonly (string | undefined)[], String(name)).toContain(name);
    }
    for (const direction of OTHER_DIRECTIONS) {
      expect(named.has(direction), direction).toBe(true);
    }
    // Les blocs du carnet (tokens.css) sont les seuls a porter son apercu.
    const carnetPreview = parseCssRules(directionsCss).filter((rule) =>
      rule.selectors.some((selector) => selector.includes("[data-preview-direction='carnet']")),
    );
    expect(carnetPreview).toEqual([]);
  });

  it('les blocs sombres automatique et force disent la meme chose', () => {
    for (const direction of ALL_DIRECTIONS) {
      expect(blockOf(direction, 'darkAuto').declarations, direction).toEqual(
        blockOf(direction, 'darkForced').declarations,
      );
    }
  });

  it('chaque bloc definit tous les jetons de couleur du carnet, et aucun autre', () => {
    expect(COLOUR_TOKENS.length).toBeGreaterThanOrEqual(30);
    for (const direction of ALL_DIRECTIONS) {
      for (const mode of MODES) {
        expect(
          Object.keys(hexTokens(blockOf(direction, mode))).sort(),
          `${direction} ${mode}`,
        ).toEqual(
          direction === 'carnet' && mode === 'light'
            ? [...COLOUR_TOKENS, ...VIGILANCE_TOKENS].sort()
            : COLOUR_TOKENS,
        );
      }
    }
  });

  it('chaque bloc clair fixe les jetons de forme, chaque bloc sombre ceux qui changent avec le theme', () => {
    for (const direction of ALL_DIRECTIONS) {
      const light = blockOf(direction, 'light').declarations;
      for (const token of SHAPE_TOKENS) {
        expect(light[token], `${direction} ${token}`).toBeDefined();
      }
      for (const mode of ['darkAuto', 'darkForced'] as const) {
        const dark = blockOf(direction, mode).declarations;
        for (const token of MODE_TOKENS) {
          expect(dark[token], `${direction} ${mode} ${token}`).toBeDefined();
        }
        expect(dark['color-scheme'], `${direction} ${mode}`).toBe('dark');
      }
      expect(light['color-scheme'], direction).toBe('light');
    }
  });

  it('seules les polices auto-hebergees servent, et chaque police employee existe en fichier', () => {
    const hosted = new Set(
      [
        ...`${tokensCss}\n${directionsCss}`.matchAll(
          /@font-face\s*\{[^}]*font-family:\s*'([^']+)'/g,
        ),
      ].map((m) => m[1]),
    );
    expect(hosted.size).toBeGreaterThanOrEqual(8);
    for (const direction of ALL_DIRECTIONS) {
      const light = blockOf(direction, 'light').declarations;
      for (const token of FONT_TOKENS) {
        const first = /^'([^']+)'/.exec(light[token] ?? '')?.[1];
        expect(hosted.has(first), `${direction} ${token} : ${light[token]}`).toBe(true);
      }
    }
  });

  it("l'observe est l'encre pleine et l'estime l'encre affaiblie, dans chaque direction et chaque theme", () => {
    for (const direction of ALL_DIRECTIONS) {
      for (const mode of MODES) {
        const colours = hexTokens(blockOf(direction, mode));
        expect(colours['observe'], `${direction} ${mode}`).toBe(colours['encre']);
        expect(colours['estime'], `${direction} ${mode}`).toBe(colours['encre-faible']);
      }
    }
  });

  it('les couleurs officielles de la vigilance ne sont redefinies par aucune direction', () => {
    const declared = parseCssRules(directionsCss).flatMap((rule) => Object.keys(rule.declarations));
    expect(declared.filter((name) => name.startsWith('--vigilance-'))).toEqual([]);
    const official = hexTokens(blockOf('carnet', 'light'));
    for (const name of VIGILANCE_TOKENS) {
      expect(official[name], name).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const mode of ['darkAuto', 'darkForced'] as const) {
      expect(
        Object.keys(hexTokens(blockOf('carnet', mode))).some((n) => n.startsWith('vigilance-')),
      ).toBe(false);
    }
  });

  it('la rose des vents reste une echelle : plus le vent est fort, plus le petale tranche sur le feuillet', () => {
    for (const direction of ALL_DIRECTIONS) {
      for (const mode of MODES) {
        const colours = hexTokens(blockOf(direction, mode));
        const sheet = colours['papier-haut'] ?? '';
        const steps = ['rose-1', 'rose-2', 'rose-3', 'rose-4'].map((name) =>
          contrast(colours[name] ?? '', sheet),
        );
        expect(steps, `${direction} ${mode}`).toEqual([...steps].sort((a, b) => a - b));
        expect(new Set(steps.map((step) => step.toFixed(2))).size, `${direction} ${mode}`).toBe(4);
      }
    }
  });

  it('le papier est un fond uni hors carnet, le filet de marge aussi disparait, et le carnet garde le sien', () => {
    const textures = parseCssRules(directionsCss).filter((rule) =>
      rule.selectors.some((selector) => selector.endsWith(' body')),
    );
    expect(textures).toHaveLength(1);
    expect(textures[0]?.selectors).toEqual([
      ":root[data-direction]:not([data-direction='carnet']) body",
    ]);
    expect(textures[0]?.declarations['background-image']).toBe('none');
    expect(blockOf('carnet', 'light').declarations['--filet-marge']).toMatch(/^1\.5px solid/);
    for (const direction of OTHER_DIRECTIONS) {
      expect(blockOf(direction, 'light').declarations['--filet-marge'], direction).toBe('none');
    }
  });

  it('les directions se distinguent vraiment : aucun jeu de surfaces ne se retrouve deux fois', () => {
    const seen = new Set<string>();
    for (const direction of ALL_DIRECTIONS) {
      for (const mode of ['light', 'darkForced'] as const) {
        const colours = hexTokens(blockOf(direction, mode));
        const key = ['papier', 'papier-haut', 'encre', 'marge']
          .map((name) => colours[name])
          .join('|');
        expect(seen.has(key), `${direction} ${mode}`).toBe(false);
        seen.add(key);
      }
    }
    expect(seen.size).toBe(ALL_DIRECTIONS.length * 2);
  });
});

const VIGILANCE_TOKENS = [
  'vigilance-verte',
  'vigilance-jaune',
  'vigilance-orange',
  'vigilance-rouge',
] as const;
