import { describe, expect, it } from 'vitest';
import type { ApkRelease } from '../data/clients/apkRelease';
import type { ApkVersion, PublishedApk, UpdateOffer } from '../domain/apkUpdate';
import {
  availableDetail,
  bannerSentence,
  checkedSentence,
  formatApkSize,
  statusSentence,
  versionLabel,
} from './apkUpdatePresentation';

const NEWER: PublishedApk = { version: { code: 14, name: '0.1.14' }, commit: '920bf07' };
const RELEASE: ApkRelease = {
  published: NEWER,
  sha256: null,
  sizeBytes: 6_127_612,
  // 28 decembre 2026, 08:06:04 UTC : 09 h 06 a Paris.
  uploadedAtUtcMs: Date.UTC(2026, 11, 28, 8, 6, 4),
};
const AVAILABLE: UpdateOffer = { state: 'available', newer: NEWER, showBanner: true };

describe('versionLabel', () => {
  it('donne le nom et le numero, avec une espace insecable', () => {
    expect(versionLabel({ code: 14, name: '0.1.14' })).toBe('0.1.14 (n°\u00a014)');
  });

  it('se contente du numero quand Android ne donne pas de nom', () => {
    const noName: ApkVersion = { code: 14, name: '14' };
    expect(versionLabel(noName)).toBe('n°\u00a014');
  });
});

describe('formatApkSize', () => {
  it('ecrit des megaoctets avec une virgule', () => {
    expect(formatApkSize(6_127_612)).toBe('6,1\u00a0Mo');
  });

  it('ne dit rien quand GitHub ne donne pas la taille', () => {
    expect(formatApkSize(null)).toBeNull();
  });
});

describe('bannerSentence', () => {
  it('dit la version publiee et celle que l on a', () => {
    expect(bannerSentence({ code: 12, name: '0.1.12' }, NEWER)).toBe(
      'Une nouvelle version de l’application est disponible : 0.1.14 (vous avez la 0.1.12).',
    );
  });
});

describe('availableDetail', () => {
  it('donne le numero, le commit, la taille et l heure d envoi a l heure de Paris', () => {
    expect(availableDetail(NEWER, RELEASE)).toBe(
      '0.1.14 (n°\u00a014), commit 920bf07, 6,1\u00a0Mo, envoyée le 28 décembre à 09h06',
    );
  });

  it('omet ce que la publication ne dit pas, sans rien inventer', () => {
    const bare: ApkRelease = {
      published: null,
      sha256: null,
      sizeBytes: null,
      uploadedAtUtcMs: null,
    };
    expect(availableDetail({ ...NEWER, commit: null }, bare)).toBe('0.1.14 (n°\u00a014)');
  });
});

describe('statusSentence', () => {
  it('dit la verification en cours tant que rien n est lu', () => {
    expect(statusSentence({ status: 'checking', offer: null, release: null })).toBe(
      'Vérification en cours.',
    );
  });

  it('dit l echec quand GitHub ne repond pas et que rien n est connu', () => {
    expect(statusSentence({ status: 'error', offer: null, release: null })).toBe(
      'Vérification impossible : GitHub ne répond pas pour l’instant. Réessayez plus tard.',
    );
  });

  it('ne dit jamais « a jour » quand la publication ne dit pas sa version', () => {
    const offer: UpdateOffer = { state: 'unknown', newer: null, showBanner: false };
    expect(statusSentence({ status: 'ready', offer, release: RELEASE })).toBe(
      'La publication ne dit pas sa version : rien n’est proposé.',
    );
  });

  it('dit qu aucune version plus recente n est publiee', () => {
    const offer: UpdateOffer = { state: 'current', newer: null, showBanner: false };
    expect(statusSentence({ status: 'ready', offer, release: RELEASE })).toBe(
      'Aucune version plus récente n’est publiée.',
    );
  });

  it('detaille la version plus recente', () => {
    expect(statusSentence({ status: 'ready', offer: AVAILABLE, release: RELEASE })).toBe(
      'Version plus récente publiée : 0.1.14 (n°\u00a014), commit 920bf07, 6,1\u00a0Mo, envoyée le 28 décembre à 09h06.',
    );
  });

  it('garde la version connue pendant une nouvelle verification ou apres un echec', () => {
    for (const status of ['checking', 'error'] as const) {
      expect(statusSentence({ status, offer: AVAILABLE, release: RELEASE })).toContain(
        'Version plus récente publiée',
      );
    }
  });
});

describe('checkedSentence', () => {
  it('ne dit rien avant la premiere lecture', () => {
    expect(checkedSentence(null, false)).toBeNull();
  });

  it('dit quand la publication a ete lue, a l heure de Paris', () => {
    expect(checkedSentence(Date.UTC(2026, 11, 28, 8, 6), false)).toBe(
      'Dernière lecture de la publication : 28 décembre à 09h06.',
    );
  });

  it('dit que c est une copie gardee quand GitHub ne repond pas', () => {
    expect(checkedSentence(Date.UTC(2026, 11, 28, 8, 6), true)).toBe(
      'Dernière lecture de la publication : 28 décembre à 09h06. Copie gardée sur l’appareil : GitHub ne répond pas.',
    );
  });
});
