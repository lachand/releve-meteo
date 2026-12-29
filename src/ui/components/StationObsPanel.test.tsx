import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ObsCandidate, StationObsData, StationReading } from '../../domain/stationObs';
import type { HttpFailure } from '../../data/clients/http';
import type { DatasetState } from '../hooks/useDataset';
import { MISSING } from '../format';
import {
  STATION_OBS_KELVIN_NOTE,
  STATION_OBS_LOADING,
  STATION_OBS_NO_KEY,
  STATION_OBS_SOURCE_NOTE,
  STATION_OBS_STALE_NOTE,
  STATION_OBS_TEMPERATURE_MISSING,
  STATION_OBS_TITLE,
} from '../stationObsPresentation';
import { StationObsNoKey, StationObsPanel } from './StationObsPanel';

const NBSP = '\u00a0';
/** Le texte que Testing Library compare : ses espaces insecables y sont deja des espaces. */
const plain = (value: string): string => value.replace(/\u00a0/g, ' ');
const MINUTE = 60_000;
const NOW = new Date('2026-09-28T13:27:00Z');

const BRON: ObsCandidate = {
  id: '69029001',
  name: 'LYON-BRON',
  latitude: 45.7278,
  longitude: 4.9442,
  altitude: 198,
  distanceKm: 9.3,
};

function reading(overrides: Partial<StationReading> = {}): StationReading {
  return {
    validityMs: NOW.getTime() - 30 * MINUTE,
    soil: { cm10: 15.6, cm20: 15.1, cm50: 14.9, cm100: 14.2 },
    groundState: 1,
    snowDepthMetres: 0,
    ...overrides,
  };
}

function data(overrides: Partial<StationObsData> = {}): StationObsData {
  return {
    radiusKm: 50,
    nearby: 2,
    passedOver: 0,
    found: { station: BRON, reading: reading() },
    ...overrides,
  };
}

function ready(value: StationObsData, stale = false): DatasetState<StationObsData> {
  return { status: 'ready', value, fetchedAt: NOW.getTime(), stale };
}

function show(state: DatasetState<StationObsData>, elevation = 170, onOpenSettings = vi.fn()) {
  render(
    <StationObsPanel
      state={state}
      now={NOW}
      elevation={elevation}
      onOpenSettings={onOpenSettings}
    />,
  );
  return onOpenSettings;
}

describe('StationObsPanel : une station qui mesure', () => {
  it('nomme la station, sa distance et son altitude, et dit l’age de la mesure', () => {
    show(ready(data()));
    expect(screen.getByRole('heading', { level: 3, name: STATION_OBS_TITLE })).toBeInTheDocument();
    expect(screen.getByText(/LYON-BRON \(station 69029001\), à 9,3/)).toBeInTheDocument();
    expect(screen.getByText(/28.m plus haut que le lieu/)).toBeInTheDocument();
    expect(screen.getByText(plain(`Mesure de 14h57, il y a 30${NBSP}min.`))).toBeInTheDocument();
  });

  it('montre les quatre temperatures du sol, chacune avec la provenance « observed »', () => {
    show(ready(data()));
    const table = screen.getByRole('table', { name: 'Température du sol mesurée, par profondeur' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(5);
    expect(within(rows[1] as HTMLElement).getByRole('rowheader')).toHaveTextContent(
      plain(`10${NBSP}cm`),
    );
    const cells = within(table).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      `15,6${NBSP}°C`,
      `15,1${NBSP}°C`,
      `14,9${NBSP}°C`,
      `14,2${NBSP}°C`,
    ]);
    for (const cell of cells) {
      expect(cell).toHaveAttribute('data-donnee');
      expect(cell).toHaveAttribute('data-provenance', 'observed');
    }
  });

  it('cite l’etat du sol et la neige publies, en provenance « observed »', () => {
    show(
      ready(
        data({
          found: { station: BRON, reading: reading({ groundState: 4, snowDepthMetres: 0.42 }) },
        }),
      ),
    );
    expect(
      screen.getByText('État du sol : surface du sol gelée (code 4 de Météo-France).'),
    ).toHaveAttribute('data-provenance', 'observed');
    expect(screen.getByText(plain(`Neige au sol : 42${NBSP}cm.`))).toHaveAttribute(
      'data-provenance',
      'observed',
    );
  });

  it('cite un zero de neige publie sans le dire mesure de « pas de neige » de lui-meme', () => {
    show(ready(data()));
    expect(
      screen.getByText(plain(`Neige au sol : aucune, la station publie 0${NBSP}cm.`)),
    ).toBeInTheDocument();
  });

  it('ne montre aucune donnee sans provenance', () => {
    const { container } = render(
      <StationObsPanel state={ready(data())} now={NOW} elevation={170} onOpenSettings={vi.fn()} />,
    );
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
    expect(container.querySelectorAll('[data-donnee][data-provenance="observed"]').length).toBe(4);
    expect(container.querySelectorAll('[data-provenance="forecast"]')).toHaveLength(0);
  });

  it('dit les valeurs absentes « non mesurees » : un tiret dans le tableau, jamais zero', () => {
    show(
      ready(
        data({
          found: {
            station: BRON,
            reading: reading({
              soil: { cm10: 15.6, cm20: null, cm50: null, cm100: null },
              groundState: null,
              snowDepthMetres: null,
            }),
          },
        }),
      ),
    );
    const cells = within(screen.getByRole('table')).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      `15,6${NBSP}°C`,
      MISSING,
      MISSING,
      MISSING,
    ]);
    expect(screen.getByText('État du sol : non indiqué par cette station.')).toBeInTheDocument();
    expect(screen.getByText('Neige au sol : non mesurée par cette station.')).toBeInTheDocument();
  });

  it('dit « non mesuree » plutot qu’un tableau vide quand aucune temperature n’est publiee', () => {
    show(
      ready(
        data({
          found: {
            station: BRON,
            reading: reading({
              soil: { cm10: null, cm20: null, cm50: null, cm100: null },
              snowDepthMetres: 0.2,
            }),
          },
        }),
      ),
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText(STATION_OBS_TEMPERATURE_MISSING)).toBeInTheDocument();
    expect(screen.queryByText(STATION_OBS_KELVIN_NOTE)).toBeNull();
    expect(screen.getByText(plain(`Neige au sol : 20${NBSP}cm.`))).toBeInTheDocument();
  });

  it('dit les stations plus proches passees, et une mesure ancienne', () => {
    show(
      ready(
        data({
          passedOver: 1,
          found: { station: BRON, reading: reading({ validityMs: NOW.getTime() - 100 * MINUTE }) },
        }),
      ),
    );
    expect(
      screen.getByText(/Une station plus proche n’a pas de mesure récente/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Mesure ancienne : la station publie une mesure par heure/),
    ).toBeInTheDocument();
  });

  it('ne calcule pas d’ecart d’altitude pour un lieu d’altitude inconnue', () => {
    show(ready(data()), 0);
    expect(screen.getByText(/LYON-BRON/).textContent).not.toMatch(/plus haut|plus bas/);
  });

  it('cite la source, la licence et la conversion des kelvins ; et la copie enregistree quand elle est perimee', () => {
    show(ready(data(), true));
    expect(screen.getByText(STATION_OBS_SOURCE_NOTE)).toBeInTheDocument();
    expect(screen.getByText(STATION_OBS_KELVIN_NOTE)).toBeInTheDocument();
    expect(screen.getByText(STATION_OBS_STALE_NOTE)).toBeInTheDocument();
  });

  it('n’annonce pas de copie perimee quand la lecture est fraiche', () => {
    show(ready(data(), false));
    expect(screen.queryByText(STATION_OBS_STALE_NOTE)).toBeNull();
  });
});

describe('StationObsPanel : pas de mesure a montrer', () => {
  it('dit qu’aucune station n’est dans le rayon', () => {
    show(ready(data({ nearby: 0, found: null })));
    expect(
      screen.getByText(
        plain(`Aucune station du réseau de Météo-France à moins de 50${NBSP}km de ce lieu.`),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('dit que les stations lues n’ont pas de mesure du sol ni de la neige', () => {
    show(ready(data({ nearby: 2, passedOver: 2, found: null })));
    expect(
      screen.getByText(
        /Les 2 stations du réseau de Météo-France à moins de 50.km n’ont pas de mesure récente/,
      ),
    ).toBeInTheDocument();
  });

  it('ne montre pas une mesure gardee devenue trop vieille, et dit pourquoi', () => {
    show(
      ready(
        data({
          found: {
            station: BRON,
            reading: reading({ validityMs: NOW.getTime() - 4 * 60 * MINUTE }),
          },
        }),
      ),
    );
    expect(screen.getByText(/La dernière mesure de LYON-BRON date de 4.h/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText(/Neige au sol/)).toBeNull();
  });
});

describe('StationObsPanel : lecture en cours et echecs', () => {
  it('dit la lecture en cours', () => {
    show({ status: 'loading' });
    expect(screen.getByText(STATION_OBS_LOADING)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: STATION_OBS_TITLE })).toBeInTheDocument();
  });

  it('dit la lecture en cours avant meme qu’elle ait demarre (etat « idle »)', () => {
    show({ status: 'idle' });
    expect(screen.getByText(STATION_OBS_LOADING)).toBeInTheDocument();
  });

  it('offre les reglages quand la cle est refusee ou sans abonnement, et l’ouvre au clic', () => {
    for (const status of [401, 403]) {
      const failure: HttpFailure = { kind: 'malformed', detail: `HTTP ${status}` };
      const onOpenSettings = show({ status: 'error', failure });
      fireEvent.click(screen.getByRole('button', { name: 'Régler la clé' }));
      expect(onOpenSettings).toHaveBeenCalledTimes(1);
      document.body.innerHTML = '';
    }
  });

  it('dit une panne sans offrir les reglages', () => {
    show({ status: 'error', failure: { kind: 'server_error', status: 503 } });
    expect(screen.getByText(/erreur 503/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('StationObsNoKey', () => {
  it('explique ce que la cle permet, ne demande rien, et ouvre les reglages', () => {
    const onOpenSettings = vi.fn();
    render(<StationObsNoKey onOpenSettings={onOpenSettings} />);
    expect(screen.getByText(STATION_OBS_NO_KEY)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Régler la clé' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });
});
