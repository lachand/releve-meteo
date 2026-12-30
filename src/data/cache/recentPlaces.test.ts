import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECENT_PLACES_KEPT } from '../../domain/recentPlaces';
import type { Place } from '../../domain/types';
import {
  clearRecentPlaces,
  readRecentPlaces,
  resetMemoryRecentPlacesForTests,
  writeRecentPlaces,
} from './recentPlaces';

function place(index: number): Place {
  return {
    id: `45.${String(index).padStart(4, '0')}:5.0000`,
    name: `Lieu ${index}`,
    latitude: 45 + index / 10000,
    longitude: 5,
    elevation: 100 + index,
    admin: 'Isère',
    alias: null,
  };
}

beforeEach(() => {
  localStorage.clear();
  resetMemoryRecentPlacesForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('recentPlaces (stockage)', () => {
  it("ne rend rien tant qu'aucun lieu n'a été ouvert", () => {
    expect(readRecentPlaces()).toEqual([]);
  });

  it("relit la liste enregistrée, dans l'ordre", () => {
    writeRecentPlaces([place(2), place(1), place(3)]);
    expect(readRecentPlaces().map((p) => p.name)).toEqual(['Lieu 2', 'Lieu 1', 'Lieu 3']);
  });

  it('garde une clé à part, sans toucher aux préférences', () => {
    localStorage.setItem('meteo-fr:prefs', '{"intact":true}');
    writeRecentPlaces([place(1)]);
    expect(localStorage.getItem('meteo-fr:prefs')).toBe('{"intact":true}');
    expect(localStorage.getItem('meteo-fr:recent-places')).not.toBeNull();
  });

  it.each([
    ['un JSON corrompu', '{oups'],
    ["autre chose qu'une liste", JSON.stringify({ name: 'Virieu' })],
    ['une liste vide', '[]'],
  ])('ignore %s', (_label, raw) => {
    localStorage.setItem('meteo-fr:recent-places', raw);
    expect(readRecentPlaces()).toEqual([]);
  });

  it('écarte une entrée mal formée sans perdre les autres', () => {
    localStorage.setItem(
      'meteo-fr:recent-places',
      JSON.stringify([place(1), { ...place(2), latitude: 'x' }, { name: 'Virieu' }, place(3)]),
    );
    expect(readRecentPlaces().map((p) => p.name)).toEqual(['Lieu 1', 'Lieu 3']);
  });

  it('ne garde qu’un exemplaire de chaque lieu, le plus récent', () => {
    localStorage.setItem(
      'meteo-fr:recent-places',
      JSON.stringify([{ ...place(1), elevation: 412 }, place(2), place(1)]),
    );
    const read = readRecentPlaces();
    expect(read.map((p) => p.id)).toEqual([place(1).id, place(2).id]);
    expect(read[0]?.elevation).toBe(412);
  });

  it('ne lit pas plus de lieux que la liste n’en garde', () => {
    const many = Array.from({ length: RECENT_PLACES_KEPT + 4 }, (_, index) => place(index + 1));
    localStorage.setItem('meteo-fr:recent-places', JSON.stringify(many));
    expect(readRecentPlaces()).toHaveLength(RECENT_PLACES_KEPT);
  });

  it("retombe sur la mémoire quand le stockage refuse l'écriture", () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    writeRecentPlaces([place(1), place(2)]);
    expect(readRecentPlaces().map((p) => p.name)).toEqual(['Lieu 1', 'Lieu 2']);
  });

  it('efface la liste', () => {
    writeRecentPlaces([place(1), place(2)]);
    clearRecentPlaces();
    expect(readRecentPlaces()).toEqual([]);
  });

  it('efface aussi la liste gardée en mémoire quand le stockage est fermé', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    writeRecentPlaces([place(1)]);
    clearRecentPlaces();
    expect(readRecentPlaces()).toEqual([]);
  });
});
