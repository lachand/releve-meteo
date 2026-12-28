import { describe, expect, it } from 'vitest';
import type { Place } from './types';
import {
  DEFAULT_REFRESH_HOURS,
  REFRESH_CHOICES,
  REFRESH_LIMITED_MAX_MS,
  REFRESH_LIMITED_MS,
  REFRESH_MAX_PLACES,
  REFRESH_MIN_DELAY_MS,
  REFRESH_RETRY_MS,
  WATCH_IDLE_INTERVAL_MS,
  attemptFromFailure,
  nextRefreshAt,
  normalizeRefreshHours,
  normalizeRefreshRecord,
  refreshDelayMs,
  refreshDue,
  refreshPlaces,
  watchIntervalMs,
} from './refresh';

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 8, 28, 12, 0, 0);

function place(id: string): Place {
  return {
    id,
    name: id,
    latitude: 45,
    longitude: 4,
    elevation: 100,
    admin: '',
    alias: null,
  };
}

describe('normalizeRefreshHours', () => {
  it('garde les trois choix connus', () => {
    expect(normalizeRefreshHours(0)).toBe(0);
    expect(normalizeRefreshHours(1)).toBe(1);
    expect(normalizeRefreshHours(2)).toBe(2);
  });

  it('retombe sur toutes les heures pour tout le reste, jamais sur « jamais »', () => {
    for (const value of [3, -1, 0.5, 1.5, '1', null, undefined, Number.NaN, {}, [], true]) {
      expect(normalizeRefreshHours(value)).toBe(DEFAULT_REFRESH_HOURS);
    }
    expect(DEFAULT_REFRESH_HOURS).toBe(1);
  });

  it('propose les heures, puis jamais, dans cet ordre', () => {
    expect(REFRESH_CHOICES).toEqual([1, 2, 0]);
  });
});

describe('nextRefreshAt', () => {
  it('ne prevoit rien quand l actualisation est coupee', () => {
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 0, lastAttempt: null })).toBeNull();
  });

  it('est tout de suite pour une prevision jamais lue', () => {
    expect(nextRefreshAt({ fetchedAtMs: null, hours: 1, lastAttempt: null })).toBe(0);
  });

  it('attend l intervalle choisi apres la lecture de la prevision', () => {
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 1, lastAttempt: null })).toBe(T0 + HOUR);
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 2, lastAttempt: null })).toBe(T0 + 2 * HOUR);
  });

  it('suit la lecture reussie : l intervalle repart de la nouvelle prevision', () => {
    const attempt = { atMs: T0 + HOUR, outcome: 'ok' as const, retryAfterMs: null };
    expect(nextRefreshAt({ fetchedAtMs: T0 + HOUR, hours: 1, lastAttempt: attempt })).toBe(
      T0 + 2 * HOUR,
    );
  });

  it('attend un quart d heure apres un echec ordinaire, jamais en boucle serree', () => {
    const attempt = { atMs: T0 + HOUR, outcome: 'failed' as const, retryAfterMs: null };
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 1, lastAttempt: attempt })).toBe(
      T0 + HOUR + REFRESH_RETRY_MS,
    );
  });

  it('n avance pas l heure d une lecture quand l echec est plus ancien que l intervalle', () => {
    // Echec a T0 + 10 min, intervalle de 2 h depuis T0 : le plus tardif des deux gagne.
    const attempt = { atMs: T0 + 10 * 60_000, outcome: 'failed' as const, retryAfterMs: null };
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 2, lastAttempt: attempt })).toBe(T0 + 2 * HOUR);
  });

  it('attend ce que demande le service apres une limite d appels', () => {
    const attempt = {
      atMs: T0 + HOUR,
      outcome: 'rate_limited' as const,
      retryAfterMs: 2 * HOUR,
    };
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 1, lastAttempt: attempt })).toBe(T0 + 3 * HOUR);
  });

  it('attend une heure apres une limite d appels sans consigne', () => {
    const attempt = { atMs: T0 + HOUR, outcome: 'rate_limited' as const, retryAfterMs: null };
    expect(nextRefreshAt({ fetchedAtMs: T0, hours: 1, lastAttempt: attempt })).toBe(
      T0 + HOUR + REFRESH_LIMITED_MS,
    );
  });

  it('plafonne une consigne du service trop longue, et releve une consigne trop courte', () => {
    const long = { atMs: T0, outcome: 'rate_limited' as const, retryAfterMs: 48 * HOUR };
    expect(nextRefreshAt({ fetchedAtMs: null, hours: 1, lastAttempt: long })).toBe(
      T0 + REFRESH_LIMITED_MAX_MS,
    );
    const short = { atMs: T0, outcome: 'rate_limited' as const, retryAfterMs: 1000 };
    expect(nextRefreshAt({ fetchedAtMs: null, hours: 1, lastAttempt: short })).toBe(
      T0 + REFRESH_RETRY_MS,
    );
  });
});

describe('refreshDue', () => {
  it('n est jamais due quand l actualisation est coupee', () => {
    expect(refreshDue({ fetchedAtMs: null, hours: 0, lastAttempt: null, nowMs: T0 })).toBe(false);
    expect(
      refreshDue({ fetchedAtMs: T0, hours: 0, lastAttempt: null, nowMs: T0 + 99 * HOUR }),
    ).toBe(false);
  });

  it('est due pour une prevision jamais lue', () => {
    expect(refreshDue({ fetchedAtMs: null, hours: 1, lastAttempt: null, nowMs: T0 })).toBe(true);
  });

  it('est due a l instant exact de l intervalle, pas avant', () => {
    const input = { fetchedAtMs: T0, hours: 1 as const, lastAttempt: null };
    expect(refreshDue({ ...input, nowMs: T0 + HOUR - 1 })).toBe(false);
    expect(refreshDue({ ...input, nowMs: T0 + HOUR })).toBe(true);
    expect(refreshDue({ ...input, nowMs: T0 + 5 * HOUR })).toBe(true);
  });

  it('attend la fin de l attente apres un echec', () => {
    const lastAttempt = { atMs: T0 + HOUR, outcome: 'failed' as const, retryAfterMs: null };
    const input = { fetchedAtMs: T0, hours: 1 as const, lastAttempt };
    expect(refreshDue({ ...input, nowMs: T0 + HOUR + REFRESH_RETRY_MS - 1 })).toBe(false);
    expect(refreshDue({ ...input, nowMs: T0 + HOUR + REFRESH_RETRY_MS })).toBe(true);
  });
});

describe('refreshDelayMs', () => {
  it('ne donne rien quand l actualisation est coupee', () => {
    expect(refreshDelayMs({ fetchedAtMs: T0, hours: 0, lastAttempt: null, nowMs: T0 })).toBeNull();
  });

  it('donne le temps restant avant l echeance', () => {
    expect(
      refreshDelayMs({ fetchedAtMs: T0, hours: 1, lastAttempt: null, nowMs: T0 + 20 * 60_000 }),
    ).toBe(40 * 60_000);
  });

  it('ne descend jamais sous le delai minimal, meme echeance depassee', () => {
    expect(
      refreshDelayMs({ fetchedAtMs: T0, hours: 1, lastAttempt: null, nowMs: T0 + 3 * HOUR }),
    ).toBe(REFRESH_MIN_DELAY_MS);
    expect(
      refreshDelayMs({ fetchedAtMs: T0, hours: 1, lastAttempt: null, nowMs: T0 + HOUR - 5 }),
    ).toBe(REFRESH_MIN_DELAY_MS);
  });
});

describe('attemptFromFailure', () => {
  it('lit une limite d appels avec la consigne du service', () => {
    expect(attemptFromFailure(T0, { kind: 'rate_limited', retryAfterMs: 90_000 })).toEqual({
      atMs: T0,
      outcome: 'rate_limited',
      retryAfterMs: 90_000,
    });
  });

  it('range tout autre echec comme ordinaire, sans consigne', () => {
    expect(attemptFromFailure(T0, { kind: 'network' })).toEqual({
      atMs: T0,
      outcome: 'failed',
      retryAfterMs: null,
    });
    expect(attemptFromFailure(T0, { kind: 'timeout' })).toEqual({
      atMs: T0,
      outcome: 'failed',
      retryAfterMs: null,
    });
    expect(attemptFromFailure(T0, { kind: 'server_error' })).toEqual({
      atMs: T0,
      outcome: 'failed',
      retryAfterMs: null,
    });
    expect(attemptFromFailure(T0, { kind: 'malformed' })).toEqual({
      atMs: T0,
      outcome: 'failed',
      retryAfterMs: null,
    });
  });

  it('range une limite sans delai lisible comme une limite sans consigne', () => {
    expect(attemptFromFailure(T0, { kind: 'rate_limited', retryAfterMs: null })).toEqual({
      atMs: T0,
      outcome: 'rate_limited',
      retryAfterMs: null,
    });
  });
});

describe('refreshPlaces', () => {
  it('garde l ordre, sans doublon', () => {
    const places = ['a', 'b', 'a', 'c', 'b'].map(place);
    expect(refreshPlaces(places).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('se limite a cinq lieux : le quota gratuit du service est partage', () => {
    const places = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(place);
    expect(REFRESH_MAX_PLACES).toBe(5);
    expect(refreshPlaces(places).map((p) => p.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('compte les doublons avant de couper, pas apres', () => {
    const places = ['a', 'a', 'a', 'b', 'c', 'd', 'e', 'f'].map(place);
    expect(refreshPlaces(places).map((p) => p.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('accepte une autre limite', () => {
    expect(refreshPlaces(['a', 'b', 'c'].map(place), 2).map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('ne rend rien sans lieu', () => {
    expect(refreshPlaces([])).toEqual([]);
  });
});

describe('normalizeRefreshRecord', () => {
  const good = { atMs: T0, source: 'android', tried: 3, ok: 2, limited: false };

  it('garde un enregistrement lisible', () => {
    expect(normalizeRefreshRecord(good)).toEqual(good);
    expect(normalizeRefreshRecord({ ...good, source: 'service-worker', limited: true })).toEqual({
      ...good,
      source: 'service-worker',
      limited: true,
    });
  });

  it('ecarte tout ce qui n est pas un enregistrement : rien a dire, jamais un zero', () => {
    for (const value of [
      null,
      undefined,
      'texte',
      42,
      [],
      {},
      { ...good, atMs: 'hier' },
      { ...good, atMs: Number.NaN },
      { ...good, atMs: Number.POSITIVE_INFINITY },
      { ...good, source: 'page' },
      { ...good, source: 3 },
      { ...good, tried: -1 },
      { ...good, tried: 1.5 },
      { ...good, ok: '2' },
      { ...good, ok: 4 },
      { ...good, limited: 'oui' },
    ]) {
      expect(normalizeRefreshRecord(value)).toBeNull();
    }
  });
});

describe('watchIntervalMs', () => {
  it('demande au navigateur le rythme choisi', () => {
    expect(watchIntervalMs(1)).toBe(HOUR);
    expect(watchIntervalMs(2)).toBe(2 * HOUR);
  });

  it('garde les trois heures de la veille des alertes quand l actualisation est coupee', () => {
    expect(watchIntervalMs(0)).toBe(WATCH_IDLE_INTERVAL_MS);
    expect(WATCH_IDLE_INTERVAL_MS).toBe(3 * HOUR);
  });
});
