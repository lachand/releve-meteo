import { act, renderHook } from '@testing-library/react';
import type L from 'leaflet';
import { describe, expect, it, vi } from 'vitest';
import type { Place } from '../../domain/types';
import { OUTSIDE_FRANCE_MESSAGE, useMapPicker } from './useMapPicker';

type Handler = (event: { latlng: { lat: number; lng: number } }) => void;

/** Une carte reduite a ce que le hook lit : des ecouteurs et un centre. */
function fakeMap(center: { lat: number; lng: number } = { lat: 45.7612, lng: 4.8449 }) {
  const handlers = new Map<string, Set<Handler>>();
  const map = {
    on: vi.fn((type: string, handler: Handler) => {
      handlers.set(type, (handlers.get(type) ?? new Set()).add(handler));
    }),
    off: vi.fn((type: string, handler: Handler) => {
      handlers.get(type)?.delete(handler);
    }),
    getCenter: vi.fn(() => ({ ...center })),
  };
  return {
    map: map as unknown as L.Map,
    spies: map,
    count: (type: string) => handlers.get(type)?.size ?? 0,
    fire: (type: string, latlng: { lat: number; lng: number }) => {
      for (const handler of handlers.get(type) ?? []) {
        handler({ latlng });
      }
    },
  };
}

describe('useMapPicker', () => {
  it('ecoute le clic droit et l’appui long (contextmenu), et se detache avec la carte', () => {
    const onOpen = vi.fn();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map, count } = fakeMap();

    let detach = (): void => undefined;
    act(() => {
      detach = result.current.attach(map);
    });
    expect(count('contextmenu')).toBe(1);

    detach();
    expect(count('contextmenu')).toBe(0);
  });

  it('ouvre le point touche, arrondi au centieme de degre et sans altitude', () => {
    const onOpen = vi.fn<(place: Place) => void>();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map, fire } = fakeMap();
    act(() => {
      result.current.attach(map);
    });

    act(() => fire('contextmenu', { lat: 45.7612, lng: 4.8449 }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({
      id: '45.7600:4.8400',
      name: 'Point 45,76° N, 4,84° E',
      latitude: 45.76,
      longitude: 4.84,
      elevation: 0,
      admin: null,
      alias: null,
    });
    expect(result.current.message).toBe('');
  });

  it('dit qu’un point hors de la France metropolitaine n’a pas de prevision, sans l’ouvrir', () => {
    const onOpen = vi.fn();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map, fire } = fakeMap();
    act(() => {
      result.current.attach(map);
    });

    act(() => fire('contextmenu', { lat: 51.5, lng: -0.12 }));
    expect(onOpen).not.toHaveBeenCalled();
    expect(result.current.message).toBe(OUTSIDE_FRANCE_MESSAGE);
    expect(OUTSIDE_FRANCE_MESSAGE).toMatch(/hors de la France métropolitaine/);

    // Le point suivant, valide, efface la phrase et s'ouvre.
    act(() => fire('contextmenu', { lat: 45.7612, lng: 4.8449 }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(result.current.message).toBe('');
  });

  it('efface la phrase du refus des que la carte bouge : elle ne parle plus du point regarde', () => {
    const onOpen = vi.fn();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map, fire, count } = fakeMap();
    let detach = (): void => undefined;
    act(() => {
      detach = result.current.attach(map);
    });
    expect(count('movestart')).toBe(1);

    act(() => fire('contextmenu', { lat: 51.5, lng: -0.12 }));
    expect(result.current.message).toBe(OUTSIDE_FRANCE_MESSAGE);

    // Deplacer ou zoomer la carte (movestart couvre les deux) : la phrase tombe, sans rien ouvrir.
    act(() => fire('movestart', { lat: 0, lng: 0 }));
    expect(result.current.message).toBe('');
    expect(onOpen).not.toHaveBeenCalled();

    detach();
    expect(count('movestart')).toBe(0);
  });

  it('lit une longitude d’un monde repete comme la meme longitude', () => {
    const onOpen = vi.fn<(place: Place) => void>();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map, fire } = fakeMap();
    act(() => {
      result.current.attach(map);
    });

    act(() => fire('contextmenu', { lat: 45.7612, lng: 364.8449 }));
    expect(onOpen.mock.calls[0]?.[0].longitude).toBe(4.84);
  });

  it('ouvre le point au centre de la carte (le bouton, pour le clavier et le lecteur d’ecran)', () => {
    const onOpen = vi.fn<(place: Place) => void>();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map, spies } = fakeMap({ lat: 48.3905, lng: -4.4861 });
    act(() => {
      result.current.attach(map);
    });

    act(() => result.current.openCenter());
    expect(spies.getCenter).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]?.[0].name).toBe('Point 48,39° N, 4,49° O');
  });

  it('refuse le centre d’une carte posee hors de la France metropolitaine, et le dit', () => {
    const onOpen = vi.fn();
    const { result } = renderHook(() => useMapPicker(onOpen));
    const { map } = fakeMap({ lat: 45, lng: -20 });
    act(() => {
      result.current.attach(map);
    });

    act(() => result.current.openCenter());
    expect(onOpen).not.toHaveBeenCalled();
    expect(result.current.message).toBe(OUTSIDE_FRANCE_MESSAGE);
  });

  it('ne fait rien au bouton quand aucune carte n’est attachee ou qu’elle a ete detruite', () => {
    const onOpen = vi.fn();
    const { result } = renderHook(() => useMapPicker(onOpen));

    act(() => result.current.openCenter());
    expect(onOpen).not.toHaveBeenCalled();

    const { map } = fakeMap();
    let detach = (): void => undefined;
    act(() => {
      detach = result.current.attach(map);
    });
    act(() => detach());
    act(() => result.current.openCenter());
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('appelle toujours la derniere fonction recue, sans rattacher la carte', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(({ open }) => useMapPicker(open), {
      initialProps: { open: first },
    });
    const { map, spies, fire } = fakeMap();
    act(() => {
      result.current.attach(map);
    });
    const attach = result.current.attach;
    // Deux ecouteurs a l'attache : le geste (contextmenu) et le mouvement (movestart).
    expect(spies.on).toHaveBeenCalledTimes(2);

    rerender({ open: second });
    // `attach` garde la meme identite : la carte n'est pas rattachee a chaque rendu.
    expect(result.current.attach).toBe(attach);
    act(() => fire('contextmenu', { lat: 45.7612, lng: 4.8449 }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(spies.on).toHaveBeenCalledTimes(2);
  });

  it('est inactif sans fonction d’ouverture : rien n’est ecoute, `enabled` est faux', () => {
    const { result } = renderHook(() => useMapPicker(undefined));
    const { map, count } = fakeMap();
    expect(result.current.enabled).toBe(false);

    let detach = (): void => undefined;
    act(() => {
      detach = result.current.attach(map);
    });
    expect(count('contextmenu')).toBe(0);
    expect(() => detach()).not.toThrow();
  });
});
