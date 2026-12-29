import { describe, expect, it } from 'vitest';
import { placeSlug } from './fileName';

describe('placeSlug', () => {
  it('retire les accents et les espaces, et passe en minuscules', () => {
    expect(placeSlug('Lyon')).toBe('lyon');
    expect(placeSlug('Saint-Étienne')).toBe('saint-etienne');
    expect(placeSlug('  Val de Virieu  ')).toBe('val-de-virieu');
  });

  it('developpe les ligatures', () => {
    expect(placeSlug('Cœur de Sœur')).toBe('coeur-de-soeur');
    expect(placeSlug('Æon')).toBe('aeon');
  });

  it('ne garde ni signe ni tiret en bord, et regroupe les signes du milieu', () => {
    expect(placeSlug('--Nice, (06)--')).toBe('nice-06');
    expect(placeSlug('a / b')).toBe('a-b');
  });

  it("rend « lieu » quand il ne reste rien d'un nom", () => {
    expect(placeSlug('')).toBe('lieu');
    expect(placeSlug('???')).toBe('lieu');
    expect(placeSlug('日本')).toBe('lieu');
  });
});
