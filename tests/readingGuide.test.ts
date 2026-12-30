// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WELCOME_CALCULATED, WELCOME_CARDS } from '../src/ui/welcomePresentation';

/*
 * Les cartes du premier lancement (K10) renvoient chacune a la page « Lire », a l'ancre de l'etiquette
 * qu'elles expliquent. Un lien vers une ancre qui n'existe plus ouvrirait la page en haut, sans rien
 * dire : cet essai relit la page et exige que chaque ancre y soit une fois, sur l'element qui nomme la
 * meme etiquette.
 */

const page = readFileSync(join(process.cwd(), 'public', 'lire.html'), 'utf8');

function anchorOf(href: string): string {
  const match = /^\/lire\.html#([a-z0-9-]+)$/.exec(href);
  if (match?.[1] === undefined) {
    throw new Error(`lien « Lire » inattendu : ${href}`);
  }
  return match[1];
}

/** Le texte du premier mot fort de l'element qui porte cet identifiant. */
function labelAt(id: string): string | null {
  const element = new RegExp(`<li id="${id}">\\s*<strong>([^<]+)</strong>`).exec(page);
  return element?.[1] ?? null;
}

describe('page « Lire » et cartes du premier lancement', () => {
  it('porte chaque ancre une seule fois', () => {
    const anchors = [
      ...WELCOME_CARDS.map((card) => card.readHref),
      WELCOME_CALCULATED.readHref,
    ].map(anchorOf);
    for (const anchor of anchors) {
      const occurrences = page.match(new RegExp(`id="${anchor}"`, 'g')) ?? [];
      expect(occurrences, `ancre « ${anchor} » dans lire.html`).toHaveLength(1);
    }
  });

  it('pose chaque ancre sur l’etiquette de meme nom que la carte', () => {
    for (const card of WELCOME_CARDS) {
      expect(labelAt(anchorOf(card.readHref))).toBe(card.label);
    }
    expect(labelAt(anchorOf(WELCOME_CALCULATED.readHref))).toBe('Calculé');
  });
});
