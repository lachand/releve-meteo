import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readPostponedApk, writePostponedApk } from '../../data/cache/apkUpdatePostponed';
import * as db from '../../data/cache/db';
import { readLastPlace, writeLastPlace } from '../../data/cache/lastPlace';
import { defaultPreferences, resetMemoryPreferencesForTests } from '../../data/cache/preferences';
import { readOwnReadings, writeOwnReadings } from '../../data/cache/ownReadingsStore';
import {
  readQuickObservations,
  writeQuickObservations,
} from '../../data/cache/quickObservationsStore';
import { readRecentPlaces, writeRecentPlaces } from '../../data/cache/recentPlaces';
import {
  readWelcomeClosed,
  resetMemoryWelcomeForTests,
  writeWelcomeClosed,
} from '../../data/cache/welcomeClosed';
import type { OwnReading } from '../../domain/ownReadings';
import type { QuickObservation } from '../../domain/quickObservation';
import type { Place } from '../../domain/types';
import * as storage from '../../pwa/storage';
import { usePreferences } from './usePreferences';

vi.mock('../../data/cache/db', () => ({
  clearAllLocalData: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../pwa/storage', () => ({
  requestPersistentStorageOnce: vi.fn().mockResolvedValue(undefined),
  clearTileCache: vi.fn().mockResolvedValue(undefined),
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
  vi.mocked(storage.clearTileCache).mockClear();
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

  it('regle la direction visuelle, la persiste, et la purge revient au carnet', async () => {
    const { result } = renderHook(() => usePreferences());
    expect(result.current.preferences.direction).toBe('carnet');
    act(() => result.current.setDirection('gazette'));
    expect(result.current.preferences.direction).toBe('gazette');
    // Elle est relue telle quelle a la reouverture de l'application.
    const reopened = renderHook(() => usePreferences());
    expect(reopened.result.current.preferences.direction).toBe('gazette');
    await act(async () => {
      await result.current.purgeLocalData();
    });
    expect(result.current.preferences.direction).toBe('carnet');
  });

  it('regle les seuils de « Quand ? », les persiste, et la purge les efface', async () => {
    const { result } = renderHook(() => usePreferences());
    const slots = {
      rainMaxMm: 0.2,
      gustMaxKmh: 40,
      tempMinC: 8,
      tempMaxC: 22,
      hours: { fromHour: 9, toHour: 18 },
    };
    act(() => result.current.setSlotThresholds(slots));
    expect(result.current.preferences.slots).toEqual(slots);

    const { result: reloaded } = renderHook(() => usePreferences());
    expect(reloaded.current.preferences.slots).toEqual(slots);

    await act(async () => {
      await result.current.purgeLocalData();
    });
    expect(result.current.preferences.slots).toEqual(defaultPreferences().slots);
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

  it('purgeLocalData oublie aussi les observations rapides et les relevés personnels', async () => {
    // Ce que l'utilisateur a saisi lui-meme : la page de confidentialite promet que « Purger » l'efface.
    const quick: QuickObservation = {
      id: 'virieu|2026-10-03T16:00',
      placeId: virieu.id,
      takenAt: 1_790_000_000_000,
      hour: '2026-10-03T16:00',
      nature: 'rain',
      models: [
        { model: 'arome', precipitation: 0.8, snowfall: 0, visibility: null, weatherCode: 61 },
      ],
    };
    const reading: OwnReading = {
      placeId: virieu.id,
      date: '2026-10-03',
      tempMax: 20,
      tempMin: null,
      rain: 1.5,
    };
    writeQuickObservations([quick]);
    writeOwnReadings([reading]);
    const { result } = renderHook(() => usePreferences());

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(readQuickObservations()).toEqual([]);
    expect(readOwnReadings()).toEqual([]);
  });

  it('purgeLocalData ne laisse aucune clé de l’application dans le stockage local, sauf les réglages remis à zéro', async () => {
    // Garde generale : une cle ajoutee un jour sans que la purge la connaisse est quand meme balayee.
    localStorage.setItem('meteo-fr:section:air', 'open');
    localStorage.setItem('meteo-fr:une-cle-future', '{"lieu":"Virieu"}');
    localStorage.setItem('autre-application:cle', 'a garder');
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.addFavourite(virieu));

    await act(async () => {
      await result.current.purgeLocalData();
    });

    const left = Object.keys(localStorage).filter((key) => key.startsWith('meteo-fr:'));
    expect(left).toEqual(['meteo-fr:prefs']);
    expect(JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? 'null')).toEqual(
      defaultPreferences(),
    );
    expect(localStorage.getItem('autre-application:cle')).toBe('a garder');
  });

  it('retient la clé de Météo-France saisie, sur cet appareil, sans les espaces du copier-coller', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setMeteoFranceKey('  cle-meteofrance-1234  '));

    expect(result.current.preferences.apiKeys.meteofrance).toBe('cle-meteofrance-1234');
    const stored = JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? 'null') as {
      apiKeys: {
        meteofrance: string | null;
        meteofranceObservations: string | null;
        infoclimat: string | null;
      };
    };
    expect(stored.apiKeys).toEqual({
      meteofrance: 'cle-meteofrance-1234',
      meteofranceObservations: null,
      infoclimat: null,
    });
  });

  it('retient la clé des observations à part, sans toucher à celle du bulletin', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setMeteoFranceKey('cle-du-bulletin-1234'));
    act(() => result.current.setMeteoFranceObservationsKey('  cle-des-observations-5678  '));

    expect(result.current.preferences.apiKeys).toEqual({
      meteofrance: 'cle-du-bulletin-1234',
      meteofranceObservations: 'cle-des-observations-5678',
      infoclimat: null,
    });
    const stored = JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? 'null') as {
      apiKeys: { meteofranceObservations: string | null };
    };
    expect(stored.apiKeys.meteofranceObservations).toBe('cle-des-observations-5678');

    // L'effacer ne touche pas à l'autre ; une valeur illisible vaut null.
    act(() => result.current.setMeteoFranceObservationsKey(null));
    expect(result.current.preferences.apiKeys.meteofranceObservations).toBeNull();
    expect(result.current.preferences.apiKeys.meteofrance).toBe('cle-du-bulletin-1234');
    act(() => result.current.setMeteoFranceObservationsKey('cle-des-observations-5678'));
    act(() => result.current.setMeteoFranceObservationsKey('trop court'));
    expect(result.current.preferences.apiKeys.meteofranceObservations).toBeNull();
  });

  it('n’enregistre jamais une clé à moitié valide : une valeur illisible ou effacée vaut null', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setMeteoFranceKey('cle-meteofrance-1234'));
    act(() => result.current.setMeteoFranceKey('trop court'));
    expect(result.current.preferences.apiKeys.meteofrance).toBeNull();

    act(() => result.current.setMeteoFranceKey('cle-meteofrance-1234'));
    act(() => result.current.setMeteoFranceKey(null));
    expect(result.current.preferences.apiKeys.meteofrance).toBeNull();
  });

  it('purgeLocalData efface aussi les deux clés de Météo-France', async () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setMeteoFranceKey('cle-meteofrance-1234'));
    act(() => result.current.setMeteoFranceObservationsKey('cle-observations-5678'));

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(result.current.preferences.apiKeys.meteofrance).toBeNull();
    expect(result.current.preferences.apiKeys.meteofranceObservations).toBeNull();
    const left = localStorage.getItem('meteo-fr:prefs') ?? '';
    expect(left).not.toContain('cle-meteofrance-1234');
    expect(left).not.toContain('cle-observations-5678');
  });

  it('purgeLocalData efface aussi les cartes téléchargées', async () => {
    // Les tuiles gardees disent quelles zones l'utilisateur a regardees : « tout effacer » les compte.
    const { result } = renderHook(() => usePreferences());

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(storage.clearTileCache).toHaveBeenCalledOnce();
  });

  it('purgeLocalData oublie aussi la mise à jour de l’application repoussée', async () => {
    writePostponedApk(14);
    const { result } = renderHook(() => usePreferences());

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(readPostponedApk()).toBeNull();
  });

  it('purgeLocalData remet les cartes du premier lancement, meme gardees seulement en memoire', async () => {
    // Stockage ferme pour cette seule cle : les cartes fermees ne vivent alors qu'en memoire, hors de
    // portee du balayage du stockage local.
    const realSetItem = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === 'meteo-fr:welcome-closed') {
        throw new Error('quota');
      }
      realSetItem.call(this, key, value);
    });
    try {
      writeWelcomeClosed(['observe', 'estime', 'prevu']);
      expect(readWelcomeClosed()).toEqual(['observe', 'estime', 'prevu']);
      const { result } = renderHook(() => usePreferences());

      await act(async () => {
        await result.current.purgeLocalData();
      });

      expect(readWelcomeClosed()).toEqual([]);
    } finally {
      spy.mockRestore();
      resetMemoryWelcomeForTests();
    }
  });

  it('purgeLocalData efface aussi les cartes fermees gardees dans le stockage local', async () => {
    writeWelcomeClosed(['observe']);
    expect(localStorage.getItem('meteo-fr:welcome-closed')).not.toBeNull();
    const { result } = renderHook(() => usePreferences());

    await act(async () => {
      await result.current.purgeLocalData();
    });

    expect(localStorage.getItem('meteo-fr:welcome-closed')).toBeNull();
    expect(readWelcomeClosed()).toEqual([]);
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

  it('retient le rythme de l’actualisation automatique, le persiste, et remet le defaut quand il est illisible', () => {
    const { result } = renderHook(() => usePreferences());
    expect(result.current.preferences.refresh.hours).toBe(1);
    act(() => result.current.setRefreshHours(2));
    expect(result.current.preferences.refresh.hours).toBe(2);
    const stored = JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? '{}') as {
      refresh: { hours: number };
    };
    expect(stored.refresh.hours).toBe(2);
    act(() => result.current.setRefreshHours(0));
    expect(result.current.preferences.refresh.hours).toBe(0);
    // Une valeur hors des trois choix ne coupe pas l'actualisation par erreur : c'est le defaut.
    act(() => result.current.setRefreshHours(7 as unknown as 0));
    expect(result.current.preferences.refresh.hours).toBe(1);
  });
});
