import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as forecastStore from '../data/cache/forecastStore';
import {
  clearTileCache,
  ensureStorageHeadroom,
  requestPersistentStorageOnce,
  resetPersistentStorageGuardForTests,
} from './storage';

vi.mock('../data/cache/forecastStore', () => ({
  pruneExpiredForecasts: vi.fn(),
}));

function stubNavigatorStorage(overrides: Partial<StorageManager> | undefined): void {
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: overrides,
  });
}

function stubCaches(keys: readonly string[]): {
  open: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
} {
  const cacheDelete = vi.fn().mockResolvedValue(true);
  const cache = { keys: vi.fn().mockResolvedValue(keys), delete: cacheDelete };
  const open = vi.fn().mockResolvedValue(cache);
  const remove = vi.fn().mockResolvedValue(true);
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { open, delete: remove },
  });
  return { open, remove };
}

describe('ensureStorageHeadroom', () => {
  afterEach(() => {
    vi.mocked(forecastStore.pruneExpiredForecasts).mockClear();
  });

  it('ne purge rien sous 80 % de quota', async () => {
    stubNavigatorStorage({ estimate: vi.fn().mockResolvedValue({ usage: 50, quota: 100 }) });
    stubCaches([]);

    await ensureStorageHeadroom(1000);

    expect(forecastStore.pruneExpiredForecasts).not.toHaveBeenCalled();
  });

  it('sous pression (plus de 80 % du quota) : vide le radar, ramene le fond de carte a 600 tuiles, purge les previsions expirees', async () => {
    stubNavigatorStorage({ estimate: vi.fn().mockResolvedValue({ usage: 90, quota: 100 }) });
    const overflow = Array.from({ length: 605 }, (_, i) => `/tile-${i}.png`);
    const { open, remove } = stubCaches(overflow);

    await ensureStorageHeadroom(1000);

    // Le radar ne sert qu'un quart d'heure : il part en entier, avant de toucher au fond de carte.
    expect(remove).toHaveBeenCalledWith('meteo-fr-radar-v1');
    expect(open).toHaveBeenCalledWith('meteo-fr-tiles-v1');
    const cache = await open.mock.results[0]?.value;
    expect(cache.delete).toHaveBeenCalledTimes(5); // 605 - 600 (SERVICE_WORKER.md section 8)
    expect(forecastStore.pruneExpiredForecasts).toHaveBeenCalledWith(1000);
  });

  it('sous pression, une purge du radar refusee n’empeche pas de plafonner le fond de carte', async () => {
    stubNavigatorStorage({ estimate: vi.fn().mockResolvedValue({ usage: 90, quota: 100 }) });
    const { open, remove } = stubCaches(Array.from({ length: 602 }, (_, i) => `/tile-${i}.png`));
    remove.mockRejectedValue(new Error('SecurityError'));

    await ensureStorageHeadroom(1000);

    const cache = await open.mock.results[0]?.value;
    expect(cache.delete).toHaveBeenCalledTimes(2);
    expect(forecastStore.pruneExpiredForecasts).toHaveBeenCalledWith(1000);
  });

  it("ne fait rien si l'API storage est indisponible", async () => {
    stubNavigatorStorage(undefined);

    await expect(ensureStorageHeadroom(1000)).resolves.toBeUndefined();
    expect(forecastStore.pruneExpiredForecasts).not.toHaveBeenCalled();
  });

  it('ne fait rien si le quota rendu est nul', async () => {
    stubNavigatorStorage({ estimate: vi.fn().mockResolvedValue({ usage: 0, quota: 0 }) });

    await ensureStorageHeadroom(1000);

    expect(forecastStore.pruneExpiredForecasts).not.toHaveBeenCalled();
  });
});

describe('requestPersistentStorageOnce', () => {
  beforeEach(() => {
    resetPersistentStorageGuardForTests();
  });

  it('appelle navigator.storage.persist() une seule fois', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    stubNavigatorStorage({ persist });

    await requestPersistentStorageOnce();
    await requestPersistentStorageOnce();

    expect(persist).toHaveBeenCalledOnce();
  });

  it("ne fait rien si l'API persist est indisponible", async () => {
    stubNavigatorStorage({});

    await expect(requestPersistentStorageOnce()).resolves.toBeUndefined();
  });
});

describe('clearTileCache', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'caches');
  });

  it('efface les deux caches de tuiles (fond de carte et radar), et eux seuls : le cache de l’application reste', async () => {
    // Les tuiles disent quelles zones on a regardees ; les fichiers du site, rien de personnel.
    const remove = vi.fn().mockResolvedValue(true);
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        delete: remove,
        keys: vi.fn().mockResolvedValue(['meteo-fr-tiles-v1', 'meteo-fr-shell-abc']),
      },
    });

    await clearTileCache();

    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith('meteo-fr-tiles-v1');
    expect(remove).toHaveBeenCalledWith('meteo-fr-radar-v1');
  });

  it('efface le second cache meme quand le premier refuse', async () => {
    const remove = vi
      .fn()
      .mockRejectedValueOnce(new Error('SecurityError'))
      .mockResolvedValue(true);
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { delete: remove } });

    await expect(clearTileCache()).resolves.toBeUndefined();

    expect(remove).toHaveBeenCalledTimes(2);
  });

  it('ne fait rien quand le navigateur n’a pas de Cache Storage', async () => {
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: undefined });

    await expect(clearTileCache()).resolves.toBeUndefined();
  });

  it('ne casse pas la purge quand Cache Storage refuse', async () => {
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: { delete: vi.fn().mockRejectedValue(new Error('SecurityError')) },
    });

    await expect(clearTileCache()).resolves.toBeUndefined();
  });
});
