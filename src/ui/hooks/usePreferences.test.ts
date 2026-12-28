import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readPostponedApk, writePostponedApk } from '../../data/cache/apkUpdatePostponed';
import * as db from '../../data/cache/db';
import { readLastPlace, writeLastPlace } from '../../data/cache/lastPlace';
import { defaultPreferences, resetMemoryPreferencesForTests } from '../../data/cache/preferences';
import { readRecentPlaces, writeRecentPlaces } from '../../data/cache/recentPlaces';
import type { Place } from '../../domain/types';
import * as storage from '../../pwa/storage';
import { usePreferences } from './usePreferences';

vi.mock('../../data/cache/db', () => ({
  clearAllLocalData: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../pwa/storage', () => ({
  requestPersistentStorageOnce: vi.fn().mockResolvedValue(undefined),
}));

const virieu: Place = {
  id: '45.4840:5.4759',
  name: 'Virieu',
  latitude: 45.484,
  longitude: 5.4759,
  elevation: 415,
  admin: 'Isère',
  alias: null,
};

const golfeDuMorbihan: Place = {
  id: '47.5700:-2.8000',
  name: 'Golfe du Morbihan',
  latitude: 47.57,
  longitude: -2.8,
  elevation: 5,
  admin: 'Morbihan',
  alias: null,
};

beforeEach(() => {
  localStorage.clear();
  resetMemoryPreferencesForTests();
  vi.mocked(storage.requestPersistentStorageOnce).mockClear();
  vi.mocked(db.clearAllLocalData).mockClear();
});

describe('usePreferences', () => {
  it('demarre avec les preferences par defaut', () => {
    const { result } = renderHook(() => usePreferences());
    expect(result.current.preferences).toEqual(defaultPreferences());
  });

  it('ajoute un favori, le persiste et demande le stockage persistant une seule fois', () => {
    const { result } = renderHook(() => usePreferences());

    act(() => result.current.addFavourite(virieu));
    expect(result.current.preferences.favourites).toEqual([virieu]);
    expect(storage.requestPersistentStorageOnce).toHaveBeenCalledOnce();

    act(() => result.current.addFavourite(golfeDuMorbihan));
    expect(result.current.preferences.favourites).toEqual([virieu, golfeDuMorbihan]);
    expect(storage.requestPersistentStorageOnce).toHaveBeenCalledOnce();
  });

  it('reordonne et persiste le nouvel ordre', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.addFavourite(virieu));
    act(() => result.current.addFavourite(golfeDuMorbihan));

    act(() => result.current.reorderFavourites([golfeDuMorbihan.id, virieu.id]));
    expect(result.current.preferences.favourites).toEqual([golfeDuMorbihan, virieu]);

    // Un nouveau montage relit depuis le stockage : verifie la persistance reelle.
    const { result: reloaded } = renderHook(() => usePreferences());
    expect(reloaded.current.preferences.favourites).toEqual([golfeDuMorbihan, virieu]);
  });

  it('retire un favori', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.addFavourite(virieu));
    act(() => result.current.removeFavourite(virieu.id));
    expect(result.current.preferences.favourites).toEqual([]);
  });

  it('modifie un alias', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.addFavourite(virieu));
    act(() => result.current.setAlias(virieu.id, 'Chez mamie'));
    expect(result.current.preferences.favourites[0]?.alias).toBe('Chez mamie');
  });

  it('change unite de vent et theme', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setWindUnit('kt'));
    expect(result.current.preferences.units.wind).toBe('kt');
    act(() => result.current.setTheme('dark'));
    expect(result.current.preferences.theme).toBe('dark');
  });

  it('purgeLocalData vide le cache indexedDB et reinitialise les preferences', async () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.addFavourite(virieu));
    act(() => result.current.setTheme('dark'));

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(db.clearAllLocalData).toHaveBeenCalledOnce();
    expect(result.current.preferences).toEqual(defaultPreferences());
  });

  it('purgeLocalData oublie aussi le dernier lieu et les lieux récents', async () => {
    // Ces deux listes disent où l'on a regardé la météo : « Purger » doit les effacer avec le reste.
    writeLastPlace(virieu);
    writeRecentPlaces([virieu, golfeDuMorbihan]);
    const { result } = renderHook(() => usePreferences());

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(readLastPlace()).toBeNull();
    expect(readRecentPlaces()).toEqual([]);
  });

  it('purgeLocalData oublie aussi la mise à jour de l’application repoussée', async () => {
    writePostponedApk(14);
    const { result } = renderHook(() => usePreferences());

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(readPostponedApk()).toBeNull();
  });

  it('enregistre la puissance crete valide et la persiste, null hors limites', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setPeakKwp(4.5));
    expect(result.current.preferences.solar).toEqual({ peakKwp: 4.5 });
    expect(JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? '{}').solar).toEqual({
      peakKwp: 4.5,
    });
    act(() => result.current.setPeakKwp(-1));
    expect(result.current.preferences.solar).toEqual({ peakKwp: null });
  });

  it('met une alerte en pause, la persiste, puis la reprend', () => {
    const { result } = renderHook(() => usePreferences());
    act(() =>
      result.current.addAlert({
        placeId: virieu.id,
        variable: 'temperature',
        comparator: 'lt',
        threshold: 2,
        enabled: true,
        hours: { fromHour: 22, toHour: 7 },
      }),
    );
    const rule = result.current.preferences.alerts[0];
    expect(rule?.hours).toEqual({ fromHour: 22, toHour: 7 });
    const id = rule?.id ?? '';
    const until = Date.parse('2026-12-14T06:00:00Z');

    act(() => result.current.pauseAlert(id, until));
    expect(result.current.preferences.alerts[0]?.pausedUntilUtcMs).toBe(until);
    const stored = JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? '{}') as {
      alerts: { pausedUntilUtcMs?: number }[];
    };
    expect(stored.alerts[0]?.pausedUntilUtcMs).toBe(until);

    act(() => result.current.pauseAlert(id, null));
    expect(result.current.preferences.alerts[0]).not.toHaveProperty('pausedUntilUtcMs');
    expect(result.current.preferences.alerts[0]?.hours).toEqual({ fromHour: 22, toHour: 7 });
  });
});
