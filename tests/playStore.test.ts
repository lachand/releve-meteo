// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * PLAY_STORE.md porte les textes de la fiche Google Play. La console refuse un nom de plus de 30 caracteres,
 * une description courte de plus de 80 et une description complete de plus de 4000 : un texte retouche a la
 * main puis colle dans la console echouerait au dernier moment. Cet essai relit les trois blocs du document.
 */

const doc = readFileSync(join(process.cwd(), 'PLAY_STORE.md'), 'utf8');

/** Le bloc de code qui suit un titre, sans les lignes de cloture. */
function blockAfter(heading: string): string {
  const start = doc.indexOf(heading);
  expect(start, `${heading} introuvable`).toBeGreaterThanOrEqual(0);
  const fence = /```text\n([\s\S]*?)\n```/.exec(doc.slice(start));
  expect(fence, `bloc de code absent apres ${heading}`).not.toBeNull();
  return fence?.[1] ?? '';
}

const title = blockAfter("### Nom de l'application");
const short = blockAfter('### Description courte');
const full = blockAfter('### Description complète');

describe('PLAY_STORE.md, textes de la fiche', () => {
  it('respecte les limites de la console', () => {
    expect(title.length).toBeLessThanOrEqual(30);
    expect(short.length).toBeLessThanOrEqual(80);
    expect(full.length).toBeLessThanOrEqual(4000);
  });

  it('n’est jamais vide', () => {
    expect(title.length).toBeGreaterThan(0);
    expect(short.length).toBeGreaterThan(0);
    expect(full.length).toBeGreaterThan(500);
  });

  it('dit que Relevé est indépendant de Météo-France, sans prétendre être officiel', () => {
    expect(full).toContain("Il n'est pas édité par Météo-France");
    expect(full).toContain('projet indépendant');
    expect(`${title}\n${short}\n${full}`).not.toMatch(/officiel/i);
  });

  it('nomme les sources que l’application affiche', () => {
    for (const source of [
      'Open-Meteo',
      'Météo-France',
      'Meteostat',
      'RainViewer',
      'EUMETSAT',
      'OpenStreetMap',
    ]) {
      expect(full, source).toContain(source);
    }
  });

  it('promet ce que la page de confidentialité promet', () => {
    expect(full).toContain("Pas de compte, pas de publicité, pas de mesure d'audience");
    expect(full).toContain("Votre position n'est lue que si vous touchez « Ma position »");
    const privacy = readFileSync(join(process.cwd(), 'public', 'confidentialite.html'), 'utf8');
    expect(privacy).toContain('Ma position');
  });
});
