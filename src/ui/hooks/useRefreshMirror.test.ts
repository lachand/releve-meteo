import 'fake-indexeddb/auto';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { deleteDbForTests } from '../../data/cache/db';
import { readRefreshState, saveRefreshHours } from '../../data/cache/refreshStore';
import type { RefreshHours } from '../../domain/refresh';
import * as backgroundWatch from '../../pwa/backgroundWatch';
import { useRefreshMirror } from './useRefreshMirror';

vi.mock('../../pwa/backgroundWatch', () => ({
  rescheduleWatch: vi.fn().mockResolvedValue(undefined),
}));

const HOUR = 60 * 60 * 1000;
const rescheduleWatch = vi.mocked(backgroundWatch.rescheduleWatch);

function androidBridge() {
  const setRefreshHours = vi.fn();
  (window as unknown as { ReleveAndroid?: unknown }).ReleveAndroid = { setRefreshHours };
  return setRefreshHours;
}

beforeEach(async () => {
  resetMemoryDatasetStore();
  await deleteDbForTests();
  rescheduleWatch.mockClear();
});

afterEach(() => {
  delete (window as unknown as { ReleveAndroid?: unknown }).ReleveAndroid;
});

describe('useRefreshMirror', () => {
  it('recopie le rythme choisi pour ce qui tourne sans la page, et le suit quand il change', async () => {
    await saveRefreshHours(2, new Date());
    const { rerender } = renderHook(
      ({ hours }: { hours: RefreshHours }) => useRefreshMirror(hours),
      {
        initialProps: { hours: 2 as RefreshHours },
      },
    );
    await waitFor(async () => expect((await readRefreshState()).hours).toBe(2));
    rerender({ hours: 0 });
    await waitFor(async () => expect((await readRefreshState()).hours).toBe(0));
    rerender({ hours: 1 });
    await waitFor(async () => expect((await readRefreshState()).hours).toBe(1));
  });

  it('recopie le rythme au demarrage quand rien n est encore enregistre', async () => {
    renderHook(() => useRefreshMirror(2));
    await waitFor(async () => expect((await readRefreshState()).hours).toBe(2));
  });

  it('dit son rythme a l application Android, au demarrage comme a chaque changement', async () => {
    const bridge = androidBridge();
    const { rerender } = renderHook(
      ({ hours }: { hours: RefreshHours }) => useRefreshMirror(hours),
      {
        initialProps: { hours: 1 as RefreshHours },
      },
    );
    expect(bridge).toHaveBeenLastCalledWith(1);
    rerender({ hours: 2 });
    expect(bridge).toHaveBeenLastCalledWith(2);
    rerender({ hours: 0 });
    expect(bridge).toHaveBeenLastCalledWith(0);
    expect(bridge).toHaveBeenCalledTimes(3);
  });

  it('ne fait rien de plus hors de l application, ou dans une version qui ne connait pas ce reglage', async () => {
    (window as unknown as { ReleveAndroid?: unknown }).ReleveAndroid = { refreshWidgets: vi.fn() };
    expect(() => renderHook(() => useRefreshMirror(1))).not.toThrow();
  });

  it('change le rythme demande a la veille du navigateur quand le reglage change, pas au demarrage', async () => {
    const { rerender } = renderHook(
      ({ hours }: { hours: RefreshHours }) => useRefreshMirror(hours),
      {
        initialProps: { hours: 1 as RefreshHours },
      },
    );
    await waitFor(() => expect(rescheduleWatch).not.toHaveBeenCalled());
    rerender({ hours: 2 });
    await waitFor(() => expect(rescheduleWatch).toHaveBeenCalledExactlyOnceWith(2 * HOUR));
    rerender({ hours: 0 });
    await waitFor(() => expect(rescheduleWatch).toHaveBeenLastCalledWith(3 * HOUR));
    expect(rescheduleWatch).toHaveBeenCalledTimes(2);
  });

  it('ne change pas le rythme demande a la veille quand le reglage recopie est deja le bon', async () => {
    await saveRefreshHours(2, new Date());
    renderHook(() => useRefreshMirror(2));
    await waitFor(async () => expect((await readRefreshState()).hours).toBe(2));
    expect(rescheduleWatch).not.toHaveBeenCalled();
  });
});
