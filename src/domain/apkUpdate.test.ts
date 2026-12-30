import { describe, expect, it } from 'vitest';
import {
  parseApkNotes,
  parseAssetDigest,
  parseInstalledChannel,
  parseInstalledVersion,
  updateOffer,
} from './apkUpdate';
import type { ApkVersion, PublishedApk } from './apkUpdate';

const SHA = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

/** Les notes telles que scripts/apk-notes.sh les ecrit (tests/apkNotes.test.ts garde l'accord des deux). */
const NOTES =
  'APK de debug de Relevé, non signé pour la publication. Branche : claude/busy-gauss-njnm1s. ' +
  'Commit : 920bf07. Version : 0.1.14 (code 14). Remplacé par chaque nouvel envoi.';

describe('parseApkNotes', () => {
  it('lit la version et le commit des notes de la publication', () => {
    expect(parseApkNotes(NOTES)).toEqual({
      version: { code: 14, name: '0.1.14' },
      commit: '920bf07',
    });
  });

  it('lit une version seule : le commit absent reste null', () => {
    expect(parseApkNotes('Version : 0.1.3 (code 3).')).toEqual({
      version: { code: 3, name: '0.1.3' },
      commit: null,
    });
  });

  it('ne devine rien dans les anciennes notes, qui ne disent pas la version', () => {
    const legacy =
      'APK de debug de Relevé, non signé pour la publication. Branche : claude/busy-gauss-njnm1s. ' +
      'Commit : 920bf07. Remplacé par chaque nouvel envoi.';
    expect(parseApkNotes(legacy)).toBeNull();
  });

  it('refuse un texte absent ou qui n est pas du texte', () => {
    expect(parseApkNotes(null)).toBeNull();
    expect(parseApkNotes(undefined)).toBeNull();
    expect(parseApkNotes(14)).toBeNull();
    expect(parseApkNotes('')).toBeNull();
  });

  it('refuse un numéro qui n est pas un entier de 1 à 2 100 000 000', () => {
    expect(parseApkNotes('Version : 0.1.0 (code 0).')).toBeNull();
    expect(parseApkNotes('Version : 0.1.1 (code 2100000001).')).toBeNull();
    expect(parseApkNotes('Version : 0.1.1 (code 99999999999999999999).')).toBeNull();
    expect(parseApkNotes('Version : 0.1.1 (code -3).')).toBeNull();
    expect(parseApkNotes('Version : 0.1.1 (code 1.5).')).toBeNull();
    expect(parseApkNotes('Version : 0.1.1 (code 2100000000).')?.version.code).toBe(2100000000);
  });

  it('refuse un nom de version qui n est pas des nombres séparés par des points', () => {
    expect(parseApkNotes('Version : bientôt (code 3).')).toBeNull();
    expect(parseApkNotes('Version : 3 (code 3).')).toBeNull();
  });

  it('écarte un commit mal formé sans perdre la version', () => {
    expect(parseApkNotes('Commit : zzzzzzz. Version : 0.1.9 (code 9).')).toEqual({
      version: { code: 9, name: '0.1.9' },
      commit: null,
    });
    // Un commit de 6 ou de 41 caractères : ni un commit ni son début.
    expect(parseApkNotes('Commit : 920bf0. Version : 0.1.9 (code 9).')?.commit).toBeNull();
    expect(
      parseApkNotes(`Commit : ${'a'.repeat(41)}. Version : 0.1.9 (code 9).`)?.commit,
    ).toBeNull();
  });

  it('met le commit en minuscules', () => {
    expect(parseApkNotes('Commit : 920BF07. Version : 0.1.9 (code 9).')?.commit).toBe('920bf07');
  });
});

describe('parseAssetDigest', () => {
  it('lit l empreinte que GitHub calcule sur la pièce, sans son préfixe', () => {
    expect(parseAssetDigest(`sha256:${SHA}`)).toBe(SHA);
    expect(parseAssetDigest(`SHA256:${SHA.toUpperCase()}`)).toBe(SHA);
  });

  it('ne reconstitue rien : absente, d un autre algorithme ou mal formée, elle est null', () => {
    expect(parseAssetDigest(null)).toBeNull();
    expect(parseAssetDigest(undefined)).toBeNull();
    expect(parseAssetDigest(42)).toBeNull();
    expect(parseAssetDigest('')).toBeNull();
    expect(parseAssetDigest(SHA)).toBeNull();
    expect(parseAssetDigest(`sha1:${SHA}`)).toBeNull();
    expect(parseAssetDigest(`sha256:${SHA.slice(1)}`)).toBeNull();
    expect(parseAssetDigest(`sha256:${SHA}f`)).toBeNull();
  });
});

describe('parseInstalledVersion', () => {
  it('lit le texte que le pont de l application rend', () => {
    expect(parseInstalledVersion('{"versionCode":12,"versionName":"0.1.12"}')).toEqual({
      code: 12,
      name: '0.1.12',
    });
  });

  it('sans nom de version, le numéro en tient lieu', () => {
    expect(parseInstalledVersion('{"versionCode":12,"versionName":""}')).toEqual({
      code: 12,
      name: '12',
    });
    expect(parseInstalledVersion('{"versionCode":12}')).toEqual({ code: 12, name: '12' });
    expect(parseInstalledVersion('{"versionCode":12,"versionName":7}')).toEqual({
      code: 12,
      name: '12',
    });
  });

  it('ne rend rien d une réponse vide, illisible ou au numéro invraisemblable', () => {
    expect(parseInstalledVersion('{}')).toBeNull();
    expect(parseInstalledVersion('')).toBeNull();
    expect(parseInstalledVersion('pas du json')).toBeNull();
    expect(parseInstalledVersion('null')).toBeNull();
    expect(parseInstalledVersion('12')).toBeNull();
    expect(parseInstalledVersion(undefined)).toBeNull();
    expect(parseInstalledVersion('{"versionCode":"12"}')).toBeNull();
    expect(parseInstalledVersion('{"versionCode":0}')).toBeNull();
    expect(parseInstalledVersion('{"versionCode":1.5}')).toBeNull();
    expect(parseInstalledVersion('{"versionCode":2100000001}')).toBeNull();
  });
});

describe('parseInstalledChannel', () => {
  it('lit le canal de distribution que le pont de l application rend', () => {
    expect(parseInstalledChannel('{"versionCode":12,"channel":"direct"}')).toBe('direct');
    expect(parseInstalledChannel('{"versionCode":12,"channel":"play"}')).toBe('play');
  });

  it('ne rend rien d un canal absent, inconnu ou mal écrit : rien ne se propose alors', () => {
    expect(parseInstalledChannel('{"versionCode":12}')).toBeNull();
    expect(parseInstalledChannel('{"versionCode":12,"channel":""}')).toBeNull();
    expect(parseInstalledChannel('{"versionCode":12,"channel":"Direct"}')).toBeNull();
    expect(parseInstalledChannel('{"versionCode":12,"channel":" play "}')).toBeNull();
    expect(parseInstalledChannel('{"versionCode":12,"channel":"store"}')).toBeNull();
    expect(parseInstalledChannel('{"versionCode":12,"channel":7}')).toBeNull();
    expect(parseInstalledChannel('{"versionCode":12,"channel":null}')).toBeNull();
  });

  it('ne rend rien d une réponse vide ou illisible', () => {
    expect(parseInstalledChannel('{}')).toBeNull();
    expect(parseInstalledChannel('')).toBeNull();
    expect(parseInstalledChannel('pas du json')).toBeNull();
    expect(parseInstalledChannel('null')).toBeNull();
    expect(parseInstalledChannel('"direct"')).toBeNull();
    expect(parseInstalledChannel(undefined)).toBeNull();
    expect(parseInstalledChannel(12)).toBeNull();
  });
});

describe('updateOffer', () => {
  const installed: ApkVersion = { code: 12, name: '0.1.12' };
  const published = (code: number): PublishedApk => ({
    version: { code, name: `0.1.${code}` },
    commit: null,
  });

  it('propose la version publiée quand son numéro est strictement plus grand', () => {
    const newer = published(13);
    expect(updateOffer({ installed, published: newer, postponedCode: null })).toEqual({
      state: 'available',
      newer,
      showBanner: true,
    });
  });

  it('dit « à jour » à numéro égal, sans rien proposer', () => {
    expect(updateOffer({ installed, published: published(12), postponedCode: null })).toEqual({
      state: 'current',
      newer: null,
      showBanner: false,
    });
  });

  it('ne propose jamais de revenir en arrière', () => {
    expect(updateOffer({ installed, published: published(9), postponedCode: null })).toEqual({
      state: 'current',
      newer: null,
      showBanner: false,
    });
  });

  it('ne propose rien, et ne dit pas « à jour », quand la publication ne dit pas sa version', () => {
    expect(updateOffer({ installed, published: null, postponedCode: null })).toEqual({
      state: 'unknown',
      newer: null,
      showBanner: false,
    });
  });

  it('« Plus tard » masque le bandeau pour cette version, pas la mise à jour elle-même', () => {
    const newer = published(13);
    expect(updateOffer({ installed, published: newer, postponedCode: 13 })).toEqual({
      state: 'available',
      newer,
      showBanner: false,
    });
    // Repoussée avant, puis une version plus récente : le bandeau revient.
    expect(updateOffer({ installed, published: published(14), postponedCode: 13 }).showBanner).toBe(
      true,
    );
    // Un numéro repoussé plus grand (publication reculée) reste masqué.
    expect(updateOffer({ installed, published: newer, postponedCode: 20 }).showBanner).toBe(false);
  });
});
