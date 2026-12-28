import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { APK_DOWNLOAD_URL } from '../../data/clients/apkRelease';
import type { PublishedApk } from '../../domain/apkUpdate';
import { ApkUpdateBanner } from './ApkUpdateBanner';

const NEWER: PublishedApk = { version: { code: 14, name: '0.1.14' }, commit: '920bf07' };
const INSTALLED = { code: 12, name: '0.1.12' };

describe('ApkUpdateBanner', () => {
  it('dit la version publiee et celle que l on a, dans une zone d etat', () => {
    render(<ApkUpdateBanner installed={INSTALLED} newer={NEWER} onPostpone={vi.fn()} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(
      'Une nouvelle version de l’application est disponible : 0.1.14 (vous avez la 0.1.12).',
    );
  });

  it('propose le lien direct de l APK, qui s ouvre dans le navigateur du telephone', () => {
    render(<ApkUpdateBanner installed={INSTALLED} newer={NEWER} onPostpone={vi.fn()} />);
    const link = screen.getByRole('link', { name: 'Télécharger' });
    expect(link).toHaveAttribute('href', APK_DOWNLOAD_URL);
    // Ni onglet neuf ni fenetre : la WebView ouvre tout lien externe dans le navigateur.
    expect(link).not.toHaveAttribute('target');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('dit ce qui se passera ensuite, sans rien promettre de plus', () => {
    render(<ApkUpdateBanner installed={INSTALLED} newer={NEWER} onPostpone={vi.fn()} />);
    expect(screen.getByText(/Le fichier s’ouvre dans votre navigateur/)).toBeInTheDocument();
    expect(screen.getByText(/Android demande de confirmer l’installation/)).toBeInTheDocument();
  });

  it('« Plus tard » appelle le rappel, une seule fois', async () => {
    const onPostpone = vi.fn();
    const user = userEvent.setup();
    render(<ApkUpdateBanner installed={INSTALLED} newer={NEWER} onPostpone={onPostpone} />);
    await user.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(onPostpone).toHaveBeenCalledOnce();
  });
});
