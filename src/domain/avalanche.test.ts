import { describe, expect, it } from 'vitest';
import {
  AVALANCHE_INDEX_NAMES,
  SLOPE_ORIENTATIONS,
  bulletinStatus,
  isAvalancheIndex,
  slopeOrientations,
} from './avalanche';
import type { SlopeFlags } from './avalanche';

describe('isAvalancheIndex', () => {
  it('accepte les cinq indices de l’echelle europeenne et rien d’autre', () => {
    for (const index of [1, 2, 3, 4, 5]) {
      expect(isAvalancheIndex(index), String(index)).toBe(true);
    }
    for (const value of [0, 6, -1, 2.5, Number.NaN, '2', null, undefined, true]) {
      expect(isAvalancheIndex(value), String(value)).toBe(false);
    }
  });

  it('nomme chaque indice comme le fait Meteo-France dans son bulletin', () => {
    // « Indice de risque limite » et « Indice de risque faible » sont les libelles que le bulletin du
    // 26 decembre 2026 donne lui-meme pour le lendemain ; marque, fort et tres fort sont ceux du descriptif
    // officiel (« risque marque », « fort risque d'avalanche », « tres fort risque d'avalanche »).
    expect(AVALANCHE_INDEX_NAMES).toEqual({
      1: 'faible',
      2: 'limité',
      3: 'marqué',
      4: 'fort',
      5: 'très fort',
    });
  });
});

describe('bulletinStatus', () => {
  const validUntil = Date.parse('2026-12-27T17:00:00Z'); // 18 h a Paris

  it('est en vigueur jusqu’a la derniere seconde de sa validite', () => {
    expect(bulletinStatus(validUntil, validUntil - 1)).toBe('valid');
    expect(bulletinStatus(validUntil, Date.parse('2026-12-26T15:00:00Z'))).toBe('valid');
  });

  it('n’est plus en vigueur des l’echeance : il se dit perime, il ne passe pas pour celui du jour', () => {
    expect(bulletinStatus(validUntil, validUntil)).toBe('expired');
    expect(bulletinStatus(validUntil, Date.parse('2026-12-28T13:55:00Z'))).toBe('expired');
  });
});

describe('slopeOrientations', () => {
  const none: SlopeFlags = {
    N: false,
    NE: false,
    E: false,
    SE: false,
    S: false,
    SW: false,
    W: false,
    NW: false,
  };

  it('range les orientations dans le sens des aiguilles d’une montre en partant du nord', () => {
    expect(SLOPE_ORIENTATIONS).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
    expect(slopeOrientations({ ...none, NW: true, N: true, E: true })).toEqual(['N', 'E', 'NW']);
  });

  it('rend une liste vide quand aucune orientation n’est signalee, et toutes quand toutes le sont', () => {
    expect(slopeOrientations(none)).toEqual([]);
    expect(
      slopeOrientations({
        N: true,
        NE: true,
        E: true,
        SE: true,
        S: true,
        SW: true,
        W: true,
        NW: true,
      }),
    ).toEqual(SLOPE_ORIENTATIONS);
  });
});
