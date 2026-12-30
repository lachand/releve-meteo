import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AerodromeReport } from '../../domain/aerodromes';
import { gridPoints } from '../../domain/grid';
import type { ForecastGrid, GridSeries } from '../../domain/grid';
import { gridObservations } from '../../domain/gridLayers';
import { GridObservations } from './GridObservations';

const CENTER = { latitude: 45.7485, longitude: 4.8467 };
const NOW = new Date('2026-09-28T13:27:00Z');
const POINTS = gridPoints(CENTER, 3, 12.5);

function series(value: number | null): GridSeries {
  return [POINTS.map(() => value), POINTS.map(() => value)];
}

function gridWith(over: Partial<ForecastGrid> = {}): ForecastGrid {
  return {
    model: 'arome',
    provenance: 'forecast',
    points: POINTS,
    stepKm: 12.5,
    times: ['2026-09-28T15:00', '2026-09-28T16:00'],
    temperature: series(15),
    precipitation: series(0),
    windSpeed: series(10),
    windDirection: series(200),
    windGusts: series(20),
    snowfall: series(0),
    cape: series(null),
    weatherCode: series(null),
    ...over,
  };
}

function report(over: Partial<AerodromeReport> = {}): AerodromeReport {
  return {
    id: 'LFLL',
    name: 'Lyon-Saint-Exupéry',
    latitude: CENTER.latitude,
    longitude: CENTER.longitude,
    elevation: 250,
    observedAtMs: NOW.getTime() - 20 * 60_000,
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

function renderList(input: {
  reports: AerodromeReport[];
  grid?: ForecastGrid;
  layer?: 'temperature' | 'vent' | 'rafales' | 'pluie';
}) {
  const grid = input.grid ?? gridWith();
  const observations = gridObservations({ grid, origin: CENTER, reports: input.reports, now: NOW });
  return render(
    <GridObservations
      observations={observations}
      grid={grid}
      index={0}
      layer={input.layer ?? 'temperature'}
      windUnit="kmh"
    />,
  );
}

describe('GridObservations', () => {
  it('donne la mesure observee et la case prevue côte à côte, chacune avec sa provenance', () => {
    renderList({ reports: [report()] });
    const region = screen.getByRole('region', { name: 'Mesures d’aérodromes de la carte' });
    const item = within(region).getByRole('listitem');
    expect(item.querySelector('[data-provenance="observed"]')?.textContent).toMatch(/^21\s°C$/);
    expect(item.querySelector('[data-provenance="forecast"]')?.textContent).toMatch(/^15\s°C$/);
    expect(item.textContent).toContain('bulletin d’il y a 20 min');
    expect(item.textContent).not.toContain('(ancien)');
  });

  it('dit absente une mesure que le bulletin ne donne pas, sans la lire comme un zero', () => {
    renderList({ reports: [report()], layer: 'rafales' });
    const item = screen.getByRole('listitem');
    expect(item.textContent).toContain(
      'aucune rafale signalée dans le bulletin (ce n’est pas une rafale nulle)',
    );
    // Rien n'est marque observe : il n'y a pas de valeur mesuree.
    expect(item.querySelector('[data-provenance="observed"]')).toBeNull();
  });

  it('dit aucune valeur quand la case n’a pas de prevision, sans la lire comme un zero', () => {
    renderList({ reports: [report()], grid: gridWith({ temperature: series(null) }) });
    const item = screen.getByRole('listitem');
    expect(item.textContent).toContain('Prévu dans la case : aucune valeur.');
    expect(item.querySelector('[data-provenance="forecast"]')).toBeNull();
    expect(item.querySelector('[data-provenance="observed"]')?.textContent).toMatch(/^21\s°C$/);
  });

  it('dit ancien un bulletin de plus d’une heure et demie', () => {
    renderList({ reports: [report({ observedAtMs: NOW.getTime() - 100 * 60_000 })] });
    expect(screen.getByRole('listitem').textContent).toContain('bulletin d’il y a 1 h 40 (ancien)');
  });

  it('dit qu’aucun bulletin recent ne tombe dans la zone, sans liste', () => {
    renderList({ reports: [] });
    expect(
      screen.getByText('Aucun bulletin d’aérodrome récent dans la zone de la carte.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('ne rend rien sur une couche que le relais ne mesure pas', () => {
    const { container } = renderList({ reports: [report()], layer: 'pluie' });
    expect(container).toBeEmptyDOMElement();
  });
});
