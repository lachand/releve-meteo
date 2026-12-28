import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QuickObservation } from '../../domain/quickObservation';
import {
  clearQuickObservations,
  readQuickObservations,
  resetMemoryQuickObservationsForTests,
  writeQuickObservations,
} from './quickObservationsStore';

const OBSERVATION: QuickObservation = {
  id: 'lyon|2026-10-03T16:00',
  placeId: 'lyon',
  takenAt: 1_790_000_000_000,
  hour: '2026-10-03T16:00',
  nature: 'rain',
  models: [
    { model: 'arome', precipitation: 0.8, snowfall: 0, visibility: null, weatherCode: 61 },
    { model: 'arpege', precipitation: null, snowfall: null, visibility: null, weatherCode: null },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetMemoryQuickObservationsForTests();
});

describe('quickObservationsStore', () => {
  it('rend une liste vide sans observation', () => {
    expect(readQuickObservations()).toEqual([]);
  });

  it('garde les observations, valeurs absentes comprises (null reste null), d une lecture a l autre', () => {
    writeQuickObservations([OBSERVATION]);
    expect(readQuickObservations()).toEqual([OBSERVATION]);
  });

  it('ecarte un enregistrement abime seul, jamais toute la liste', () => {
    localStorage.setItem(
      'meteo-fr:quick-observations',
      JSON.stringify([OBSERVATION, { id: 'x', nature: 'pluie' }, null]),
    );
    expect(readQuickObservations()).toEqual([OBSERVATION]);
  });

  it('rend une liste vide sur un contenu illisible', () => {
    localStorage.setItem('meteo-fr:quick-observations', '{pas du json');
    expect(readQuickObservations()).toEqual([]);
    localStorage.setItem('meteo-fr:quick-observations', '{"a":1}');
    expect(readQuickObservations()).toEqual([]);
  });

  it('retombe sur la memoire quand le stockage refuse l ecriture', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    writeQuickObservations([OBSERVATION]);
    expect(readQuickObservations()).toEqual([OBSERVATION]);
  });

  it('une lecture qui echoue rend une liste vide, sans lever', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('acces refuse');
    });
    expect(readQuickObservations()).toEqual([]);
  });

  it('clearQuickObservations efface la saisie, et son repli en memoire quand le stockage est ferme', () => {
    writeQuickObservations([OBSERVATION]);
    clearQuickObservations();
    expect(readQuickObservations()).toEqual([]);
    expect(localStorage.length).toBe(0);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('stockage ferme');
    });
    writeQuickObservations([OBSERVATION]);
    expect(readQuickObservations()).toEqual([OBSERVATION]);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('stockage ferme');
    });
    clearQuickObservations();
    expect(readQuickObservations()).toEqual([]);
  });
});
