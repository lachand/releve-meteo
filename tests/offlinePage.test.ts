// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * La page servie hors ligne (public/offline.html) est statique : l'interface React n'y est pas chargee,
 * donc aucun test de composant ne lit son texte. Elle est en francais, avec ses accents et l'apostrophe
 * typographique (le fichier declare UTF-8) ; une version sans accents (« Verifiez », « reessayez ») est
 * restee en ligne jusqu'a ce que la regression visuelle la photographie.
 */

const html = readFileSync(join(process.cwd(), 'public', 'offline.html'), 'utf8');
const body = /<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '';
const text = body
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

describe('public/offline.html', () => {
  it('dit en francais accentue que la page est servie hors ligne', () => {
    expect(text).toContain('Hors ligne');
    expect(text).toContain(
      'Impossible de charger l’application. Vérifiez la connexion, puis réessayez.',
    );
    expect(text).toContain(
      'Une prévision déjà consultée reste disponible hors ligne une fois l’application chargée.',
    );
  });

  it('nomme son bouton avec un accent', () => {
    expect(text).toContain('Réessayer');
  });

  it("n'emploie pas l'apostrophe droite, que les autres textes de l'interface remplacent", () => {
    expect(text).not.toContain("'");
  });
});
