import { describe, expect, it } from 'vitest';
import { insideRing } from './geometry';
import type { Ring } from './geometry';

// Anneaux en [longitude, latitude] ; les essais passent (latitude, longitude).
const SQUARE: Ring = [
  [0, 0],
  [2, 0],
  [2, 2],
  [0, 2],
  [0, 0],
];

// Un « L » : le coin en haut a droite (longitude > 1 et latitude > 1) est dehors.
const L_SHAPE: Ring = [
  [0, 0],
  [2, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 2],
  [0, 0],
];

describe('insideRing', () => {
  it('dit dedans pour un point du carre et dehors pour les autres', () => {
    expect(insideRing(1, 1, SQUARE)).toBe(true);
    expect(insideRing(1.9, 0.1, SQUARE)).toBe(true);
    expect(insideRing(3, 1, SQUARE)).toBe(false);
    expect(insideRing(1, -0.5, SQUARE)).toBe(false);
    expect(insideRing(-1, 1, SQUARE)).toBe(false);
  });

  it('suit un contour concave : le creux du L est dehors', () => {
    expect(insideRing(0.5, 1.5, L_SHAPE)).toBe(true);
    expect(insideRing(1.5, 0.5, L_SHAPE)).toBe(true);
    expect(insideRing(1.5, 1.5, L_SHAPE)).toBe(false);
  });

  it('ne dit rien de dedans pour un anneau vide ou degenere', () => {
    expect(insideRing(1, 1, [])).toBe(false);
    expect(
      insideRing(1, 1, [
        [0, 0],
        [2, 2],
      ]),
    ).toBe(false);
  });
});
