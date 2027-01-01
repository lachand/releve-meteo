import { describe, expect, it } from 'vitest';
import { PARTS, SHEETS, part } from './parts';

/*
 * Les reperes `data-part` et `data-sheet` sont le contrat entre le balisage et les feuilles de structure des
 * directions. Un repere qui n'existe plus dans le balisage rend sa regle CSS morte ; un repere pose dans le
 * balisage et inconnu du registre echappe aux essais. Ici les trois listes (registre, balisage, feuilles)
 * doivent dire la meme chose.
 */

const MARKUP = import.meta.glob(['./**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Readonly<Record<string, string>>;

const STRUCTURE = import.meta.glob('./styles/structure/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Readonly<Record<string, string>>;

function usedInMarkup(pattern: RegExp): ReadonlySet<string> {
  const found = new Set<string>();
  for (const source of Object.values(MARKUP)) {
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined) {
        found.add(match[1]);
      }
    }
  }
  return found;
}

function usedInStyles(attribute: 'data-part' | 'data-sheet'): ReadonlySet<string> {
  const found = new Set<string>();
  const pattern = new RegExp(`\\[${attribute}=['"]([a-z-]+)['"]\\]`, 'g');
  for (const css of Object.values(STRUCTURE)) {
    for (const match of css.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(pattern)) {
      if (match[1] !== undefined) {
        found.add(match[1]);
      }
    }
  }
  return found;
}

describe('reperes des directions (ui/parts.ts)', () => {
  it('part() rend l attribut a poser sur l element', () => {
    expect(part('sheet')).toEqual({ 'data-part': 'sheet' });
  });

  it('lit le balisage et les feuilles de structure (le test ne passe pas a vide)', () => {
    expect(Object.keys(MARKUP).length).toBeGreaterThan(50);
    expect(Object.keys(STRUCTURE)).toHaveLength(4);
  });

  it('le registre n a pas de doublon', () => {
    expect(new Set(PARTS).size).toBe(PARTS.length);
    expect(new Set(SHEETS).size).toBe(SHEETS.length);
  });

  it('chaque repere du registre est pose dans le balisage', () => {
    const placed = usedInMarkup(/part\('([a-z-]+)'\)|data-part="([a-z-]+)"/g);
    // La seconde alternative est captee par le groupe 2 : on les reunit.
    const both = new Set<string>(placed);
    for (const source of Object.values(MARKUP)) {
      for (const match of source.matchAll(/data-part="([a-z-]+)"/g)) {
        if (match[1] !== undefined) {
          both.add(match[1]);
        }
      }
    }
    const missing = PARTS.filter((name) => !both.has(name));
    expect(missing).toEqual([]);
  });

  it('chaque data-part ecrit dans une feuille de structure est dans le registre', () => {
    const known = new Set<string>(PARTS);
    const unknown = [...usedInStyles('data-part')].filter((name) => !known.has(name));
    expect(unknown).toEqual([]);
  });

  it('chaque data-sheet ecrit dans une feuille de structure est dans le registre', () => {
    const known = new Set<string>(SHEETS);
    const unknown = [...usedInStyles('data-sheet')].filter((name) => !known.has(name));
    expect(unknown).toEqual([]);
  });

  it('chaque feuillet du registre est pose dans le balisage', () => {
    const placed = new Set<string>();
    for (const source of Object.values(MARKUP)) {
      for (const match of source.matchAll(/(?:data-sheet|sheet)=(?:"|\{')([a-z-]+)/g)) {
        if (match[1] !== undefined) {
          placed.add(match[1]);
        }
      }
    }
    expect(SHEETS.filter((name) => !placed.has(name))).toEqual([]);
  });
});
