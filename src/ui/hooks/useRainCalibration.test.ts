import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_PLACE } from '../../../tests/factories';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { deleteDbForTests } from '../../data/cache/db';
import { loadRainRecords, recordRainAnnouncements } from '../../data/cache/rainCalibrationStore';
import type * as RainStore from '../../data/cache/rainCalibrationStore';
import { settleRainWithReanalysis } from '../../data/repository';
import type { RainSettlement } from '../../data/repository';
import type { HttpResult } from '../../data/clients/http';
import type { DatasetResult } from '../../data/repository';
import type { AnnouncedDay } from '../../domain/rainCalibration';
import type { Place } from '../../domain/types';
import { useRainCalibration } from './useRainCalibration';
import type { RainEnsemble } from './useRainCalibration';

// Compte les ecritures de l'appareil sans changer leur effet.
vi.mock('../../data/cache/rainCalibrationStore', async (importOriginal) => {
  const actual = await importOriginal<typeof RainStore>();
  return { ...actual, recordRainAnnouncements: vi.fn(actual.recordRainAnnouncements) };
});
// La reanalyse est un appel reseau : jamais appelee pour de vrai ici.
vi.mock('../../data/repository', () => ({ settleRainWithReanalysis: vi.fn() }));

// 21 h 30 locale le 3 octobre : le 4 est annonce 14 h 30 avant midi, le 8 trop loin pour compter.
const NOW = new Date('2026-10-03T19:30:00Z');
const HOUR = 60 * 60 * 1000;
const OTHER_PLACE: Place = { ...TEST_PLACE, id: '48.8566:2.3522', name: 'Paris' };

function day(date: string, rainProbability: number | null): AnnouncedDay {
  return { date, rainProbability, memberCount: 51 };
}

/** Le hook, la station etant deja lue pour le lieu (le cas courant) sauf indication contraire. */
function useRain(input: {
  readonly place: Place | null;
  readonly ensemble: RainEnsemble | null;
  readonly stationReadFor?: string | null;
}): string {
  return useRainCalibration({ stationReadFor: input.place?.id ?? null, ...input });
}

function settled(count: number): HttpResult<DatasetResult<RainSettlement>> {
  return { ok: true, value: { value: { settled: count }, fetchedAt: NOW.getTime(), stale: false } };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  resetMemoryDatasetStore();
  await deleteDbForTests();
  vi.mocked(recordRainAnnouncements).mockClear();
  vi.mocked(settleRainWithReanalysis).mockReset();
  vi.mocked(settleRainWithReanalysis).mockResolvedValue(settled(0));
});
afterEach(() => {
  vi.useRealTimers();
  resetMemoryDatasetStore();
});

describe('useRainCalibration : annonces gardees', () => {
  it('garde la probabilite du lendemain, lisible ensuite sur l appareil', async () => {
    renderHook(() =>
      useRain({
        place: TEST_PLACE,
        ensemble: {
          fetchedAt: NOW.getTime(),
          days: [day('2026-10-04', 0.7), day('2026-10-08', 0.2)],
        },
      }),
    );
    await waitFor(() => expect(recordRainAnnouncements).toHaveBeenCalledTimes(1));
    await waitFor(async () =>
      expect(await loadRainRecords(TEST_PLACE.id)).toEqual([
        { date: '2026-10-04', probability: 0.7, issuedAt: NOW.getTime() },
      ]),
    );
  });

  it('ecrit une seule fois quand l appelant reconstruit l ensemble a chaque rendu', async () => {
    // Regression de la boucle de rendu de useForecastDrift : l'application recalcule ses objets a
    // chaque rendu, et chaque ecriture change l'etat, donc relance un rendu. Dependre de l'identite
    // des jours bouclait sans fin ; seuls le lieu et l'heure de lecture comptent.
    const { result } = renderHook(() =>
      useRain({
        place: { ...TEST_PLACE },
        ensemble: { fetchedAt: NOW.getTime(), days: [day('2026-10-04', 0.7)] },
      }),
    );
    await waitFor(() => expect(result.current).not.toBe('0'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    expect(recordRainAnnouncements).toHaveBeenCalledTimes(1);
    expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1);
  });

  it('garde de nouveau quand l ensemble est relu, avec les jours de cette lecture', async () => {
    const { rerender } = renderHook(
      ({ fetchedAt, probability }: { fetchedAt: number; probability: number }) =>
        useRain({
          place: TEST_PLACE,
          ensemble: { fetchedAt, days: [day('2026-10-04', probability)] },
        }),
      { initialProps: { fetchedAt: NOW.getTime(), probability: 0.7 } },
    );
    await waitFor(() => expect(recordRainAnnouncements).toHaveBeenCalledTimes(1));
    // Une lecture une heure plus tard : le magasin choisit laquelle des deux garder (la plus proche
    // des 24 h), le hook lui donne toujours la derniere lecture.
    rerender({ fetchedAt: NOW.getTime() + HOUR, probability: 0.4 });
    await waitFor(() => expect(recordRainAnnouncements).toHaveBeenCalledTimes(2));
    expect(vi.mocked(recordRainAnnouncements).mock.calls[1]?.[1]).toEqual([day('2026-10-04', 0.4)]);
    expect(vi.mocked(recordRainAnnouncements).mock.calls[1]?.[2]).toBe(NOW.getTime() + HOUR);
  });

  it('ne garde rien sans lieu ni ensemble, et ne demande aucune reanalyse sans lieu', async () => {
    const withoutEnsemble = renderHook(() => useRain({ place: TEST_PLACE, ensemble: null }));
    const withoutPlace = renderHook(() =>
      useRain({
        place: null,
        ensemble: { fetchedAt: NOW.getTime(), days: [day('2026-10-04', 0.7)] },
      }),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(recordRainAnnouncements).not.toHaveBeenCalled();
    expect(withoutEnsemble.result.current).toBe('0');
    expect(withoutPlace.result.current).toBe('0');
    // La reanalyse ne depend pas de l'ensemble : le lieu suffit (elle tranche des jours deja gardes).
    expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1);
    expect(settleRainWithReanalysis).toHaveBeenCalledWith(TEST_PLACE);
  });

  it('change de revision une fois la probabilite gardee : un bilan deja ouvert se relit', async () => {
    const { result } = renderHook(() =>
      useRain({
        place: TEST_PLACE,
        ensemble: { fetchedAt: NOW.getTime(), days: [day('2026-10-04', 0.7)] },
      }),
    );
    expect(result.current).toBe('0');
    await waitFor(() => expect(result.current).not.toBe('0'));
  });
});

describe('useRainCalibration : reanalyse', () => {
  it('demande la reanalyse une seule fois par lieu, et de nouveau pour un autre lieu', async () => {
    const { rerender } = renderHook(
      ({ place }: { place: Place }) =>
        useRain({
          place,
          ensemble: { fetchedAt: NOW.getTime(), days: [day('2026-10-04', 0.7)] },
        }),
      { initialProps: { place: TEST_PLACE } },
    );
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1));
    rerender({ place: { ...TEST_PLACE } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1);
    rerender({ place: OTHER_PLACE });
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(2));
    expect(settleRainWithReanalysis).toHaveBeenLastCalledWith(OTHER_PLACE);
  });

  it('change de revision quand la reanalyse a tranche des jours', async () => {
    vi.mocked(settleRainWithReanalysis).mockResolvedValue(settled(3));
    const { result } = renderHook(() => useRain({ place: TEST_PLACE, ensemble: null }));
    expect(result.current).toBe('0');
    await waitFor(() => expect(result.current).toBe('1'));
  });

  it('ne change pas de revision quand elle ne tranche rien, ni quand elle echoue', async () => {
    const none = renderHook(() => useRain({ place: TEST_PLACE, ensemble: null }));
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1));
    vi.mocked(settleRainWithReanalysis).mockResolvedValue({
      ok: false,
      failure: { kind: 'network' },
    });
    const failed = renderHook(() => useRain({ place: OTHER_PLACE, ensemble: null }));
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(2));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(none.result.current).toBe('0');
    expect(failed.result.current).toBe('0');
  });

  it('ignore la reponse tardive d un lieu quitte', async () => {
    let answer: (result: HttpResult<DatasetResult<RainSettlement>>) => void = () => undefined;
    vi.mocked(settleRainWithReanalysis).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { result, rerender } = renderHook(
      ({ place }: { place: Place }) => useRain({ place, ensemble: null }),
      { initialProps: { place: TEST_PLACE } },
    );
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1));
    rerender({ place: OTHER_PLACE });
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(2));
    await act(async () => {
      answer(settled(2));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // Le lieu a change : ces jours-la appartiennent a l'ancien lieu, le bilan courant n'a rien a relire.
    expect(result.current).toBe('0');
  });
});

describe('useRainCalibration : la reanalyse passe apres la station', () => {
  // La station mesure : un jour qu'elle peut trancher doit l'etre par elle (observe), pas par la
  // reanalyse (estime). La reanalyse, petite et rapide, gagnerait la course si on ne l'attendait pas.
  it('attend que la station ait ete lue avant de demander la reanalyse', async () => {
    const { rerender } = renderHook(
      ({ stationReadFor }: { stationReadFor: string | null }) =>
        useRain({ place: TEST_PLACE, ensemble: null, stationReadFor }),
      { initialProps: { stationReadFor: null as string | null } },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(settleRainWithReanalysis).not.toHaveBeenCalled();
    rerender({ stationReadFor: TEST_PLACE.id });
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1));
    expect(settleRainWithReanalysis).toHaveBeenCalledWith(TEST_PLACE);
  });

  it('n attend pas la station d un autre lieu : celle de l ancien lieu ne libere rien', async () => {
    // Le lieu vient de changer, mais la station affichee est encore celle du precedent.
    const { rerender } = renderHook(
      ({ stationReadFor }: { stationReadFor: string | null }) =>
        useRain({ place: OTHER_PLACE, ensemble: null, stationReadFor }),
      { initialProps: { stationReadFor: TEST_PLACE.id as string | null } },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(settleRainWithReanalysis).not.toHaveBeenCalled();
    rerender({ stationReadFor: OTHER_PLACE.id });
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledWith(OTHER_PLACE));
  });

  it('ne la redemande pas quand la station est relue, et releve quand meme le bilan', async () => {
    let answer: (result: HttpResult<DatasetResult<RainSettlement>>) => void = () => undefined;
    vi.mocked(settleRainWithReanalysis).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { result, rerender } = renderHook(
      ({ stationReadFor }: { stationReadFor: string | null }) =>
        useRain({ place: TEST_PLACE, ensemble: null, stationReadFor }),
      { initialProps: { stationReadFor: TEST_PLACE.id as string | null } },
    );
    await waitFor(() => expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1));
    // « Actualiser » relit la station pendant que la reanalyse repond.
    rerender({ stationReadFor: null });
    rerender({ stationReadFor: TEST_PLACE.id });
    await act(async () => {
      answer(settled(2));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(settleRainWithReanalysis).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('1');
  });
});
