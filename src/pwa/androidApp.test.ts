import { afterEach, describe, expect, it } from 'vitest';
import { androidApp, androidInstalledVersion } from './androidApp';

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).ReleveAndroid;
});

describe('androidApp', () => {
  it('rend null dans un navigateur, sans le pont de l application', () => {
    expect(androidApp()).toBeNull();
  });

  it('rend le pont quand la page tourne dans l application Android', () => {
    const bridge = { refreshWidgets: () => undefined };
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value: bridge });
    expect(androidApp()).toBe(bridge);
  });
});

describe('androidInstalledVersion', () => {
  function bridgeSaying(text: unknown): void {
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { appVersion: () => text },
    });
  }

  it('rend null dans un navigateur : rien à comparer, donc rien à proposer', () => {
    expect(androidInstalledVersion()).toBeNull();
  });

  it('rend null dans une version de l application qui ne dit pas la sienne', () => {
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { refreshWidgets: () => undefined },
    });
    expect(androidInstalledVersion()).toBeNull();
  });

  it('lit la version que le pont rend', () => {
    bridgeSaying('{"versionCode":12,"versionName":"0.1.12"}');
    expect(androidInstalledVersion()).toEqual({ code: 12, name: '0.1.12' });
  });

  it('rend null quand le pont rend un texte illisible ou lève une erreur', () => {
    bridgeSaying('{}');
    expect(androidInstalledVersion()).toBeNull();
    bridgeSaying(undefined);
    expect(androidInstalledVersion()).toBeNull();
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: {
        appVersion: () => {
          throw new Error('pont indisponible');
        },
      },
    });
    expect(androidInstalledVersion()).toBeNull();
  });
});
