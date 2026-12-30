import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openValues } from '../../../tests/chartValues';
import type { Nowcast } from '../../data/mappers/nowcastMapper';
import type { DatasetState } from '../hooks/useDataset';
import { NowcastPanel } from './NowcastPanel';

// 13h45 locale (CEST, UTC+2) le 17 aout 2026, alignee sur le premier pas du nowcast.
const NOW = new Date('2026-08-17T11:45:00Z');

function readyState(
  times: readonly string[],
  precipitation: readonly (number | null)[],
): DatasetState<Nowcast> {
  return {
    status: 'ready',
    value: { times, precipitation },
    fetchedAt: 0,
    stale: false,
  };
}

describe('NowcastPanel', () => {
  it('ne rend rien a l etat idle', () => {
    const { container } = render(<NowcastPanel state={{ status: 'idle' }} now={NOW} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche un squelette de chargement a l etat loading', () => {
    const { container } = render(<NowcastPanel state={{ status: 'loading' }} now={NOW} />);
    const skeleton = container.querySelector('[aria-busy="true"]');
    expect(skeleton).not.toBeNull();
    expect(skeleton).toHaveAttribute('aria-label', 'Chargement du nowcast');
    // Un div sans role n'a pas le droit de porter aria-label (axe : aria-prohibited-attr).
    expect(skeleton).toHaveAttribute('role', 'status');
  });

  it('affiche un message d indisponibilite a l etat error', () => {
    render(<NowcastPanel state={{ status: 'error', failure: { kind: 'network' } }} now={NOW} />);
    expect(
      screen.getByText('Pluie au quart d’heure indisponible pour le moment.'),
    ).toBeInTheDocument();
  });

  it('annonce l absence de pluie a l etat ready quand la serie reste seche', () => {
    const times = ['2026-08-17T13:45', '2026-08-17T14:00', '2026-08-17T14:15', '2026-08-17T14:30'];
    render(<NowcastPanel state={readyState(times, [0, 0, 0, 0])} now={NOW} />);
    expect(screen.getByText('Pas de pluie attendue d’ici 1 h.')).toBeInTheDocument();
  });

  it('annonce la pluie a venir avec son delai et son cumul de pointe', () => {
    const times = ['2026-08-17T13:45', '2026-08-17T14:00', '2026-08-17T14:15', '2026-08-17T14:30'];
    render(<NowcastPanel state={readyState(times, [0, 0, 0.5, 0.5])} now={NOW} />);
    expect(
      screen.getByText('Pluie dans 30 min, jusqu’à 0,5 mm par quart d’heure.'),
    ).toBeInTheDocument();
  });

  it('rend le graphique avec son libelle accessible et une barre par pas', () => {
    const times = ['2026-08-17T13:45', '2026-08-17T14:00', '2026-08-17T14:15', '2026-08-17T14:30'];
    render(<NowcastPanel state={readyState(times, [0, 0, 0, 0])} now={NOW} />);
    const chart = screen.getByRole('img', { name: "Pluie par quart d'heure sur deux heures" });
    expect(chart.children).toHaveLength(4);
  });

  it('marque les pas sans valeur avec data-missing, jamais comme un pas sec', () => {
    const times = ['2026-08-17T13:45', '2026-08-17T14:00', '2026-08-17T14:15', '2026-08-17T14:30'];
    const { container } = render(
      <NowcastPanel state={readyState(times, [null, 0, 0, 0])} now={NOW} />,
    );
    expect(container.querySelectorAll('[data-missing]')).toHaveLength(1);
  });

  it('donne les valeurs de chaque quart d heure sous « Voir les valeurs », un tiret pour un pas sans valeur', async () => {
    const times = ['2026-08-17T13:45', '2026-08-17T14:00', '2026-08-17T14:15', '2026-08-17T14:30'];
    render(<NowcastPanel state={readyState(times, [null, 0, 0.5, 0.5])} now={NOW} />);
    await openValues();
    const table = screen.getByRole('table', {
      name: /Pluie au quart d’heure sur deux heures \(prévue/,
    });
    const rows = within(table).getAllByRole('row');
    expect(rows.map((row) => row.textContent?.replace(/\u00a0/g, ' '))).toEqual([
      'HeurePluie',
      '13h45–',
      '14h0 mm',
      '14h150,5 mm',
      '14h300,5 mm',
    ]);
  });

  it('cite la source AROME 1,3 km au pas de 15 minutes', () => {
    const times = ['2026-08-17T13:45'];
    render(<NowcastPanel state={readyState(times, [0])} now={NOW} />);
    expect(screen.getByText('AROME 1,3 km, pas de 15 min')).toBeInTheDocument();
  });
});

describe('NowcastPanel, selon ce qui tombe', () => {
  const times = ['2026-08-17T13:45', '2026-08-17T14:00', '2026-08-17T14:15', '2026-08-17T14:30'];
  const wet = readyState(times, [0, 0, 0.5, 0.5]);

  it('dit la neige, compte en millimètres d’eau, et nomme le graphique de même', () => {
    render(<NowcastPanel state={wet} now={NOW} phase="snow" />);
    expect(
      screen.getByText('Neige dans 30 min, jusqu’à 0,5 mm d’eau par quart d’heure.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: "Neige par quart d'heure sur deux heures" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Pluie/ })).not.toBeInTheDocument();
  });

  it('dit pourquoi le mot vient de la prévision horaire, pour la neige et pour un mélange', () => {
    const { rerender } = render(<NowcastPanel state={wet} now={NOW} phase="snow" />);
    expect(
      screen.getByText(/Le quart d’heure ne donne que l’eau tombée, neige comprise/),
    ).toBeInTheDocument();
    rerender(<NowcastPanel state={wet} now={NOW} phase="mixed" />);
    expect(screen.getByText(/ce qui tombe se lit dans la prévision horaire/)).toBeInTheDocument();
  });

  it('dit précipitations quand la prévision horaire ne dit pas ce qui tombe', () => {
    render(<NowcastPanel state={wet} now={NOW} phase="unknown" />);
    expect(
      screen.getByText('Précipitations dans 30 min, jusqu’à 0,5 mm d’eau par quart d’heure.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/ne dit pas si c’est de la pluie ou de la neige/)).toBeInTheDocument();
  });

  it('garde la ligne de source d avant et les mots d avant pour la pluie', () => {
    render(<NowcastPanel state={wet} now={NOW} phase="rain" />);
    expect(screen.getByText('AROME 1,3 km, pas de 15 min')).toBeInTheDocument();
    expect(
      screen.getByText('Pluie dans 30 min, jusqu’à 0,5 mm par quart d’heure.'),
    ).toBeInTheDocument();
  });

  it('dit l indisponibilité avec le mot de ce qui tombe', () => {
    render(
      <NowcastPanel
        state={{ status: 'error', failure: { kind: 'network' } }}
        now={NOW}
        phase="snow"
      />,
    );
    expect(
      screen.getByText('Neige au quart d’heure indisponible pour le moment.'),
    ).toBeInTheDocument();
  });

  it('donne le tableau des valeurs en millimètres d’eau, sous le titre de la phase', async () => {
    render(<NowcastPanel state={readyState(times, [null, 0, 0.5, 0.5])} now={NOW} phase="mixed" />);
    await openValues();
    const table = screen.getByRole('table', {
      name: /Pluie et neige au quart d’heure sur deux heures \(prévue/,
    });
    expect(
      within(table)
        .getAllByRole('row')
        .map((row) => row.textContent?.replace(/\u00a0/g, ' ')),
    ).toEqual([
      'HeurePluie et neige',
      '13h45\u2013',
      '14h0 mm d’eau',
      '14h150,5 mm d’eau',
      '14h300,5 mm d’eau',
    ]);
  });
});
