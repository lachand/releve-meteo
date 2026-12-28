import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import L from 'leaflet';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as rainviewer from '../../data/clients/rainviewer';
import type { Place } from '../../domain/types';
import { RadarMap } from './RadarMap';

vi.mock('../../data/clients/rainviewer', async (importOriginal) => ({
  ...(await importOriginal<typeof rainviewer>()),
  fetchRadarFrames: vi.fn(),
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

afterEach(() => {
  vi.mocked(rainviewer.fetchRadarFrames).mockReset();
});

describe('RadarMap', () => {
  it('rend un conteneur de carte avec un libelle accessible', () => {
    vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({ ok: true, value: [] });
    render(<RadarMap place={place} />);
    expect(screen.getByLabelText(`Carte radar autour de ${place.name}`)).toBeInTheDocument();
  });

  it('demarre sur la derniere trame observee et distingue observe et prevu', async () => {
    vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({
      ok: true,
      value: [
        {
          time: 1700000000,
          tileUrlTemplate: 'https://example.test/a/{z}/{x}/{y}.png',
          provenance: 'observed',
        },
        {
          time: 1700000600,
          tileUrlTemplate: 'https://example.test/b/{z}/{x}/{y}.png',
          provenance: 'observed',
        },
        {
          time: 1700001200,
          tileUrlTemplate: 'https://example.test/c/{z}/{x}/{y}.png',
          provenance: 'forecast',
        },
      ],
    });
    const user = userEvent.setup();
    render(<RadarMap place={place} />);
    const slider = await screen.findByRole('slider', { name: 'Trame radar' });
    expect(slider).toHaveValue('1');
    expect(screen.getByText('observé')).toBeInTheDocument();

    // Pause puis derniere trame : le nowcast est une prevision et le dit.
    const toggle = screen.getByRole('button', { name: /Pause|Lecture/ });
    if (toggle.getAttribute('aria-pressed') === 'true') {
      await user.click(toggle);
    }
    fireEvent.change(slider, { target: { value: '2' } });
    expect(await screen.findByText('prévu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lecture' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('dit que la teinte neige du radar donne le type de precipitation, jamais une quantite', () => {
    vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({ ok: true, value: [] });
    render(<RadarMap place={place} />);
    expect(
      screen.getByText(/dit le type de précipitation, jamais une quantité de neige/),
    ).toBeInTheDocument();
    // Pour une quantite, la phrase renvoie a la couche Neige, qui est une prevision.
    expect(screen.getByText(/couche « Neige » de la carte de prévision/)).toBeInTheDocument();
  });

  it("affiche un message d'indisponibilite si RainViewer echoue", async () => {
    vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({
      ok: false,
      failure: { kind: 'network' },
    });
    render(<RadarMap place={place} />);
    expect(await screen.findByText('Radar indisponible pour l’instant.')).toBeInTheDocument();
  });

  // Regression : RainViewer ne sert plus ses tuiles gratuites au-dela du
  // zoom 7 (image « Zoom Level Not Supported ») ; la carte s'ouvre au zoom
  // 8. Les tuiles radar doivent etre demandees au zoom 7 au plus, agrandies.
  it('demande les tuiles radar au zoom 7 au plus, quel que soit le zoom de la carte', async () => {
    const spy = vi.spyOn(L, 'tileLayer');
    vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({
      ok: true,
      value: [
        {
          time: 1700000000,
          tileUrlTemplate: 'https://tilecache.rainviewer.com/a/{z}/{x}/{y}.png',
          provenance: 'observed',
        },
        {
          time: 1700000600,
          tileUrlTemplate: 'https://tilecache.rainviewer.com/b/{z}/{x}/{y}.png',
          provenance: 'observed',
        },
      ],
    });
    render(<RadarMap place={place} />);
    await screen.findByRole('slider', { name: 'Trame radar' });
    const radarLayers = spy.mock.results
      .map((result) => result.value as L.TileLayer)
      .filter((layer) => (layer as unknown as { _url: string })._url.includes('rainviewer'));
    expect(radarLayers).toHaveLength(2);
    for (const { options } of radarLayers) {
      // Zoom demande au serveur = min(zoom, maxNativeZoom) + zoomOffset.
      expect((options.maxNativeZoom ?? Infinity) + (options.zoomOffset ?? 0)).toBe(7);
      expect(options.tileSize).toBe(512);
    }
    spy.mockRestore();
  });

  describe('ouvrir un point de la carte (I8)', () => {
    it('sans fonction d’ouverture, ne propose ni bouton ni réticule', () => {
      vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({ ok: true, value: [] });
      const { container } = render(<RadarMap place={place} />);
      expect(screen.queryByRole('button', { name: /Ouvrir le point/ })).not.toBeInTheDocument();
      // Leaflet pose ses propres svg (le point du lieu) : on cherche le viseur, decoratif et sans focus.
      expect(container.querySelector('svg[aria-hidden="true"][focusable="false"]')).toBeNull();
    });

    it('ouvre le point au centre de la carte au bouton, sans altitude (la réponse du modèle la donne)', async () => {
      vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({ ok: true, value: [] });
      const onOpenPoint = vi.fn();
      const user = userEvent.setup();
      render(<RadarMap place={place} onOpenPoint={onOpenPoint} />);

      await user.click(
        screen.getByRole('button', { name: 'Ouvrir le point au centre de la carte radar' }),
      );
      expect(onOpenPoint).toHaveBeenCalledTimes(1);
      expect(onOpenPoint).toHaveBeenCalledWith(
        expect.objectContaining({
          id: '45.4900:5.4700',
          name: 'Point 45,49° N, 5,47° E',
          latitude: 45.49,
          longitude: 5.47,
          elevation: 0,
        }),
      );
    });

    it('ouvre le point d’un clic droit ou d’un appui long (contextmenu de Leaflet)', () => {
      vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({ ok: true, value: [] });
      const onOpenPoint = vi.fn();
      render(<RadarMap place={place} onOpenPoint={onOpenPoint} />);

      // jsdom n'a pas de taille : le coin de la carte est son centre.
      fireEvent.contextMenu(screen.getByLabelText(`Carte radar autour de ${place.name}`), {
        clientX: 0,
        clientY: 0,
      });
      expect(onOpenPoint).toHaveBeenCalledTimes(1);
      expect(onOpenPoint.mock.calls[0]?.[0]).toMatchObject({ id: '45.4900:5.4700' });
    });

    it('dit qu’un centre hors de la France métropolitaine n’a pas de prévision', async () => {
      vi.mocked(rainviewer.fetchRadarFrames).mockResolvedValue({ ok: true, value: [] });
      const onOpenPoint = vi.fn();
      const user = userEvent.setup();
      render(
        <RadarMap
          place={{ ...place, id: '51.5000:-0.1200', latitude: 51.5, longitude: -0.12 }}
          onOpenPoint={onOpenPoint}
        />,
      );
      await user.click(
        screen.getByRole('button', { name: 'Ouvrir le point au centre de la carte radar' }),
      );
      expect(onOpenPoint).not.toHaveBeenCalled();
      expect(screen.getByRole('status')).toHaveTextContent(/hors de la France métropolitaine/);
    });
  });
});
