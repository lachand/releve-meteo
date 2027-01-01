import { describe, expect, it } from 'vitest';
import { parseCssRules } from './cssRules';

/*
 * L'annotation du meteorologue est un ENCODAGE (DESIGN.md section 5, « Justification du choix : note en
 * italique ») : ce qu'un humain ou une regle a ecrit se lit en italique, ce que la machine mesure ou prevoit
 * se lit en chiffres. La police de la note change avec la direction visuelle (`--font-note`), l'italique
 * jamais : une direction qui poserait la note en romain ferait disparaitre la distinction.
 *
 * Ce fichier lit TOUTES les feuilles de style de l'interface et exige que chaque regle qui compose un texte
 * avec `var(--font-note)` le mette aussi en italique.
 */

const SHEETS = import.meta.glob('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Readonly<Record<string, string>>;

describe('la note du meteorologue reste en italique, quelle que soit la direction', () => {
  it('lit les feuilles de style de l interface (le test ne passe pas a vide)', () => {
    const names = Object.keys(SHEETS);
    expect(names.length).toBeGreaterThan(40);
    expect(names.some((name) => name.endsWith('/tokens.css'))).toBe(true);
    expect(names.some((name) => name.endsWith('/directions.css'))).toBe(true);
  });

  it('chaque regle qui emploie --font-note pose aussi font-style: italic', () => {
    const offenders: string[] = [];
    let used = 0;
    for (const [name, css] of Object.entries(SHEETS)) {
      for (const rule of parseCssRules(css)) {
        const family = rule.declarations['font-family'];
        if (family === undefined || !family.includes('var(--font-note)')) {
          continue;
        }
        used += 1;
        if (rule.declarations['font-style'] !== 'italic') {
          offenders.push(`${name} : ${rule.selectors.join(', ')}`);
        }
      }
    }
    expect(used).toBeGreaterThanOrEqual(25);
    expect(offenders).toEqual([]);
  });

  it('aucune regle ne remet une note en romain par un font-style plus tard dans la feuille', () => {
    // Une regle qui pose `font-style: normal` sur le meme selecteur qu'une note annulerait l'encodage sans
    // que la premiere regle le laisse voir : on cherche la note dont le selecteur est aussi remis en romain.
    const offenders: string[] = [];
    for (const [name, css] of Object.entries(SHEETS)) {
      const rules = parseCssRules(css);
      const notes = new Set(
        rules
          .filter((rule) => rule.declarations['font-family']?.includes('var(--font-note)'))
          .flatMap((rule) => rule.selectors),
      );
      for (const rule of rules) {
        if (rule.declarations['font-style'] !== 'normal') {
          continue;
        }
        for (const selector of rule.selectors) {
          if (notes.has(selector)) {
            offenders.push(`${name} : ${selector}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
