import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import L from 'leaflet';
import { describe, expect, it, vi } from 'vitest';
import type { AerodromeReport } from '../../domain/aerodromes';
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
      windGusts: series(() => 28),
      snowfall: series(() => 0),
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

/** Les espaces insecables (avant une unite) ne comptent pas pour la lecture du test. */
const plain = (text: string | null | undefined): string =>
  (text ?? '').replace(/[\u00a0\u202f]/g, ' ');

// Trente heures de grille a partir de 14 h : de quoi cumuler la neige sur 24 heures.
const LONG_TIMES = Array.from({ length: 30 }, (_, hour) => {
  const day = hour + 14 >= 24 ? '29' : '28';
  return `2026-09-${day}T${String((hour + 14) % 24).padStart(2, '0')}:00`;
});

function longSeries(fn: (time: number, point: number) => number | null): GridSeries {
  return LONG_TIMES.map((_, t) => POINTS.map((__, p) => fn(t, p)));
}

function readyLong(grid: Partial<ForecastGrid> = {}): DatasetState<ForecastGrid> {
  return {
    status: 'ready',
    fetchedAt: 0,
    stale: false,
    value: {
      model: 'arome',
      provenance: 'forecast',
      points: POINTS,
      stepKm: 12.5,
      times: LONG_TIMES,
      temperature: longSeries(() => 15),
      precipitation: longSeries(() => 0),
      windSpeed: longSeries(() => 10),
      windDirection: longSeries(() => 200),
      windGusts: longSeries(() => 20),
      snowfall: longSeries(() => 0),
      cape: longSeries(() => null),
      weatherCode: longSeries(() => null),
      ...grid,
    },
  };
}

describe('ForecastMap, couches du vent, des rafales et de la neige (K5)', () => {
  it('propose six couches, la neige juste après la pluie', () => {
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    const group = screen.getByRole('group', { name: 'Grandeur affichée' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Pluie', 'Neige', 'Température', 'Vent', 'Rafales', 'Orage']);
  });

  it('ne propose à la carte du désaccord que les deux écarts, sans vent, rafales ni neige', () => {
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        spread={{ models: ['arome_france', 'arpege', 'gfs'] }}
      />,
    );
    const group = screen.getByRole('group', { name: 'Grandeur affichée' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Écart de pluie', 'Écart de température']);
  });

  it('montre le vent : résumé, légende, flèches dans les cases et liste avec la direction', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({
          windSpeed: series((_, p) => (p === 2 ? 45 : p === 6 ? 25 : 10)),
          windDirection: series(() => 270),
        })}
        now={NOW}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Vent' }));
    expect(screen.getByRole('button', { name: 'Vent' })).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByText('Vent de 20 km/h ou plus sur 2 cases sur 9, jusqu’à 45 km/h.'),
    ).toBeInTheDocument();
    expect(
      plain(screen.getByRole('list', { name: 'Légende du vent moyen, km/h' }).textContent),
    ).toBe('dès 20406080 km/h et plus');
    const region = screen.getByRole('region', { name: 'Cases les plus marquées de la carte' });
    expect(
      within(region).getByRole('heading', { name: 'Cases les plus ventées (prévu)' }),
    ).toBeInTheDocument();
    expect(
      within(region)
        .getAllByRole('listitem')
        .map((item) => plain(item.textContent)),
    ).toEqual(['À 18 km au nord-est : 45 km/h du O', 'À 18 km au sud-ouest : 25 km/h du O']);
    // Huit cases ecrivent leur vitesse avec une fleche ; la neuvieme, au centre, est sous le marqueur du lieu.
    expect(container.querySelectorAll('.leaflet-marker-icon svg')).toHaveLength(8);
    expect(screen.getByText(/La flèche pointe là où va le vent/)).toBeInTheDocument();
  });

  it('parle en nœuds quand les réglages les demandent', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({ windSpeed: series((_, p) => (p === 2 ? 45 : 10)) })}
        now={NOW}
        windUnit="kt"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Vent' }));
    expect(
      screen.getByText('Vent de 11 kt ou plus sur 1 case sur 9, jusqu’à 24 kt.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Légende du vent moyen, kt' })).toBeInTheDocument();
    expect(screen.getByText(/seuils de couleur définis en km\/h/)).toBeInTheDocument();
  });

  it('dit le vent faible partout, et un vent que le modèle ne fournit pas', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ForecastMap place={place} model="arome" state={ready()} now={NOW} />,
    );
    await user.click(screen.getByRole('button', { name: 'Vent' }));
    expect(screen.getByText('Vent faible partout : au plus 10 km/h.')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Cases les plus marquées de la carte' }),
    ).toBeNull();
    rerender(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({ windSpeed: series(() => null) })}
        now={NOW}
      />,
    );
    expect(screen.getByText('Vent non fourni par le modèle à cette heure.')).toBeInTheDocument();
  });

  it('montre les rafales, et dit sans la remplacer par le vent moyen une case sans rafale', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready({ windGusts: series((_, p) => (p === 0 ? null : p === 3 ? 70 : 20)) })}
        now={NOW}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Rafales' }));
    expect(
      screen.getByText('Rafales de 40 km/h ou plus sur 1 case sur 9, jusqu’à 70 km/h.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Légende des rafales, km/h' })).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Cases les plus marquées de la carte' });
    expect(
      within(region)
        .getAllByRole('listitem')
        .map((item) => plain(item.textContent)),
    ).toEqual(['À 13 km à l’ouest : rafales de 70 km/h']);
    expect(within(region).getByText('1 case sans valeur n’est pas classée.')).toBeInTheDocument();
    expect(screen.getByText(/le vent moyen ne la remplace pas/)).toBeInTheDocument();
  });

  it('cumule la neige sur les 24 heures suivantes et borne le curseur 24 heures avant la fin', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={readyLong({ snowfall: longSeries((_, p) => (p === 2 ? 0.5 : 0)) })}
        now={NOW}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(screen.getByRole('button', { name: 'Neige' })).toHaveAttribute('aria-pressed', 'true');
    // 15 h est l'heure en cours (index 1) ; 29 est la derniere heure couverte, soit 5 pour la neige.
    const slider = screen.getByRole('slider', { name: 'Échéance de la carte' });
    expect(slider).toHaveAttribute('min', '1');
    expect(slider).toHaveAttribute('max', '5');
    expect(
      screen.getByText('Neige prévue sur 1 case sur 9, de lundi 15h à mardi 15h, jusqu’à 12 cm.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/cumul des 24 h suivantes/)).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Légende de la neige, cm cumulés en 24 heures' }),
    ).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Cases les plus marquées de la carte' });
    expect(
      within(region)
        .getAllByRole('listitem')
        .map((item) => plain(item.textContent)),
    ).toEqual(['À 18 km au nord-est : 12 cm en 24 h']);
    expect(screen.getByText(/Aucune quantité de neige observée/)).toBeInTheDocument();
    // La pluie, elle, garde toute la portee.
    await user.click(screen.getByRole('button', { name: 'Pluie' }));
    expect(screen.getByRole('slider', { name: 'Échéance de la carte' })).toHaveAttribute(
      'max',
      '29',
    );
    expect(screen.getByText(/neige comprise en équivalent eau/)).toBeInTheDocument();
  });

  it('dit le cumul de neige incalculable quand la grille ne couvre pas 24 heures, sans zéro', async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={ready()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      screen.getByText(
        'Cumul de neige non calculable : la grille ne couvre pas les 24 heures qui suivent cette heure.',
      ),
    ).toBeInTheDocument();
    const slider = screen.getByRole('slider', { name: 'Échéance de la carte' });
    expect(slider).toHaveAttribute('min', '1');
    expect(slider).toHaveAttribute('max', '1');
    expect(screen.getByText(/Une case pointillée n’a pas de cumul calculable/)).toBeInTheDocument();
  });

  it('ramène le curseur dans la portée de la neige quand on y arrive depuis une échéance lointaine', async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={readyLong()} now={NOW} />);
    fireEvent.change(screen.getByRole('slider', { name: 'Échéance de la carte' }), {
      target: { value: '20' },
    });
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    const slider = screen.getByRole('slider', { name: 'Échéance de la carte' });
    expect(slider).toHaveValue('5');
    expect(slider).toHaveAttribute('aria-valuetext', 'lundi 19h, dans 4 h');
  });
});

describe('ForecastMap, la neige lue chez un voisin quand le modèle ne la donne pas (K5b)', () => {
  // AROME renvoie sa neige entierement a null (reponse reelle du 29 decembre 2026) ; AROME France la donne.
  const withoutSnow = () => readyLong({ snowfall: longSeries(() => null) });
  const neighbour = (grid: Partial<ForecastGrid> = {}) =>
    readyLong({
      model: 'arome_france',
      snowfall: longSeries((_, p) => (p === 2 ? 0.5 : 0)),
      ...grid,
    });
  const donor = (
    state: DatasetState<ForecastGrid>,
    onRequest: () => void = () => undefined,
  ): { model: 'arome_france'; state: DatasetState<ForecastGrid>; onRequest: () => void } => ({
    model: 'arome_france',
    state,
    onRequest,
  });

  it('ne demande la neige du voisin qu’au choix de la couche, une seule fois', async () => {
    const user = userEvent.setup();
    const onRequest = vi.fn();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor({ status: 'idle' }, onRequest)}
      />,
    );
    // 81 appels de plus au quota : ni a l'ouverture de la carte, ni sur une autre couche.
    expect(onRequest).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Température' }));
    await user.click(screen.getByRole('button', { name: 'Vent' }));
    expect(onRequest).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it('ne demande rien quand le modèle fournit lui-même la neige, même à zéro', async () => {
    const user = userEvent.setup();
    const onRequest = vi.fn();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={readyLong({ snowfall: longSeries(() => 0) })}
        now={NOW}
        snowDonor={donor({ status: 'idle' }, onRequest)}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(onRequest).not.toHaveBeenCalled();
    expect(screen.queryByText(/ne fournit pas la neige/)).not.toBeInTheDocument();
  });

  it('dit que la neige se charge chez le voisin, sans la lire comme zéro ni dire que personne ne la donne', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor({ status: 'loading' })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      screen.getByText(
        'AROME ne fournit pas la neige : la carte la lit chez AROME France, elle se charge…',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Neige non fournie par/)).not.toBeInTheDocument();
    // Pas de liste de cases a lire : aucune n'a encore de cumul, ce n'est pas « sans cumul calculable ».
    expect(
      screen.queryByRole('region', { name: 'Cases les plus marquées de la carte' }),
    ).not.toBeInTheDocument();
  });

  it('lit la neige du voisin quand elle est arrivée, et le dit sous la carte', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor(neighbour())}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      screen.getByText('Neige prévue sur 1 case sur 9, de lundi 15h à mardi 15h, jusqu’à 12 cm.'),
    ).toBeInTheDocument();
    const caption = plain(
      screen.getByText(/Neige prévue par AROME France, et non par AROME/).textContent,
    );
    expect(caption).toContain(
      'AROME ne la fournit pas, la carte la lit donc chez son voisin du même producteur',
    );
    expect(caption).toContain('(maille 2,5 km)');
    const region = screen.getByRole('region', { name: 'Cases les plus marquées de la carte' });
    expect(
      within(region)
        .getAllByRole('listitem')
        .map((item) => plain(item.textContent)),
    ).toEqual(['À 18 km au nord-est : 12 cm en 24 h']);
    // La carte reste celle d'AROME : son nom, son curseur (la portee de l'autre modele n'y change rien).
    expect(screen.getByLabelText('Carte de prévision AROME autour de Lyon')).toBeInTheDocument();
    const slider = screen.getByRole('slider', { name: 'Échéance de la carte' });
    expect(slider).toHaveAttribute('max', '5');
  });

  it('garde les autres couches telles que le modèle de la carte les donne', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor(
          neighbour({ windSpeed: longSeries(() => 99), temperature: longSeries(() => -40) }),
        )}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(screen.getByText(/^De 15 à 15 °C sur la zone\.$/)).toBeInTheDocument();
    expect(screen.getByText(/^Prévu par AROME \(maille 1,3 km\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Vent' }));
    expect(screen.getByText(/Vent faible partout : au plus 10/)).toBeInTheDocument();
    expect(screen.queryByText(/et non par AROME/)).not.toBeInTheDocument();
  });

  it('ne recadre pas la carte à l’arrivée de la neige du voisin : le zoom et la position restent', async () => {
    const fit = vi.spyOn(L.Map.prototype, 'fitBounds');
    try {
      const user = userEvent.setup();
      const state = withoutSnow();
      const { rerender } = render(
        <ForecastMap
          place={place}
          model="arome"
          state={state}
          now={NOW}
          snowDonor={donor({ status: 'loading' })}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Neige' }));
      const before = fit.mock.calls.length;
      expect(before).toBeGreaterThan(0);
      rerender(
        <ForecastMap
          place={place}
          model="arome"
          state={state}
          now={NOW}
          snowDonor={donor(neighbour())}
        />,
      );
      expect(screen.getByText(/^Neige prévue sur 1 case sur 9/)).toBeInTheDocument();
      // Les cases sont les memes (memes points, meme pas) : rien n'est recree, rien n'est recadre.
      expect(fit.mock.calls.length).toBe(before);
    } finally {
      fit.mockRestore();
    }
  });

  it('dit que la couche reste vide quand le voisin n’a pas répondu', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor({ status: 'error', failure: { kind: 'network' } })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      screen.getByText(
        'AROME ne fournit pas la neige, et AROME France ne l’a pas donnée pour l’instant : la couche reste vide.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Neige prévue sur/)).not.toBeInTheDocument();
  });

  it('dit la même chose quand la grille du voisin ne se superpose pas à celle de la carte', async () => {
    const user = userEvent.setup();
    const elsewhere = gridPoints({ latitude: 46.5, longitude: 5.5 }, 3, 12.5);
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor(neighbour({ points: elsewhere }))}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(screen.getByText(/AROME France ne l’a pas donnée pour l’instant/)).toBeInTheDocument();
  });

  it('nomme le voisin quand lui non plus ne donne pas la neige', async () => {
    const user = userEvent.setup();
    render(
      <ForecastMap
        place={place}
        model="arome"
        state={withoutSnow()}
        now={NOW}
        snowDonor={donor(neighbour({ snowfall: longSeries(() => null) }))}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      screen.getByText('Neige non fournie par AROME France sur ces 24 heures.'),
    ).toBeInTheDocument();
  });

  it('dit comme avant que le modèle ne fournit pas la neige quand aucun voisin ne la complète', async () => {
    const user = userEvent.setup();
    render(<ForecastMap place={place} model="arome" state={withoutSnow()} now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      screen.getByText('Neige non fournie par le modèle sur ces 24 heures.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/et non par/)).not.toBeInTheDocument();
  });
});

describe('ForecastMap, mesures d’aérodromes du relais (K5)', () => {
  const MINUTE = 60_000;
  /** Un aerodrome a l'endroit du lieu : la case du centre le contient. */
  function report(over: Partial<AerodromeReport> = {}): AerodromeReport {
    return {
      id: 'LFLL',
      name: 'Lyon-Saint-Exupéry',
      latitude: 45.7485,
      longitude: 4.8467,
      elevation: 250,
      observedAtMs: NOW.getTime() - 20 * MINUTE,
      temperature: 21.4,
      dewPoint: 10,
      windDirection: 140,
      windVariable: false,
      windSpeed: 18,
      windGust: null,
      pressure: 1015,
      visibility: 10000,
      weather: null,
      sky: null,
      bulletin: null,
      ...over,
    };
  }

  const tagsOf = (container: HTMLElement) =>
    container.querySelectorAll<HTMLElement>('.leaflet-marker-icon[data-provenance="observed"]');

  it('pose la mesure datée sur la carte et la dit dessous, avec la case prévue à côté', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        observations={[report()]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Température' }));
    const tags = tagsOf(container);
    expect(tags).toHaveLength(1);
    expect(plain(tags[0]?.textContent)).toBe('21 °CLFLL · 20 min');
    expect(tags[0]?.hasAttribute('data-old')).toBe(false);
    const region = screen.getByRole('region', { name: 'Mesures d’aérodromes de la carte' });
    expect(
      within(region).getByRole('heading', { name: 'Mesures d’aérodromes (observé)' }),
    ).toBeInTheDocument();
    const item = within(region).getByRole('listitem');
    expect(plain(item.textContent)).toBe(
      'Lyon-Saint-Exupéry (LFLL), sur le lieu, altitude 250 m : 21 °C, bulletin d’il y a 20 min. Prévu dans la case : 21 °C.',
    );
    // La mesure est observee, la case prevue : deux valeurs, deux provenances.
    expect(item.querySelector('[data-provenance="observed"]')?.textContent).toBeTruthy();
    expect(item.querySelector('[data-provenance="forecast"]')?.textContent).toBeTruthy();
    expect(within(region).getByText(/pas à l’aérodrome/)).toBeInTheDocument();
    expect(
      screen.getByText(/Les étiquettes à bord plein sont des mesures d’aérodromes/),
    ).toBeInTheDocument();
  });

  it('pose le vent mesuré avec sa flèche, et les rafales seulement quand le bulletin en signale', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        observations={[report()]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Vent' }));
    expect(plain(tagsOf(container)[0]?.textContent)).toBe('18 km/hLFLL · 20 min');
    expect(tagsOf(container)[0]?.querySelector('svg')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rafales' }));
    // Pas de rafale au bulletin : aucune etiquette, et la liste dit pourquoi.
    expect(tagsOf(container)).toHaveLength(0);
    const region = screen.getByRole('region', { name: 'Mesures d’aérodromes de la carte' });
    expect(plain(within(region).getByRole('listitem').textContent)).toContain(
      'aucune rafale signalée dans le bulletin (ce n’est pas une rafale nulle)',
    );
  });

  it('ne pose rien sur la pluie, la neige ni l’orage, que le relais ne mesure pas', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={readyLong()}
        now={NOW}
        observations={[report()]}
      />,
    );
    for (const name of ['Pluie', 'Neige', 'Orage']) {
      await user.click(screen.getByRole('button', { name }));
      expect(tagsOf(container)).toHaveLength(0);
      expect(screen.queryByRole('region', { name: 'Mesures d’aérodromes de la carte' })).toBeNull();
      expect(screen.queryByText(/mesures d’aérodromes/i)).toBeNull();
    }
  });

  it('dit ancien un bulletin de plus d’une heure et demie, sans l’écarter', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        observations={[report({ observedAtMs: NOW.getTime() - 100 * MINUTE })]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(tagsOf(container)[0]?.hasAttribute('data-old')).toBe(true);
    expect(plain(tagsOf(container)[0]?.textContent)).toBe('21 °CLFLL · 1 h 40, ancien');
    const region = screen.getByRole('region', { name: 'Mesures d’aérodromes de la carte' });
    expect(within(region).getByRole('listitem').textContent).toContain('(ancien)');
  });

  it('dit qu’aucun bulletin récent ne tombe dans la zone, sans rien poser', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        observations={[
          report({ id: 'LFFAR', latitude: 47.5 }),
          report({ id: 'LFOLD', observedAtMs: NOW.getTime() - 200 * MINUTE }),
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(tagsOf(container)).toHaveLength(0);
    expect(
      screen.getByText('Aucun bulletin d’aérodrome récent dans la zone de la carte.'),
    ).toBeInTheDocument();
  });

  it('ne dit rien, ne casse rien, tant que le relais n’est pas lu ou s’il est injoignable', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap place={place} model="arome" state={ready()} now={NOW} observations={null} />,
    );
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(tagsOf(container)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Mesures d’aérodromes de la carte' })).toBeNull();
    expect(screen.queryByText(/mesures d’aérodromes/i)).toBeNull();
  });

  it('ne pose les mesures qu’à l’heure en cours, et le dit quand on avance le curseur', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        observations={[report()]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(tagsOf(container)).toHaveLength(1);
    fireEvent.change(screen.getByRole('slider', { name: 'Échéance de la carte' }), {
      target: { value: '2' },
    });
    expect(tagsOf(container)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Mesures d’aérodromes de la carte' })).toBeNull();
    expect(
      screen.getByText(/Les mesures d’aérodromes ne se posent qu’à l’heure en cours/),
    ).toBeInTheDocument();
  });

  it('ne pose rien sur la carte du désaccord entre modèles', async () => {
    const { container } = render(
      <ForecastMap
        place={place}
        model="arome"
        state={ready()}
        now={NOW}
        spread={{ models: ['arome_france', 'arpege', 'gfs'] }}
        observations={[report()]}
      />,
    );
    expect(tagsOf(container)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Mesures d’aérodromes de la carte' })).toBeNull();
  });
});
