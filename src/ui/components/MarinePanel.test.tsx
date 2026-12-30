import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { seaLevelOutlook, waveOutlook } from '../../domain/marine';
import type { MarineHourly } from '../../domain/marine';
import type { DatasetState } from '../hooks/useDataset';
import { MarinePanel } from './MarinePanel';

// 10 h 12 locales le 28 septembre 2026.
const NOW = new Date('2026-09-28T08:12:00Z');
const timeline = Array.from(
  { length: 60 },
  (_, i) => `2026-09-${28 + Math.floor((8 + i) / 24)}T${String((8 + i) % 24).padStart(2, '0')}:00`,
) as MarineHourly['timeline'];
const TABLE = 'Mer, toutes les trois heures';

/** Une marée de demi-journée, de 2 m d'amplitude : pleine mer à 11h, basse mer à 17h, etc. */
const TIDE = timeline.map((_, i) => Math.round(Math.sin((2 * Math.PI * i) / 12.4) * 200) / 100);

const SERIES: MarineHourly = {
  timeline,
  waveHeight: timeline.map((_, i) => (i === 7 ? null : 0.5 + (i % 5) * 0.4)),
  wavePeriod: timeline.map(() => 8),
  waveDirection: timeline.map(() => 270),
  swellHeight: timeline.map((_, i) => 0.3 + (i % 3) * 0.1),
  swellPeriod: timeline.map(() => 11),
  swellDirection: timeline.map(() => 250),
  windWaveHeight: timeline.map(() => 0.4),
  windWavePeriod: timeline.map(() => 4),
  windWaveDirection: timeline.map(() => 300),
  seaTemperature: timeline.map(() => 17.2),
  seaLevel: TIDE,
};

/** Ce qu'un document gardé avant J7 ou un service muet donne : aucune des nouvelles séries. */
const WAVES_ONLY: MarineHourly = {
  ...SERIES,
  swellHeight: [],
  swellPeriod: [],
  swellDirection: [],
  windWaveHeight: [],
  windWavePeriod: [],
  windWaveDirection: [],
  seaTemperature: [],
  seaLevel: [],
};

function ready(value: MarineHourly): DatasetState<MarineHourly> {
  return { status: 'ready', value, fetchedAt: 0, stale: false };
}

function panel(series: MarineHourly) {
  return render(
    <MarinePanel
      state={ready(series)}
      outlook={waveOutlook({ series, now: NOW })}
      seaLevel={seaLevelOutlook({ series, now: NOW })}
    />,
  );
}

describe('MarinePanel', () => {
  it('dit l etat de la mer, le pic, et donne la mer toutes les trois heures', () => {
    panel(SERIES);
    expect(screen.getByText(/^Mer (belle|agitée|ridée)/)).toBeInTheDocument();
    expect(screen.getByText(/^Pic des 48.prochaines heures/)).toBeInTheDocument();
    const table = within(screen.getByRole('region', { name: TABLE }));
    // Une ligne toutes les trois heures : l'heure sans hauteur reste un tiret, jamais 0.
    expect(table.getAllByRole('row').length).toBeGreaterThan(4);
    expect(table.getAllByText('O').length).toBeGreaterThan(0);
    expect(screen.getByText(/pas une mesure de bouée/)).toBeInTheDocument();
  });

  it('dit la houle, le clapot et la température de l eau, chacun marqué prévision', () => {
    panel(SERIES);
    const swell = screen.getByText(/^Houle de 0,\d m, période 11 s, venant du O ; clapot de 0,4 m/);
    expect(swell).toHaveAttribute('data-provenance', 'forecast');
    const water = screen.getByText(/^Température de l’eau en surface : 17/);
    expect(water).toHaveAttribute('data-provenance', 'forecast');
    expect(screen.getByText(/^Mer (belle|agitée|ridée)/)).toHaveAttribute(
      'data-provenance',
      'forecast',
    );
  });

  it('donne la houle et le clapot dans le tableau, un tiret pour une hauteur absente', () => {
    panel({ ...SERIES, swellHeight: SERIES.swellHeight.map((_, i) => (i === 5 ? null : 0.4)) });
    const table = within(screen.getByRole('region', { name: TABLE }));
    expect(table.getByRole('columnheader', { name: 'Houle' })).toBeInTheDocument();
    expect(table.getByRole('columnheader', { name: 'Clapot' })).toBeInTheDocument();
    // Les lignes sont celles de 10h, 13h, 16h... : la case 5 (13h) est la seconde ligne de données.
    const rows = table.getAllByRole('row');
    expect(within(rows[2] as HTMLElement).getAllByText('–').length).toBeGreaterThan(0);
    expect(within(rows[1] as HTMLElement).queryAllByText('–')).toHaveLength(0);
  });

  it('chaque valeur du tableau porte sa provenance de prévision', () => {
    panel(SERIES);
    const cells = screen
      .getByRole('region', { name: TABLE })
      .querySelectorAll<HTMLElement>('td[data-donnee]');
    expect(cells.length).toBeGreaterThan(20);
    for (const cell of cells) {
      expect(cell).toHaveAttribute('data-provenance', 'forecast');
    }
  });

  it('dit la marée : la mer monte ou descend, et les prochaines pleines et basses mers', () => {
    panel(SERIES);
    const sentence = screen.getByText(/^La mer (monte|descend) : niveau actuel/);
    expect(sentence).toHaveAttribute('data-provenance', 'forecast');
    const list = screen.getByRole('list', { name: 'Prochaines pleines et basses mers' });
    expect(list).toHaveAttribute('data-provenance', 'forecast');
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Pleine mer lundi vers 11h : +2,0 m');
    expect(items[1]).toHaveTextContent('Basse mer lundi vers 17h : \u22122,0 m');
    // Une journée de marées suffit : la liste ne s'allonge pas sur quarante-huit heures.
    expect(items).toHaveLength(4);
    const table = within(screen.getByRole('region', { name: TABLE }));
    expect(table.getByRole('columnheader', { name: 'Niveau' })).toBeInTheDocument();
  });

  it('dit la réserve du niveau et l heure approximative des pleines et basses mers', () => {
    panel(SERIES);
    expect(screen.getByText(/annuaire des marées du SHOM/)).toBeInTheDocument();
    expect(screen.getByText(/à une heure près/)).toBeInTheDocument();
    expect(screen.getByText(/La houle vient de loin/)).toBeInTheDocument();
    expect(screen.getByText(/grille d’environ 8 km/)).toBeInTheDocument();
  });

  it('ne parle pas de marée quand le niveau varie à peine, et le dit', () => {
    const calm = {
      ...SERIES,
      seaLevel: TIDE.map((level) => Math.round(level * 0.1 * 100) / 100),
    };
    panel(calm);
    const sentence = screen.getByText(
      /^Le niveau de la mer ne varie que de 0,\d\d m sur 48.heures/,
    );
    expect(sentence).toHaveTextContent('pas de marée sensible ici');
    expect(sentence).toHaveAttribute('data-provenance', 'forecast');
    expect(screen.queryByRole('list', { name: 'Prochaines pleines et basses mers' })).toBeNull();
    const table = within(screen.getByRole('region', { name: TABLE }));
    expect(table.queryByRole('columnheader', { name: 'Niveau' })).toBeNull();
    // La réserve du niveau reste dite, mais pas l'heure de marées qu'on ne donne pas.
    expect(screen.getByText(/annuaire des marées du SHOM/)).toBeInTheDocument();
    expect(screen.queryByText(/à une heure près/)).toBeNull();
  });

  it('dit ce que le service ne fournit pas, sans le donner pour nul', () => {
    panel(WAVES_ONLY);
    expect(
      screen.getByText(
        'Non fourni par le service pour ce point : la houle, le clapot, la température de l’eau et le niveau de la mer.',
      ),
    ).toBeInTheDocument();
    // Rien de ce qui manque n'est affiché, ni sa colonne, ni sa réserve.
    const table = within(screen.getByRole('region', { name: TABLE }));
    expect(table.queryByRole('columnheader', { name: 'Houle' })).toBeNull();
    expect(table.queryByRole('columnheader', { name: 'Niveau' })).toBeNull();
    expect(screen.queryByText(/^Houle/)).toBeNull();
    expect(screen.queryByText(/^Température de l’eau/)).toBeNull();
    expect(screen.queryByText(/La houle vient de loin/)).toBeNull();
    expect(screen.queryByText(/grille d’environ 8 km/)).toBeNull();
    expect(screen.queryByText(/annuaire des marées/)).toBeNull();
    // Les vagues, elles, restent dites.
    expect(screen.getByText(/^Mer (belle|agitée|ridée)/)).toBeInTheDocument();
  });

  it('ne dit rien de manquant quand tout est fourni', () => {
    panel(SERIES);
    expect(screen.queryByText(/Non fourni par le service/)).toBeNull();
  });

  it('montre un tiret pour une hauteur ou une periode absente', () => {
    const sparse: MarineHourly = {
      ...SERIES,
      waveHeight: SERIES.waveHeight.map((_, i) => (i === 3 ? 1.2 : i === 0 ? null : 0.9)),
      wavePeriod: [],
      waveDirection: [],
    };
    panel(sparse);
    const table = within(screen.getByRole('region', { name: TABLE }));
    expect(table.getAllByText('–').length).toBeGreaterThan(0);
  });

  it('dit pourquoi il n y a rien a montrer', () => {
    const { rerender } = render(
      <MarinePanel state={{ status: 'loading' }} outlook={null} seaLevel={null} />,
    );
    expect(screen.getByText('Lecture des vagues…')).toBeInTheDocument();
    rerender(
      <MarinePanel
        state={{ status: 'error', failure: { kind: 'network' } }}
        outlook={null}
        seaLevel={null}
      />,
    );
    expect(screen.getByText('Vagues indisponibles pour l’instant.')).toBeInTheDocument();
    rerender(<MarinePanel state={ready(SERIES)} outlook={null} seaLevel={null} />);
    expect(screen.getByText(/trop à l’intérieur des terres/)).toBeInTheDocument();
  });

  it('annonce une hauteur actuelle inconnue sans l inventer', () => {
    const series: MarineHourly = {
      ...SERIES,
      waveHeight: SERIES.waveHeight.map((_, i) => (i === 2 ? null : 1)),
    };
    panel(series);
    const unknown = screen.getByText('Hauteur actuelle inconnue.');
    // Une phrase sans chiffre ne se donne pas pour une prévision.
    expect(unknown).not.toHaveAttribute('data-provenance');
  });
});
