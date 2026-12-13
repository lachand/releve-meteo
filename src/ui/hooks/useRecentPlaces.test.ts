import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  readRecentPlaces,
  resetMemoryRecentPlacesForTests,
  writeRecentPlaces,
} from '../../data/cache/recentPlaces';
import type { Place } from '../../domain/types';
import { useRecentPlaces } from './useRecentPlaces';

function place(index: number, overrides: Partial<Place> = {}): Place {
  return {
    id: `45.${String(index).padStart(4, '0')}:5.0000`,
    name: `Lieu ${index}`,
    latitude: 45 + index / 10000,
    longitude: 5,
    elevation: 100 + index,
    admin: 'Isère',
    alias: null,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  resetMemoryRecentPlacesForTests();
});

describe('useRecentPlaces', () => {
  it('relit les lieux récents gardés par une visite précédente', () => {
    writeRecentPlaces([place(1), place(2)]);
    const { result } = renderHook(() => useRecentPlaces(null));
    expect(result.current.recents.map((p) => p.name)).toEqual(['Lieu 1', 'Lieu 2']);
  });

  it('ne retient rien tant qu’aucun lieu n’est ouvert', () => {
    const { result } = renderHook(() => useRecentPlaces(null));
    expect(result.current.recents).toEqual([]);
    expect(readRecentPlaces()).toEqual([]);
  });

  it('retient le lieu ouvert, en tête, et le garde pour la visite suivante', () => {
    writeRecentPlaces([place(1)]);
    const { result } = renderHook(() => useRecentPlaces(place(2)));
    expect(result.current.recents.map((p) => p.name)).toEqual(['Lieu 2', 'Lieu 1']);
    expect(readRecentPlaces().map((p) => p.name)).toEqual(['Lieu 2', 'Lieu 1']);
  });

  it('suit les lieux qu’on ouvre l’un après l’autre, sans doublon', () => {
    const { result, rerender } = renderHook(({ open }) => useRecentPlaces(open), {
      initialProps: { open: place(1) as Place | null },
    });
    rerender({ open: place(2) });
    rerender({ open: place(3) });
    rerender({ open: place(2) });
    expect(result.current.recents.map((p) => p.name)).toEqual(['Lieu 2', 'Lieu 3', 'Lieu 1']);
  });

  it('remplace le lieu tel qu’ouvert par celui que la prévision a résolu (altitude)', () => {
    const { result, rerender } = renderHook(({ open }) => useRecentPlaces(open), {
      initialProps: { open: place(1, { elevation: 0 }) as Place | null },
    });
    rerender({ open: place(1, { elevation: 412 }) });
    expect(result.current.recents).toHaveLength(1);
    expect(result.current.recents[0]?.elevation).toBe(412);
  });

  it('efface la liste, sans que le lieu ouvert y revienne tout seul', () => {
    const open = place(1);
    const { result } = renderHook(() => useRecentPlaces(open));
    expect(result.current.recents).toHaveLength(1);
    act(() => result.current.clear());
    expect(result.current.recents).toEqual([]);
    expect(readRecentPlaces()).toEqual([]);
  });
});
