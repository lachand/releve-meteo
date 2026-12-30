import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBackup } from '../../data/cache/backup';
import { deleteDbForTests } from '../../data/cache/db';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { clearModelChoices, readAllModelChoices } from '../../data/cache/modelChoice';
import { addFavourite, defaultPreferences, readPreferences } from '../../data/cache/preferences';
import type { Place } from '../../domain/types';
import { DEFAULT_NOTIFY } from '../../domain/weatherNotices';
import { BackupPanel } from './BackupPanel';

const LYON: Place = {
  id: '45.7578:4.8320',
  name: 'Lyon',
  latitude: 45.7578,
  longitude: 4.832,
  elevation: 170,
  admin: 'Rhône',
  alias: null,
};

function file(content: string): File {
  return new File([content], 'sauvegarde.json', { type: 'application/json' });
}

const VALID = JSON.stringify(
  buildBackup({
    preferences: addFavourite(defaultPreferences(), LYON).preferences,
    modelChoices: { [LYON.id]: 'arpege' },
    watch: { digest: false, notify: DEFAULT_NOTIFY },
    now: new Date('2026-09-28T13:27:00Z'),
  }),
);

beforeEach(async () => {
  localStorage.clear();
  clearModelChoices();
  await deleteDbForTests();
  resetMemoryDatasetStore();
});

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).ReleveAndroid;
  vi.restoreAllMocks();
});

describe('BackupPanel', () => {
  it('exporte les donnees locales dans un fichier date, et le dit', async () => {
    const created: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (blob: Blob) => {
        created.push(blob);
        return 'blob:test';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this.download);
    });
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Exporter mes données' }));
    expect(await screen.findByText('Sauvegarde exportée.')).toBeInTheDocument();
    expect(clicks[0]).toMatch(/^releve-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
    const content = JSON.parse(await (created[0] as Blob).text()) as { app: string };
    expect(content.app).toBe('releve-meteo');
  });

  it('remet la sauvegarde à l’application Android quand elle sait remettre un fichier, sans télécharger', async () => {
    const shareFile = vi.fn().mockReturnValue(true);
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value: { shareFile } });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Exporter mes données' }));
    // Dans une WebView, rien n'est téléchargé : on dit que le choix se fait dans la feuille d'Android.
    expect(await screen.findByText('Choisissez où garder la sauvegarde.')).toBeInTheDocument();
    expect(screen.queryByText('Sauvegarde exportée.')).not.toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
    const [name, type, base64, title] = shareFile.mock.calls[0] as [string, string, string, string];
    expect(name).toMatch(/^releve-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
    expect(type).toBe('application/json');
    expect(title).toBe('Sauvegarde de Relevé');
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    expect((JSON.parse(new TextDecoder().decode(bytes)) as { app: string }).app).toBe(
      'releve-meteo',
    );
  });

  it('retombe sur le téléchargement quand l’application ne peut pas remettre le fichier', async () => {
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { shareFile: vi.fn().mockReturnValue(false) },
    });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:test' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Exporter mes données' }));
    expect(await screen.findByText('Sauvegarde exportée.')).toBeInTheDocument();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('montre le contenu d une sauvegarde avant de remplacer quoi que ce soit, puis la restaure', async () => {
    const onRestored = vi.fn();
    const user = userEvent.setup();
    render(<BackupPanel onRestored={onRestored} />);
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(VALID));
    const group = await screen.findByRole('group', { name: 'Sauvegarde à restaurer' });
    expect(group).toHaveTextContent('1 favori, 0 alerte et 1 choix de modèle');
    expect(group).toHaveTextContent('remplace vos favoris');
    // Rien n'est applique tant que l'utilisateur n'a pas confirme.
    expect(readPreferences().favourites).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Remplacer mes données' }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledOnce());
    expect(readPreferences().favourites).toEqual([LYON]);
    expect(readAllModelChoices()).toEqual({ [LYON.id]: 'arpege' });
  });

  it('annonce l historique de fiabilite contenu, et qu il est reuni a celui de l appareil', async () => {
    const entry = (date: string) => ({
      date,
      stationName: 'Lyon / Bron',
      hours: 24,
      observedMin: 11,
      observedMax: 22,
      models: [{ model: 'icon_d2' as const, mae: 0.9, bias: -0.2 }],
    });
    const withHistory = JSON.stringify(
      buildBackup({
        preferences: addFavourite(defaultPreferences(), LYON).preferences,
        modelChoices: {},
        watch: { digest: false, notify: DEFAULT_NOTIFY },
        journal: { [LYON.id]: [entry('2026-09-27'), entry('2026-09-26')] },
        calibration: {
          [LYON.id]: [{ date: '2026-09-27', level: 'high', error: 1, model: 'arome', issuedAt: 1 }],
        },
        now: new Date('2026-09-28T13:27:00Z'),
      }),
    );
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(withHistory));
    const group = await screen.findByRole('group', { name: 'Sauvegarde à restaurer' });
    expect(group).toHaveTextContent(
      'Elle porte aussi 2 jours de journal et 1 jour de confiance vérifiée',
    );
    expect(group).toHaveTextContent('réuni à celui de cet appareil, qui l’emporte jour par jour');
    // Une sauvegarde sans historique ne parle pas d'une fusion.
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(VALID));
    expect(await screen.findByRole('group')).not.toHaveTextContent('réuni');
  });

  it('annonce les jours de pluie annoncee contenus, dans une phrase qui se lit', async () => {
    const rain = (date: string) => ({ date, probability: 0.4, issuedAt: 1 });
    const entry = (date: string) => ({
      date,
      stationName: 'Lyon / Bron',
      hours: 24,
      observedMin: 11,
      observedMax: 22,
      models: [{ model: 'icon_d2' as const, mae: 0.9, bias: -0.2 }],
    });
    const base = {
      preferences: addFavourite(defaultPreferences(), LYON).preferences,
      modelChoices: {},
      watch: { digest: false, notify: DEFAULT_NOTIFY },
      now: new Date('2026-09-28T13:27:00Z'),
    };
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);

    // Seuls : une liste d'un element, et l'historique est bien reuni avec celui de l'appareil.
    const onlyRain = JSON.stringify(
      buildBackup({ ...base, rain: { [LYON.id]: [rain('2026-09-27')] } }),
    );
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(onlyRain));
    const first = await screen.findByRole('group', { name: 'Sauvegarde à restaurer' });
    expect(first).toHaveTextContent('Elle porte aussi 1 jour de pluie annoncée.');
    expect(first).toHaveTextContent('réuni à celui de cet appareil, qui l’emporte jour par jour');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));

    // Avec le reste de l'historique : trois elements, separes par des virgules puis « et ».
    const all = JSON.stringify(
      buildBackup({
        ...base,
        journal: { [LYON.id]: [entry('2026-09-27'), entry('2026-09-26')] },
        calibration: {
          [LYON.id]: [{ date: '2026-09-27', level: 'high', error: 1, model: 'arome', issuedAt: 1 }],
        },
        rain: { [LYON.id]: [rain('2026-09-27'), rain('2026-09-26'), rain('2026-09-25')] },
      }),
    );
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(all));
    expect(await screen.findByRole('group')).toHaveTextContent(
      'Elle porte aussi 2 jours de journal, 1 jour de confiance vérifiée et 3 jours de pluie annoncée.',
    );
  });

  it('annonce les observations rapides contenues, et qu elles sont reunies a celles de l appareil', async () => {
    const withObservations = JSON.stringify({
      ...JSON.parse(VALID),
      quickObservations: [
        {
          id: 'lyon|2026-10-03T16:00',
          placeId: 'lyon',
          takenAt: 10,
          hour: '2026-10-03T16:00',
          nature: 'rain',
          models: [
            {
              model: 'arome',
              precipitation: 0.8,
              snowfall: null,
              visibility: null,
              weatherCode: 61,
            },
          ],
        },
      ],
    });
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(withObservations));
    const group = await screen.findByRole('group', { name: 'Sauvegarde à restaurer' });
    expect(group).toHaveTextContent('Elle porte aussi 1 observation rapide');
    expect(group).toHaveTextContent(
      'Les observations rapides sont réunies à celles de cet appareil, qui l’emporte heure par heure',
    );
    // Sans historique de fiabilite dans le fichier, on ne parle pas de sa fusion.
    expect(group).not.toHaveTextContent('L’historique de fiabilité est réuni');
  });

  it('dit, avant l export, que l historique de fiabilite en fait partie', () => {
    render(<BackupPanel onRestored={vi.fn()} />);
    expect(screen.getByText(/historique de fiabilité/)).toBeInTheDocument();
  });

  it('annule sans rien changer', async () => {
    const onRestored = vi.fn();
    const user = userEvent.setup();
    render(<BackupPanel onRestored={onRestored} />);
    await user.upload(screen.getByLabelText('Restaurer une sauvegarde'), file(VALID));
    await user.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('group', { name: 'Sauvegarde à restaurer' })).not.toBeInTheDocument();
    expect(onRestored).not.toHaveBeenCalled();
    expect(readPreferences().favourites).toEqual([]);
  });

  it('dit pourquoi un fichier est refuse, et compte les elements ignores', async () => {
    const user = userEvent.setup();
    render(<BackupPanel onRestored={vi.fn()} />);
    const input = screen.getByLabelText('Restaurer une sauvegarde');
    await user.upload(input, file('pas du json'));
    expect(await screen.findByRole('status')).toHaveTextContent('n’est pas lisible');
    await user.upload(input, file('{"app":"autre"}'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('n’est pas une sauvegarde de Relevé'),
    );
    await user.upload(input, file('{"app":"releve-meteo","version":9}'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('version de Relevé'));
    await user.upload(
      input,
      file(
        JSON.stringify({ app: 'releve-meteo', version: 1, preferences: { favourites: [1, 2] } }),
      ),
    );
    expect(await screen.findByRole('group')).toHaveTextContent(
      '2 éléments invalides ont été ignorés',
    );
  });
});
