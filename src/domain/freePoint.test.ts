import { describe, expect, it } from 'vitest';
import { FREE_POINT, freePlace, wrapLongitude } from './freePoint';

describe('wrapLongitude', () => {
  it('laisse une longitude déjà dans [-180, 180[ telle quelle', () => {
    expect(wrapLongitude(4.84)).toBe(4.84);
    expect(wrapLongitude(-4.49)).toBe(-4.49);
    expect(wrapLongitude(0)).toBe(0);
    expect(wrapLongitude(-180)).toBe(-180);
  });

  it('ramène dans l’intervalle une longitude d’un monde répété (Leaflet en rend de plus grandes)', () => {
    expect(wrapLongitude(364.84)).toBeCloseTo(4.84, 9);
    expect(wrapLongitude(-355.16)).toBeCloseTo(4.84, 9);
    expect(wrapLongitude(180)).toBe(-180);
    expect(wrapLongitude(540)).toBe(-180);
  });
});

describe('freePlace', () => {
  it('arrondit au centième de degré, environ 1,1 km : la maille des modèles ne distingue rien de plus fin', () => {
    expect(FREE_POINT.decimals).toBe(2);
    const place = freePlace(45.7612, 4.8449);
    expect(place).not.toBeNull();
    expect(place?.latitude).toBe(45.76);
    expect(place?.longitude).toBe(4.84);
    expect(freePlace(45.7612, 4.8451)?.longitude).toBe(4.85);
    expect(freePlace(48.3905, -4.4861)?.longitude).toBe(-4.49);
  });

  it('donne au point l’identifiant des lieux partagés : un lien vers les mêmes coordonnées rouvre le même lieu', () => {
    expect(freePlace(45.7612, 4.8449)?.id).toBe('45.7600:4.8400');
    expect(freePlace(48.3905, -4.4861)?.id).toBe('48.3900:-4.4900');
  });

  it('nomme le point par ses coordonnées, en français : virgule, N ou S, E ou O', () => {
    expect(freePlace(45.7612, 4.8449)?.name).toBe('Point 45,76° N, 4,84° E');
    expect(freePlace(48.3905, -4.4861)?.name).toBe('Point 48,39° N, 4,49° O');
    // Les zéros de fin restent : le nom a toujours deux décimales.
    expect(freePlace(42.15, 9.1)?.name).toBe('Point 42,15° N, 9,10° E');
  });

  it('ne rend jamais de zéro négatif : une longitude de −0,004 devient 0', () => {
    const place = freePlace(43.9, -0.004);
    expect(place).not.toBeNull();
    expect(Object.is(place?.longitude, -0)).toBe(false);
    expect(place?.longitude).toBe(0);
    expect(place?.id).toBe('43.9000:0.0000');
    expect(place?.name).toBe('Point 43,90° N, 0,00° E');
  });

  it('laisse l’altitude à 0 : c’est la réponse du modèle qui la dit (convention du mapper Open-Meteo)', () => {
    expect(freePlace(45.7612, 4.8449)?.elevation).toBe(0);
  });

  it('ne dit ni département ni alias : un point de carte n’est pas une commune', () => {
    const place = freePlace(45.7612, 4.8449);
    expect(place?.admin).toBeNull();
    expect(place?.alias).toBeNull();
  });

  it('lit une longitude d’un monde répété comme la même longitude', () => {
    expect(freePlace(45.7612, 364.8449)).toEqual(freePlace(45.7612, 4.8449));
    expect(freePlace(45.7612, -355.1551)).toEqual(freePlace(45.7612, 4.8449));
  });

  it('refuse un point hors de la France métropolitaine : il n’y a pas de prévision à lui offrir', () => {
    expect(freePlace(51.5, -0.12)).toBeNull(); // Londres
    expect(freePlace(50.85, 4.35)).toBeNull(); // Bruxelles
    expect(freePlace(45, -20)).toBeNull(); // l’Atlantique
    expect(freePlace(16.25, -61.55)).toBeNull(); // Guadeloupe, hors métropole
  });

  it('refuse ce qui n’est pas un nombre', () => {
    expect(freePlace(Number.NaN, 4.84)).toBeNull();
    expect(freePlace(45.76, Number.NaN)).toBeNull();
    expect(freePlace(Number.POSITIVE_INFINITY, 4.84)).toBeNull();
    expect(freePlace(45.76, Number.NEGATIVE_INFINITY)).toBeNull();
  });
});
