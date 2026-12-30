import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAppLocalStorage } from './localStorageSweep';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('clearAppLocalStorage', () => {
  it('retire toutes les cles de l’application, quel que soit leur nom', () => {
    localStorage.setItem('meteo-fr:prefs', '{}');
    localStorage.setItem('meteo-fr:section:air', 'open');
    localStorage.setItem('meteo-fr:une-cle-future', '1');
    clearAppLocalStorage();
    expect(localStorage.length).toBe(0);
  });

  it('ne touche pas aux cles des autres applications du navigateur', () => {
    localStorage.setItem('meteo-fr:prefs', '{}');
    localStorage.setItem('autre:cle', 'a garder');
    localStorage.setItem('meteo-frais', 'a garder aussi');
    clearAppLocalStorage();
    expect(localStorage.getItem('autre:cle')).toBe('a garder');
    expect(localStorage.getItem('meteo-frais')).toBe('a garder aussi');
    expect(localStorage.getItem('meteo-fr:prefs')).toBeNull();
  });

  it('ne fait rien sur un stockage vide', () => {
    expect(() => clearAppLocalStorage()).not.toThrow();
    expect(localStorage.length).toBe(0);
  });

  it('ne leve rien quand le stockage est ferme', () => {
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('stockage ferme');
    });
    localStorage.setItem('meteo-fr:prefs', '{}');
    expect(() => clearAppLocalStorage()).not.toThrow();
  });
});
