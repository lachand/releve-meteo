import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryEnv } from './fileDelivery';
import { browserDeliveryEnv, deliverFile } from './fileDelivery';

function file(): File {
  return new File(['png'], 'releve-fiabilite-lyon-2026-09-28.png', { type: 'image/png' });
}

describe('deliverFile', () => {
  it('partage le fichier quand le navigateur dit pouvoir le faire, sans le télécharger', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare, download };
    const image = file();
    await expect(deliverFile(image, 'Lyon', env)).resolves.toBe('shared');
    expect(canShare).toHaveBeenCalledWith({ files: [image], title: 'Lyon' });
    expect(share).toHaveBeenCalledWith({ files: [image], title: 'Lyon' });
    expect(download).not.toHaveBeenCalled();
  });

  it('ne dit pas « partagé » ni ne télécharge quand l’utilisateur ferme le partage', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('fermé', 'AbortError'));
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare: () => true, download };
    await expect(deliverFile(file(), 'Lyon', env)).resolves.toBe('cancelled');
    expect(download).not.toHaveBeenCalled();
  });

  it('retombe sur le téléchargement quand le partage échoue pour une autre raison', async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException('geste trop ancien', 'NotAllowedError'));
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare: () => true, download };
    const image = file();
    await expect(deliverFile(image, 'Lyon', env)).resolves.toBe('saved');
    expect(download).toHaveBeenCalledWith(image);
  });

  it('télécharge sans essayer de partager quand le navigateur ne partage pas ce fichier', async () => {
    const share = vi.fn();
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare: () => false, download };
    await expect(deliverFile(file(), 'Lyon', env)).resolves.toBe('saved');
    expect(share).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('télécharge quand le navigateur n’a pas de partage du tout', async () => {
    const download = vi.fn();
    await expect(deliverFile(file(), 'Lyon', { download })).resolves.toBe('saved');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('ne partage pas quand il manque l’un des deux : sans « canShare », un fichier n’est pas proposé', async () => {
    const share = vi.fn();
    const download = vi.fn();
    await expect(deliverFile(file(), 'Lyon', { share, download })).resolves.toBe('saved');
    expect(share).not.toHaveBeenCalled();
  });
});

describe('deliverFile dans l’application Android', () => {
  it('remet l’image à l’application quand elle sait la partager, sans autre chemin', async () => {
    const app = vi.fn().mockResolvedValue(true);
    const share = vi.fn();
    const download = vi.fn();
    const env: DeliveryEnv = { app, share, canShare: () => true, download };
    const image = file();
    await expect(deliverFile(image, 'Lyon', env)).resolves.toBe('offered');
    expect(app).toHaveBeenCalledWith(image, 'Lyon');
    expect(share).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('passe au partage du navigateur quand l’application ne peut pas remettre le fichier', async () => {
    const app = vi.fn().mockResolvedValue(false);
    const share = vi.fn().mockResolvedValue(undefined);
    const download = vi.fn();
    const env: DeliveryEnv = { app, share, canShare: () => true, download };
    await expect(deliverFile(file(), 'Lyon', env)).resolves.toBe('shared');
    expect(download).not.toHaveBeenCalled();
  });

  it('télécharge quand l’application échoue et que le navigateur ne partage pas', async () => {
    const app = vi.fn().mockRejectedValue(new Error('pont indisponible'));
    const download = vi.fn();
    const image = file();
    await expect(deliverFile(image, 'Lyon', { app, download })).resolves.toBe('saved');
    expect(download).toHaveBeenCalledWith(image);
  });
});

describe('browserDeliveryEnv', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: undefined });
    delete (window as unknown as Record<string, unknown>).ReleveAndroid;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('n’offre pas le partage quand le navigateur ne partage pas de fichier', () => {
    const env = browserDeliveryEnv();
    // Hors de l'application Android, rien n'est offert a sa place non plus.
    expect(env.app).toBeUndefined();
    expect(env.share).toBeUndefined();
    expect(env.canShare).toBeUndefined();
  });

  it('ne propose pas le partage du navigateur à un tableau, même quand le navigateur partage des fichiers', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    const env = browserDeliveryEnv({ webShare: false });
    expect(env.share).toBeUndefined();
    expect(env.canShare).toBeUndefined();
    // Sans feuille de partage, la remise est un téléchargement.
    const download = vi.fn();
    const table = new File(['a,b'], 'releve-horaire-lyon-2026-09-28.csv', { type: 'text/csv' });
    await expect(deliverFile(table, 'Lyon', { ...env, download })).resolves.toBe('saved');
    expect(share).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledWith(table);
  });

  it('garde l’application Android quand le partage du navigateur est écarté', async () => {
    const shareFile = vi.fn().mockReturnValue(true);
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value: { shareFile } });
    const env = browserDeliveryEnv({ webShare: false });
    expect(env.app).toBeDefined();
    const table = new File(['a,b'], 'releve-horaire-lyon-2026-09-28.csv', { type: 'text/csv' });
    await expect(deliverFile(table, 'Lyon', env)).resolves.toBe('offered');
    expect(shareFile).toHaveBeenCalledWith(
      'releve-horaire-lyon-2026-09-28.csv',
      'text/csv',
      expect.any(String),
      'Lyon',
    );
  });

  it('transmet au navigateur le partage et sa question « puis-je partager ceci ? »', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    const env = browserDeliveryEnv();
    const data = { files: [file()], title: 'Lyon' };
    expect(env.canShare?.(data)).toBe(true);
    await env.share?.(data);
    expect(canShare).toHaveBeenCalledWith(data);
    expect(share).toHaveBeenCalledWith(data);
  });

  it('remet l’image à l’application Android par son pont quand elle sait remettre un fichier', async () => {
    const shareFile = vi.fn().mockReturnValue(true);
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value: { shareFile } });
    const env = browserDeliveryEnv();
    expect(env.app).toBeDefined();
    await expect(env.app?.(file(), 'Lyon')).resolves.toBe(true);
    expect(shareFile).toHaveBeenCalledWith(
      'releve-fiabilite-lyon-2026-09-28.png',
      'image/png',
      expect.any(String),
      'Lyon',
    );
  });

  it('télécharge par un lien éphémère, retiré de la page, dont l’adresse est libérée plus tard', () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn().mockReturnValue('blob:test');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    let clicked: { href: string; download: string; inPage: boolean } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked = { href: this.href, download: this.download, inPage: document.body.contains(this) };
    });
    const image = file();
    browserDeliveryEnv().download(image);
    expect(createObjectURL).toHaveBeenCalledWith(image);
    expect(clicked).toEqual({
      href: 'blob:test',
      download: 'releve-fiabilite-lyon-2026-09-28.png',
      inPage: true,
    });
    expect(document.querySelector('a[download]')).toBeNull();
    // L'adresse reste valable le temps que le telechargement commence.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
  });
});
