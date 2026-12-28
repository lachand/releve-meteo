import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPostponedApk, writePostponedApk } from '../../data/cache/apkUpdatePostponed';
import type { ApkRelease } from '../../data/clients/apkRelease';
import type { HttpResult } from '../../data/clients/http';
import { getApkRelease } from '../../data/repository';
import type { DatasetResult } from '../../data/repository';
import { useApkUpdate } from './useApkUpdate';

// GitHub est un appel reseau : jamais appele pour de vrai ici.
vi.mock('../../data/repository', () => ({ getApkRelease: vi.fn() }));

const FETCHED_AT = Date.parse('2026-12-28T09:00:00Z');

function release(code: number | null): ApkRelease {
  return {
    published: code === null ? null : { version: { code, name: `0.1.${code}` }, commit: 'abc1234' },
    sha256: null,
    sizeBytes: 6_000_000,
    uploadedAtUtcMs: FETCHED_AT,
  };
}

function answer(value: ApkRelease, stale = false): HttpResult<DatasetResult<ApkRelease>> {
  return { ok: true, value: { value, fetchedAt: FETCHED_AT, stale } };
}

const FAILURE: HttpResult<DatasetResult<ApkRelease>> = { ok: false, failure: { kind: 'network' } };

function installApp(versionCode = 12, channel: string | null = 'direct'): void {
  Object.defineProperty(window, 'ReleveAndroid', {
    configurable: true,
    value: {
      appVersion: () =>
        JSON.stringify({
          versionCode,
          versionName: `0.1.${versionCode}`,
          ...(channel === null ? {} : { channel }),
        }),
    },
  });
}

beforeEach(() => {
  vi.mocked(getApkRelease).mockReset();
  vi.mocked(getApkRelease).mockResolvedValue(answer(release(14)));
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).ReleveAndroid;
});

describe('useApkUpdate : hors de l application Android', () => {
  it('ne demande rien a GitHub et ne propose rien dans un navigateur', async () => {
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current).toMatchObject({ installed: null, status: 'idle', offer: null });
    await Promise.resolve();
    expect(getApkRelease).not.toHaveBeenCalled();
  });

  it('ne demande rien non plus dans une version de l application qui ne dit pas la sienne', () => {
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { refreshWidgets: () => undefined },
    });
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current.status).toBe('idle');
    expect(getApkRelease).not.toHaveBeenCalled();
  });
});

describe('useApkUpdate : selon le canal de distribution', () => {
  it('dans la version de Google Play : ni lecture de GitHub, ni offre, ni bouton de verification', async () => {
    installApp(12, 'play');
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current).toMatchObject({
      installed: { code: 12, name: '0.1.12' },
      channel: 'play',
      status: 'idle',
      offer: null,
      release: null,
    });
    act(() => result.current.check());
    await Promise.resolve();
    expect(getApkRelease).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('sans canal dit par l application : rien n est lu ni proposé (refus par défaut)', async () => {
    installApp(12, null);
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current).toMatchObject({ channel: null, status: 'idle', offer: null });
    act(() => result.current.check());
    await Promise.resolve();
    expect(getApkRelease).not.toHaveBeenCalled();
  });

  it('avec un canal inconnu : rien n est lu ni proposé', async () => {
    installApp(12, 'store');
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current.channel).toBeNull();
    await Promise.resolve();
    expect(getApkRelease).not.toHaveBeenCalled();
  });

  it('dans la version de GitHub : lit la publication, comme avant', async () => {
    installApp(12, 'direct');
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current.channel).toBe('direct');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(getApkRelease).toHaveBeenCalledTimes(1);
  });

  it('hors de l application : pas de canal', () => {
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current.channel).toBeNull();
  });
});

describe('useApkUpdate : dans l application Android', () => {
  beforeEach(() => installApp(12));

  it('lit la publication au demarrage et propose la version plus recente', async () => {
    const { result } = renderHook(() => useApkUpdate());
    expect(result.current.status).toBe('checking');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(getApkRelease).toHaveBeenCalledWith({ force: false });
    expect(result.current.installed).toEqual({ code: 12, name: '0.1.12' });
    expect(result.current.offer).toMatchObject({ state: 'available', showBanner: true });
    expect(result.current.offer?.newer?.version.code).toBe(14);
    expect(result.current.checkedAt).toBe(FETCHED_AT);
    expect(result.current.stale).toBe(false);
  });

  it('dit « a jour » quand la version publiee est la meme', async () => {
    vi.mocked(getApkRelease).mockResolvedValue(answer(release(12)));
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.offer).toMatchObject({ state: 'current', showBanner: false });
  });

  it('ne propose rien quand les notes ne disent pas la version', async () => {
    vi.mocked(getApkRelease).mockResolvedValue(answer(release(null)));
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.offer).toMatchObject({ state: 'unknown', showBanner: false });
  });

  it('dit l echec quand GitHub ne repond pas et que rien n est garde', async () => {
    vi.mocked(getApkRelease).mockResolvedValue(FAILURE);
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.release).toBeNull();
    expect(result.current.offer).toBeNull();
  });

  it('signale la copie gardee quand elle est perimee', async () => {
    vi.mocked(getApkRelease).mockResolvedValue(answer(release(14), true));
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.stale).toBe(true);
    expect(result.current.offer?.state).toBe('available');
  });

  it('« Plus tard » masque le bandeau, garde la mise a jour disponible et se souvient du numero', async () => {
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.offer?.showBanner).toBe(true));
    act(() => result.current.postpone());
    expect(result.current.offer).toMatchObject({ state: 'available', showBanner: false });
    expect(readPostponedApk()).toBe(14);
  });

  it('ne remontre pas au demarrage une version deja repoussee, mais montre la suivante', async () => {
    writePostponedApk(14);
    const first = renderHook(() => useApkUpdate());
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    expect(first.result.current.offer).toMatchObject({ state: 'available', showBanner: false });
    first.unmount();

    vi.mocked(getApkRelease).mockResolvedValue(answer(release(15)));
    const second = renderHook(() => useApkUpdate());
    await waitFor(() => expect(second.result.current.status).toBe('ready'));
    expect(second.result.current.offer?.showBanner).toBe(true);
  });

  it('« Plus tard » ne fait rien quand il n y a rien a repousser', async () => {
    vi.mocked(getApkRelease).mockResolvedValue(answer(release(12)));
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.postpone());
    expect(readPostponedApk()).toBeNull();
  });

  it('une verification demandee relit sans attendre le delai et rend la nouvelle reponse', async () => {
    vi.mocked(getApkRelease).mockResolvedValueOnce(answer(release(12)));
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.offer?.state).toBe('current'));
    vi.mocked(getApkRelease).mockResolvedValueOnce(answer(release(13)));
    act(() => result.current.check());
    expect(result.current.status).toBe('checking');
    await waitFor(() => expect(result.current.offer?.state).toBe('available'));
    expect(getApkRelease).toHaveBeenLastCalledWith({ force: true });
  });

  it('une verification qui echoue garde ce qu on savait et le dit', async () => {
    const { result } = renderHook(() => useApkUpdate());
    await waitFor(() => expect(result.current.offer?.state).toBe('available'));
    vi.mocked(getApkRelease).mockResolvedValueOnce(FAILURE);
    act(() => result.current.check());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.offer?.state).toBe('available');
  });

  it('ne lance pas deux lectures en meme temps', async () => {
    let resolveFirst: (value: HttpResult<DatasetResult<ApkRelease>>) => void = () => undefined;
    vi.mocked(getApkRelease).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    );
    const { result } = renderHook(() => useApkUpdate());
    act(() => result.current.check());
    act(() => result.current.check());
    expect(getApkRelease).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFirst(answer(release(13)));
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
  });
});
