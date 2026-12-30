import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openValues } from '../../../tests/chartValues';
import type { RainOutlookHour } from '../../domain/ensemble';
import { SNOW_WATER_NOTE } from '../precipitationPresentation';
import { RainOutlookChart } from './RainOutlookChart';

const HOURS: readonly RainOutlookHour[] = [
  { time: '2026-09-28T10:00', probability: 0.5, median: 0.1, p90: 1.2, memberCount: 51 },
  { time: '2026-09-28T11:00', probability: null, median: null, p90: null, memberCount: 0 },
];

describe('RainOutlookChart', () => {
  it('trace la probabilite de pluie et dit ce qu elle mesure, sans la faire passer pour une certitude', () => {
    render(<RainOutlookChart hours={HOURS} memberCount={51} />);
    expect(
      screen.getByRole('img', { name: /Probabilité de pluie heure par heure sur 72 heures/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Part des 51 membres de l’ensemble ECMWF/)).toBeInTheDocument();
    expect(screen.getByText(/Prévision, pas mesure/)).toBeInTheDocument();
  });

  it('donne les valeurs sous « Voir les valeurs » : la part des membres, un tiret sans membre', async () => {
    render(<RainOutlookChart hours={HOURS} memberCount={51} />);
    await openValues();
    const table = screen.getByRole('table', { name: /ensemble ECMWF de 51 membres \(prévue\)/ });
    const rows = within(table).getAllByRole('row');
    expect(
      within(rows[1] as HTMLElement)
        .getAllByRole('cell')
        .map((c) => c.textContent?.replace(/\u00a0/g, ' ')),
    ).toEqual(['50 %', '0,1 mm', '1,2 mm']);
    expect(
      within(rows[2] as HTMLElement)
        .getAllByRole('cell')
        .map((c) => c.textContent?.replace(/\u00a0/g, ' ')),
    ).toEqual(['–', '–', '–']);
  });

  it('dit quand l ensemble manque, au lieu de tracer des barres vides', () => {
    const { rerender } = render(<RainOutlookChart hours={null} memberCount={0} />);
    expect(screen.getByText(/se charge ou n’est pas disponible/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    rerender(<RainOutlookChart hours={[]} memberCount={0} />);
    expect(screen.getByText(/se charge ou n’est pas disponible/)).toBeInTheDocument();
  });
});

describe('RainOutlookChart, quand la prévision annonce de la neige', () => {
  it('dit précipitations, car les membres de l’ensemble ne disent pas ce qui tombe', () => {
    render(<RainOutlookChart hours={HOURS} memberCount={51} phase="snow" />);
    expect(
      screen.getByRole('img', {
        name: 'Probabilité de précipitations heure par heure sur 72 heures, ensemble ECMWF',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/0,1 mm d’eau ou plus à cette heure/)).toBeInTheDocument();
    expect(screen.getByText(/s’accordent sur des précipitations/)).toBeInTheDocument();
    expect(screen.queryByText(/de la pluie/)).not.toBeInTheDocument();
  });

  it('explique les millimètres, une fois, et les compte en eau dans le tableau', async () => {
    render(<RainOutlookChart hours={HOURS} memberCount={51} phase="mixed" />);
    expect(screen.getAllByText(SNOW_WATER_NOTE)).toHaveLength(1);
    await openValues();
    const table = screen.getByRole('table', {
      name: /Probabilité de précipitations heure par heure sur 2 heures/,
    });
    const rows = within(table).getAllByRole('row');
    expect(
      within(rows[1] as HTMLElement)
        .getAllByRole('cell')
        .map((c) => c.textContent?.replace(/\u00a0/g, ' ')),
    ).toEqual(['50 %', '0,1 mm d’eau', '1,2 mm d’eau']);
  });

  it('dit l indisponibilité avec le mot de ce qui tombe', () => {
    render(<RainOutlookChart hours={null} memberCount={0} phase="unknown" />);
    expect(
      screen.getByText(/pas de probabilité de précipitations pour l’instant/),
    ).toBeInTheDocument();
  });

  it('garde les mots d avant sans phase, pour la pluie et pour le sec', () => {
    const { rerender } = render(<RainOutlookChart hours={HOURS} memberCount={51} />);
    expect(screen.getByText(/s’accordent sur de la pluie/)).toBeInTheDocument();
    expect(screen.queryByText(SNOW_WATER_NOTE)).not.toBeInTheDocument();
    rerender(<RainOutlookChart hours={HOURS} memberCount={51} phase="rain" />);
    expect(screen.getByText(/0,1 mm ou plus à cette heure/)).toBeInTheDocument();
    rerender(<RainOutlookChart hours={null} memberCount={0} phase="dry" />);
    expect(screen.getByText(/pas de probabilité de pluie pour l’instant/)).toBeInTheDocument();
  });
});
