import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { hourlyPoint } from '../../../tests/factories';
import type { Place } from '../../domain/types';
import type { FavouriteSnapshot } from '../hooks/useFavouriteSnapshots';
import { SNOW_WATER_NOTE } from '../precipitationPresentation';
import { FavouritesTable } from './FavouritesTable';

function place(name: string, alias: string | null = null): Place {
  return {
    id: name,
    name,
    latitude: 45,
    longitude: 5,
    elevation: 100,
    admin: null,
    alias,
  };
}

function ready(
  name: string,
  temperature: number | null,
  digest: FavouriteSnapshot & { status: 'ready' } extends { digest: infer D } ? D : never,
  model: 'arome' | 'ecmwf' = 'arome',
  alias: string | null = null,
  weatherCode: number | null = 1,
): FavouriteSnapshot {
  return {
    place: place(name, alias),
    status: 'ready',
    hours: [],
    model,
    manual: false,
    digest,
    point: {
      ...hourlyPoint('2026-09-28T16:00', { temperature, weatherCode }),
      model,
      filledFrom: {},
    },
  };
}

const SNAPSHOTS: readonly FavouriteSnapshot[] = [
  ready('Lyon', 21.4, {
    tempMin: 12,
    tempMax: 22,
    rainMm: 4.2,
    snowCm: 0,
    phase: 'rain',
    gustMax: 48,
  }),
  ready(
    'Brest',
    15.6,
    { tempMin: 11, tempMax: 16, rainMm: 0, snowCm: 0, phase: 'dry', gustMax: 71 },
    'ecmwf',
    'Chez nous',
  ),
  ready(
    'Nice',
    null,
    { tempMin: null, tempMax: null, rainMm: null, snowCm: null, phase: 'unknown', gustMax: null },
    'arome',
    null,
    null,
  ),
  { place: place('Pau'), status: 'loading' },
  { place: place('Metz'), status: 'error' },
];

function rowNames(): string[] {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('button')[0]?.textContent ?? '');
}

describe('FavouritesTable', () => {
  it('compare les lieux : temperature, extremes, pluie, rafales et modele de chacun', () => {
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    const lyon = screen.getByRole('button', { name: /Lyon/ }).closest('tr') as HTMLElement;
    const cells = within(lyon).getAllByRole('cell');
    // Le nom, puis cinq colonnes : le temps se lit sous le nom, il n'a pas de colonne.
    expect(cells).toHaveLength(6);
    expect(cells[0]).toHaveTextContent('Lyon');
    expect(within(cells[0] as HTMLElement).getByText('Peu nuageux')).toBeInTheDocument();
    expect(cells.slice(1).map((c) => c.textContent)).toEqual([
      '21',
      '12 à 22',
      '4,2',
      '48',
      'AROME',
    ]);
    const brest = screen.getByRole('button', { name: /Chez nous/ }).closest('tr') as HTMLElement;
    expect(
      within(brest)
        .getAllByRole('cell')
        .slice(1)
        .map((c) => c.textContent),
    ).toEqual(['16', '11 à 16', '0', '71', 'ECMWF IFS']);
  });

  it('ecrit un tiret plutot qu un zero pour une grandeur absente, et dit les lieux sans prevision', () => {
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    const nice = screen.getByRole('button', { name: /Nice/ }).closest('tr') as HTMLElement;
    expect(
      within(nice)
        .getAllByRole('cell')
        .slice(1)
        .map((c) => c.textContent),
    ).toEqual(['–', '–', '–', '–', 'AROME']);
    // Le temps que le modele ne donne pas est un tiret aussi, sous le nom.
    expect(within(nice).getAllByRole('cell')[0]).toHaveTextContent('Nice–');
    expect(screen.getByText('Pau').closest('tr')).toHaveTextContent('chargement');
    expect(screen.getByText('Metz').closest('tr')).toHaveTextContent('indisponible');
  });

  it('trie par une colonne au clic, decroissant au second clic, avec les valeurs absentes en dernier', async () => {
    const user = userEvent.setup();
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    expect(rowNames()).toEqual(['Lyon', 'Chez nous', 'Nice', 'Pau', 'Metz']);
    await user.click(screen.getByRole('button', { name: /Rafales/ }));
    // Croissant : Lyon (48), Brest (71), puis les lieux sans valeur, dans l'ordre d'origine.
    expect(rowNames()).toEqual(['Lyon', 'Chez nous', 'Nice', 'Pau', 'Metz']);
    await user.click(screen.getByRole('button', { name: /Rafales/ }));
    expect(rowNames()).toEqual(['Chez nous', 'Lyon', 'Nice', 'Pau', 'Metz']);
    expect(screen.getByRole('columnheader', { name: /Rafales/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('exprime les rafales dans l unite choisie', () => {
    render(
      <FavouritesTable snapshots={SNAPSHOTS} activePlaceId={null} windUnit="kt" onOpen={vi.fn()} />,
    );
    const lyon = screen.getByRole('button', { name: /Lyon/ }).closest('tr') as HTMLElement;
    expect(within(lyon).getAllByRole('cell')[4]?.textContent).toBe('26');
    expect(screen.getByRole('columnheader', { name: /Rafales/ })).toHaveTextContent('kt');
  });

  it('ouvre le lieu au clic sur son nom, et marque le lieu ouvert', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId="Brest"
        windUnit="kmh"
        onOpen={onOpen}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Lyon/ }));
    expect(onOpen).toHaveBeenCalledWith(SNAPSHOTS[0]?.place);
    expect(screen.getByRole('button', { name: /Chez nous/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('dit le temps du moment par son etiquette WMO, un tiret quand le modele n en donne pas', () => {
    render(
      <FavouritesTable
        snapshots={[
          ready(
            'Pluvieux',
            12,
            { tempMin: 9, tempMax: 13, rainMm: 6, snowCm: 0, phase: 'rain', gustMax: 40 },
            'arome',
            null,
            63,
          ),
          ready(
            'Inconnu',
            12,
            { tempMin: 9, tempMax: 13, rainMm: 0, snowCm: 0, phase: 'dry', gustMax: 40 },
            'arome',
            null,
            1234,
          ),
        ]}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    // Pas de colonne pour le temps : un mot sous le nom, qui laisse six colonnes sur un telephone.
    expect(screen.queryByRole('columnheader', { name: 'Temps' })).not.toBeInTheDocument();
    const weather = (name: string) =>
      (screen.getByText(name).closest('tr') as HTMLElement).querySelector('td [data-provenance]');
    expect(weather('Pluvieux')?.textContent).toBe('Pluie');
    // Un code que la table WMO ne connait pas n'est pas devine.
    expect(weather('Inconnu')?.textContent).toBe('–');
  });

  it('marque chaque valeur de prevision, et rien sur une ligne qui n a pas de valeur', () => {
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    const lyon = screen.getByRole('button', { name: /Lyon/ }).closest('tr') as HTMLElement;
    const cells = within(lyon).getAllByRole('cell');
    // Actuel, sur 24 h, pluie, rafales : quatre valeurs prevues ; le nom et le modele n'en sont pas.
    expect(cells.map((cell) => cell.getAttribute('data-provenance'))).toEqual([
      null,
      'forecast',
      'forecast',
      'forecast',
      'forecast',
      null,
    ]);
    // Le mot du temps, sous le nom, est une prevision lui aussi : cinq marques par ligne.
    expect(lyon.querySelectorAll('[data-provenance="forecast"]')).toHaveLength(5);
    const pau = screen.getByText('Pau').closest('tr') as HTMLElement;
    expect(pau.querySelector('[data-provenance]')).toBeNull();
  });

  it('nomme le modele de chaque ligne : deux lieux peuvent ne pas suivre le meme', () => {
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    const models = screen
      .getAllByRole('row')
      .slice(1, 4)
      .map((row) => within(row).getAllByRole('cell').at(-1)?.textContent);
    expect(models).toEqual(['AROME', 'ECMWF IFS', 'AROME']);
    expect(screen.getByRole('table')).toHaveAccessibleName(
      /Comparaison de mes lieux .* modèle retenu pour chacun/,
    );
  });

  it('ne classe rien et ne juge rien : l ordre est celui des favoris tant qu on ne trie pas', () => {
    const { container } = render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    expect(rowNames()).toEqual(['Lyon', 'Chez nous', 'Nice', 'Pau', 'Metz']);
    expect(container.querySelector('[aria-sort]')).toBeNull();
    expect(container.textContent).not.toMatch(/meilleur|idéal|classement|recommand|conseill/i);
  });

  it('dit d un lieu ouvert qui n est pas un favori qu il est hors favoris, et seulement de lui', () => {
    render(
      <FavouritesTable
        snapshots={SNAPSHOTS}
        activePlaceId="Brest"
        guestPlaceId="Brest"
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );
    const brest = screen.getByRole('button', { name: /Chez nous/ }).closest('tr') as HTMLElement;
    expect(within(brest).getAllByRole('cell')[0]).toHaveTextContent('Chez nous hors favoris');
    expect(screen.getAllByText('hors favoris')).toHaveLength(1);
  });

  describe('lieux indisponibles', () => {
    it('propose de reessayer, rend le focus au tableau, et ne dit rien sans echec', async () => {
      const onRetry = vi.fn();
      const user = userEvent.setup();
      const { rerender } = render(
        <FavouritesTable
          snapshots={SNAPSHOTS}
          activePlaceId={null}
          windUnit="kmh"
          onOpen={vi.fn()}
          onRetry={onRetry}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Réessayer les lieux indisponibles' }));
      expect(onRetry).toHaveBeenCalledOnce();
      expect(screen.getByRole('region', { name: 'Comparaison de mes lieux' })).toHaveFocus();

      rerender(
        <FavouritesTable
          snapshots={SNAPSHOTS.filter((snapshot) => snapshot.status !== 'error')}
          activePlaceId={null}
          windUnit="kmh"
          onOpen={vi.fn()}
          onRetry={onRetry}
        />,
      );
      expect(screen.queryByRole('button', { name: /Réessayer/ })).not.toBeInTheDocument();
    });

    it('n affiche pas de bouton sans fonction de reprise', () => {
      render(
        <FavouritesTable
          snapshots={SNAPSHOTS}
          activePlaceId={null}
          windUnit="kmh"
          onOpen={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: /Réessayer/ })).not.toBeInTheDocument();
    });

    it('dit la cause en mots dans chaque ligne : chargement, ou indisponible', () => {
      render(
        <FavouritesTable
          snapshots={SNAPSHOTS}
          activePlaceId={null}
          windUnit="kmh"
          onOpen={vi.fn()}
        />,
      );
      expect(screen.getByText('Pau').closest('tr')).toHaveTextContent(
        'prévision en cours de chargement',
      );
      expect(screen.getByText('Metz').closest('tr')).toHaveTextContent('prévision indisponible');
    });
  });
});

describe('FavouritesTable, la colonne des précipitations dit ce qui tombe', () => {
  const snowy = ready(
    'Chamonix',
    -3,
    { tempMin: -8, tempMax: -2, rainMm: 6, snowCm: 4.2, phase: 'snow', gustMax: 30 },
    'arome',
    null,
    73,
  );
  const mixed = ready(
    'Annecy',
    1,
    { tempMin: -1, tempMax: 3, rainMm: 8, snowCm: 2.8, phase: 'mixed', gustMax: 30 },
    'arome',
    null,
    61,
  );
  const open = (snapshots: readonly FavouriteSnapshot[]) =>
    render(
      <FavouritesTable
        snapshots={snapshots}
        activePlaceId={null}
        windUnit="kmh"
        onOpen={vi.fn()}
      />,
    );

  it('garde « Pluie » et « mm » quand chaque lieu n annonce que de la pluie ou du sec', () => {
    open(SNAPSHOTS);
    const header = screen.getByRole('columnheader', { name: /Pluie/ });
    expect(header).toHaveTextContent('Pluie mm');
    expect(header).not.toHaveTextContent('Précip.');
    expect(screen.queryByText(SNOW_WATER_NOTE)).not.toBeInTheDocument();
  });

  it('ne change pas le mot pour un lieu dont la prévision n a aucun cumul', () => {
    // Nice a une phase inconnue, mais pas un millimètre connu : un trou ne dit pas ce qui tombe.
    open(SNAPSHOTS.filter((snapshot) => snapshot.place.name === 'Nice'));
    expect(screen.getByRole('columnheader', { name: /Pluie/ })).toHaveTextContent('Pluie mm');
  });

  it('dit « Précip. » et « mm d’eau » dès qu un lieu annonce de la neige, avec la note', () => {
    open([...SNAPSHOTS, snowy]);
    const header = screen.getByRole('columnheader', { name: /Précip\./ });
    expect(header).toHaveTextContent('Précip. mm d’eau');
    expect(screen.queryByRole('columnheader', { name: /^Pluie/ })).not.toBeInTheDocument();
    expect(screen.getByText(SNOW_WATER_NOTE)).toBeInTheDocument();
  });

  it('écrit la hauteur de neige sous le cumul d’eau du lieu qui en annonce, et d’aucun autre', () => {
    open([...SNAPSHOTS, snowy, mixed]);
    const cell = (name: string) =>
      within(
        screen.getByRole('button', { name: new RegExp(name) }).closest('tr') as HTMLElement,
      ).getAllByRole('cell')[3] as HTMLElement;
    expect(cell('Chamonix')).toHaveTextContent('6 4,2 cm de neige');
    expect(cell('Annecy')).toHaveTextContent('8 2,8 cm de neige');
    expect(cell('Lyon')).toHaveTextContent(/^4,2$/);
    expect(cell('Lyon')).not.toHaveTextContent('cm');
  });

  it('ne dit pas de hauteur quand le modèle n en donne pas, et garde le cumul d’eau', () => {
    const noHeight = ready(
      'Briançon',
      -2,
      { tempMin: -6, tempMax: 0, rainMm: 4, snowCm: null, phase: 'snow', gustMax: 20 },
      'arome',
      null,
      73,
    );
    open([noHeight]);
    const row = screen.getByRole('button', { name: /Briançon/ }).closest('tr') as HTMLElement;
    expect(within(row).getAllByRole('cell')[3]).toHaveTextContent(/^4$/);
  });

  it('trie toujours sur l’eau tombée, quelle que soit la phase', async () => {
    const user = userEvent.setup();
    open([snowy, SNAPSHOTS[0] as FavouriteSnapshot, mixed]);
    await user.click(screen.getByRole('button', { name: /Précip\./ }));
    expect(rowNames()).toEqual(['Lyon', 'Chamonix', 'Annecy']);
  });
});
