import { describe, expect, it } from 'vitest';
import { DESIGN_DIRECTIONS } from '../domain/designDirections';
import { DIRECTION_TEXTS, DIRECTION_TRAITS } from './designDirections';

describe('textes et traits des directions', () => {
  it('donne un nom et une description a chaque direction, sans tiret cadratin', () => {
    for (const direction of DESIGN_DIRECTIONS) {
      const { name, description } = DIRECTION_TEXTS[direction];
      expect(name.length).toBeGreaterThan(2);
      expect(description.length).toBeGreaterThan(30);
      expect(`${name}${description}`).not.toContain('\u2014');
    }
  });

  it("le carnet garde ses glyphes d'origine, la gazette n'a aucune icone", () => {
    expect(DIRECTION_TRAITS.carnet.icons).toBe('glyphe');
    expect(DIRECTION_TRAITS.carnet.actionLabels).toBe(false);
    expect(DIRECTION_TRAITS.gazette.icons).toBe('aucune');
    expect(DIRECTION_TRAITS.gazette.actionLabels).toBe(true);
  });

  it('les actions de la gazette et du lisible portent leur nom, pas celles des autres', () => {
    const labelled = DESIGN_DIRECTIONS.filter(
      (direction) => DIRECTION_TRAITS[direction].actionLabels,
    );
    expect(labelled).toEqual(['gazette', 'lisible']);
  });

  it('le trait du lisible est le plus epais, celui de la console le plus fin', () => {
    const strokes = DESIGN_DIRECTIONS.map((direction) => DIRECTION_TRAITS[direction].stroke);
    expect(Math.max(...strokes)).toBe(DIRECTION_TRAITS.lisible.stroke);
    expect(Math.min(...strokes)).toBe(DIRECTION_TRAITS.console.stroke);
  });
});
