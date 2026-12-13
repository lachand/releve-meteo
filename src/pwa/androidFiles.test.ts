import { afterEach, describe, expect, it, vi } from 'vitest';
import { appCanShareFiles, shareFileWithApp } from './androidFiles';

function installBridge(bridge: unknown): void {
  Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value: bridge });
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).ReleveAndroid;
});

function image(): File {
  // Les huit octets qui ouvrent tout fichier PNG : de l'octet brut, pas du texte.
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new File([signature], 'releve-fiabilite-lyon-2026-09-28.png', { type: 'image/png' });
}

describe('appCanShareFiles', () => {
  it('dit non dans un navigateur, sans le pont de l’application', () => {
    expect(appCanShareFiles()).toBe(false);
  });

  it('dit non dans une application dont le pont ne sait pas remettre un fichier', () => {
    installBridge({ refreshWidgets: () => undefined });
    expect(appCanShareFiles()).toBe(false);
  });

  it('dit oui quand le pont sait remettre un fichier', () => {
    installBridge({ shareFile: () => true });
    expect(appCanShareFiles()).toBe(true);
  });
});

describe('shareFileWithApp', () => {
  it('ne fait rien dans un navigateur : l’appelant garde son propre chemin', async () => {
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(false);
  });

  it('ne fait rien dans une application dont le pont ne remet pas de fichier', async () => {
    installBridge({ refreshWidgets: vi.fn() });
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(false);
  });

  it('remet au pont le nom, le type, le contenu en base 64 et le titre', async () => {
    const shareFile = vi.fn().mockReturnValue(true);
    installBridge({ shareFile });
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(true);
    // « iVBORw0KGgo= » : la signature PNG, octet pour octet (un texte aurait été déformé).
    expect(shareFile).toHaveBeenCalledWith(
      'releve-fiabilite-lyon-2026-09-28.png',
      'image/png',
      'iVBORw0KGgo=',
      'Lyon',
    );
  });

  it('appelle le pont comme une méthode de l’objet, pas comme une fonction détachée', async () => {
    // Une méthode de pont Android perd son objet quand on la sort de lui : elle doit rester appelée dessus.
    const seen: unknown[] = [];
    const bridge = {
      tag: 'pont',
      shareFile(this: { tag: string }) {
        seen.push(this.tag);
        return true;
      },
    };
    installBridge(bridge);
    await shareFileWithApp(image(), 'Lyon');
    expect(seen).toEqual(['pont']);
  });

  it('dit non quand l’application n’a pas pu préparer le fichier', async () => {
    installBridge({ shareFile: vi.fn().mockReturnValue(false) });
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(false);
  });

  it('ne rend que vrai quand le pont répond vrai : une réponse vide n’est pas un succès', async () => {
    installBridge({ shareFile: vi.fn().mockReturnValue(undefined) });
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(false);
  });

  it('dit non, sans lever d’erreur, quand le pont échoue', async () => {
    installBridge({
      shareFile: vi.fn(() => {
        throw new Error('pont indisponible');
      }),
    });
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(false);
  });

  it('dit non, sans lever d’erreur, quand le fichier ne se lit pas', async () => {
    installBridge({ shareFile: vi.fn().mockReturnValue(true) });
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>));
    });
    await expect(shareFileWithApp(image(), 'Lyon')).resolves.toBe(false);
    vi.restoreAllMocks();
  });
});
