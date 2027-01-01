// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Les polices hebergees (DESIGN.md section 10) sont des fichiers de public/fonts, cites par les @font-face de
 * tokens.css (le carnet) et de directions.css (les autres directions). Ce controle lit le disque, donc il vit
 * cote Node : une adresse fausse ferait tomber le texte sur la police de secours sans rien dire, un fichier
 * cite nulle part alourdirait le depot pour rien, et une police sans sa licence ne peut pas etre redistribuee.
 */

const root = process.cwd();
const css = ['src/ui/styles/tokens.css', 'src/ui/styles/directions.css']
  .map((file) => readFileSync(join(root, file), 'utf8'))
  .join('\n');
const fontsDir = join(root, 'public', 'fonts');

describe('polices hebergees', () => {
  it('chaque @font-face pointe un fichier de public/fonts, cite une seule fois', () => {
    const cited = [...css.matchAll(/url\('\/fonts\/([^']+\.woff2)'\)/g)].map((m) => m[1] ?? '');
    expect(cited.length).toBeGreaterThan(0);
    expect(new Set(cited).size, 'un fichier cite deux fois').toBe(cited.length);
    for (const file of cited) {
      expect(existsSync(join(fontsDir, file)), file).toBe(true);
    }
  });

  it('tout fichier de police du dossier est employe par une feuille de style', () => {
    const cited = [...css.matchAll(/url\('\/fonts\/([^']+\.woff2)'\)/g)].map((m) => m[1] ?? '');
    const onDisk = readdirSync(fontsDir).filter((name) => name.endsWith('.woff2'));
    expect([...onDisk].sort()).toEqual([...cited].sort());
  });

  it('chaque famille distribuee a sa licence dans le dossier', () => {
    const licences = readdirSync(fontsDir).filter((name) => /^LICENSE-.+\.txt$/.test(name));
    // Une licence par famille hebergee : le carnet (EB Garamond, IBM Plex, sous la licence generale) et les
    // quatre familles des autres directions.
    for (const family of [
      'EBGaramond',
      'PlayfairDisplay',
      'SourceSerif4',
      'Nunito',
      'AtkinsonHyperlegible',
    ]) {
      expect(licences, family).toContain(`LICENSE-OFL-${family}.txt`);
    }
    expect(licences).toContain('LICENSE-OFL.txt');
    for (const name of licences) {
      const text = readFileSync(join(fontsDir, name), 'utf8');
      expect(text, name).toContain('SIL OPEN FONT LICENSE');
    }
  });
});
