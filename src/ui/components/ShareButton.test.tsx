import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareButton } from './ShareButton';

const URL = 'https://releve.example/?lat=45.7578&lon=4.832&modele=arpege';

function stubNavigator(overrides: { share?: unknown; writeText?: unknown }) {
  Object.defineProperty(navigator, 'share', { configurable: true, value: overrides.share });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: overrides.writeText },
  });
}

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
});

describe('ShareButton', () => {
  it('copie le lien dans le presse-papiers quand le partage natif manque, et le dit', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    stubNavigator({ writeText });
    render(<ShareButton url={URL} title="Lyon" />);
    await user.click(screen.getByRole('button', { name: 'Copier le lien de ce relevé' }));
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(await screen.findByRole('status')).toHaveTextContent('Lien copié.');
  });

  it('passe par le partage natif quand il existe', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    const user = userEvent.setup();
    stubNavigator({ share, writeText });
    render(<ShareButton url={URL} title="Lyon" />);
    await user.click(screen.getByRole('button'));
    expect(share).toHaveBeenCalledWith({ title: 'Lyon', url: URL });
    expect(writeText).not.toHaveBeenCalled();
    expect(await screen.findByText('Lien partagé.')).toBeInTheDocument();
  });

  it('ne copie rien quand l utilisateur ferme le partage natif', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('annule', 'AbortError'));
    const writeText = vi.fn();
    const user = userEvent.setup();
    stubNavigator({ share, writeText });
    render(<ShareButton url={URL} title="Lyon" />);
    await user.click(screen.getByRole('button'));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('se rabat sur le presse-papiers quand le partage natif echoue', async () => {
    const share = vi.fn().mockRejectedValue(new Error('indisponible'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    stubNavigator({ share, writeText });
    render(<ShareButton url={URL} title="Lyon" />);
    await user.click(screen.getByRole('button'));
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(await screen.findByText('Lien copié.')).toBeInTheDocument();
  });

  describe('bilan en texte', () => {
    const TEXT =
      'Fiabilité à Lyon, dimanche 27 septembre 2026 (Relevé)\n\nHier : prévu 14 °C.\n\nhttps://releve.example/?lat=45.7578';

    it('partage le texte entier au partage natif, sans répéter l’adresse déjà dans le texte', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      const writeText = vi.fn();
      const user = userEvent.setup();
      stubNavigator({ share, writeText });
      render(
        <ShareButton
          url={URL}
          title="Lyon"
          text={TEXT}
          noun="Bilan"
          visibleLabel="Partager ce bilan"
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Partager ce bilan' }));
      expect(share).toHaveBeenCalledWith({ title: 'Lyon', text: TEXT });
      expect(writeText).not.toHaveBeenCalled();
      expect(await screen.findByText('Bilan partagé.')).toBeInTheDocument();
    });

    it('copie le texte entier, pas le seul lien, quand le partage natif manque', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      stubNavigator({ writeText });
      render(
        <ShareButton
          url={URL}
          title="Lyon"
          text={TEXT}
          noun="Bilan"
          visibleLabel="Partager ce bilan"
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Partager ce bilan' }));
      expect(writeText).toHaveBeenCalledWith(TEXT);
      expect(await screen.findByText('Bilan copié.')).toBeInTheDocument();
    });

    it('se rabat sur le texte copié quand le partage natif échoue', async () => {
      const share = vi.fn().mockRejectedValue(new Error('indisponible'));
      const writeText = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      stubNavigator({ share, writeText });
      render(
        <ShareButton url={URL} title="Lyon" text={TEXT} noun="Bilan" visibleLabel="Partager" />,
      );
      await user.click(screen.getByRole('button'));
      expect(writeText).toHaveBeenCalledWith(TEXT);
    });

    it('prend pour nom son intitulé visible, sans infobulle qui en dirait un autre', () => {
      stubNavigator({ writeText: vi.fn() });
      render(
        <ShareButton
          url={URL}
          title="Lyon"
          text={TEXT}
          noun="Bilan"
          visibleLabel="Partager ce bilan"
        />,
      );
      const button = screen.getByRole('button', { name: 'Partager ce bilan' });
      expect(button).not.toHaveAttribute('aria-label');
      expect(button).not.toHaveAttribute('title');
    });

    it('reste une icône nommée quand aucun intitulé visible n’est donné', () => {
      stubNavigator({ writeText: vi.fn() });
      render(<ShareButton url={URL} title="Lyon" label="Copier le bilan" />);
      const button = screen.getByRole('button', { name: 'Copier le bilan' });
      expect(button).toHaveAttribute('title', 'Copier le bilan');
    });
  });

  it('dit quand rien ne marche, puis efface le message', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubNavigator({ writeText: vi.fn().mockRejectedValue(new Error('refuse')) });
    render(<ShareButton url={URL} title="Lyon" />);
    await user.click(screen.getByRole('button'));
    expect(await screen.findByText(/Copie impossible/)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
