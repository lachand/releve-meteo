import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DESIGN_DIRECTION,
  DESIGN_DIRECTIONS,
  isDesignDirection,
  normalizeDesignDirection,
} from './designDirections';

describe('directions visuelles', () => {
  it("la direction d'origine est le carnet, la premiere de la liste", () => {
    expect(DEFAULT_DESIGN_DIRECTION).toBe('carnet');
    expect(DESIGN_DIRECTIONS[0]).toBe(DEFAULT_DESIGN_DIRECTION);
  });

  it('propose cinq directions, sans doublon, en minuscules sans accent', () => {
    // Ces identifiants sont la valeur stockee dans les preferences et l'attribut `data-direction`
    // de <html> : un accent ou une majuscule casserait les selecteurs de directions.css.
    expect(DESIGN_DIRECTIONS).toEqual(['carnet', 'console', 'gazette', 'ciel', 'lisible']);
    expect(new Set(DESIGN_DIRECTIONS).size).toBe(DESIGN_DIRECTIONS.length);
    for (const direction of DESIGN_DIRECTIONS) {
      expect(direction).toMatch(/^[a-z]+$/);
    }
  });

  it('reconnait exactement les directions de la liste', () => {
    for (const direction of DESIGN_DIRECTIONS) {
      expect(isDesignDirection(direction)).toBe(true);
    }
    for (const other of [
      'Carnet',
      'CONSOLE',
      ' ciel',
      'neon',
      '',
      'auto',
      'atelier',
      'ardoise',
      'terre',
      'contraste',
      null,
      undefined,
      3,
      {},
    ]) {
      expect(isDesignDirection(other)).toBe(false);
    }
  });

  it("rend la direction lue, ou celle d'origine pour toute autre valeur", () => {
    expect(normalizeDesignDirection('gazette')).toBe('gazette');
    expect(normalizeDesignDirection('lisible')).toBe('lisible');
    for (const other of ['neon', '', null, undefined, 42, ['ciel'], { direction: 'ciel' }]) {
      expect(normalizeDesignDirection(other)).toBe('carnet');
    }
  });
});
