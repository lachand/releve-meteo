import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as bilanImage from '../bilanImage';
import type * as fileDelivery from '../fileDelivery';
import type { BilanContent } from '../bilanLayout';
import { BilanImageButton } from './BilanImageButton';

const rendering = vi.hoisted(() => ({
  renderBilanImage: vi.fn(),
  deliverFile: vi.fn(),
}));

vi.mock('../bilanImage', async (importOriginal) => ({
  ...(await importOriginal<typeof bilanImage>()),
  renderBilanImage: rendering.renderBilanImage,
}));

vi.mock('../fileDelivery', async (importOriginal) => ({
  ...(await importOriginal<typeof fileDelivery>()),
  deliverFile: rendering.deliverFile,
}));

const CONTENT: BilanContent = {
  brand: 'Relevé',
  heading: 'Fiabilité à Lyon',
  dateLabel: 'lundi 28 septembre 2026',
  items: [{ label: 'Dernier relevé', text: 'Mesuré à Bron à 12h : 26 °C.' }],
  caption: 'Chaque ligne met face à face ce que les modèles avaient prévu.',
  url: 'https://releve.example/?lat=45.7',
};
const FILE_NAME = 'releve-fiabilite-lyon-2026-09-28.png';

function button() {
  return <BilanImageButton content={CONTENT} title="Lyon" fileName={FILE_NAME} className="share" />;
}

beforeEach(() => {
  rendering.renderBilanImage
    .mockReset()
    .mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  rendering.deliverFile.mockReset().mockResolvedValue('saved');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('BilanImageButton', () => {
  it('porte un nom que l’on voit, et ne dit rien avant qu’on le presse', () => {
    render(button());
    expect(screen.getByRole('button', { name: 'Enregistrer l’image' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('dessine le bilan, en fait un fichier PNG nommé, le remet et le dit', async () => {
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(rendering.renderBilanImage).toHaveBeenCalledWith(CONTENT);
    const [file, title] = rendering.deliverFile.mock.calls[0] as [File, string];
    expect(file.name).toBe(FILE_NAME);
    expect(file.type).toBe('image/png');
    expect(title).toBe('Lyon');
    expect(await screen.findByText('Image enregistrée.')).toBeInTheDocument();
  });

  it('dit « Image partagée. » quand le fichier a été partagé', async () => {
    rendering.deliverFile.mockResolvedValue('shared');
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(await screen.findByText('Image partagée.')).toBeInTheDocument();
  });

  it('ne dit rien quand l’utilisateur ferme le partage', async () => {
    rendering.deliverFile.mockResolvedValue('cancelled');
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(rendering.deliverFile).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('dit que la feuille de partage d’Android est ouverte, sans prétendre que l’image est partie', async () => {
    rendering.deliverFile.mockResolvedValue('offered');
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(await screen.findByText('Choisissez où envoyer l’image.')).toBeInTheDocument();
    // L'application ne sait pas ce que l'utilisateur choisira : jamais « enregistrée » ni « partagée ».
    expect(screen.queryByText('Image enregistrée.')).not.toBeInTheDocument();
    expect(screen.queryByText('Image partagée.')).not.toBeInTheDocument();
  });

  it('dit que l’image est impossible plutôt que de ne rien faire', async () => {
    rendering.renderBilanImage.mockRejectedValue(new Error('Canevas indisponible'));
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(
      await screen.findByText('Impossible de créer l’image sur cet appareil.'),
    ).toBeInTheDocument();
    expect(rendering.deliverFile).not.toHaveBeenCalled();
  });

  it('dit aussi l’échec quand la remise échoue', async () => {
    rendering.deliverFile.mockRejectedValue(new Error('disque plein'));
    const user = userEvent.setup();
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(
      await screen.findByText('Impossible de créer l’image sur cet appareil.'),
    ).toBeInTheDocument();
  });

  it('ne lance pas une seconde image pendant que la première se fabrique', async () => {
    let finish: (blob: Blob) => void = () => undefined;
    rendering.renderBilanImage.mockReturnValue(
      new Promise<Blob>((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    render(button());
    const target = screen.getByRole('button', { name: 'Enregistrer l’image' });
    await user.click(target);
    await user.click(target);
    expect(rendering.renderBilanImage).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish(new Blob(['png'], { type: 'image/png' }));
    });
    expect(rendering.deliverFile).toHaveBeenCalledTimes(1);
    // Une fois finie, une nouvelle image peut etre demandee.
    await user.click(target);
    expect(rendering.renderBilanImage).toHaveBeenCalledTimes(2);
  });

  it('efface sa confirmation après un court moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(button());
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’image' }));
    expect(await screen.findByText('Image enregistrée.')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
