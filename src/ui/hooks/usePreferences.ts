import { clearDiagnostics } from '../../data/cache/diagnostics';
import { useCallback, useState } from 'react';
import { clearPostponedApk } from '../../data/cache/apkUpdatePostponed';
import { clearAllLocalData } from '../../data/cache/db';
import { clearLastPlace } from '../../data/cache/lastPlace';
import { clearAppLocalStorage } from '../../data/cache/localStorageSweep';
import { clearModelChoices } from '../../data/cache/modelChoice';
import { clearOwnReadings } from '../../data/cache/ownReadingsStore';
import {
  addAlert as addAlertToPrefs,
  addFavourite as addFavouriteToPrefs,
  defaultPreferences,
  readPreferences,
  removeAlert as removeAlertFromPrefs,
  removeFavourite as removeFavouriteFromPrefs,
  reorderFavourites as reorderFavouritesInPrefs,
  setAlertPause as setAlertPauseInPrefs,
  setAlias as setAliasInPrefs,
  setApiKey as setApiKeyInPrefs,
  setDirection as setDirectionInPrefs,
  setPeakKwp as setPeakKwpInPrefs,
  setQuickReading as setQuickReadingInPrefs,
  setRefreshHours as setRefreshHoursInPrefs,
  setSlotThresholds as setSlotThresholdsInPrefs,
  setTheme as setThemeInPrefs,
  setWindUnit as setWindUnitInPrefs,
  toggleAlert as toggleAlertInPrefs,
  writePreferences,
} from '../../data/cache/preferences';
import { clearQuickObservations } from '../../data/cache/quickObservationsStore';
import { clearRecentPlaces } from '../../data/cache/recentPlaces';
import { clearWelcomeClosed } from '../../data/cache/welcomeClosed';
import type { RefreshHours } from '../../domain/refresh';
import type { NewAlertRule, Place, Preferences, SlotThresholds } from '../../domain/types';
import { clearTileCache, requestPersistentStorageOnce } from '../../pwa/storage';

export interface PreferencesApi {
  readonly preferences: Preferences;
  readonly addFavourite: (place: Place) => void;
  readonly removeFavourite: (placeId: string) => void;
  readonly reorderFavourites: (orderedIds: readonly string[]) => void;
  readonly setAlias: (placeId: string, alias: string | null) => void;
  readonly setWindUnit: (wind: 'kmh' | 'kt') => void;
  readonly setTheme: (theme: Preferences['theme']) => void;
  /** Direction visuelle (DESIGN.md section 10), independante du theme clair ou sombre. */
  readonly setDirection: (direction: Preferences['direction']) => void;
  readonly setQuickReading: (quick: boolean) => void;
  /** Rythme de l'actualisation automatique des previsions : 1, 2 heures, ou 0 (jamais). */
  readonly setRefreshHours: (hours: RefreshHours) => void;
  readonly setPeakKwp: (peakKwp: number | null) => void;
  /** Seuils de « Quand ? » : ce qui est illisible ou hors bornes est ecarte avant d'etre garde. */
  readonly setSlotThresholds: (slots: SlotThresholds) => void;
  /** Cle personnelle de l'API des bulletins d'avalanche de Meteo-France ; `null` ou illisible : effacee. */
  readonly setMeteoFranceKey: (key: string | null) => void;
  /** La cle de l'API « Donnees d'observation », quand elle est distincte de celle du bulletin. */
  readonly setMeteoFranceObservationsKey: (key: string | null) => void;
  readonly addAlert: (rule: NewAlertRule) => void;
  readonly toggleAlert: (id: string) => void;
  readonly removeAlert: (id: string) => void;
  /** Met une regle en pause jusqu'a cet instant (epoch ms), ou la reprend (null). */
  readonly pauseAlert: (id: string, untilUtcMs: number | null) => void;
  readonly purgeLocalData: () => Promise<void>;
}

/** Identifiant de regle : unique sur l'appareil, sans dependance. */
function newAlertId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Facade React sur `data/cache/preferences.ts` : lit une fois au montage,
 * puis tient l'etat en memoire et le reecrit a chaque mutation. Ferme
 * l'ecart de IMPLEMENTATION_PLAN.md section 3 point 2 : `persist()` n'est
 * demande qu'au moment ou le tout premier favori est reellement enregistre.
 */
export function usePreferences(): PreferencesApi {
  const [preferences, setPreferences] = useState<Preferences>(() => readPreferences());

  const addFavourite = useCallback((place: Place) => {
    setPreferences((current) => {
      const { preferences: next, wasFirstFavourite } = addFavouriteToPrefs(current, place);
      writePreferences(next);
      if (wasFirstFavourite) {
        void requestPersistentStorageOnce();
      }
      return next;
    });
  }, []);

  const removeFavourite = useCallback((placeId: string) => {
    setPreferences((current) => {
      const next = removeFavouriteFromPrefs(current, placeId);
      writePreferences(next);
      return next;
    });
  }, []);

  const reorderFavourites = useCallback((orderedIds: readonly string[]) => {
    setPreferences((current) => {
      const next = reorderFavouritesInPrefs(current, orderedIds);
      writePreferences(next);
      return next;
    });
  }, []);

  const setAlias = useCallback((placeId: string, alias: string | null) => {
    setPreferences((current) => {
      const next = setAliasInPrefs(current, placeId, alias);
      writePreferences(next);
      return next;
    });
  }, []);

  const setWindUnit = useCallback((wind: 'kmh' | 'kt') => {
    setPreferences((current) => {
      const next = setWindUnitInPrefs(current, wind);
      writePreferences(next);
      return next;
    });
  }, []);

  const setPeakKwp = useCallback((peakKwp: number | null) => {
    setPreferences((current) => {
      const next = setPeakKwpInPrefs(current, peakKwp);
      writePreferences(next);
      return next;
    });
  }, []);

  const setMeteoFranceKey = useCallback((key: string | null) => {
    setPreferences((current) => {
      const next = setApiKeyInPrefs(current, 'meteofrance', key);
      writePreferences(next);
      return next;
    });
  }, []);

  const setMeteoFranceObservationsKey = useCallback((key: string | null) => {
    setPreferences((current) => {
      const next = setApiKeyInPrefs(current, 'meteofranceObservations', key);
      writePreferences(next);
      return next;
    });
  }, []);

  const setTheme = useCallback((theme: Preferences['theme']) => {
    setPreferences((current) => {
      const next = setThemeInPrefs(current, theme);
      writePreferences(next);
      return next;
    });
  }, []);

  const setDirection = useCallback((direction: Preferences['direction']) => {
    setPreferences((current) => {
      const next = setDirectionInPrefs(current, direction);
      writePreferences(next);
      return next;
    });
  }, []);

  const setQuickReading = useCallback((quick: boolean) => {
    setPreferences((current) => {
      const next = setQuickReadingInPrefs(current, quick);
      writePreferences(next);
      return next;
    });
  }, []);

  const setRefreshHours = useCallback((hours: RefreshHours) => {
    setPreferences((current) => {
      const next = setRefreshHoursInPrefs(current, hours);
      writePreferences(next);
      return next;
    });
  }, []);

  const update = useCallback((change: (current: Preferences) => Preferences) => {
    setPreferences((current) => {
      const next = change(current);
      writePreferences(next);
      return next;
    });
  }, []);

  const setSlotThresholds = useCallback(
    (slots: SlotThresholds) => update((current) => setSlotThresholdsInPrefs(current, slots)),
    [update],
  );

  const addAlert = useCallback(
    (rule: NewAlertRule) =>
      update((current) => addAlertToPrefs(current, { ...rule, id: newAlertId() })),
    [update],
  );
  const toggleAlert = useCallback(
    (id: string) => update((current) => toggleAlertInPrefs(current, id)),
    [update],
  );
  const removeAlert = useCallback(
    (id: string) => update((current) => removeAlertFromPrefs(current, id)),
    [update],
  );
  const pauseAlert = useCallback(
    (id: string, untilUtcMs: number | null) =>
      update((current) => setAlertPauseInPrefs(current, id, untilUtcMs)),
    [update],
  );

  const purgeLocalData = useCallback(async () => {
    await clearAllLocalData();
    // Les cartes telechargees disent aussi ou l'on a regarde la meteo.
    await clearTileCache();
    clearDiagnostics();
    clearModelChoices();
    // Ou l'on a regarde la meteo s'efface avec le reste.
    clearLastPlace();
    clearRecentPlaces();
    clearPostponedApk();
    // Les cartes du premier lancement reviennent, comme sur un appareil neuf.
    clearWelcomeClosed();
    // Ce que l'utilisateur a saisi lui-meme (la page de confidentialite promet que tout s'efface).
    clearQuickObservations();
    clearOwnReadings();
    // En dernier : toute autre cle de l'application, meme ajoutee plus tard sans que la purge la connaisse.
    clearAppLocalStorage();
    const defaults = defaultPreferences();
    writePreferences(defaults);
    setPreferences(defaults);
  }, []);

  return {
    preferences,
    addFavourite,
    removeFavourite,
    reorderFavourites,
    setAlias,
    setWindUnit,
    setTheme,
    setDirection,
    setQuickReading,
    setRefreshHours,
    setPeakKwp,
    setSlotThresholds,
    setMeteoFranceKey,
    setMeteoFranceObservationsKey,
    addAlert,
    toggleAlert,
    removeAlert,
    pauseAlert,
    purgeLocalData,
  };
}
