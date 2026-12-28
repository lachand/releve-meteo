import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { VerificationReference, VerificationReport } from '../../data/clients/verification';
import type { BaselineData, DayPair, DaySummary } from '../../domain/baselines';
import type { ClimateDaily } from '../../domain/normals';
import { MISSING } from '../format';
import type { DatasetState } from '../hooks/useDataset';
import { BaselinePanel } from './BaselinePanel';

const sept = (n: number): string => `2026-09-${String(n).padStart(2, '0')}`;
const WINDOW = { startDate: sept(2), endDate: sept(13) };

/** Douze jours : reel 20 + i, modele a 0,5 pres, veille a 1 degre, la veille du premier jour comprise. */
function temperatureDays(count = 12): { pairs: DayPair[]; reference: DaySummary[] } {
  const pairs = Array.from({ length: count }, (_, i): DayPair => ({
    date: sept(2 + i),
    forecast: 20.5 + i,
    observed: 20 + i,
  }));
  const reference = Array.from({ length: 13 }, (_, j): DaySummary => ({
    date: sept(1 + j),
    value: 19 + j,
  }));
  return { pairs, reference };
}

const OBSERVED_RAIN = [2, 0, 5, 0, 0, 1, 0, 0, 0.3, 0, 12, 0];
const FORECAST_RAIN = [1.2, 0, 0, 3, 0, 1, 0, 0, 0, 0, 9, 0];

function rainDays(): { pairs: DayPair[]; reference: DaySummary[] } {
  return {
    pairs: OBSERVED_RAIN.map((observed, i) => ({
      date: sept(2 + i),
      forecast: FORECAST_RAIN[i] ?? 0,
      observed,
    })),
    reference: [
      { date: sept(1), value: 0 },
      ...OBSERVED_RAIN.map((value, i) => ({ date: sept(2 + i), value })),
    ],
  };
}

function data(over: { readonly temperatureDays?: number } = {}): BaselineData {
  const temperature = temperatureDays(over.temperatureDays);
  const rain = rainDays();
  return {
    references: [
      { kind: 'tempMax', provenance: 'observed', window: WINDOW, days: temperature.reference },
      { kind: 'tempMin', provenance: 'observed', window: WINDOW, days: temperature.reference },
      { kind: 'wind', provenance: 'estimated', window: WINDOW, days: temperature.reference },
      { kind: 'rain', provenance: 'estimated', window: WINDOW, days: rain.reference },
    ],
    models: [
      { model: 'icon_d2', kind: 'tempMax', days: temperature.pairs },
      { model: 'arome', kind: 'tempMax', days: temperature.pairs },
      { model: 'arome', kind: 'tempMin', days: temperature.pairs },
      { model: 'arome', kind: 'wind', days: temperature.pairs },
      { model: 'arome', kind: 'rain', days: rain.pairs },
    ],
  };
}

const TEMPERATURE_REFERENCE: VerificationReference = {
  variable: 'temperature',
  provenance: 'observed',
  window: WINDOW,
  station: {
    station: {
      id: '07480',
      name: 'Lyon - Bron',
      latitude: 45.72,
      longitude: 4.94,
      elevation: 200,
    },
    distanceKm: 3.2,
    elevationDelta: -14,
  },
};

const references: VerificationReference[] = [
  TEMPERATURE_REFERENCE,
  { variable: 'wind', provenance: 'estimated', window: WINDOW, station: null },
  { variable: 'precipitation', provenance: 'estimated', window: WINDOW, station: null },
];

function readyState(baselines: BaselineData): DatasetState<VerificationReport> {
  return {
    status: 'ready',
    value: { verifications: [], references, observedUntil: null, baselines },
    fetchedAt: 0,
    stale: false,
  };
}

/** 25 annees de septembre : maxima 18, minima 8, la normale du jour est lisible. */
function septemberClimate(): ClimateDaily {
  const dates: string[] = [];
  for (let year = 1996; year < 2021; year += 1) {
    for (let day = 1; day <= 30; day += 1) {
      dates.push(`${year}-09-${String(day).padStart(2, '0')}`);
    }
  }
  return { dates, tempMax: dates.map(() => 18), tempMin: dates.map(() => 8) };
}

function rowOf(table: HTMLElement, name: string): HTMLElement {
  const row = within(table).getByRole('rowheader', { name }).closest('tr');
  if (row === null) {
    throw new Error(`ligne ${name} introuvable`);
  }
  return row;
}

describe('BaselinePanel, les etats', () => {
  it('ne rend rien tant que rien n est demande', () => {
    const { container } = render(<BaselinePanel state={{ status: 'idle' }} climate={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('annonce la lecture en cours, sans rien chiffrer', () => {
    const { container } = render(<BaselinePanel state={{ status: 'loading' }} climate={null} />);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByText(/Rapprochement des prévisions passées/)).toBeInTheDocument();
    expect(container.querySelector('[data-donnee]')).toBeNull();
  });

  it('dit l indisponibilite du service quand la verification echoue', () => {
    render(
      <BaselinePanel state={{ status: 'error', failure: { kind: 'network' } }} climate={null} />,
    );
    expect(screen.getByText(/Comparaison indisponible/)).toBeInTheDocument();
    // Le feuillet voisin annonce deja l'echec de la meme lecture : celui-ci ne l'annonce pas une seconde fois.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('dit qu il n y a pas assez de donnees quand aucune grandeur n est comparable', () => {
    render(<BaselinePanel state={readyState({ references: [], models: [] })} climate={null} />);
    expect(screen.getByText(/Pas encore assez de données appariées/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('BaselinePanel, les tableaux', () => {
  it('explique la regle, dit la limite de l echantillon, et nomme les quatre grandeurs', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    expect(
      screen.getByText(/elle se lit à côté de ce que donnerait une règle/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Une erreur moyenne sur au plus 30 jours/)).toBeInTheDocument();
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles[0]).toMatch(/^Température maximale du jour\s+erreur moyenne en °C$/);
    expect(titles[1]).toMatch(/^Température minimale du jour/);
    expect(titles[2]).toMatch(/^Vent moyen du jour\s+erreur moyenne en km\/h$/);
    expect(titles[3]).toMatch(/^Pluie\s: jours de pluie ou secs bien annoncés$/);
  });

  it('met l erreur du modele a cote de la veille et de la normale, sur les memes jours', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    const table = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, température maximale du jour',
    });
    const arome = rowOf(table, 'AROME');
    const cells = within(arome).getAllByRole('cell');
    // Modele 0,5 ; veille 1,0 ; normale |20 + i - 18| de 2 a 13, moyenne 7,5 ; 12 jours.
    expect(
      cells.map((cell) => cell.textContent?.replace(/\s*\(la meilleure de la ligne\)/, '')),
    ).toEqual(['0,5', '1,0', '7,5', '12']);
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual([
      'Modèle',
      'Erreur du modèle',
      'Demain comme aujourd’hui',
      'Normale 1991-2020',
      'Jours',
    ]);
  });

  it('souligne la plus basse de la ligne, et le dit aux lecteurs d ecran', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    const table = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, température maximale du jour',
    });
    const cells = within(rowOf(table, 'AROME')).getAllByRole('cell');
    expect(cells[0]).toHaveAttribute('data-best', 'true');
    expect(cells[0]).toHaveTextContent('(la meilleure de la ligne)');
    expect(cells[1]).not.toHaveAttribute('data-best');
    expect(cells[2]).not.toHaveAttribute('data-best');
  });

  it('range les modeles dans l ordre du catalogue, le plus fin d abord', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    const table = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, température maximale du jour',
    });
    const names = within(table)
      .getAllByRole('rowheader')
      .map((header) => header.textContent);
    expect(names).toEqual(['AROME', 'ICON-D2']);
  });

  it('porte la provenance de la reference sur chaque chiffre affiche, mesure ou estimation', () => {
    const { container } = render(
      <BaselinePanel state={readyState(data())} climate={septemberClimate()} />,
    );
    const figures = container.querySelectorAll('[data-donnee]');
    expect(figures.length).toBeGreaterThan(15);
    for (const figure of figures) {
      expect(['observed', 'estimated']).toContain(figure.getAttribute('data-provenance'));
    }
    // Temperature : la station (observe). Vent et pluie : la reanalyse (estime).
    const temperature = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, température maximale du jour',
    });
    expect(temperature.querySelectorAll('[data-donnee]')).not.toHaveLength(0);
    for (const figure of temperature.querySelectorAll('[data-donnee]')) {
      expect(figure).toHaveAttribute('data-provenance', 'observed');
    }
    const wind = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, vent moyen du jour',
    });
    for (const figure of wind.querySelectorAll('[data-donnee]')) {
      expect(figure).toHaveAttribute('data-provenance', 'estimated');
    }
  });

  it("previent que la reanalyse avantage ECMWF, des qu'une grandeur est comparee a elle", () => {
    const { rerender } = render(
      <BaselinePanel state={readyState(data())} climate={septemberClimate()} />,
    );
    expect(
      screen.getByText(/elle avantage ECMWF et pénalise les modèles fins/),
    ).toBeInTheDocument();
    // Toutes les grandeurs mesurees par la station : rien a prevenir.
    const base = data();
    rerender(
      <BaselinePanel
        state={readyState({
          references: base.references.map((entry) => ({ ...entry, provenance: 'observed' })),
          models: base.models,
        })}
        climate={septemberClimate()}
      />,
    );
    expect(screen.queryByText(/elle avantage ECMWF/)).toBeNull();
  });

  it('dit contre quoi tout est compare, avec sa provenance', () => {
    const { container } = render(
      <BaselinePanel state={readyState(data())} climate={septemberClimate()} />,
    );
    const items = container.querySelectorAll('li[data-provenance]');
    expect(items[0]).toHaveAttribute('data-provenance', 'observed');
    expect(items[0]?.textContent).toMatch(
      /^Référence\s: mesures de la station Lyon - Bron \(3,2 km, \u221214 m\)/,
    );
    expect(items[2]).toHaveAttribute('data-provenance', 'estimated');
    expect(items[2]?.textContent).toContain('réanalyse ERA5, une estimation et non une mesure');
  });

  it('ne chiffre pas un modele qui n a pas assez de jours : « en collecte », jamais un zero', () => {
    render(
      <BaselinePanel
        state={readyState(data({ temperatureDays: 7 }))}
        climate={septemberClimate()}
      />,
    );
    const table = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, température maximale du jour',
    });
    const arome = rowOf(table, 'AROME');
    expect(arome).toHaveTextContent('en collecte : 7 jours comparables sur 10 au moins');
    // Le seul chiffre de la ligne est le nombre de jours : aucune erreur n'est annoncee.
    expect(arome.querySelectorAll('[data-donnee]')).toHaveLength(1);
    expect(arome.querySelector('[data-donnee]')).toHaveTextContent('7');
  });

  it('garde le modele et la veille, et dit la normale indisponible, quand le climat n est pas charge', () => {
    render(<BaselinePanel state={readyState(data())} climate={null} />);
    const table = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, température maximale du jour',
    });
    const cells = within(rowOf(table, 'AROME')).getAllByRole('cell');
    expect(
      cells.map((cell) => cell.textContent?.replace(/\s*\(la meilleure de la ligne\)/, '')),
    ).toEqual(['0,5', '1,0', MISSING, '12']);
    expect(
      screen.getAllByText(/La normale de ce lieu n’est pas chargée pour l’instant/)[0],
    ).toBeInTheDocument();
  });

  it('ne montre aucune normale pour le vent, et le dit', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    const table = screen.getByRole('region', {
      name: 'Erreur du modèle et des règles simples, vent moyen du jour',
    });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Modèle', 'Erreur du modèle', 'Demain comme aujourd’hui', 'Jours']);
    expect(screen.getByText(/Pas de normale pour le vent/)).toBeInTheDocument();
  });

  it('compte la pluie en jours bien annonces, « N sur M », avec la regle la plus frequente', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    const table = screen.getByRole('region', {
      name: 'Jours bien annoncés par le modèle et par les règles simples, pluie',
    });
    const cells = within(rowOf(table, 'AROME')).getAllByRole('cell');
    expect(
      cells.map((cell) =>
        cell.textContent?.replace(/\s*\(la meilleure de la ligne\)/, '').replace(/\u00a0/g, ' '),
      ),
    ).toEqual(['10 sur 12', '4 sur 12', '« sec » : 8 sur 12', '12 (dont 4 de pluie)']);
    expect(cells[0]).toHaveAttribute('data-best', 'true');
    expect(screen.getByText(/Un jour est « de pluie » à partir de 1 mm/)).toBeInTheDocument();
    expect(screen.getByText(/connaît d’avance les jours qu’elle devine/)).toBeInTheDocument();
  });

  it('dit quel cas de pluie manque, plutot que de comparer sur trop peu de jours de pluie', () => {
    const base = data();
    const dry = OBSERVED_RAIN.map((_, i) => ({
      date: sept(2 + i),
      forecast: 0,
      observed: i < 2 ? 3 : 0,
    }));
    render(
      <BaselinePanel
        state={readyState({
          references: base.references,
          models: base.models.map((entry) =>
            entry.kind === 'rain' ? { ...entry, days: dry } : entry,
          ),
        })}
        climate={septemberClimate()}
      />,
    );
    const table = screen.getByRole('region', {
      name: 'Jours bien annoncés par le modèle et par les règles simples, pluie',
    });
    expect(rowOf(table, 'AROME')).toHaveTextContent(
      /en collecte : 2 jours de pluie et 10 jours secs sur 12, il en faut 3 au moins de chaque/,
    );
  });

  it('rend des regions au clavier, avec une legende pour les lecteurs d ecran', () => {
    render(<BaselinePanel state={readyState(data())} climate={septemberClimate()} />);
    for (const region of screen.getAllByRole('region')) {
      expect(region).toHaveAttribute('tabindex', '0');
    }
    expect(screen.getAllByRole('table')).toHaveLength(4);
    for (const table of screen.getAllByRole('table')) {
      expect(table.querySelector('caption')).not.toBeNull();
    }
  });
});
