import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPostponedApk,
  readPostponedApk,
  resetMemoryPostponedApkForTests,
  writePostponedApk,
} from './apkUpdatePostponed';

beforeEach(() => {
  localStorage.clear();
  resetMemoryPostponedApkForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('apkUpdatePostponed (stockage)', () => {
  it("ne rend rien tant qu'aucune mise à jour n'a été repoussée", () => {
    expect(readPostponedApk()).toBeNull();
  });

  it('relit le numéro de la version repoussée', () => {
    writePostponedApk(14);
    expect(readPostponedApk()).toBe(14);
  });

  it('garde une clé à part, sans toucher aux préférences', () => {
    localStorage.setItem('meteo-fr:prefs', '{"intact":true}');
    writePostponedApk(14);
    expect(localStorage.getItem('meteo-fr:prefs')).toBe('{"intact":true}');
    expect(localStorage.getItem('meteo-fr:apk-update-postponed')).toBe('14');
  });

  it.each([
    ['un JSON corrompu', '{oups'],
    ['du texte', '"14"'],
    ['un nombre négatif', '-3'],
    ['zéro', '0'],
    ['un nombre à virgule', '1.5'],
    ['un objet', '{"code":14}'],
    ['un nombre invraisemblable', '2100000001'],
  ])('ignore %s', (_label, raw) => {
    localStorage.setItem('meteo-fr:apk-update-postponed', raw);
    expect(readPostponedApk()).toBeNull();
  });

  it("retombe sur la mémoire quand le stockage refuse l'écriture", () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    writePostponedApk(14);
    expect(readPostponedApk()).toBe(14);
  });

  it('efface le numéro', () => {
    writePostponedApk(14);
    clearPostponedApk();
    expect(readPostponedApk()).toBeNull();
    expect(localStorage.getItem('meteo-fr:apk-update-postponed')).toBeNull();
  });

  it('efface aussi le numéro gardé en mémoire quand le stockage est fermé', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    writePostponedApk(14);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('fermé', 'SecurityError');
    });
    clearPostponedApk();
    expect(readPostponedApk()).toBeNull();
  });

  it('une lecture refusée par le stockage ne casse rien', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('fermé', 'SecurityError');
    });
    expect(readPostponedApk()).toBeNull();
  });
});
