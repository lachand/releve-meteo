import { describe, expect, it } from 'vitest';
import { parseCssRules } from '../cssRules';

/*
 * Garde-fous des feuilles de structure des directions (console, gazette, ciel, lisible) et des jetons de
 * directions.css. Un jeton qui n'existe pas ne fait AUCUNE erreur en CSS : la declaration qui l'emploie est
 * simplement ignoree (`padding: var(--esp-5)` sans `--esp-5` ne met aucune marge), et la page se deforme
 * sans message. Ici, chaque `var(--x)` sans valeur de repli doit nommer un jeton defini quelque part.
 */

// Le motif `../../**` ne rend pas les feuilles du dossier `styles` : on les nomme.
const SHEETS = import.meta.glob(['../../**/*.css', '../*.css', './*.css'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Readonly<Record<string, string>>;

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function definedProperties(): ReadonlySet<string> {
  const defined = new Set<string>();
  for (const css of Object.values(SHEETS)) {
    for (const match of withoutComments(css).matchAll(/(--[a-z0-9-]+)\s*:/g)) {
      const name = match[1];
      if (name !== undefined) {
        defined.add(name);
      }
    }
  }
  return defined;
}

// Les feuilles de structure sont celles de ce dossier (`./console.css`) ; les jetons sont dans `../directions.css`.
const IS_STRUCTURE = (name: string): boolean => name.startsWith('./');
// Classes globales de base.css : seules classes qu'une feuille de structure peut viser (les autres sont hachees).
const GLOBAL_CLASSES: ReadonlySet<string> = new Set(['eyebrow', 'unit', 'visually-hidden']);
const DIRECTION_SHEETS = Object.entries(SHEETS).filter(
  ([name]) => IS_STRUCTURE(name) || name.endsWith('/directions.css'),
);

describe('feuilles des directions : jetons et structure', () => {
  it('lit les feuilles de structure des quatre directions et directions.css', () => {
    const names = DIRECTION_SHEETS.map(([name]) => name.split('/').pop());
    expect(names.sort()).toEqual([
      'ciel.css',
      'console.css',
      'directions.css',
      'gazette.css',
      'lisible.css',
    ]);
  });

  it('chaque var(--x) sans repli nomme un jeton defini (un jeton absent annule la declaration en silence)', () => {
    const defined = definedProperties();
    expect(defined.has('--esp-4')).toBe(true);
    const unknown: string[] = [];
    let used = 0;
    for (const [name, css] of DIRECTION_SHEETS) {
      for (const match of withoutComments(css).matchAll(/var\(\s*(--[a-z0-9-]+)\s*\)/g)) {
        used += 1;
        const token = match[1];
        if (token !== undefined && !defined.has(token)) {
          unknown.push(`${name.split('/').pop()} : ${token}`);
        }
      }
    }
    expect(used).toBeGreaterThan(150);
    expect([...new Set(unknown)]).toEqual([]);
  });

  it('les espacements nommes suivent l echelle de tokens.css (pas de --esp-5, --esp-7...)', () => {
    const scale = new Set<string>();
    for (const [name, css] of Object.entries(SHEETS)) {
      if (!name.endsWith('/tokens.css')) {
        continue;
      }
      for (const match of withoutComments(css).matchAll(/(--esp-\d+)\s*:/g)) {
        if (match[1] !== undefined) {
          scale.add(match[1]);
        }
      }
    }
    expect([...scale].sort()).toEqual(
      ['--esp-1', '--esp-12', '--esp-2', '--esp-3', '--esp-4', '--esp-6', '--esp-8'].sort(),
    );
    const offenders: string[] = [];
    for (const [name, css] of DIRECTION_SHEETS) {
      for (const match of withoutComments(css).matchAll(/var\(\s*(--esp-\d+)/g)) {
        if (match[1] !== undefined && !scale.has(match[1])) {
          offenders.push(`${name.split('/').pop()} : ${match[1]}`);
        }
      }
    }
    expect([...new Set(offenders)]).toEqual([]);
  });

  it('les feuilles de structure ne valent qu a l ecran (l impression garde le carnet)', () => {
    const offenders: string[] = [];
    for (const [name, css] of DIRECTION_SHEETS) {
      if (!IS_STRUCTURE(name)) {
        continue;
      }
      const text = withoutComments(css).trim();
      if (!text.startsWith('@media screen {') || !text.endsWith('}')) {
        offenders.push(name.split('/').pop() ?? name);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('les feuilles de structure ne ciblent que des reperes (data-part, data-sheet, data-tab, data-action)', () => {
    // Une classe de composant est hachee par les modules CSS : la viser ne marcherait pas, ou par hasard.
    const offenders: string[] = [];
    for (const [name, css] of DIRECTION_SHEETS) {
      if (!IS_STRUCTURE(name)) {
        continue;
      }
      for (const match of withoutComments(css).matchAll(/([^{}@]+)\{/g)) {
        const selector = match[1] ?? '';
        const classes = [...selector.replace(/\[[^\]]*\]/g, '').matchAll(/\.([a-zA-Z_][\w-]*)/g)];
        if (classes.some((found) => !GLOBAL_CLASSES.has(found[1] ?? ''))) {
          offenders.push(`${name.split('/').pop()} : ${selector.trim().slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('les styles en colonnes laissent « Maintenant », les feuillets larges et repliables sur toute la largeur', () => {
    // Un feuillet insecable plus haut que la moitie de la pile rend l'equilibrage des colonnes de Chromium
    // 8 a 60 s plus lent (vue Fiabilite) : ceux qui peuvent devenir hauts traversent les colonnes.
    const columned: string[] = [];
    const lacking: string[] = [];
    for (const [path, css] of DIRECTION_SHEETS) {
      if (!IS_STRUCTURE(path)) {
        continue;
      }
      const rules = parseCssRules(css);
      if (!rules.some((rule) => rule.declarations['columns'] !== undefined)) {
        continue;
      }
      const direction = (path.split('/').pop() ?? path).replace('.css', '');
      columned.push(direction);
      const selector = `:root[data-direction='${direction}'] [data-part='stack'] > [data-sheet]`;
      const spans = rules.some(
        (rule) => rule.declarations['column-span'] === 'all' && rule.selectors.includes(selector),
      );
      if (!spans) {
        lacking.push(direction);
      }
    }
    expect(columned.sort()).toEqual(['ciel', 'console', 'gazette']);
    expect(lacking).toEqual([]);
  });
});
