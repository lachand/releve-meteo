import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildBundle, buildHourlyTimeline } from '../../../tests/factories';
import type { HourlyValues } from '../../../tests/factories';
import type { VerificationReport } from '../../data/clients/verification';
import type { ModelVerification } from '../../domain/reliability';
import type { ModelId, WeatherVariable } from '../../domain/types';
import type { DatasetState } from '../hooks/useDataset';
import { SNOW_WATER_NOTE } from '../precipitationPresentation';
import { DivergencePanel } from './DivergencePanel';

const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 48);

function bundleOf(byModel: Partial<Record<ModelId, (index: number) => HourlyValues>>) {
  return buildBundle({
    timeline: TIMELINE,
    models: Object.keys(byModel) as ModelId[],
    values: (model, index) => byModel[model]?.(index) ?? {},
  });
}

const GAP = bundleOf({
  arome: (i) => ({
    temperature: i === 15 ? 10.8 : 14,
    windSpeed: 30.4,
    precipitation: i === 15 ? 1.2 : 0,
  }),
  ecmwf: (i) => ({
    temperature: i === 15 ? 14.2 : 14.5,
    windSpeed: 12.6,
    precipitation: i === 15 ? 0.4 : 0,
  }),
  arpege: () => ({ temperature: 13, windSpeed: 20, precipitation: 0 }),
});

const LOADING: DatasetState<VerificationReport> = { status: 'loading' };

function verification(
  model: ModelId,
  variable: WeatherVariable,
  mae: number | null,
  overrides: Partial<ModelVerification> = {},
): ModelVerification {
  return {
    model,
    variable,
    leadDays: 1,
    stats: mae === null ? null : { mae, bias: 0, rmse: mae, count: 30 },
    rain: null,
    sampleCount: 30,
    status: mae === null ? 'collecting' : 'ready',
    reference: 'observed',
    ...overrides,
  };
}

function ready(verifications: readonly ModelVerification[]): DatasetState<VerificationReport> {
  return {
    status: 'ready',
    // Seules les verifications sont lues par le feuillet.
    value: { verifications } as unknown as VerificationReport,
    fetchedAt: 0,
    stale: false,
  };
}

function renderPanel(
  props: Partial<{
    bundle: typeof GAP;
    windUnit: 'kmh' | 'kt';
    verification: DatasetState<VerificationReport>;
  }> = {},
) {
  return render(
    <DivergencePanel
      bundle={props.bundle ?? GAP}
      nowIndex={0}
      windUnit={props.windUnit ?? 'kmh'}
      verification={props.verification ?? LOADING}
    />,
  );
}

describe('DivergencePanel', () => {
  it('rend une section par grandeur, avec un titre', () => {
    renderPanel();
    for (const name of ['Température', 'Vent', 'Précipitations']) {
      expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('met chaque tableau dans une zone qui défile au clavier quand l’écran est étroit', () => {
    renderPanel();
    const name = 'Température annoncée par chaque modèle lundi 15h, du plus haut au plus bas';
    // Un tableau plus large que le feuillet (320 px) ne doit ni sortir du cadre ni etre coupe sans recours.
    const scroller = screen.getByRole('region', { name });
    expect(scroller).toHaveAttribute('tabindex', '0');
    expect(within(scroller).getByRole('table', { name })).toBeInTheDocument();
  });

  it('dit l’heure du plus grand écart avec chaque modèle et sa valeur', () => {
    renderPanel();
    const temperature = screen.getByRole('region', { name: 'Température' });
    expect(temperature).toHaveTextContent(
      'Plus grand écart lundi 15h : 3,4 °C entre ECMWF IFS (14,2 °C) et AROME (10,8 °C).',
    );
  });

  it('range les modèles dans un tableau nommé, avec la maille de chacun', () => {
    renderPanel();
    const table = screen.getByRole('table', {
      name: 'Température annoncée par chaque modèle lundi 15h, du plus haut au plus bas',
    });
    const rows = within(table).getAllByRole('row');
    // L'en-tête, puis les trois modèles du plus haut au plus bas.
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent('ECMWF IFS');
    expect(rows[1]).toHaveTextContent('25 km');
    expect(rows[1]).toHaveTextContent('14,2 °C');
    expect(rows[3]).toHaveTextContent('AROME');
    expect(rows[3]).toHaveTextContent('10,8 °C');
    expect(rows[1]).toHaveAttribute('data-extreme', 'high');
    expect(rows[2]).not.toHaveAttribute('data-extreme');
    expect(rows[3]).toHaveAttribute('data-extreme', 'low');
  });

  it('marque chaque chiffre de prévision comme tel', () => {
    renderPanel();
    const temperature = screen.getByRole('region', { name: 'Température' });
    const forecast = temperature.querySelectorAll('[data-provenance="forecast"]');
    // La phrase de l'écart, le tableau et la plus haute valeur.
    expect(forecast.length).toBeGreaterThanOrEqual(3);
  });

  it('dit qui annonce de la pluie et qui n’en annonce pas', () => {
    renderPanel();
    const rain = screen.getByRole('region', { name: 'Précipitations' });
    expect(rain).toHaveTextContent(
      'À cette heure, AROME et ECMWF IFS annoncent de la pluie (0,2 mm ou plus) ; ARPEGE n’en annonce pas.',
    );
  });

  it('suit l’unité de vent choisie', () => {
    renderPanel({ windUnit: 'kt' });
    const wind = screen.getByRole('region', { name: 'Vent' });
    expect(wind).toHaveTextContent('kt');
    expect(wind).not.toHaveTextContent('km/h');
  });

  it('dit que la vérification locale est en cours, sans chiffre d’erreur', () => {
    renderPanel({ verification: LOADING });
    expect(screen.getByRole('region', { name: 'Température' })).toHaveTextContent(
      'vérification locale en cours',
    );
  });

  it('dit que la vérification locale est indisponible', () => {
    renderPanel({
      verification: { status: 'error', failure: { kind: 'network' } },
    });
    expect(screen.getByRole('region', { name: 'Température' })).toHaveTextContent(
      'vérification locale indisponible',
    );
  });

  it('donne l’erreur passée des deux modèles avec la provenance de la référence', () => {
    renderPanel({
      verification: ready([
        verification('ecmwf', 'temperature', 1.8),
        verification('arome', 'temperature', 1.1),
      ]),
    });
    const temperature = screen.getByRole('region', { name: 'Température' });
    const record = temperature.querySelector('[data-record]');
    expect(record).toHaveAttribute('data-record', 'known');
    expect(record).toHaveAttribute('data-provenance', 'observed');
    expect(record).toHaveTextContent('1,8 °C pour ECMWF IFS et de 1,1 °C pour AROME');
  });

  it('dit « estimé » quand la référence est une réanalyse', () => {
    renderPanel({
      verification: ready([
        verification('ecmwf', 'temperature', 1.2, { reference: 'estimated' }),
        verification('arome', 'temperature', 1.1, { reference: 'estimated' }),
      ]),
    });
    const record = screen
      .getByRole('region', { name: 'Température' })
      .querySelector('[data-record]');
    expect(record).toHaveAttribute('data-provenance', 'estimated');
  });

  it('ne donne aucune provenance à une phrase qui ne porte aucun chiffre d’erreur', () => {
    renderPanel({
      verification: ready([
        verification('ecmwf', 'temperature', 1.8),
        verification('arome', 'temperature', null),
      ]),
    });
    const record = screen
      .getByRole('region', { name: 'Température' })
      .querySelector('[data-record]');
    expect(record).toHaveAttribute('data-record', 'missing');
    expect(record).not.toHaveAttribute('data-provenance');
    expect(record).toHaveTextContent('Pas encore assez de jours de vérification');
  });

  it('n’affiche ni tableau ni erreur passée quand les modèles s’accordent', () => {
    const agree = bundleOf({
      arome: () => ({ temperature: 14, windSpeed: 12, precipitation: 0 }),
      arpege: () => ({ temperature: 14, windSpeed: 12, precipitation: 0 }),
    });
    renderPanel({ bundle: agree });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Température' })).toHaveTextContent(
      'Les modèles s’accordent à moins de 0,1 °C sur 24 h.',
    );
    expect(document.querySelector('[data-record]')).toBeNull();
  });

  it('dit qu’il n’y a rien à comparer quand un seul modèle répond', () => {
    renderPanel({ bundle: bundleOf({ arome: () => ({}) }) });
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.getByText(/Moins de deux modèles couvrent les prochaines heures/)).toBeVisible();
  });

  it('dit sur combien d’heures porte la comparaison', () => {
    renderPanel();
    expect(
      screen.getByText(/l’heure des 24 prochaines où les modèles s’écartent le plus/),
    ).toBeVisible();
  });

  it('n’avance aucune cause météorologique', () => {
    const { container } = renderPanel();
    // Le feuillet donne des chiffres et ce que la verification locale mesure, jamais un « parce que ».
    expect(container.textContent).not.toMatch(/parce que|à cause|car |en raison/i);
  });
});

describe('DivergencePanel, quand les modèles annoncent de la neige', () => {
  // 1,2 mm d'eau pour 0,84 cm de neige : toute l'eau est tombee en neige (0,7 cm par mm).
  const snowAt15 = (i: number, water: number): HourlyValues =>
    i === 15
      ? { precipitation: water, snowfall: water * 0.7, weatherCode: 73 }
      : { precipitation: 0, snowfall: 0 };
  const SNOWY = bundleOf({
    arome: (i) => ({ temperature: 14, windSpeed: 20, ...snowAt15(i, 1.2) }),
    ecmwf: (i) => ({ temperature: 14, windSpeed: 20, ...snowAt15(i, 0.4) }),
    arpege: () => ({ temperature: 14, windSpeed: 20, precipitation: 0, snowfall: 0 }),
  });

  it('dit précipitations, en millimètres d’eau, et explique les millimètres une fois', () => {
    renderPanel({ bundle: SNOWY });
    const rain = screen.getByRole('region', { name: 'Précipitations' });
    expect(rain).toHaveTextContent(
      'À cette heure, AROME et ECMWF IFS annoncent des précipitations (0,2 mm d’eau ou plus) ; ARPEGE n’en annonce pas.',
    );
    expect(rain).toHaveTextContent(
      'Plus fortes précipitations annoncées sur 24 h : 1,2 mm d’eau en une heure',
    );
    expect(screen.getAllByText(SNOW_WATER_NOTE)).toHaveLength(1);
  });

  it('garde les mots d’avant, sans la note, pour de la pluie', () => {
    renderPanel();
    expect(screen.queryByText(SNOW_WATER_NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Précipitations' })).toHaveTextContent(
      'annoncent de la pluie (0,2 mm ou plus)',
    );
  });
});
