import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import { defaultPreferences, writePreferences } from '../data/cache/preferences';
import { DESIGN_DIRECTIONS } from '../domain/designDirections';

/*
 * index.html porte un petit script en ligne, execute AVANT la premiere peinture : il pose sur <html> le theme et
 * la direction visuelle enregistres dans les reglages. Sans lui, la page s'ouvrirait dans l'aspect par defaut
 * (le carnet, suivant le systeme) jusqu'a ce que React monte, puis changerait d'un coup : un eclair blanc sur un
 * theme sombre choisi, une page qui saute sur un telephone lent.
 *
 * Ce fichier lit le script tel qu'il est dans index.html et l'execute, plutot que d'en tester une copie.
 */

function prePaintScript(): string {
  const classic = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(classic, 'un seul script en ligne dans index.html').toHaveLength(1);
  return classic[0]?.[1] ?? '';
}

function run(): void {
  new Function(prePaintScript())();
}

const root = document.documentElement;

describe('script de pre-peinture (index.html)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete root.dataset.theme;
    delete root.dataset.direction;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    delete root.dataset.theme;
    delete root.dataset.direction;
  });

  it('est dans <head>, avant le script de l application : il tourne avant la premiere peinture', () => {
    const script = indexHtml.indexOf('<script>');
    const appScript = indexHtml.indexOf('<script type="module"');
    const endOfHead = indexHtml.indexOf('</head>');
    expect(script).toBeGreaterThan(-1);
    expect(script).toBeLessThan(endOfHead);
    expect(script).toBeLessThan(appScript);
  });

  it('reprend le theme et la direction ecrits par les reglages (memes cle et forme)', () => {
    for (const direction of DESIGN_DIRECTIONS.filter((name) => name !== 'carnet')) {
      for (const theme of ['light', 'dark'] as const) {
        delete root.dataset.theme;
        delete root.dataset.direction;
        // Les vraies fonctions d'ecriture : si la cle ou la forme change, ce test le voit.
        writePreferences({ ...defaultPreferences(), theme, direction });
        run();
        expect(root.dataset.theme, `${direction} ${theme}`).toBe(theme);
        expect(root.dataset.direction, `${direction} ${theme}`).toBe(direction);
      }
    }
  });

  it('ne pose rien pour les valeurs par defaut : carnet et theme automatique', () => {
    writePreferences({ ...defaultPreferences(), theme: 'auto', direction: 'carnet' });
    run();
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.direction).toBeUndefined();
  });

  it('ne pose rien quand rien n est enregistre (premier lancement)', () => {
    run();
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.direction).toBeUndefined();
  });

  it('ignore un enregistrement illisible ou d une autre forme, sans jamais lever', () => {
    const lots: readonly string[] = [
      '{',
      'null',
      '[]',
      '"dark"',
      '42',
      JSON.stringify({ theme: 'neon', direction: 42 }),
      JSON.stringify({ theme: { dark: true }, direction: ['console'] }),
      JSON.stringify({ theme: 'auto', direction: '<img src=x onerror=alert(1)>' }),
      JSON.stringify({ theme: 'DARK', direction: 'ATELIER' }),
      JSON.stringify({ theme: '', direction: '' }),
      JSON.stringify({ direction: 'a'.repeat(5000) }),
    ];
    for (const raw of lots) {
      localStorage.setItem('meteo-fr:prefs', raw);
      expect(run, raw.slice(0, 40)).not.toThrow();
      expect(root.dataset.theme, raw.slice(0, 40)).toBeUndefined();
      expect(root.dataset.direction, raw.slice(0, 40)).toBeUndefined();
    }
  });

  it('ne leve pas quand le stockage est interdit (navigation privee stricte)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(run).not.toThrow();
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.direction).toBeUndefined();
  });

  it('une direction inconnue mais bien formee ne change rien a l aspect : aucune regle CSS ne la vise', () => {
    localStorage.setItem('meteo-fr:prefs', JSON.stringify({ direction: 'neon', theme: 'dark' }));
    run();
    // Posee, puis retiree au montage de l'application (useAppliedDirection normalise) ; entre-temps, sans effet.
    expect(root.dataset.direction).toBe('neon');
    expect(root.dataset.theme).toBe('dark');
  });

  it('ne laisse aucune variable globale', () => {
    const before = new Set(Object.keys(globalThis));
    localStorage.setItem('meteo-fr:prefs', JSON.stringify({ theme: 'dark', direction: 'ciel' }));
    run();
    expect(Object.keys(globalThis).filter((name) => !before.has(name))).toEqual([]);
  });
});
