import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { gridPoints } from '../../domain/grid';
import type { ForecastGrid, GridSeries } from '../../domain/grid';
import type { Place } from '../../domain/types';
import type { DatasetState } from '../hooks/useDataset';
import { ForecastMap } from './ForecastMap';

const place: Place = {
  id: '45.7485:4.8467',
  name: 'Lyon',
  latitude: 45.7485,
  longitude: 4.8467,
  elevation: 170,
  admin: 'Rhône',
  alias: null,
};

// 15 h 27 locale.
const NOW = new Date('2026-09-28T13:27:00Z');
const POINTS = gridPoints(place, 3, 12.5);
const TIMES = ['2026-09-28T14:00', '2026-09-28T15:00', '2026-09-28T16:00', '2026-09-28T17:00'];

function series(fn: (time: number, point: number) => number | null): GridSeries {
  return TIMES.map((_, t) => POINTS.map((__, p) => fn(t, p)));
}

function ready(grid: Partial<ForecastGrid> = {}): DatasetState<ForecastGrid> {
  return {
    status: 'ready',
    fetchedAt: 0,
    stale: false,
    value: {
      model: 'arome',
      provenance: 'forecast',
      points: POINTS,
      stepKm: 12.5,
      times: TIMES,
      // Derniere heure hors portee du modele.
      temperature: series((t, p) => (t === 3 ? null : 18 + t + p / 2)),
      precipitation: series((t, p) => (t === 3 ? null : t === 2 && p < 3 ? 1.5 + p : 0)),
      windSpeed: series(() => 10),
      windDirection: series(() => 200),
      cape: series((t, p) => (t === 3 ? null : t === 2 && p < 3 ? 600 + p * 800 : 100)),
      weatherCode: series((t, p) => (t === 3 ? null : t === 2 && p === 2 ? 95 : 3)),
      ...grid,
    },
  };
}

describe('ForecastMap', () => {
  it('rend une carte nommee et annonce le chargement', () => {
    render(<ForecastMap place={place} model="arome" state={{ status: 'loading' }} now={NOW} />);
    expect(screen.getByLabelText('Carte de prévision AROME autour de Lyon')).toBeInTheDocument();
    expect(screen.getByText('Chargement de la carte de prévision…')).toBeInTheDocument();
  });

  it("dit que la carte est indisponible en cas d'echec", () => {
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={{ status: 'error', failure: { kind: 'network' } }}
        now={NOW}
      />,
    );
    expect(screen.getByText('Carte de prévision indisponible pour l’instant.')).toBeInTheDocument();
  });

  it('dit quand le modele ne couvre pas la zone', () => {
    render(
      <ForecastMap
        place={place}
        model="icon_d2"
        state={ready({ temperature: series(() => null) })}
        now={NOW}
      />,
    );
    expect(
      screen.getByText('ICON-D2 ne fournit aucune valeur pour cette zone en ce moment.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it("part de l'heure en cours, montre la pluie s'il en tombe, et borne le curseur a la portee", () => {
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    const slider = screen.getByRole('slider', { name: 'Échéance de la carte' });
    // 14 h est passee : la carte commence a 15 h ; 17 h est hors portee.
    expect(slider).toHaveAttribute('min', '1');
    expect(slider).toHaveAttribute('max', '2');
    expect(slider).toHaveValue('1');
    expect(slider).toHaveAttribute('aria-valuetext', 'lundi 15h, heure en cours');
    expect(screen.getByRole('button', { name: 'Pluie' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Aucune pluie prévue sur les 9 cases.')).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: '2' } });
    expect(
      screen.getByText('Pluie prévue sur 3 cases sur 9, jusqu’à 3,5 mm en une heure.'),
    ).toBeInTheDocument();
    expect(slider).toHaveAttribute('aria-valuetext', 'lundi 16h, dans 1 h');
    expect(
      screen.getByText(/Au-delà de lundi 16h, AROME ne couvre plus cette zone/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Légende de la pluie, mm en une heure' }),
    ).toHaveTextContent('dès 0,1');
  });

  it('liste, sous la carte, les cases les plus arrosées avec leur place, et suit l’échéance', () => {
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    // 15 h : aucune pluie, donc aucune liste (le résumé le dit déjà).
    expect(
      screen.queryByRole('region', { name: 'Cases les plus marquées de la carte' }),
    ).toBeNull();

    fireEvent.change(screen.getByRole('slider', { name: 'Échéance de la carte' }), {
      target: { value: '2' },
    });
    const region = screen.getByRole('region', { name: 'Cases les plus marquées de la carte' });
    expect(
      within(region).getByRole('heading', { name: 'Cases les plus arrosées (prévu)' }),
    ).toBeInTheDocument();
    const items = within(region)
      .getAllByRole('listitem')
      .map((item) => item.textContent?.replace(/\u00a0/g, ' '));
    expect(items).toEqual([
      'À 18 km au nord-est : 3,5 mm en une heure',
      'À 13 km au nord : 2,5 mm en une heure',
      'À 18 km au nord-ouest : 1,5 mm en une heure',
    ]);
  });

  it('liste les cases les plus chaudes et les plus fraîches de la température', async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Température' }));
    const region = screen.getByRole('region', { name: 'Cases les plus marquées de la carte' });
    expect(
      within(region).getByRole('heading', { name: 'Cases les plus chaudes (prévu)' }),
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('heading', { name: 'Cases les plus fraîches (prévu)' }),
    ).toBeInTheDocument();
    // 15 h : 19 + p/2 ; la plus chaude est le sud-est (p = 8, 23 °C), la plus fraîche le nord-ouest (19 °C).
    const items = within(region)
      .getAllByRole('listitem')
      .map((item) => item.textContent?.replace(/\u00a0/g, ' '));
    expect(items[0]).toBe('À 18 km au sud-est : 23 °C');
    expect(items[3]).toBe('À 18 km au nord-ouest : 19 °C');
  });

  it('bascule sur la temperature et affiche les bornes de son echelle', async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(screen.getByRole('button', { name: 'Température' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // 15 h : 19 + p/2 pour p de 0 a 8.
    expect(screen.getByText('De 19 à 23 °C sur la zone.')).toBeInTheDocument();
    // Echelle sur toute la periode couverte (15 h et 16 h).
    expect(screen.getByText('19 °C')).toBeInTheDocument();
    expect(screen.getByText('24 °C')).toBeInTheDocument();
  });

  it('commence sur la temperature quand aucune pluie n est prevue', () => {
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({ precipitation: series(() => 0) })}
        now={NOW}
      />,
    );
    expect(screen.getByRole('button', { name: 'Température' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('avance d une heure en lecture', async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Lecture' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'true');
    expect(
      await screen.findByText(/Pluie prévue sur 3 cases/, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });
  it("montre le potentiel d'orage prevu, avec la CAPE qui le justifie et ses limites", async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Orage' }));
    expect(screen.getByRole('button', { name: 'Orage' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Aucun orage prévu sur les 9 cases.')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('slider', { name: 'Échéance de la carte' }), {
      target: { value: '2' },
    });
    expect(
      screen.getByText(/Orage prévu sur 3 cases sur 9, niveau le plus élevé : orage fort, CAPE/),
    ).toHaveTextContent(/2\s?200 J\/kg/);
    expect(screen.getByRole('list', { name: 'Légende du potentiel d’orage' })).toHaveTextContent(
      'Orage possibleOrage probableOrage fort',
    );
    expect(screen.getByText(/C’est une prévision, pas une mesure/)).toBeInTheDocument();
    expect(screen.getByText('prévu')).toBeInTheDocument();
  });

  it("dit quand le modele ne fournit ni CAPE ni code meteo, sans en faire une absence d'orage", async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({ cape: series(() => null), weatherCode: series(() => null) })}
        now={NOW}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Orage' }));
    expect(
      screen.getByText('Orage non fourni par le modèle à cette heure (ni CAPE ni code météo).'),
    ).toBeInTheDocument();
  });

  it("dit l'orage sans CAPE quand le modele le code lui-meme", async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({
          cape: series(() => null),
          weatherCode: series((t, p) => (t === 1 && p === 4 ? 96 : 3)),
        })}
        now={NOW}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Orage' }));
    expect(
      screen.getByText('Orage prévu sur 1 case sur 9, niveau le plus élevé : orage fort.'),
    ).toBeInTheDocument();
  });

  describe('ouvrir un point de la carte (I8)', () => {
    it('sans fonction d’ouverture (la carte du désaccord), ne propose ni bouton ni réticule', () => {
      const { container } = render(
        <ForecastMap place={place} model="arome" state={ready()} now={NOW} />,
      );
      expect(screen.queryByRole('button', { name: /Ouvrir le point/ })).not.toBeInTheDocument();
      expect(container.querySelector('svg[aria-hidden="true"][focusable="false"]')).toBeNull();
    });

    it('ouvre le point au centre de la carte au bouton, sans altitude', async () => {
      const onOpenPoint = vi.fn();
      const user = userEvent.setup();
      render(
        <ForecastMap
          place={place}
          model="arome"
          state={ready()}
          now={NOW}
          onOpenPoint={onOpenPoint}
        />,
      );
      await user.click(
        screen.getByRole('button', {
          name: 'Ouvrir le point au centre de la carte de prévision',
        }),
      );
      expect(onOpenPoint).toHaveBeenCalledTimes(1);
      expect(onOpenPoint).toHaveBeenCalledWith(
        expect.objectContaining({
          id: '45.7500:4.8500',
          name: 'Point 45,75° N, 4,85° E',
          elevation: 0,
        }),
      );
    });

    it('ouvre le point d’un clic droit ou d’un appui long', () => {
      const onOpenPoint = vi.fn();
      render(
        <ForecastMap
          place={place}
          model="arome"
          state={{ status: 'loading' }}
          now={NOW}
          onOpenPoint={onOpenPoint}
        />,
      );
      fireEvent.contextMenu(screen.getByLabelText('Carte de prévision AROME autour de Lyon'), {
        clientX: 0,
        clientY: 0,
      });
      expect(onOpenPoint).toHaveBeenCalledTimes(1);
      expect(onOpenPoint.mock.calls[0]?.[0]).toMatchObject({ id: '45.7500:4.8500' });
    });
  });
});
