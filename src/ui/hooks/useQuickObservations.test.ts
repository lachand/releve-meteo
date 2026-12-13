import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  readQuickObservations,
  resetMemoryQuickObservationsForTests,
} from '../../data/cache/quickObservationsStore';
import type { QuickObservation } from '../../domain/quickObservation';
import { useQuickObservations } from './useQuickObservations';

function observation(hour: string, nature: QuickObservation['nature'] = 'rain'): QuickObservation {
  return {
    id: `lyon|${hour}`,
    placeId: 'lyon',
    takenAt: Date.parse(`${hour}:00Z`),
    hour,
    nature,
    models: [
      { model: 'arome', precipitation: 0.5, snowfall: 0, visibility: 20000, weatherCode: 61 },
    ],
  };
}

afterEach(() => {
  localStorage.clear();
  resetMemoryQuickObservationsForTests();
});

describe('useQuickObservations', () => {
  it('commence vide quand rien n’est gardé, et relit ce qui l’est', () => {
    expect(renderHook(() => useQuickObservations()).result.current.observations).toEqual([]);
    localStorage.setItem(
      'meteo-fr:quick-observations',
      JSON.stringify([observation('2026-10-03T16:00')]),
    );
    expect(renderHook(() => useQuickObservations()).result.current.observations).toHaveLength(1);
  });

  it('garde et retire des observations, dans l’état comme dans le magasin', () => {
    const { result } = renderHook(() => useQuickObservations());
    act(() => result.current.save(observation('2026-10-03T16:00')));
    act(() => result.current.save(observation('2026-10-03T18:00', 'dry')));
    expect(result.current.observations.map((entry) => entry.nature)).toEqual(['dry', 'rain']);
    expect(readQuickObservations()).toHaveLength(2);

    // La même heure remplace : on corrige son geste, on ne le double pas.
    act(() => result.current.save(observation('2026-10-03T16:00', 'fog')));
    expect(result.current.observations).toHaveLength(2);

    act(() => result.current.remove('lyon|2026-10-03T16:00'));
    expect(result.current.observations.map((entry) => entry.id)).toEqual(['lyon|2026-10-03T18:00']);
    expect(readQuickObservations()).toHaveLength(1);
  });

  it('rend le même objet, et les mêmes fonctions, d’un rendu à l’autre tant que la liste ne change pas', () => {
    const { result, rerender } = renderHook(() => useQuickObservations());
    const first = result.current;
    rerender();
    rerender();
    expect(result.current).toBe(first);
    expect(result.current.save).toBe(first.save);
    expect(result.current.remove).toBe(first.remove);

    act(() => result.current.save(observation('2026-10-03T16:00')));
    expect(result.current).not.toBe(first);
    // Les fonctions, elles, ne changent pas : un effet qui les lit ne se relance pas.
    expect(result.current.save).toBe(first.save);
    expect(result.current.remove).toBe(first.remove);
    const second = result.current;
    rerender();
    expect(result.current).toBe(second);
  });

  it('écrit depuis le magasin : deux écrans qui notent ne s’écrasent pas', () => {
    const one = renderHook(() => useQuickObservations());
    const two = renderHook(() => useQuickObservations());
    act(() => one.result.current.save(observation('2026-10-03T16:00')));
    act(() => two.result.current.save(observation('2026-10-03T18:00', 'dry')));
    expect(
      readQuickObservations()
        .map((entry) => entry.id)
        .sort(),
    ).toEqual(['lyon|2026-10-03T16:00', 'lyon|2026-10-03T18:00']);
  });
});
