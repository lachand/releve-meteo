import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import L from 'leaflet';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SatelliteFrames } from '../../data/clients/satellite';
import * as repository from '../../data/repository';
import { satelliteArea } from '../../domain/satellite';
import type { Place } from '../../domain/types';
import { SatelliteMap } from './SatelliteMap';

vi.mock('../../data/repository', async (importOriginal) => ({
  ...(await importOriginal<typeof repository>()),
  getSatellite: vi.fn(),
}));

const place: Place = {
  id: '45.4900:5.4700',
  name: 'Val de Virieu',
  latitude: 45.49,
  longitude: 5.47,
  elevation: 468,
  admin: 'Isère',
  alias: null,
};

// 13 h 42 UTC, 15 h 42 a Paris.
const NOW = new Date('2026-09-28T13:42:00Z');
const LATEST = Date.UTC(2026, 8, 28, 13, 30);

function loaded(count: number, overrides: Partial<SatelliteFrames> = {}): SatelliteFrames {
  return {
    product: 'infrared',
    area: satelliteArea(place),
    latest: LATEST,
    frames: Array.from({ length: count }, (_, i) => ({
      time: LATEST - (count - 1 - i) * 600_000,
      imageUrl: `https://view.eumetsat.test/frame-${i}.jpg`,
    })),
    withheld: 0,
    sunElevation: null,
    ...overrides,
  };
}

/** Les couches posees sur la carte jusqu'ici, dans l'ordre des images. */
function watchOverlays(): () => L.ImageOverlay[] {
  const spy = vi.spyOn(L, 'imageOverlay');
  return () => spy.mock.results.map((result) => result.value as L.ImageOverlay);
}

afterEach(() => {
  vi.mocked(repository.getSatellite).mockReset();
  vi.restoreAllMocks();
});

describe('SatelliteMap', () => {
  it('rend une carte nommée, annonce le chargement et propose les deux produits', () => {
    vi.mocked(repository.getSatellite).mockReturnValue(new Promise(() => undefined));
    render(<SatelliteMap place={place} now={NOW} />);
    expect(
      screen.getByLabelText('Carte du satellite, infrarouge, autour de Val de Virieu'),
    ).toBeInTheDocument();
    expect(screen.getByText('Chargement des images du satellite…')).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Produit satellite' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Infrarouge' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Type de nuage' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('lit l’infrarouge autour du lieu, sans clé ni autre produit', () => {
    vi.mocked(repository.getSatellite).mockReturnValue(new Promise(() => undefined));
    render(<SatelliteMap place={place} now={NOW} />);
    expect(repository.getSatellite).toHaveBeenCalledWith(
      'infrared',
      { latitude: 45.49, longitude: 5.47 },
      expect.any(AbortSignal),
    );
  });

  it('n’annonce ni commande ni âge tant que toutes les images ne sont pas arrivées', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(4) });
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(4));
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getByText('Chargement des images du satellite…')).toBeInTheDocument();
    act(() => {
      overlays()
        .slice(0, 3)
        .forEach((overlay) => overlay.fire('load'));
    });
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    act(() => {
      overlays()[3]?.fire('load');
    });
    expect(await screen.findByRole('slider', { name: 'Image du satellite' })).toBeInTheDocument();
  });

  it('démarre sur la dernière image, dit son âge, sa provenance et ses limites', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(4) });
    const user = userEvent.setup();
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(4));
    act(() => overlays().forEach((overlay) => overlay.fire('load')));

    const slider = await screen.findByRole('slider', { name: 'Image du satellite' });
    expect(slider).toHaveValue('3');
    expect(slider).toHaveAttribute('aria-valuetext', '15:30, observé');
    expect(document.querySelector('[data-provenance="observed"]')).toHaveTextContent(
      '15:30 observé',
    );
    expect(screen.getByText(/dernière image de 15:30, il y a 12 min/)).toBeInTheDocument();
    expect(screen.getByText(/sur 800 km de côté/)).toBeInTheDocument();
    expect(screen.getByText(/pas ce qu’il y a dessous/)).toBeInTheDocument();
    expect(
      screen.getByText(/Image du satellite Meteosat \(MTG, imageur FCI\), EUMETSAT/),
    ).toBeInTheDocument();

    // Pause puis image plus ancienne : l'heure suit le curseur.
    const toggle = screen.getByRole('button', { name: /Pause|Lecture/ });
    if (toggle.getAttribute('aria-pressed') === 'true') {
      await user.click(toggle);
    }
    fireEvent.change(slider, { target: { value: '0' } });
    expect(slider).toHaveAttribute('aria-valuetext', '15:00, observé');
    expect(screen.getByRole('button', { name: 'Lecture' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('donne l’échelle de l’infrarouge, du blanc froid au noir chaud', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(2) });
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(2));
    const coldest = await screen.findByText(/blanc, très froid/);
    // Le signe moins est typographique et l'unité ne se sépare pas de sa valeur.
    expect(coldest.textContent).toBe(
      `${String.fromCharCode(0x2212)}80${String.fromCharCode(0xa0)}°C, blanc, très froid`,
    );
    expect(screen.getByText(/noir, chaud/)).toHaveTextContent('+30');
    expect(screen.getByText(/Plus c’est blanc, plus le sommet est froid/)).toBeInTheDocument();
  });

  it('pose une image par instant sur la zone couverte, avec une opacité partielle seulement sur la courante', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(3) });
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(3));
    act(() => overlays().forEach((overlay) => overlay.fire('load')));
    await screen.findByRole('slider', { name: 'Image du satellite' });
    expect(overlays().map((overlay) => overlay.options.opacity)).toEqual([0, 0, 0.8]);
    const bounds = overlays()[0]?.getBounds();
    // Le lieu est dans la zone, qui est centrée sur le demi-degré de grille le plus proche.
    expect(bounds?.contains([place.latitude, place.longitude])).toBe(true);
    expect(bounds?.getCenter().lat).toBeCloseTo(45.5, 4);
    expect(bounds?.getCenter().lng).toBeCloseTo(5.5, 4);
  });

  it('écarte une image qui n’arrive pas : plus de curseur sur elle, et l’âge suit la dernière montrée', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(4) });
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(4));
    act(() => {
      overlays()
        .slice(0, 3)
        .forEach((overlay) => overlay.fire('load'));
      overlays()[3]?.fire('error');
    });
    const slider = await screen.findByRole('slider', { name: 'Image du satellite' });
    expect(slider).toHaveAttribute('max', '2');
    expect(screen.getByText(/dernière image de 15:20, il y a 22 min/)).toBeInTheDocument();
  });

  it('dit l’indisponibilité quand toutes les images échouent', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(2) });
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(2));
    act(() => overlays().forEach((overlay) => overlay.fire('error')));
    expect(
      await screen.findByText('Satellite observé indisponible pour l’instant.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('n’affiche pas de commande pour une seule image', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({ ok: true, value: loaded(1) });
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(1));
    act(() => overlays()[0]?.fire('load'));
    expect(await screen.findByText(/dernière image de 15:30/)).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('dit l’indisponibilité quand le service ne répond pas', async () => {
    vi.mocked(repository.getSatellite).mockResolvedValue({
      ok: false,
      failure: { kind: 'network' },
    });
    render(<SatelliteMap place={place} now={NOW} />);
    expect(
      await screen.findByText('Satellite observé indisponible pour l’instant.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Chargement des images du satellite…')).not.toBeInTheDocument();
  });

  it('passe au type de nuage à la demande, lit ce produit et montre la légende des couleurs', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockImplementation((product) =>
      Promise.resolve({
        ok: true,
        value: loaded(3, {
          product,
          sunElevation: product === 'cloudType' ? 35 : null,
        }),
      }),
    );
    const user = userEvent.setup();
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(3));
    act(() => overlays().forEach((overlay) => overlay.fire('load')));
    await screen.findByRole('slider', { name: 'Image du satellite' });

    await user.click(screen.getByRole('button', { name: 'Type de nuage' }));
    expect(repository.getSatellite).toHaveBeenLastCalledWith(
      'cloudType',
      { latitude: 45.49, longitude: 5.47 },
      expect.any(AbortSignal),
    );
    expect(screen.getByRole('button', { name: 'Type de nuage' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await vi.waitFor(() => expect(overlays()).toHaveLength(6));
    act(() =>
      overlays()
        .slice(3)
        .forEach((overlay) => overlay.fire('load')),
    );
    const legend = await screen.findByRole('list', {
      name: 'Légende des couleurs du type de nuage',
    });
    expect(legend.querySelectorAll('li')).toHaveLength(8);
    expect(legend).toHaveTextContent('Cirrus fins');
    expect(legend).toHaveTextContent('Neige et glace au sol');
    expect(screen.queryByText(/blanc, très froid/)).not.toBeInTheDocument();
    expect(screen.getByText(/guide EUMETRAIN d’EUMETSAT/)).toBeInTheDocument();
    expect(
      screen.getByLabelText('Carte du satellite, type de nuage, autour de Val de Virieu'),
    ).toBeInTheDocument();
  });

  it('retire les images de l’ancien produit de la carte quand on en change', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockImplementation((product) =>
      Promise.resolve({ ok: true, value: loaded(2, { product }) }),
    );
    const user = userEvent.setup();
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(2));
    const removed = vi.spyOn(overlays()[0] as L.ImageOverlay, 'remove');
    await user.click(screen.getByRole('button', { name: 'Type de nuage' }));
    expect(removed).toHaveBeenCalled();
  });

  it('dit pourquoi aucune image du type de nuage n’est montrée la nuit, sans carte noire ni échec', async () => {
    vi.mocked(repository.getSatellite).mockImplementation((product) =>
      Promise.resolve({
        ok: true,
        value:
          product === 'cloudType'
            ? loaded(0, { product, withheld: 13, sunElevation: -43.02 })
            : loaded(2),
      }),
    );
    const overlays = watchOverlays();
    const user = userEvent.setup();
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Type de nuage' }));
    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('À Val de Virieu, le soleil est sous l’horizon');
    expect(notice).toHaveTextContent('15:30, dernière image publiée');
    expect(notice).toHaveTextContent('Choisissez « Infrarouge »');
    expect(screen.queryByText('Satellite observé indisponible pour l’instant.')).toBeNull();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    // Le produit de nuit reste à un clic.
    expect(screen.getByRole('button', { name: 'Infrarouge' })).toBeEnabled();
  });

  it('dit combien d’images du début ou de la fin de la boucle sont écartées faute de soleil', async () => {
    const overlays = watchOverlays();
    vi.mocked(repository.getSatellite).mockResolvedValue({
      ok: true,
      value: loaded(10, { product: 'cloudType', withheld: 3, sunElevation: 6.8 }),
    });
    const user = userEvent.setup();
    render(<SatelliteMap place={place} now={NOW} />);
    await vi.waitFor(() => expect(overlays()).toHaveLength(10));
    await user.click(screen.getByRole('button', { name: 'Type de nuage' }));
    await vi.waitFor(() => expect(overlays().length).toBeGreaterThanOrEqual(10));
    act(() => overlays().forEach((overlay) => overlay.fire('load')));
    expect(
      await screen.findByText(
        /3 images de la boucle ne sont pas montrées : le soleil y était sous 10° à Val de Virieu/,
      ),
    ).toBeInTheDocument();
  });

  it('ne réclame pas de lecture au service quand l’écran est quitté avant la réponse', async () => {
    let resolve: (value: Awaited<ReturnType<typeof repository.getSatellite>>) => void = () => {};
    vi.mocked(repository.getSatellite).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { unmount } = render(<SatelliteMap place={place} now={NOW} />);
    unmount();
    resolve({ ok: true, value: loaded(2) });
    // Rien à afficher ni à nettoyer : la réponse tardive est ignorée sans erreur.
    await Promise.resolve();
    expect(vi.mocked(repository.getSatellite)).toHaveBeenCalledTimes(1);
  });
});
