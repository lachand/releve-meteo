import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_PLACE, buildBundle, buildHourlyTimeline } from '../../../tests/factories';
import * as repository from '../../data/repository';
import type { ForecastResult } from '../../data/repository';
import type { Place } from '../../domain/types';
import { computeCascadeView } from '../cascadeView';
import {
  FAVOURITE_LOADS_AT_ONCE,
  resetFavouriteLoadsForTests,
  snapshotFromView,
  snapshotOf,
  useFavouriteSnapshots,
} from './useFavouriteSnapshots';

vi.mock('../../data/repository', () => ({
  getForecast: vi.fn(),
  peekVerifications: vi.fn().mockResolvedValue(null),
}));

// 15 h 27 locale : l'heure de 16 h est la premiere a venir.
const NOW = new Date('2026-09-28T13:27:00Z');
const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 72);

describe('snapshotOf', () => {
  const bundle = buildBundle({
    timeline: TIMELINE,
    models: ['arome', 'ecmwf'],
    values: (model) => ({ temperature: model === 'arome' ? 21.4 : 19 }),
  });

  it('donne la valeur du moment selon le modele que retiendrait la page du lieu', () => {
    const snapshot = snapshotOf({
      place: TEST_PLACE,
      bundle,
      verification: [],
      preferred: null,
      now: NOW,
    });
    expect(snapshot.status).toBe('ready');
    if (snapshot.status !== 'ready') return;
    // Maille la plus fine pour l'heure qui vient : AROME.
    expect(snapshot.model).toBe('arome');
    expect(snapshot.point?.time).toBe('2026-09-28T16:00');
    expect(snapshot.point?.temperature.value).toBe(21.4);
    expect(snapshot.manual).toBe(false);
  });

  it('joint le resume des 24 heures a venir, calcule sur le meme modele retenu', () => {
    const snapshot = snapshotOf({
      place: TEST_PLACE,
      bundle,
      verification: [],
      preferred: null,
      now: NOW,
    });
    expect(snapshot.status === 'ready' && snapshot.digest).toMatchObject({
      tempMin: 21.4,
      tempMax: 21.4,
    });
  });

  it('respecte le choix manuel enregistre pour ce lieu, et le signale', () => {
    const snapshot = snapshotOf({
      place: TEST_PLACE,
      bundle,
      verification: [],
      preferred: 'ecmwf',
      now: NOW,
    });
    expect(snapshot.status === 'ready' && snapshot.model).toBe('ecmwf');
    expect(snapshot.status === 'ready' && snapshot.point?.temperature.value).toBe(19);
    expect(snapshot.status === 'ready' && snapshot.manual).toBe(true);
  });

  it("rend un apercu sans valeur quand aucun modele ne couvre l'instant present", () => {
    const snapshot = snapshotOf({
      place: TEST_PLACE,
      bundle: buildBundle({
        timeline: buildHourlyTimeline('2026-09-27T00:00', 12),
        models: ['arome'],
      }),
      verification: [],
      preferred: null,
      now: NOW,
    });
    expect(snapshot).toMatchObject({ status: 'ready', model: null, point: null, digest: null });
  });
});

describe('snapshotFromView', () => {
  const bundle = buildBundle({
    timeline: TIMELINE,
    models: ['arome', 'ecmwf'],
    values: (model) => ({ temperature: model === 'arome' ? 21.4 : 19 }),
  });

  it('rend le meme apercu que snapshotOf quand on lui donne la cascade deja calculee par la page', () => {
    const view = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: 'ecmwf' },
      NOW,
    );
    const fromView = snapshotFromView({ place: TEST_PLACE, view, preferred: 'ecmwf', now: NOW });
    expect(fromView).toMatchObject({ status: 'ready', model: 'ecmwf', manual: true });
    expect(fromView.status === 'ready' && fromView.point?.temperature.value).toBe(19);
    expect(fromView.status === 'ready' && fromView.digest).toMatchObject({ tempMax: 19 });
    expect(fromView.status === 'ready' && fromView.hours.length).toBeGreaterThan(0);
  });

  it('suit la cascade qu on lui donne, pas une cascade recalculee : le lieu ouvert dit ce que la page dit', () => {
    // Une cascade a la main : AROME, alors que le calcul de snapshotOf choisirait peut-etre un autre.
    const view = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: 'arome' },
      NOW,
    );
    const snapshot = snapshotFromView({ place: TEST_PLACE, view, preferred: null, now: NOW });
    expect(snapshot.status === 'ready' && snapshot.model).toBe('arome');
    // Un choix manuel n'est signale que s'il est celui du point : ici aucun n'est demande.
    expect(snapshot.status === 'ready' && snapshot.manual).toBe(false);
  });
});

describe('useFavouriteSnapshots', () => {
  const BUNDLE = buildBundle({
    timeline: TIMELINE,
    models: ['arome'],
    values: () => ({ temperature: 20 }),
  });

  const placeNamed = (name: string, index: number): Place => ({
    ...TEST_PLACE,
    id: `${name}:${index}`,
    name,
  });

  /** Chaque appel de prevision attend qu'on le regle : on compte ceux qui tournent ensemble. */
  function controlledForecast() {
    const state = { running: 0, peak: 0, requested: [] as string[] };
    const gates = new Map<string, (ok: boolean) => void>();
    vi.mocked(repository.getForecast).mockImplementation(
      (request) =>
        new Promise((resolve) => {
          const id = request.place.id;
          state.requested.push(id);
          state.running += 1;
          state.peak = Math.max(state.peak, state.running);
          gates.set(id, (ok) => {
            state.running -= 1;
            resolve(
              ok
                ? {
                    ok: true,
                    value: {
                      bundle: { ...BUNDLE, place: request.place },
                      fromCache: false,
                      stale: false,
                      missingModels: [],
                    } as ForecastResult,
                  }
                : { ok: false, failure: { kind: 'network' } },
            );
          });
        }),
    );
    return { state, settle: (id: string, ok = true) => gates.get(id)?.(ok) };
  }

  beforeEach(() => {
    resetFavouriteLoadsForTests();
    vi.mocked(repository.getForecast).mockReset();
    vi.mocked(repository.peekVerifications).mockResolvedValue(null);
    localStorage.clear();
  });

  it('plafonne les previsions demandees en meme temps, les autres lieux attendent leur tour', async () => {
    const { state, settle } = controlledForecast();
    const places = Array.from({ length: 7 }, (_, index) => placeNamed(`Lieu ${index}`, index));
    const { result } = renderHook(() => useFavouriteSnapshots(places));
    await waitFor(() => expect(state.requested).toHaveLength(FAVOURITE_LOADS_AT_ONCE));
    // Les lieux en file sont « en cours de chargement », comme ceux dont la requete court.
    expect(result.current.snapshots.map((snapshot) => snapshot.status)).toEqual(
      Array(7).fill('loading'),
    );
    expect(state.requested).toEqual(places.slice(0, FAVOURITE_LOADS_AT_ONCE).map((p) => p.id));

    // Chaque prevision recue libere une place pour le lieu suivant, dans l'ordre des favoris.
    await act(async () => {
      settle(places[0]?.id ?? '');
    });
    await waitFor(() => expect(state.requested).toHaveLength(FAVOURITE_LOADS_AT_ONCE + 1));
    expect(state.requested[FAVOURITE_LOADS_AT_ONCE]).toBe(places[FAVOURITE_LOADS_AT_ONCE]?.id);
    for (const place of places) {
      await act(async () => {
        settle(place.id);
      });
    }
    await waitFor(() =>
      expect(result.current.snapshots.every((snapshot) => snapshot.status === 'ready')).toBe(true),
    );
    expect(state.peak).toBe(FAVOURITE_LOADS_AT_ONCE);
    expect(state.requested).toHaveLength(7);
  });

  it('un lieu dont la prevision echoue ne retire rien aux autres', async () => {
    const { settle } = controlledForecast();
    const places = [placeNamed('Bon', 1), placeNamed('Mauvais', 2), placeNamed('Autre', 3)];
    const { result } = renderHook(() => useFavouriteSnapshots(places));
    await waitFor(() => expect(vi.mocked(repository.getForecast)).toHaveBeenCalledTimes(3));
    await act(async () => {
      settle('Bon:1');
      settle('Mauvais:2', false);
      settle('Autre:3');
    });
    await waitFor(() =>
      expect(result.current.snapshots.map((snapshot) => snapshot.status)).toEqual([
        'ready',
        'error',
        'ready',
      ]),
    );
  });

  it('une prevision qui leve au lieu de repondre est un echec de ce lieu seulement', async () => {
    vi.mocked(repository.getForecast).mockImplementation((request) =>
      request.place.name === 'Casse'
        ? Promise.reject(new Error('inattendu'))
        : Promise.resolve({
            ok: true,
            value: {
              bundle: { ...BUNDLE, place: request.place },
              fromCache: true,
              stale: false,
              missingModels: [],
            } as ForecastResult,
          }),
    );
    const places = [placeNamed('Casse', 1), placeNamed('Sain', 2)];
    const { result } = renderHook(() => useFavouriteSnapshots(places));
    await waitFor(() =>
      expect(result.current.snapshots.map((snapshot) => snapshot.status)).toEqual([
        'error',
        'ready',
      ]),
    );
  });

  it('ne lance plus les lieux restes en file quand la vue est quittee', async () => {
    const { state, settle } = controlledForecast();
    const places = Array.from({ length: 6 }, (_, index) => placeNamed(`Lieu ${index}`, index));
    const { unmount } = renderHook(() => useFavouriteSnapshots(places));
    await waitFor(() => expect(state.requested).toHaveLength(FAVOURITE_LOADS_AT_ONCE));
    unmount();
    for (const place of places.slice(0, FAVOURITE_LOADS_AT_ONCE)) {
      settle(place.id);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(state.requested).toHaveLength(FAVOURITE_LOADS_AT_ONCE);
  });

  it('retry ne redemande que les lieux en echec, et garde les autres affiches', async () => {
    const { state, settle } = controlledForecast();
    const places = [placeNamed('Bon', 1), placeNamed('Mauvais', 2)];
    const { result } = renderHook(() => useFavouriteSnapshots(places));
    await waitFor(() => expect(state.requested).toHaveLength(2));
    await act(async () => {
      settle('Bon:1');
      settle('Mauvais:2', false);
    });
    await waitFor(() => expect(result.current.snapshots[1]?.status).toBe('error'));

    act(() => result.current.retry());
    // Le lieu en echec repasse en chargement ; l'autre n'est ni vide ni redemande.
    expect(result.current.snapshots.map((snapshot) => snapshot.status)).toEqual([
      'ready',
      'loading',
    ]);
    await waitFor(() => expect(state.requested).toEqual(['Bon:1', 'Mauvais:2', 'Mauvais:2']));
    await act(async () => {
      settle('Mauvais:2');
    });
    await waitFor(() => expect(result.current.snapshots[1]?.status).toBe('ready'));
  });
});
