import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { APK_DOWNLOAD_URL } from '../../data/clients/apkRelease';
import type { ApkRelease } from '../../data/clients/apkRelease';
import type { ApkUpdate } from '../hooks/useApkUpdate';
import { ApkUpdatePanel } from './ApkUpdatePanel';

const SHA = 'b599476795ffd930857b491ed196848f2a716a150d0acec11d9bd5622b823cec';
const RELEASE: ApkRelease = {
  published: { version: { code: 14, name: '0.1.14' }, commit: '920bf07' },
  sha256: SHA,
  sizeBytes: 6_127_612,
  uploadedAtUtcMs: Date.UTC(2026, 11, 28, 8, 6, 4),
};

function update(overrides: Partial<ApkUpdate> = {}): ApkUpdate {
  return {
    installed: { code: 12, name: '0.1.12' },
    channel: 'direct',
    status: 'ready',
    release: RELEASE,
    offer: { state: 'available', newer: RELEASE.published, showBanner: true },
    stale: false,
    checkedAt: Date.UTC(2026, 11, 28, 8, 6),
    check: vi.fn(),
    postpone: vi.fn(),
    ...overrides,
  };
}

describe('ApkUpdatePanel', () => {
  it('dit la version installee', () => {
    render(<ApkUpdatePanel update={update()} />);
    expect(screen.getByRole('region', { name: 'Application Android' })).toBeInTheDocument();
    expect(screen.getByText(/Version installée : 0\.1\.12/)).toBeInTheDocument();
  });

  it('detaille la version plus recente, avec le lien direct de l APK', () => {
    render(<ApkUpdatePanel update={update()} />);
    expect(screen.getByText(/Version plus récente publiée : 0\.1\.14/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Télécharger l’APK' })).toHaveAttribute(
      'href',
      APK_DOWNLOAD_URL,
    );
  });

  it('montre l empreinte SHA-256 calculee par GitHub, et comment la verifier', () => {
    render(<ApkUpdatePanel update={update()} />);
    expect(screen.getByText(SHA)).toBeInTheDocument();
    expect(screen.getByText(/sha256sum/)).toBeInTheDocument();
  });

  it('n invente pas d empreinte quand GitHub n en donne pas', () => {
    render(<ApkUpdatePanel update={update({ release: { ...RELEASE, sha256: null } })} />);
    expect(screen.queryByText(/SHA-256/)).not.toBeInTheDocument();
  });

  it('dit qu aucune version plus recente n est publiee, sans lien', () => {
    render(
      <ApkUpdatePanel
        update={update({ offer: { state: 'current', newer: null, showBanner: false } })}
      />,
    );
    expect(screen.getByText('Aucune version plus récente n’est publiée.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('ne dit pas « a jour » quand la publication ne dit pas sa version', () => {
    render(
      <ApkUpdatePanel
        update={update({ offer: { state: 'unknown', newer: null, showBanner: false } })}
      />,
    );
    expect(
      screen.getByText('La publication ne dit pas sa version : rien n’est proposé.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/à jour/i)).not.toBeInTheDocument();
  });

  it('dit l echec quand GitHub ne repond pas et que rien n est connu', () => {
    render(
      <ApkUpdatePanel
        update={update({ status: 'error', release: null, offer: null, checkedAt: null })}
      />,
    );
    expect(screen.getByText(/Vérification impossible/)).toBeInTheDocument();
  });

  it('dit que la copie est gardee quand GitHub ne repond plus', () => {
    render(<ApkUpdatePanel update={update({ stale: true })} />);
    expect(screen.getByText(/Copie gardée sur l’appareil/)).toBeInTheDocument();
  });

  it('« Verifier maintenant » relit la publication', async () => {
    const check = vi.fn();
    const user = userEvent.setup();
    render(<ApkUpdatePanel update={update({ check })} />);
    await user.click(screen.getByRole('button', { name: 'Vérifier maintenant' }));
    expect(check).toHaveBeenCalledOnce();
  });

  it('le bouton est desactive pendant la verification, et le dit', () => {
    render(<ApkUpdatePanel update={update({ status: 'checking' })} />);
    expect(screen.getByRole('button', { name: 'Vérification en cours' })).toBeDisabled();
  });

  it('dit ce qui est lu, ce qui est envoye et ce qui ne l est pas', () => {
    render(<ApkUpdatePanel update={update()} />);
    expect(screen.getByText(/requête anonyme/)).toBeInTheDocument();
    expect(screen.getByText(/jamais votre position/)).toBeInTheDocument();
    expect(screen.getByText(/Rien n’est téléchargé ni installé sans vous/)).toBeInTheDocument();
  });

  describe('selon le canal de distribution', () => {
    const play = (): ApkUpdate =>
      update({ channel: 'play', status: 'idle', release: null, offer: null, checkedAt: null });

    it('dans la version de Google Play : dit la version et d où viennent les mises à jour', () => {
      render(<ApkUpdatePanel update={play()} />);
      expect(screen.getByRole('region', { name: 'Application Android' })).toBeInTheDocument();
      expect(screen.getByText(/Version installée : 0\.1\.12/)).toBeInTheDocument();
      expect(screen.getByText(/Google Play/)).toBeInTheDocument();
    });

    it('dans la version de Google Play : aucun lien vers l APK, aucune vérification, aucune mention de GitHub', () => {
      render(<ApkUpdatePanel update={play()} />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByText(/GitHub|APK|SHA-256/)).not.toBeInTheDocument();
    });

    it('sans canal dit par l application : rien n est montré (refus par défaut)', () => {
      const { container } = render(<ApkUpdatePanel update={update({ channel: null })} />);
      expect(container).toBeEmptyDOMElement();
    });
  });
});
