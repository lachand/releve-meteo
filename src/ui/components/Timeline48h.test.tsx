import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ForecastBundle, HourlyPoint, ModelId, Place } from '../../domain/types';
import { openValues } from '../../../tests/chartValues';
import { hourlyPoint as makePoint } from '../../../tests/factories';
import { useCascadeView } from '../hooks/useCascadeView';
import { useConfidenceView } from '../hooks/useConfidenceView';
import { Timeline48h } from './Timeline48h';

const place: Place = {
  id: '45.4900:5.4700',
  name: 'Val de Virieu',
  latitude: 45.49,
  longitude: 5.47,
  elevation: 468,
  admin: 'Isère',
  alias: null,
};

const plain = { kind: 'plain' as const, elevation: 200, distanceToCoastKm: 100 };

function hourlyPoint(time: string, temperature: number, weatherCode = 1): HourlyPoint {
  return makePoint(time, { temperature, windSpeed: 5, windGust: 10, radiation: 0, weatherCode });
}

/** `base` : la temperature de la premiere heure ; `spread` : ce que chaque modele autre qu'AROME ajoute. */
function buildBundle(
  models: readonly ModelId[] = ['arome'],
  base = 14,
  spread = 0,
): ForecastBundle {
  const timeline = Array.from({ length: 6 }, (_, i) => `2026-08-17T0${i}:00`);
  const series: ForecastBundle['series'] = {};
  for (const model of models) {
    const offset = model === 'arome' ? 0 : spread;
    series[model] = {
      model,
      hourly: timeline.map((t, i) => hourlyPoint(t, base + i + offset)),
      daily: [],
    };
  }
  return { place, fetchedAt: 0, timeline, series };
}

const NOW = new Date('2026-08-16T23:30:00+02:00');

function CascadeHarness({ bundle }: { readonly bundle: ForecastBundle }) {
  const cascade = useCascadeView(bundle, {
    terrain: null,
    verification: [],
    preferred: null,
    now: NOW,
  });
  const confidence = useConfidenceView(bundle, plain);
  if (cascade === null) {
    return null;
  }
  return <Timeline48h bundle={bundle} cascade={cascade} confidence={confidence} />;
}

describe('Timeline48h', () => {
  it('garde son tableau fermé, puis le montre sous « Voir les valeurs », en prévu', async () => {
    const bundle = buildBundle();
    render(<CascadeHarness bundle={bundle} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await openValues();
    const table = screen.getByRole('table');
    expect(table).toHaveAccessibleName(/Température horaire sur 48 heures \(prévue\)/);
    expect(screen.getAllByText('AROME').length).toBeGreaterThan(0);
    // Des heures lisibles, pas la date technique.
    expect(screen.getByRole('rowheader', { name: 'lundi 00h' })).toBeInTheDocument();
  });

  it('inclut la condition météo dans le tableau des valeurs', async () => {
    const bundle = buildBundle();
    render(<CascadeHarness bundle={bundle} />);
    await openValues();
    expect(screen.getByText('Condition')).toBeInTheDocument();
    expect(screen.getAllByText('Peu nuageux').length).toBeGreaterThan(0);
  });

  it("inclut la confiance et l'écart entre modèles dans le tableau des valeurs", async () => {
    const bundle = buildBundle(['arome', 'arpege']);
    render(<CascadeHarness bundle={bundle} />);
    await openValues();
    expect(screen.getByText('Confiance')).toBeInTheDocument();
    expect(screen.getByText('Écart entre modèles')).toBeInTheDocument();
  });

  it('ecrit une temperature negative et l ecart entre modeles avec le vrai signe moins et la virgule', async () => {
    // AROME : -3,2 degres a minuit ; ARPEGE un degre plus chaud : la fourchette va de -3,2 a -2,2.
    render(<CascadeHarness bundle={buildBundle(['arome', 'arpege'], -3.2, 1)} />);
    await openValues();
    const row = screen.getByRole('rowheader', { name: 'lundi 00h' }).closest('tr');
    expect(row).not.toBeNull();
    const text = row?.textContent ?? '';
    expect(text).toContain('\u22123,2 °C');
    expect(text).toContain('\u22122,2 °C');
    // Ni trait d'union devant un chiffre, ni point decimal.
    expect(text).not.toMatch(/-\d/);
    expect(text).not.toMatch(/\d\.\d/);
  });

  it('ecrit une temperature positive a la francaise, sans decimale superflue', async () => {
    render(<CascadeHarness bundle={buildBundle(['arome'], 12.4)} />);
    await openValues();
    const row = screen.getByRole('rowheader', { name: 'lundi 00h' }).closest('tr');
    expect(row?.textContent).toContain('12,4 °C');
    const next = screen.getByRole('rowheader', { name: 'lundi 01h' }).closest('tr');
    expect(next?.textContent).toContain('13,4 °C');
  });

  it('rend un canvas avec un libelle accessible', () => {
    const bundle = buildBundle();
    render(<CascadeHarness bundle={bundle} />);
    expect(screen.getByRole('img', { name: /Température sur 48 heures/ })).toBeInTheDocument();
  });

  it('affiche la legende permanente de texture et de hachure', () => {
    const bundle = buildBundle();
    render(<CascadeHarness bundle={bundle} />);
    expect(screen.getByText('confiance élevée')).toBeInTheDocument();
    expect(screen.getByText('confiance moyenne')).toBeInTheDocument();
    expect(screen.getByText('confiance faible')).toBeInTheDocument();
    expect(screen.getByText('écart entre modèles')).toBeInTheDocument();
  });
});
