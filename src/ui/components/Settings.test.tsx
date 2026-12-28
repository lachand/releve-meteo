import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { defaultPreferences } from '../../data/cache/preferences';
import { recordDiagnostic, resetDiagnosticsForTests } from '../../data/cache/diagnostics';
import type { ApkUpdate } from '../hooks/useApkUpdate';
import { Settings } from './Settings';

function apkUpdate(overrides: Partial<ApkUpdate> = {}): ApkUpdate {
  return {
    installed: { code: 12, name: '0.1.12' },
    channel: 'direct',
    status: 'ready',
    release: { published: null, sha256: null, sizeBytes: null, uploadedAtUtcMs: null },
    offer: { state: 'unknown', newer: null, showBanner: false },
    stale: false,
    checkedAt: null,
    check: vi.fn(),
    postpone: vi.fn(),
    ...overrides,
  };
}

describe('Settings', () => {
  it('appelle onSetWindUnit au changement de select', async () => {
    const onSetWindUnit = vi.fn();
    const user = userEvent.setup();
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={onSetWindUnit}
        onSetTheme={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Vitesse du vent'), 'kt');
    expect(onSetWindUnit).toHaveBeenCalledWith('kt');
  });

  it('appelle onSetTheme au changement de select', async () => {
    const onSetTheme = vi.fn();
    const user = userEvent.setup();
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={onSetTheme}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Apparence'), 'dark');
    expect(onSetTheme).toHaveBeenCalledWith('dark');
  });

  it('exige une confirmation avant de purger', async () => {
    const onPurge = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onPurge={onPurge}
        onClose={vi.fn()}
      />,
    );

    const button = screen.getByRole('button', { name: 'Purger les données locales' });
    await user.click(button);
    expect(onPurge).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Confirmer la purge' }));
    expect(onPurge).toHaveBeenCalledOnce();
    expect(await screen.findByText('Données locales effacées.')).toBeInTheDocument();
  });

  it('appelle onClose au clic sur fermer', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  describe('solaire', () => {
    function renderSolar(peakKwp: number | null, onSetPeakKwp = vi.fn()) {
      render(
        <Settings
          preferences={{ ...defaultPreferences(), solar: { peakKwp } }}
          onSetWindUnit={vi.fn()}
          onSetTheme={vi.fn()}
          onSetPeakKwp={onSetPeakKwp}
          onPurge={vi.fn().mockResolvedValue(undefined)}
          onClose={vi.fn()}
        />,
      );
      return onSetPeakKwp;
    }

    it('n affiche pas la section quand le reglage n est pas branche', () => {
      render(
        <Settings
          preferences={defaultPreferences()}
          onSetWindUnit={vi.fn()}
          onSetTheme={vi.fn()}
          onPurge={vi.fn().mockResolvedValue(undefined)}
          onClose={vi.fn()}
        />,
      );
      expect(screen.queryByLabelText(/Puissance crête installée/)).not.toBeInTheDocument();
    });

    it('saisit la puissance crete, avec la virgule francaise, et la vide pour desactiver', async () => {
      const user = userEvent.setup();
      const onSetPeakKwp = renderSolar(null);
      const input = screen.getByLabelText('Puissance crête installée (kWc)');
      expect(input).toHaveValue('');
      await user.type(input, '4,5');
      expect(onSetPeakKwp).toHaveBeenLastCalledWith(4.5);
      await user.clear(input);
      expect(onSetPeakKwp).toHaveBeenLastCalledWith(null);
    });

    it('montre la valeur enregistree et dit qu il s agit d une estimation', () => {
      renderSolar(3.6);
      expect(screen.getByLabelText('Puissance crête installée (kWc)')).toHaveValue('3.6');
      expect(screen.getByText(/une estimation, pas une mesure/)).toBeInTheDocument();
      expect(screen.getByText(/de l’orientation ni des masques/)).toBeInTheDocument();
    });
  });

  it('propose la lecture rapide, et dit ce qui reste affiche', async () => {
    const onSetQuickReading = vi.fn();
    const user = userEvent.setup();
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onSetQuickReading={onSetQuickReading}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    const box = screen.getByRole('checkbox', { name: /Lecture rapide/ });
    expect(box).not.toBeChecked();
    expect(
      screen.getByText(
        /Les vigilances, vos alertes et le bulletin d’avalanche, si vous l’avez réglé/,
      ),
    ).toBeInTheDocument();
    await user.click(box);
    expect(onSetQuickReading).toHaveBeenCalledWith(true);
  });

  it('montre le diagnostic local : derniere lecture reussie et dernier echec de chaque source', () => {
    resetDiagnosticsForTests();
    localStorage.clear();
    recordDiagnostic('forecast', { ok: true, value: 1 }, Date.parse('2026-09-28T14:00:00Z'));
    recordDiagnostic(
      'station',
      { ok: false, failure: { kind: 'rate_limited', retryAfterMs: 1000 } },
      Date.parse('2026-09-28T09:00:00Z'),
    );
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    const diagnostic = screen.getByRole('region', { name: 'Diagnostic' });
    expect(diagnostic).toHaveTextContent(
      'Prévisions (Open-Meteo)Dernière lecture réussie : lundi 16h.',
    );
    expect(diagnostic).toHaveTextContent('Dernier échec : lundi 11h, quota du service atteint.');
    expect(diagnostic).toHaveTextContent('Aucune lecture réussie notée sur cet appareil.');
    localStorage.clear();
    resetDiagnosticsForTests();
  });
});

describe('Settings : actualisation automatique', () => {
  it('propose le rythme quand l’appelant le branche, avec celui des préférences coché', async () => {
    const onSetRefreshHours = vi.fn();
    const user = userEvent.setup();
    render(
      <Settings
        preferences={{ ...defaultPreferences(), refresh: { hours: 2 } }}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onSetRefreshHours={onSetRefreshHours}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Actualisation automatique')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Toutes les 2 heures' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Jamais' }));
    expect(onSetRefreshHours).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('n’affiche pas la section quand le réglage n’est pas branché', () => {
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText('Actualisation automatique')).not.toBeInTheDocument();
  });
});

describe('Settings : application Android', () => {
  function renderSettings(update?: ApkUpdate) {
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
        apkUpdate={update}
      />,
    );
  }

  it('montre le feuillet dans l’application, avec sa version', () => {
    renderSettings(apkUpdate());
    expect(screen.getByRole('region', { name: 'Application Android' })).toBeInTheDocument();
    expect(screen.getByText(/Version installée : 0\.1\.12/)).toBeInTheDocument();
  });

  it('dans la version de Google Play : le feuillet dit la version et renvoie à Google Play', () => {
    renderSettings(
      apkUpdate({ channel: 'play', status: 'idle', release: null, offer: null, checkedAt: null }),
    );
    expect(screen.getByRole('region', { name: 'Application Android' })).toBeInTheDocument();
    expect(screen.getByText(/Google Play/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Vérifier maintenant/ })).not.toBeInTheDocument();
  });

  it('ne montre rien dans un navigateur (aucune version installée à dire)', () => {
    renderSettings(
      apkUpdate({ installed: null, channel: null, status: 'idle', release: null, offer: null }),
    );
    expect(screen.queryByRole('region', { name: 'Application Android' })).not.toBeInTheDocument();
  });

  it('ne montre rien quand l’appelant ne le fournit pas', () => {
    renderSettings(undefined);
    expect(screen.queryByRole('region', { name: 'Application Android' })).not.toBeInTheDocument();
  });
});

describe('Settings : bulletin d’avalanche', () => {
  const KEY = 'cle-meteofrance-abcdef-123456';

  it('montre le réglage de la clé quand l’appelant le branche, avec la clé enregistrée sans la citer', async () => {
    render(
      <Settings
        preferences={{
          ...defaultPreferences(),
          apiKeys: { meteofrance: KEY, infoclimat: null },
        }}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onSetMeteoFranceKey={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    // Le réglage est chargé à l'ouverture des réglages : on l'attend.
    expect(await screen.findByLabelText('Clé API Météo-France')).toHaveValue(KEY);
    expect(screen.getByRole('region', { name: /Montagne/ })).toBeInTheDocument();
    expect(
      screen.getByText(`Une clé de ${KEY.length} caractères est enregistrée sur cet appareil.`),
    ).toBeInTheDocument();
  });

  it('transmet la clé saisie à l’enregistrement', async () => {
    const onSetMeteoFranceKey = vi.fn();
    const user = userEvent.setup();
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onSetMeteoFranceKey={onSetMeteoFranceKey}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    await user.type(await screen.findByLabelText('Clé API Météo-France'), KEY);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSetMeteoFranceKey).toHaveBeenCalledWith(KEY);
  });

  it('n’affiche pas la section quand le réglage n’est pas branché', () => {
    render(
      <Settings
        preferences={defaultPreferences()}
        onSetWindUnit={vi.fn()}
        onSetTheme={vi.fn()}
        onPurge={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Clé API Météo-France')).not.toBeInTheDocument();
  });
});
