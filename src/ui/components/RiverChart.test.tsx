import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openValues } from '../../../tests/chartValues';
import type { RiverMethod, RiverPoint, RiverReading, RiverStatus } from '../../domain/river';
import { MISSING } from '../format';
import { RiverChart } from './RiverChart';

const NBSP = '\u00a0';
const HOUR = 3_600_000;
/** 2026-12-29T06:00:00Z : 07 h à Paris. */
const LAST = Date.UTC(2026, 11, 29, 6, 0, 0);

function hourlyPoints(
  count: number,
  valueAt: (index: number) => number | null,
  overrides: { readonly status?: RiverStatus; readonly method?: RiverMethod } = {},
): RiverPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    timeMs: LAST - (count - 1 - index) * HOUR,
    value: valueAt(index),
    status: overrides.status ?? 'raw',
    method: overrides.method ?? 'measured',
  }));
}

function reading(overrides: Partial<RiverReading> = {}): RiverReading {
  const points = overrides.points ?? hourlyPoints(4, (index) => 2.2 + index * 0.01);
  const valued = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  return {
    quantity: 'height',
    value: valued.at(-1) ?? 0,
    timeMs: LAST,
    ageMinutes: 30,
    old: false,
    status: 'raw',
    method: 'measured',
    trend: null,
    min: Math.min(...valued),
    max: Math.max(...valued),
    points,
    ...overrides,
  };
}

const STATION = 'La Saône à Lyon [Pont La Feuillée]';

describe('RiverChart', () => {
  it('nomme la grandeur, la station et la période dans le nom accessible du graphique', () => {
    render(<RiverChart reading={reading()} stationName={STATION} />);
    expect(
      screen.getByRole('img', {
        name: `Hauteur d’eau à ${STATION}, du mar. 29 04h au mar. 29 07h`,
      }),
    ).toBeInTheDocument();
  });

  it('expose le tableau equivalent sous « Voir les valeurs », une ligne par heure pleine, avec l etat de la donnee', async () => {
    render(<RiverChart reading={reading()} stationName={STATION} />);
    await openValues();
    const table = screen.getByRole('table', { name: /Hauteur d’eau heure par heure/ });
    expect(table).toHaveAccessibleName(/observée/);
    const rows = within(table).getAllByRole('row');
    // En-tete, puis une ligne par heure.
    expect(rows).toHaveLength(5);
    expect(within(rows[0] as HTMLElement).getAllByRole('columnheader')).toHaveLength(3);
    const first = within(rows[1] as HTMLElement);
    expect(first.getByRole('rowheader')).toHaveTextContent('mardi 04h');
    const cells = first.getAllByRole('cell');
    expect(cells[0]?.textContent).toBe(`2,20${NBSP}m`);
    expect(cells[1]).toHaveTextContent('brute');
  });

  it('dit une heure sans mesure par un tiret, jamais par zero', async () => {
    const points = hourlyPoints(4, (index) => (index === 2 ? null : 2.2 + index * 0.01));
    render(<RiverChart reading={reading({ points })} stationName={STATION} />);
    await openValues();
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    const cells = within(rows[3] as HTMLElement).getAllByRole('cell');
    expect(cells[0]?.textContent).toBe(MISSING);
    expect(cells[1]?.textContent).toBe(MISSING);
    expect(screen.getByRole('table')).not.toHaveTextContent(`0,00${NBSP}m`);
  });

  it('porte la provenance de chaque valeur : mesuree pour une hauteur, estimee pour un debit calcule', async () => {
    const { container, rerender } = render(
      <RiverChart reading={reading()} stationName={STATION} />,
    );
    await openValues();
    const cells = () => container.querySelectorAll('[data-donnee]');
    expect(cells().length).toBeGreaterThan(0);
    for (const cell of cells()) {
      expect(cell).toHaveAttribute('data-provenance', 'observed');
    }
    rerender(
      <RiverChart
        reading={reading({
          quantity: 'discharge',
          method: 'computed',
          points: hourlyPoints(4, (index) => 0.4 + index * 0.01, { method: 'computed' }),
        })}
        stationName={STATION}
      />,
    );
    expect(screen.getByRole('table')).toHaveAccessibleName(/estimée/);
    for (const cell of cells()) {
      expect(cell).toHaveAttribute('data-provenance', 'estimated');
    }
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
  });

  it('ecrit un debit dans l unite de son maximum, litres par seconde pour un ruisseau', async () => {
    render(
      <RiverChart
        reading={reading({
          quantity: 'discharge',
          points: hourlyPoints(3, (index) => 0.32 + index * 0.01),
        })}
        stationName="L’Yzeron à Craponne"
      />,
    );
    await openValues();
    const table = screen.getByRole('table', { name: /Débit heure par heure/ });
    expect(within(table).getAllByRole('columnheader')[1]).toHaveTextContent('Débit (l/s)');
    expect(within(table).getAllByRole('cell')[0]?.textContent).toBe(`320${NBSP}l/s`);
  });
});
