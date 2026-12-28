import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearWelcomeClosed,
  readWelcomeClosed,
  resetMemoryWelcomeForTests,
  writeWelcomeClosed,
} from './welcomeClosed';

const KEY = 'meteo-fr:welcome-closed';

describe('welcomeClosed', () => {
  beforeEach(() => {
    localStorage.clear();
    resetMemoryWelcomeForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetMemoryWelcomeForTests();
  });

  it('ne dit rien de ferme sur un appareil neuf', () => {
    expect(readWelcomeClosed()).toEqual([]);
  });

  it('retient les cartes fermees, dans l’ordre ou on les a fermees', () => {
    writeWelcomeClosed(['estime', 'observe']);
    expect(readWelcomeClosed()).toEqual(['estime', 'observe']);
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual(['estime', 'observe']);
  });

  it('ne garde pas deux fois la meme carte', () => {
    writeWelcomeClosed(['observe', 'observe', 'prevu']);
    expect(readWelcomeClosed()).toEqual(['observe', 'prevu']);
  });

  it('ignore une valeur gardee qui n’est pas une liste', () => {
    localStorage.setItem(KEY, JSON.stringify({ observe: true }));
    expect(readWelcomeClosed()).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify('observe'));
    expect(readWelcomeClosed()).toEqual([]);
  });

  it('ignore une valeur gardee illisible', () => {
    localStorage.setItem(KEY, '{pas du json');
    expect(readWelcomeClosed()).toEqual([]);
  });

  it('ne garde de la liste que des identifiants courts et non vides', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify(['observe', '', 3, null, 'x'.repeat(33), 'a'.repeat(32), 'prevu']),
    );
    expect(readWelcomeClosed()).toEqual(['observe', 'a'.repeat(32), 'prevu']);
  });

  it('borne la liste : une valeur trafiquee ne grossit pas sans fin', () => {
    const many = Array.from({ length: 40 }, (_, index) => `carte-${index}`);
    localStorage.setItem(KEY, JSON.stringify(many));
    expect(readWelcomeClosed()).toHaveLength(16);
    expect(readWelcomeClosed()[0]).toBe('carte-0');
  });

  it('oublie tout, la liste gardee comme la copie en memoire', () => {
    writeWelcomeClosed(['observe']);
    clearWelcomeClosed();
    expect(readWelcomeClosed()).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  describe('quand le stockage local est ferme (mode prive strict)', () => {
    function closeStorage(): void {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('stockage ferme');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('stockage ferme');
      });
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
        throw new Error('stockage ferme');
      });
    }

    it('garde les cartes fermees en memoire pour la visite en cours', () => {
      closeStorage();
      writeWelcomeClosed(['observe', 'estime']);
      expect(readWelcomeClosed()).toEqual(['observe', 'estime']);
    });

    it('ne plante pas a la lecture ni a l’effacement', () => {
      closeStorage();
      expect(readWelcomeClosed()).toEqual([]);
      expect(() => clearWelcomeClosed()).not.toThrow();
    });

    it('oublie aussi la copie en memoire a l’effacement', () => {
      closeStorage();
      writeWelcomeClosed(['observe']);
      clearWelcomeClosed();
      expect(readWelcomeClosed()).toEqual([]);
    });
  });
});
