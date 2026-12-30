import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MapFrame, MapPickerBar } from './MapPicker';

describe('MapPickerBar', () => {
  it('porte un bouton nomme par ce qu’il fait, et le dit en toutes lettres', async () => {
    const onOpenCenter = vi.fn();
    const user = userEvent.setup();
    render(
      <MapPickerBar
        label="Ouvrir le point au centre de la carte radar"
        onOpenCenter={onOpenCenter}
        message=""
      />,
    );
    await user.click(
      screen.getByRole('button', { name: 'Ouvrir le point au centre de la carte radar' }),
    );
    expect(onOpenCenter).toHaveBeenCalledTimes(1);
  });

  it('explique les trois gestes : appui long, clic droit, bouton au centre', () => {
    render(<MapPickerBar label="Ouvrir" onOpenCenter={() => undefined} message="" />);
    expect(screen.getByText(/appui long/i)).toBeInTheDocument();
    expect(screen.getByText(/clic droit/i)).toBeInTheDocument();
    expect(screen.getByText(/réticule/i)).toBeInTheDocument();
  });

  it('garde une zone de statut dans la page même vide, et y dit le refus', () => {
    const { rerender } = render(
      <MapPickerBar label="Ouvrir" onOpenCenter={() => undefined} message="" />,
    );
    // Une region vivante qui n'existe pas encore n'annonce rien : elle est la, vide.
    expect(screen.getByRole('status')).toHaveTextContent('');

    rerender(
      <MapPickerBar
        label="Ouvrir"
        onOpenCenter={() => undefined}
        message="Ce point est hors de la France métropolitaine."
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Ce point est hors de la France métropolitaine.',
    );
  });
});

describe('MapFrame', () => {
  it('pose un réticule décoratif au centre quand le choix de point est actif', () => {
    const { container } = render(
      <MapFrame reticle>
        <div data-testid="carte" />
      </MapFrame>,
    );
    expect(screen.getByTestId('carte')).toBeInTheDocument();
    const reticle = container.querySelector('svg');
    expect(reticle).not.toBeNull();
    // Decoratif : ni lu, ni atteignable.
    expect(reticle).toHaveAttribute('aria-hidden', 'true');
    expect(reticle).toHaveAttribute('focusable', 'false');
  });

  it('ne dessine rien sans choix de point : la carte reste une carte', () => {
    const { container } = render(
      <MapFrame reticle={false}>
        <div data-testid="carte" />
      </MapFrame>,
    );
    expect(screen.getByTestId('carte')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });
});
