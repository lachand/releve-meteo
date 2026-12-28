import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchIntervalMs } from '../domain/refresh';
import {
  allowNotifications,
  disableWatch,
  enableCollection,
  enableWatch,
  readWatchStatus,
  requestWatchRun,
  rescheduleWatch,
} from './backgroundWatch';
import { WATCH_RUN_MESSAGE, WATCH_TAG } from './watchTags';

/*
 * Periodic Background Sync et les permissions n'existent pas dans jsdom :
 * chaque test installe le navigateur qu'il simule.
 */

type Permission = 'default' | 'granted' | 'denied';

interface FakeBrowser {
  permission: Permission;
  requested: Permission;
  syncState: 'granted' | 'prompt' | 'denied' | 'throws' | 'hangs';
  tagsFail: boolean;
  tags: string[];
  registerFails: boolean;
  withSync: boolean;
  /** Service worker pas encore enregistre au premier appel (premiere visite). */
  lateRegistration: boolean;
  /** Premiere visite : l'inscription existe mais son worker n'est pas encore actif. */
  installing: boolean;
  /** Les rythmes demandes au navigateur, dans l'ordre des inscriptions. */
  intervals: number[];
}

const posted: unknown[] = [];
let browser: FakeBrowser;

function install(overrides: Partial<FakeBrowser> = {}) {
  browser = {
    permission: 'default',
    requested: 'granted',
    syncState: 'granted',
    tags: [],
    registerFails: false,
    withSync: true,
    lateRegistration: false,
    installing: false,
    tagsFail: false,
    intervals: [],
    ...overrides,
  };
  const periodicSync = {
    register: vi.fn((tag: string, options: { minInterval: number }) => {
      if (browser.registerFails) {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
      browser.intervals.push(options.minInterval);
      if (!browser.tags.includes(tag)) {
        browser.tags.push(tag);
      }
      return Promise.resolve();
    }),
    unregister: vi.fn((tag: string) => {
      browser.tags = browser.tags.filter((t) => t !== tag);
      return Promise.resolve();
    }),
    getTags: vi.fn(() =>
      browser.tagsFail
        ? Promise.reject(new DOMException('etat invalide', 'InvalidStateError'))
        : Promise.resolve([...browser.tags]),
    ),
  };
  const registration = {
    active: { postMessage: (message: unknown) => posted.push(message) },
    ...(browser.withSync ? { periodicSync } : {}),
  };
  vi.stubGlobal('Notification', {
    get permission() {
      return browser.permission;
    },
    requestPermission: vi.fn(() => {
      browser.permission = browser.requested;
      return Promise.resolve(browser.requested);
    }),
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: () =>
        Promise.resolve(
          browser.lateRegistration
            ? undefined
            : browser.installing
              ? {
                  periodicSync: {
                    getTags: () =>
                      Promise.reject(new DOMException('worker inactif', 'InvalidStateError')),
                  },
                }
              : registration,
        ),
      ready: Promise.resolve(registration),
    },
  });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: {
      query: () => {
        if (browser.syncState === 'hangs') {
          return new Promise<never>(() => undefined);
        }
        return browser.syncState === 'throws'
          ? Promise.reject(new TypeError('unknown permission'))
          : Promise.resolve({ state: browser.syncState });
      },
    },
  });
}

beforeEach(() => {
  posted.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Reflect.deleteProperty(navigator, 'permissions');
});

describe('readWatchStatus', () => {
  it('dit « non pris en charge » sans service worker, sans notification ou sans periodicSync', async () => {
    expect(await readWatchStatus()).toBe('unsupported');
    install({ withSync: false });
    expect(await readWatchStatus()).toBe('unsupported');
  });

  it('attend l enregistrement du service worker a la premiere visite', async () => {
    install({ lateRegistration: true });
    expect(await readWatchStatus()).toBe('off');
  });

  it('attend le worker actif plutot que de lire une inscription encore en installation', async () => {
    install({ installing: true });
    expect(await readWatchStatus()).toBe('off');
  });

  it('dit « non pris en charge » plutot que de rester en attente quand la lecture des etiquettes echoue', async () => {
    install({ tagsFail: true });
    expect(await readWatchStatus()).toBe('unsupported');
  });

  it('ne reste pas suspendu a une requete de permission qui ne repond jamais', async () => {
    vi.useFakeTimers();
    install({ syncState: 'hangs' });
    const status = readWatchStatus();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await status).toBe('needs-install');
    vi.useRealTimers();
  });

  it('distingue bloque, a installer, eteinte et active', async () => {
    install({ permission: 'denied' });
    expect(await readWatchStatus()).toBe('blocked');
    install({ syncState: 'prompt' });
    expect(await readWatchStatus()).toBe('needs-install');
    install({ syncState: 'throws' });
    expect(await readWatchStatus()).toBe('needs-install');
    install();
    expect(await readWatchStatus()).toBe('off');
    install({ permission: 'granted', tags: [WATCH_TAG] });
    expect(await readWatchStatus()).toBe('on');
  });

  it('dit « collecte seule » quand la veille est inscrite sans permission de notifier', async () => {
    install({ permission: 'default', tags: [WATCH_TAG] });
    expect(await readWatchStatus()).toBe('collecting');
    // Un refus de notifier n'arrete pas la collecte deja inscrite.
    install({ permission: 'denied', tags: [WATCH_TAG] });
    expect(await readWatchStatus()).toBe('collecting');
  });
});

describe('enableWatch et disableWatch', () => {
  it('demande la permission, inscrit la veille, puis l arrete', async () => {
    install();
    expect(await enableWatch()).toBe('on');
    expect(browser.tags).toEqual([WATCH_TAG]);
    expect(await disableWatch()).toBe('off');
    expect(browser.tags).toEqual([]);
  });

  it('respecte un refus ou une permission laissee en suspens', async () => {
    install({ requested: 'denied' });
    expect(await enableWatch()).toBe('blocked');
    install({ requested: 'default' });
    expect(await enableWatch()).toBe('off');
    expect(browser.tags).toEqual([]);
  });

  it('dit d installer l application quand le navigateur refuse l inscription', async () => {
    install({ registerFails: true });
    expect(await enableWatch()).toBe('needs-install');
  });

  it('ne fait rien sans support', async () => {
    expect(await enableWatch()).toBe('unsupported');
    expect(await disableWatch()).toBe('unsupported');
    await requestWatchRun();
    expect(posted).toEqual([]);
  });

  it('demande au navigateur le rythme de l actualisation, une heure par defaut', async () => {
    install();
    await enableWatch();
    expect(browser.intervals).toEqual([watchIntervalMs(1)]);
    expect(browser.intervals).toEqual([60 * 60 * 1000]);
  });

  it('demande le rythme qu on lui donne', async () => {
    install();
    await enableWatch(watchIntervalMs(2));
    expect(browser.intervals).toEqual([2 * 60 * 60 * 1000]);
  });

  it('demande une veille immediate au service worker actif', async () => {
    install();
    await requestWatchRun();
    expect(posted).toEqual([{ type: WATCH_RUN_MESSAGE }]);
  });
});

describe('enableCollection et allowNotifications', () => {
  it('inscrit la collecte sans demander la permission de notifier', async () => {
    install();
    expect(await enableCollection()).toBe('collecting');
    expect(browser.tags).toEqual([WATCH_TAG]);
    expect(Notification.requestPermission).not.toHaveBeenCalled();
  });

  it('passe a « active » quand la permission de notifier est deja accordee', async () => {
    install({ permission: 'granted' });
    expect(await enableCollection()).toBe('on');
  });

  it('demande au navigateur le rythme de l actualisation pour la collecte aussi', async () => {
    install();
    await enableCollection();
    await enableCollection(watchIntervalMs(0));
    expect(browser.intervals).toEqual([60 * 60 * 1000, 3 * 60 * 60 * 1000]);
  });

  it('inscrit la collecte meme quand les notifications sont bloquees', async () => {
    install({ permission: 'denied' });
    expect(await enableCollection()).toBe('collecting');
  });

  it('dit d installer l application, ou de ne rien promettre sans support', async () => {
    install({ registerFails: true });
    expect(await enableCollection()).toBe('needs-install');
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(await enableCollection()).toBe('unsupported');
  });

  it('demande la permission de notifier sur la collecte deja active', async () => {
    install({ tags: [WATCH_TAG] });
    expect(await allowNotifications()).toBe('on');
    expect(Notification.requestPermission).toHaveBeenCalledOnce();
  });

  it('reste en collecte seule quand la demande est refusee ou laissee en suspens', async () => {
    install({ tags: [WATCH_TAG], requested: 'denied' });
    expect(await allowNotifications()).toBe('collecting');
    install({ tags: [WATCH_TAG], requested: 'default' });
    expect(await allowNotifications()).toBe('collecting');
  });

  it('ne fait rien sans support', async () => {
    expect(await allowNotifications()).toBe('unsupported');
  });
});

describe('rescheduleWatch', () => {
  it('change le rythme demande d une veille deja inscrite, sans doubler l inscription', async () => {
    install({ tags: [WATCH_TAG] });
    await rescheduleWatch(watchIntervalMs(2));
    expect(browser.intervals).toEqual([2 * 60 * 60 * 1000]);
    expect(browser.tags).toEqual([WATCH_TAG]);
  });

  it('n inscrit rien quand la veille n est pas active : elle prendra le bon rythme a son activation', async () => {
    install();
    await rescheduleWatch(watchIntervalMs(2));
    expect(browser.intervals).toEqual([]);
    expect(browser.tags).toEqual([]);
  });

  it('ne dit rien, et ne leve rien, sans support ou quand le navigateur refuse', async () => {
    await expect(rescheduleWatch(watchIntervalMs(1))).resolves.toBeUndefined();
    install({ tags: [WATCH_TAG], registerFails: true });
    await expect(rescheduleWatch(watchIntervalMs(1))).resolves.toBeUndefined();
    install({ tagsFail: true });
    await expect(rescheduleWatch(watchIntervalMs(1))).resolves.toBeUndefined();
  });
});
