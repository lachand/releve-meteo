import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_PLACE, buildBundle, buildHourlyTimeline } from '../../../tests/factories';
import type { HttpFailure } from '../../data/clients/http';
import * as repository from '../../data/repository';
import type { ForecastResult } from '../../data/repository';
import type { RefreshHours } from '../../domain/refresh';
import type { Place } from '../../domain/types';
import { useForecast } from './useForecast';

vi.mock('../../data/repository', () => ({
  getForecast: vi.fn(),
}));

vi.mock('../../pwa/storage', () => ({
  ensureStorageHeadroom: vi.fn().mockResolvedValue(undefined),
}));

const T0 = new Date('2026-09-28T13:27:00Z').getTime();
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 48);
const OTHER_PLACE: Place = { ...TEST_PLACE, id: '45.7578:4.8320', name: 'Lyon' };

/** Une lecture reussie : le type etroit laisse les tests reprendre sa valeur. */
interface Read {
  readonly ok: true;
  readonly value: ForecastResult;
}

function fresh(fetchedAt: number, place: Place = TEST_PLACE): Read {
  return {
    ok: true,
    value: {
      bundle: buildBundle({ timeline: TIMELINE, models: ['arome'], place, fetchedAt }),
      fromCache: false,
      stale: false,
      missingModels: [],
    },
  };
}

/** Une copie perimee servie parce que la lecture a echoue : ce n'est pas une lecture fraiche. */
function servedStale(fetchedAt: number, failure: HttpFailure): Read {
  return { ok: true, value: { ...fresh(fetchedAt).value, stale: true, failure } };
}

const getForecast = vi.mocked(repository.getForecast);

/** Lance les minuteries et les promesses en attente, jusqu'a l'instant donne. */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

function setOnline(online: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

function render(place: Place | null, hours?: RefreshHours) {
  return renderHook(
    (props: { place: Place | null; hours?: RefreshHours }) =>
      props.hours === undefined ? useForecast(props.place) : useForecast(props.place, props.hours),
    { initialProps: { place, hours } },
  );
}

/** La prevision montree a l'ecran, ou null. */
function shownResult(state: ReturnType<typeof useForecast>): ForecastResult | null {
  return state?.status === 'ready' ? state.result : null;
}

/** L'instant de lecture de la prevision montree, ou null. */
function shownAt(state: ReturnType<typeof useForecast>): number | null {
  return state?.status === 'ready' ? state.result.bundle.fetchedAt : null;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(T0);
  getForecast.mockReset();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useForecast : la lecture du lieu', () => {
  it('lit la prevision du lieu une fois, sans rien programmer par defaut', async () => {
    getForecast.mockResolvedValue(fresh(T0));
    const { result } = render(TEST_PLACE);
    expect(result.current).toEqual({ status: 'loading' });
    await advance(0);
    expect(shownAt(result.current)).toBe(T0);
    await advance(24 * HOUR);
    expect(getForecast).toHaveBeenCalledTimes(1);
  });

  it('rend null sans lieu, et ne lit rien', async () => {
    const { result } = render(null, 1);
    expect(result.current).toBeNull();
    await advance(5 * HOUR);
    expect(getForecast).not.toHaveBeenCalled();
  });

  it('dit l echec quand rien n est gardee, avec l heure du constat', async () => {
    getForecast.mockResolvedValue({ ok: false, failure: { kind: 'network' } });
    const { result } = render(TEST_PLACE, 1);
    await advance(0);
    expect(result.current).toEqual({
      status: 'error',
      failure: { kind: 'network' },
      failedAt: T0,
    });
  });

  it('passe en chargement et relit quand le lieu change, sans attendre l echeance', async () => {
    getForecast.mockResolvedValueOnce(fresh(T0)).mockResolvedValueOnce(fresh(T0, OTHER_PLACE));
    const { result, rerender } = render(TEST_PLACE, 1);
    await advance(0);
    expect(shownAt(result.current)).toBe(T0);
    rerender({ place: OTHER_PLACE, hours: 1 });
    expect(result.current).toEqual({ status: 'loading' });
    await advance(0);
    expect(result.current?.status === 'ready' && result.current.result.bundle.place.id).toBe(
      OTHER_PLACE.id,
    );
    expect(getForecast).toHaveBeenCalledTimes(2);
  });
});

describe('useForecast : l actualisation de l ecran ouvert', () => {
  it('relit toutes les heures quand le reglage le dit, et date chaque lecture', async () => {
    getForecast
      .mockResolvedValueOnce(fresh(T0))
      .mockResolvedValueOnce(fresh(T0 + HOUR))
      .mockResolvedValueOnce(fresh(T0 + 2 * HOUR));
    const { result } = render(TEST_PLACE, 1);
    await advance(0);
    expect(shownAt(result.current)).toBe(T0);
    await advance(HOUR - MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(1);
    await advance(MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(shownAt(result.current)).toBe(T0 + HOUR);
    await advance(HOUR);
    expect(getForecast).toHaveBeenCalledTimes(3);
    expect(shownAt(result.current)).toBe(T0 + 2 * HOUR);
  });

  it('relit sans passer par le chargement : l ecran ne clignote pas', async () => {
    getForecast.mockResolvedValueOnce(fresh(T0)).mockResolvedValueOnce(fresh(T0 + HOUR));
    const statuses: string[] = [];
    const { result } = renderHook(() => {
      const state = useForecast(TEST_PLACE, 1);
      statuses.push(state?.status ?? 'null');
      return state;
    });
    await advance(0);
    await advance(HOUR);
    expect(shownAt(result.current)).toBe(T0 + HOUR);
    expect(statuses.filter((status) => status === 'loading')).toHaveLength(1);
    expect(statuses[statuses.length - 1]).toBe('ready');
  });

  it('attend deux heures quand le reglage le dit', async () => {
    getForecast.mockResolvedValueOnce(fresh(T0)).mockResolvedValueOnce(fresh(T0 + 2 * HOUR));
    const { result } = render(TEST_PLACE, 2);
    await advance(0);
    await advance(HOUR + 59 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(1);
    await advance(MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(shownAt(result.current)).toBe(T0 + 2 * HOUR);
  });

  it('ne relit jamais quand l actualisation est coupee', async () => {
    getForecast.mockResolvedValue(fresh(T0));
    render(TEST_PLACE, 0);
    await advance(0);
    await advance(48 * HOUR);
    expect(getForecast).toHaveBeenCalledTimes(1);
  });

  it('suit un changement de reglage : rythme change, puis coupe, puis remis', async () => {
    getForecast.mockImplementation(() => Promise.resolve(fresh(Date.now())));
    const { rerender } = render(TEST_PLACE, 2);
    await advance(0);
    expect(getForecast).toHaveBeenCalledTimes(1);
    // Passe a toutes les heures : l'echeance (une heure apres la lecture) arrive plus tot.
    rerender({ place: TEST_PLACE, hours: 1 });
    await advance(HOUR);
    expect(getForecast).toHaveBeenCalledTimes(2);
    // Coupe : plus rien, meme longtemps apres.
    rerender({ place: TEST_PLACE, hours: 0 });
    await advance(10 * HOUR);
    expect(getForecast).toHaveBeenCalledTimes(2);
    // Remis : la prevision affichee date de plus d'une heure, la relecture suit sans rafale.
    rerender({ place: TEST_PLACE, hours: 1 });
    await advance(29 * 1000);
    expect(getForecast).toHaveBeenCalledTimes(2);
    await advance(2 * 1000);
    expect(getForecast).toHaveBeenCalledTimes(3);
    await advance(10 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(3);
  });

  it('ne programme rien tant que la page est cachee, et reprend quand elle revient', async () => {
    getForecast.mockImplementation(() => Promise.resolve(fresh(Date.now())));
    render(TEST_PLACE, 1);
    await advance(0);
    setVisibility('hidden');
    await advance(5 * HOUR);
    expect(getForecast).toHaveBeenCalledTimes(1);
    // Au retour, la prevision a cinq heures : une seule lecture, apres le delai minimal.
    setVisibility('visible');
    await advance(29 * 1000);
    expect(getForecast).toHaveBeenCalledTimes(1);
    await advance(2 * 1000);
    expect(getForecast).toHaveBeenCalledTimes(2);
    await advance(10 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
  });

  it('une page cachee puis montree avant l echeance garde son echeance', async () => {
    getForecast.mockImplementation(() => Promise.resolve(fresh(Date.now())));
    render(TEST_PLACE, 1);
    await advance(0);
    setVisibility('hidden');
    await advance(10 * MINUTE);
    setVisibility('visible');
    await advance(49 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(1);
    await advance(2 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
  });

  it('ne tente aucune lecture hors ligne, et reprend au retour du reseau', async () => {
    getForecast.mockImplementation(() => Promise.resolve(fresh(Date.now())));
    render(TEST_PLACE, 1);
    await advance(0);
    setOnline(false);
    await advance(3 * HOUR);
    expect(getForecast).toHaveBeenCalledTimes(1);
    setOnline(true);
    await advance(31 * 1000);
    expect(getForecast).toHaveBeenCalledTimes(2);
  });

  it('ne relit plus apres le demontage', async () => {
    getForecast.mockResolvedValue(fresh(T0));
    const { unmount } = render(TEST_PLACE, 1);
    await advance(0);
    unmount();
    await advance(5 * HOUR);
    expect(getForecast).toHaveBeenCalledTimes(1);
  });

  it('repart de la lecture la plus recente quand une autre actualisation l a faite avant', async () => {
    // Le widget ou le service worker a relu a T0 + 40 min : la page la retrouve a son echeance,
    // et la suivante est une heure apres celle-la, pas une heure apres la sienne.
    getForecast
      .mockResolvedValueOnce(fresh(T0))
      .mockResolvedValueOnce({
        ok: true,
        value: { ...fresh(T0 + 40 * MINUTE).value, fromCache: true },
      })
      .mockResolvedValue(fresh(T0 + 100 * MINUTE));
    const { result } = render(TEST_PLACE, 1);
    await advance(0);
    await advance(HOUR);
    expect(shownAt(result.current)).toBe(T0 + 40 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    // Prochaine echeance : T0 + 100 min, soit 40 minutes plus tard.
    await advance(39 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    await advance(2 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(3);
  });
});

describe('useForecast : quand la relecture echoue', () => {
  it('garde la prevision affichee quand le reseau ne repond pas, et reessaie au bout de 15 minutes', async () => {
    getForecast
      .mockResolvedValueOnce(fresh(T0))
      .mockResolvedValueOnce(servedStale(T0, { kind: 'network' }))
      .mockResolvedValueOnce(fresh(T0 + 75 * MINUTE));
    const { result } = render(TEST_PLACE, 1);
    await advance(0);
    const before = shownResult(result.current);
    await advance(HOUR);
    expect(getForecast).toHaveBeenCalledTimes(2);
    // La copie perimee rendue a la place n'est pas une lecture : l'ecran garde la sienne, sans bandeau.
    expect(shownResult(result.current)).toBe(before);
    expect(shownResult(result.current)?.stale).toBe(false);
    await advance(14 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    await advance(2 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(3);
    expect(shownAt(result.current)).toBe(T0 + 75 * MINUTE);
  });

  it('attend ce que le service demande apres une limite d appels, sans dessous de 15 minutes ni dessus de 6 heures', async () => {
    getForecast
      .mockResolvedValueOnce(fresh(T0))
      .mockResolvedValueOnce(servedStale(T0, { kind: 'rate_limited', retryAfterMs: 30 * 1000 }))
      .mockResolvedValueOnce(servedStale(T0, { kind: 'rate_limited', retryAfterMs: 24 * HOUR }))
      .mockResolvedValue(fresh(Date.now()));
    render(TEST_PLACE, 1);
    await advance(0);
    await advance(HOUR);
    expect(getForecast).toHaveBeenCalledTimes(2);
    // 30 secondes demandees : le plancher de 15 minutes s'applique.
    await advance(14 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    await advance(2 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(3);
    // 24 heures demandees : au plus 6 heures.
    await advance(6 * HOUR - MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(3);
    await advance(2 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(4);
  });

  it('garde la prevision affichee quand plus rien n est gardee non plus, et patiente', async () => {
    getForecast
      .mockResolvedValueOnce(fresh(T0))
      .mockResolvedValueOnce({ ok: false, failure: { kind: 'server_error', status: 503 } })
      .mockResolvedValueOnce(fresh(T0 + 75 * MINUTE));
    const { result } = render(TEST_PLACE, 1);
    await advance(0);
    const before = shownResult(result.current);
    await advance(HOUR);
    expect(shownResult(result.current)).toBe(before);
    expect(result.current?.status).toBe('ready');
    await advance(16 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(3);
  });

  it('dit l echec d un lieu jamais lu, sans insister avant 15 minutes', async () => {
    getForecast
      .mockResolvedValueOnce({ ok: false, failure: { kind: 'network' } })
      .mockResolvedValue(fresh(T0 + 20 * MINUTE));
    const { result } = render(TEST_PLACE, 1);
    await advance(0);
    expect(result.current?.status).toBe('error');
    await advance(14 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(1);
    await advance(2 * MINUTE);
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(result.current?.status).toBe('ready');
  });
});
