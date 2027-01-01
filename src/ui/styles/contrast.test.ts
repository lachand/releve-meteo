import { describe, expect, it } from 'vitest';
import type { DesignDirection } from '../../domain/designDirections';
import { ALL_DIRECTIONS, blockOf, hexTokens } from './themeBlocks';
import type { Mode } from './themeBlocks';

/*
 * Contraste des jetons de couleur (WCAG 2.1, ROADMAP.md Z10), verifie par calcul sur les feuilles de style
 * elles-memes, dans chaque direction visuelle et dans les deux themes : 4,5:1 pour tout ce qui ecrit du
 * texte, 3:1 pour les traces de modele (element graphique, WCAG 1.4.11 ; un nom de modele en couleur n'est
 * compose qu'en grand corps, cf. tokens.css). La direction « lisible » promet davantage : 7:1 (AAA) pour
 * le texte et 4,5:1 pour les traces.
 */

type Palette = Readonly<Record<string, string>>;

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

/** La palette que l'utilisateur voit : le bloc clair, surcharge par le bloc sombre dans le theme sombre. */
function palette(direction: DesignDirection, theme: 'clair' | 'sombre'): Palette {
  const light = hexTokens(blockOf(direction, 'light'));
  return theme === 'clair' ? light : { ...light, ...hexTokens(blockOf(direction, 'darkForced')) };
}

const SURFACES = ['papier', 'papier-haut', 'papier-creux'] as const;
const TEXT_TOKENS = [
  'encre',
  'encre-faible',
  'marge',
  'alerte',
  'observe',
  'estime',
  'risque-faible',
  'risque-modere',
  'risque-fort',
] as const;
const MODEL_TOKENS = [
  'arome',
  'arome-france',
  'icon-d2',
  'arpege',
  'icon-eu',
  'ecmwf',
  'gfs',
] as const;

const TARGETS: Readonly<Record<DesignDirection, { text: number; model: number }>> = {
  carnet: { text: 4.5, model: 3 },
  console: { text: 4.5, model: 3 },
  gazette: { text: 4.5, model: 3 },
  ciel: { text: 4.5, model: 3 },
  lisible: { text: 7, model: 4.5 },
};

describe('contraste des jetons de couleur', () => {
  it('calcule le contraste WCAG comme la reference (noir sur blanc : 21:1)', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('garde le theme sombre automatique identique au theme sombre force, dans chaque direction', () => {
    const modes: readonly Mode[] = ['darkAuto', 'darkForced'];
    for (const direction of ALL_DIRECTIONS) {
      const [auto, forced] = modes.map((mode) => blockOf(direction, mode).declarations) as [
        Palette,
        Palette,
      ];
      expect(auto, direction).toEqual(forced);
    }
  });

  for (const direction of ALL_DIRECTIONS) {
    const target = TARGETS[direction];
    for (const theme of ['clair', 'sombre'] as const) {
      const colours = palette(direction, theme);

      it(`${direction}, theme ${theme} : tout texte atteint ${target.text}:1 sur chaque papier`, () => {
        for (const token of TEXT_TOKENS) {
          for (const surface of SURFACES) {
            const fg = colours[token];
            const bg = colours[surface];
            expect(fg, token).toBeDefined();
            expect(bg, surface).toBeDefined();
            expect(contrast(fg ?? '', bg ?? ''), `${token} sur ${surface}`).toBeGreaterThanOrEqual(
              target.text,
            );
          }
        }
      });

      it(`${direction}, theme ${theme} : chaque trace de modele atteint ${target.model}:1 sur chaque papier`, () => {
        for (const token of MODEL_TOKENS) {
          for (const surface of SURFACES) {
            expect(
              contrast(colours[token] ?? '', colours[surface] ?? ''),
              `${token} sur ${surface}`,
            ).toBeGreaterThanOrEqual(target.model);
          }
        }
      });
    }
  }
});
