import { describe, expect, it } from 'vitest';
import tokensCss from './tokens.css?raw';

/*
 * Lecture rapide : l'echelle de texte agrandie ne vaut que pour l'accueil. Mesures du 1er janvier : posee sur
 * `:root`, elle agrandissait toute la page. A 380 px « Modeles » passait de 7 691 a 9 610 px de haut, les
 * libelles de la barre d'onglets (20 px) debordaient de leur onglet a toutes les largeurs de telephone, et a
 * 320 px le bouton de localisation sortait de l'ecran de 32 px. L'echelle est donc posee sur la vue montree
 * (`<main data-vue>`) quand c'est l'accueil, et nulle part ailleurs : l'en-tete, la barre d'onglets, les
 * reglages et les autres vues gardent celle de la lecture complete.
 */

const HOME_VIEWS = ['jour', 'accueil'] as const;
const STEPS = ['--pas-s', '--pas-m', '--pas-l'] as const;

interface Rule {
  readonly selectors: readonly string[];
  readonly body: string;
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function readingRules(): readonly Rule[] {
  const rules: Rule[] = [];
  for (const match of withoutComments(tokensCss).matchAll(
    /([^{}]*data-lecture='rapide'[^{}]*)\{([^}]*)\}/g,
  )) {
    const [, selectorList, body] = match;
    if (selectorList !== undefined && body !== undefined) {
      rules.push({
        selectors: selectorList.split(',').map((selector) => selector.trim().replace(/\s+/g, ' ')),
        body,
      });
    }
  }
  return rules;
}

function declarations(body: string): Readonly<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const match of withoutComments(body).matchAll(/(--[a-z0-9-]+|font-size):\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) {
      result[name] = value.trim();
    }
  }
  return result;
}

function rootDeclarations(): Readonly<Record<string, string>> {
  const start = tokensCss.indexOf(':root {');
  return declarations(tokensCss.slice(start, tokensCss.indexOf('}', start)));
}

function rem(value: string | undefined): number {
  const match = /^([0-9.]+)rem$/.exec(value ?? '');
  if (match?.[1] === undefined) {
    throw new Error(`valeur en rem attendue : ${String(value)}`);
  }
  return Number(match[1]);
}

describe('echelle de texte de la lecture rapide', () => {
  const rules = readingRules();

  it('ne cible que l accueil : aucune regle sur la racine ni sur une autre vue', () => {
    expect(rules.length).toBeGreaterThan(0);
    const selectors = rules.flatMap((rule) => rule.selectors);
    expect([...selectors].sort()).toEqual(
      HOME_VIEWS.map((view) => `:root[data-lecture='rapide'] [data-vue='${view}']`).sort(),
    );
  });

  it('agrandit les trois pas du corps de texte, et le corps lui-meme', () => {
    const base = rootDeclarations();
    for (const rule of rules) {
      const declared = declarations(rule.body);
      expect(Object.keys(declared).sort()).toEqual(['font-size', ...STEPS].sort());
      for (const step of STEPS) {
        expect(rem(declared[step]), step).toBeGreaterThan(rem(base[step]));
      }
      // Le corps de texte est herite : sans cette ligne la variable changerait, mais pas le texte.
      expect(declared['font-size']).toBe('var(--pas-m)');
    }
  });
});
