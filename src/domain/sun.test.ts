import { describe, expect, it } from 'vitest';
import { SUN, sunElevation, sunIsHighEnough } from './sun';

/*
 * Valeurs de reference calculees avec la bibliotheque astronomique `ephem` (XEphem, theorie
 * VSOP87), sans refraction : une methode independante de la formule de `sun.ts`. L'ecart
 * maximal constate entre les deux sur 4 000 instants tires au hasard en France, de 2026 a 2030,
 * est de 0,013 degre ; le test tolere 0,05.
 */
const REFERENCES: readonly {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly at: number;
  readonly degrees: number;
}[] = [
  {
    name: 'Lyon, fin d’après-midi d’hiver',
    latitude: 45.76,
    longitude: 4.84,
    at: Date.UTC(2026, 11, 12, 15, 0),
    degrees: 6.844,
  },
  {
    name: 'Lyon, midi solaire d’hiver',
    latitude: 45.76,
    longitude: 4.84,
    at: Date.UTC(2026, 11, 12, 11, 30),
    degrees: 21.137,
  },
  {
    name: 'Lyon, nuit',
    latitude: 45.76,
    longitude: 4.84,
    at: Date.UTC(2026, 11, 13, 3, 0),
    degrees: -43.024,
  },
  {
    name: 'Lyon, solstice d’été',
    latitude: 45.76,
    longitude: 4.84,
    at: Date.UTC(2026, 5, 21, 10, 0),
    degrees: 59.561,
  },
  {
    name: 'Brest, équinoxe (longitude ouest)',
    latitude: 48.39,
    longitude: -4.49,
    at: Date.UTC(2026, 2, 20, 12, 0),
    degrees: 41.252,
  },
  {
    name: 'Strasbourg, instant figé des tests de bout en bout',
    latitude: 48.58,
    longitude: 7.75,
    at: Date.UTC(2026, 8, 28, 13, 27),
    degrees: 32.227,
  },
  {
    name: 'Marseille, aube du solstice d’hiver',
    latitude: 43.3,
    longitude: 5.37,
    at: Date.UTC(2026, 11, 21, 7, 30),
    degrees: 2.553,
  },
  {
    name: 'Bastia, soirée d’été',
    latitude: 42.7,
    longitude: 9.45,
    at: Date.UTC(2026, 6, 14, 18, 45),
    degrees: 1.406,
  },
];

describe('sunElevation', () => {
  it.each(REFERENCES)('$name : $degrees degrés', ({ latitude, longitude, at, degrees }) => {
    expect(sunElevation(latitude, longitude, at)).toBeCloseTo(degrees, 1);
  });

  it('est négative la nuit et positive en milieu de journée au même endroit', () => {
    const noon = Date.UTC(2026, 11, 12, 11, 30);
    const midnight = Date.UTC(2026, 11, 12, 23, 30);
    expect(sunElevation(45.76, 4.84, midnight)).toBeLessThan(0);
    expect(sunElevation(45.76, 4.84, noon)).toBeGreaterThan(0);
  });

  it('monte plus haut en été qu’en hiver à la même heure solaire', () => {
    const summer = sunElevation(45.76, 4.84, Date.UTC(2026, 5, 21, 11, 25));
    const winter = sunElevation(45.76, 4.84, Date.UTC(2026, 11, 21, 11, 25));
    expect(summer - winter).toBeGreaterThan(40);
  });

  it('suit la rotation de la Terre : 15 degrés de longitude à l’est, c’est une heure plus tard', () => {
    const at = Date.UTC(2026, 8, 28, 10, 0);
    const hour = 3_600_000;
    expect(sunElevation(46, 5 - 15, at + hour)).toBeCloseTo(sunElevation(46, 5, at), 1);
    expect(sunElevation(46, 5 + 15, at)).toBeCloseTo(sunElevation(46, 5, at + hour), 1);
  });
});

describe('sunIsHighEnough', () => {
  it('compare la hauteur au seuil, borne comprise', () => {
    expect(SUN.minimumForVisibleLight).toBe(10);
    expect(sunIsHighEnough(10)).toBe(true);
    expect(sunIsHighEnough(9.99)).toBe(false);
    expect(sunIsHighEnough(-20)).toBe(false);
    expect(sunIsHighEnough(35)).toBe(true);
  });

  it('accepte un seuil donné', () => {
    expect(sunIsHighEnough(4, 5)).toBe(false);
    expect(sunIsHighEnough(5, 5)).toBe(true);
  });
});
