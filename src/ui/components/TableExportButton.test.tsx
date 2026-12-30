import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as fileDelivery from '../fileDelivery';
import type { TableFile } from '../tableExport';
import { TableExportButton } from './TableExportButton';

const delivery = vi.hoisted(() => ({
  deliverFile: vi.fn(),
  browserDeliveryEnv: vi.fn(),
}));

vi.mock('../fileDelivery', async (importOriginal) => ({
  ...(await importOriginal<typeof fileDelivery>()),
  deliverFile: delivery.deliverFile,
  browserDeliveryEnv: delivery.browserDeliveryEnv,
}));

const TABLE: TableFile = {
  name: 'releve-horaire-lyon-2026-09-28.csv',
  content:
    '\uFEFF# Relevé : prévision heure par heure\r\nheure,temperature_c\r\n2026-09-28T14:00,14\r\n',
};
const NAME = 'Enregistrer en CSV : relevé horaire sur 72 heures';

function bytesOf(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

function button(build: (exportedAt: number) => TableFile = () => TABLE) {
  return (
    <TableExportButton
      label="Enregistrer en CSV"
      detail="relevé horaire sur 72 heures"
      title="Lyon"
      build={build}
      className="link"
    />
  );
}

const ENV = { download: vi.fn() };

beforeEach(() => {
  delivery.deliverFile.mockReset().mockResolvedValue('saved');
  delivery.browserDeliveryEnv.mockReset().mockReturnValue(ENV);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TableExportButton', () => {
  it('porte le texte que l’on voit, suivi de ce qu’il enregistre, et ne dit rien avant l’appui', () => {
    render(button());
    const target = screen.getByRole('button', { name: NAME });
    expect(target).toHaveTextContent('Enregistrer en CSV');
    expect(target).toHaveClass('link');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(delivery.deliverFile).not.toHaveBeenCalled();
  });

  it('fabrique le fichier à l’appui, avec l’instant de l’appui, et le remet nommé en CSV', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-09-28T12:40:00Z'));
    const build = vi.fn().mockReturnValue(TABLE);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(button(build));
    expect(build).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(build).toHaveBeenCalledWith(Date.UTC(2026, 8, 28, 12, 40));
    const [file, title, env] = delivery.deliverFile.mock.calls[0] as [File, string, unknown];
    expect(file.name).toBe(TABLE.name);
    // « text/csv » seul : l'application Android reconnait ce type exact.
    expect(file.type).toBe('text/csv');
    expect(title).toBe('Lyon');
    expect(env).toBe(ENV);
    // Le BOM et les accents partent en UTF-8 : EF BB BF, puis « # R » et « e » accentue sur deux octets.
    const bytes = await bytesOf(file);
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.length).toBe(new TextEncoder().encode(TABLE.content).length);
    expect(await screen.findByText('Tableau enregistré.')).toBeInTheDocument();
  });

  it('ne propose pas la feuille de partage du navigateur : application Android ou téléchargement', async () => {
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(delivery.browserDeliveryEnv).toHaveBeenCalledWith({ webShare: false });
  });

  it('dit « Tableau partagé. » quand le fichier a été partagé', async () => {
    delivery.deliverFile.mockResolvedValue('shared');
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(await screen.findByText('Tableau partagé.')).toBeInTheDocument();
  });

  it('ne dit rien quand l’utilisateur ferme le partage', async () => {
    delivery.deliverFile.mockResolvedValue('cancelled');
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(delivery.deliverFile).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('dit que la feuille de partage d’Android est ouverte, sans prétendre que le tableau est parti', async () => {
    delivery.deliverFile.mockResolvedValue('offered');
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(await screen.findByText('Choisissez où envoyer le tableau.')).toBeInTheDocument();
    expect(screen.queryByText('Tableau enregistré.')).not.toBeInTheDocument();
    expect(screen.queryByText('Tableau partagé.')).not.toBeInTheDocument();
  });

  it('dit que le tableau est impossible plutôt que de ne rien faire, quand la fabrication échoue', async () => {
    const user = userEvent.setup();
    render(
      button(() => {
        throw new Error('mémoire pleine');
      }),
    );
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(
      await screen.findByText('Impossible de créer le tableau sur cet appareil.'),
    ).toBeInTheDocument();
    expect(delivery.deliverFile).not.toHaveBeenCalled();
  });

  it('dit aussi l’échec quand la remise échoue', async () => {
    delivery.deliverFile.mockRejectedValue(new Error('disque plein'));
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(
      await screen.findByText('Impossible de créer le tableau sur cet appareil.'),
    ).toBeInTheDocument();
  });

  it('ne remet pas un second fichier pendant que le premier part', async () => {
    let finish: (value: string) => void = () => undefined;
    delivery.deliverFile.mockReturnValue(
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
    );
    const build = vi.fn().mockReturnValue(TABLE);
    const user = userEvent.setup();
    render(button(build));
    const target = screen.getByRole('button', { name: NAME });
    await user.click(target);
    await user.click(target);
    expect(build).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish('saved');
    });
    // Une fois parti, un nouvel appui refait un fichier.
    await user.click(target);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('efface sa confirmation après un court moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(button());
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(await screen.findByText('Tableau enregistré.')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
