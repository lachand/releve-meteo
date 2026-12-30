import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  resetMemoryQuickObservationsForTests,
  writeQuickObservations,
} from '../../data/cache/quickObservationsStore';
import type {
  ModelSnapshot,
  ObservedNature,
  QuickObservation,
} from '../../domain/quickObservation';
import type { ModelId, Place } from '../../domain/types';
import { useQuickObservations } from '../hooks/useQuickObservations';
import { QuickObservationsPanel } from './QuickObservationsPanel';

const plain = (text: string | null): string => (text ?? '').replace(/[\u00a0\u202f]/g, ' ');

const PLACE: Place = {
  id: 'lyon',
  name: 'Lyon',
  latitude: 45.7578,
  longitude: 4.832,
  elevation: 170,
  admin: 'Rhône',
  alias: null,
};

function snapshot(model: ModelId, precipitation: number | null): ModelSnapshot {
  return { model, precipitation, snowfall: 0, visibility: 20000, weatherCode: 1 };
}

function observation(
  day: number,
  nature: ObservedNature,
  models: readonly ModelSnapshot[],
  placeId = 'lyon',
): QuickObservation {
  const hour = `2026-10-${String(day).padStart(2, '0')}T16:00`;
  return { id: `${placeId}|${hour}`, placeId, takenAt: day, hour, nature, models };
}

function Harness() {
  const store = useQuickObservations();
  return <QuickObservationsPanel place={PLACE} store={store} />;
}

function seed(list: readonly QuickObservation[]): void {
  writeQuickObservations(list);
}

afterEach(() => {
  localStorage.clear();
  resetMemoryQuickObservationsForTests();
});

describe('QuickObservationsPanel', () => {
  it('sans observation : dit où noter, sans tableau ni liste', () => {
    render(<Harness />);
    expect(plain(screen.getByText(/^Aucune observation pour ce lieu/).textContent)).toContain(
      'onglet Aujourd’hui',
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText(/Gardé sur cet appareil et dans la sauvegarde/)).toBeTruthy();
  });

  it('avant 8 observations : « n sur 8 », rien n’est conclu, mais le tableau dit ce qui est compté', () => {
    seed([
      observation(3, 'rain', [snapshot('arome', 0.8), snapshot('arpege', 0)]),
      observation(2, 'dry', [snapshot('arome', 0.6), snapshot('arpege', 0)]),
      observation(1, 'rain', [snapshot('arome', null), snapshot('arpege', 0.4)]),
    ]);
    render(<Harness />);
    expect(
      plain(screen.getByText(/observations sur 8 avant de comparer les modèles/).textContent),
    ).toBe('3 observations sur 8 avant de comparer les modèles : rien n’est conclu d’ici là.');

    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual(['Modèle', 'Pluie', 'Sec', 'Brouillard', 'Neige', 'Non noté']);
    const rows = within(table).getAllByRole('row').slice(1);
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => plain(cell.textContent));
    // AROME : pluie 1 sur 1 (0,8 mm), sec 0 sur 1 (0,6 mm), une pluie non notée.
    expect(within(rows[0] as HTMLElement).getByRole('rowheader').textContent).toBe('AROME');
    expect(cells(rows[0] as HTMLElement)).toEqual(['1 sur 1', '0 sur 1', '–', '–', '1']);
    // ARPEGE : pluie 1 sur 2 (0,4 mm vu, 0 mm manqué), sec 1 sur 1.
    expect(within(rows[1] as HTMLElement).getByRole('rowheader').textContent).toBe('ARPEGE');
    expect(cells(rows[1] as HTMLElement)).toEqual(['1 sur 2', '1 sur 1', '–', '–', '0']);
  });

  it('dit la provenance en mots : vu par vous (observé), prévu par le modèle', () => {
    seed([observation(1, 'rain', [snapshot('arome', 0.8)])]);
    render(<Harness />);
    const region = screen.getByRole('region');
    expect(plain(region.previousElementSibling?.textContent ?? '')).toMatch(/observé/);
    expect(plain(region.previousElementSibling?.textContent ?? '')).toMatch(/prévu/);
    // Le « non noté » est expliqué : ni juste ni faux.
    expect(screen.getByText(/ce n’est ni juste ni faux/)).toBeTruthy();
  });

  it('liste les dernières observations avec, en mots, ce que valait chaque modèle', () => {
    seed([
      observation(3, 'rain', [
        snapshot('arome', 0.8),
        snapshot('arpege', 0),
        snapshot('ecmwf', null),
      ]),
    ]);
    render(<Harness />);
    const list = screen.getByRole('list', { name: 'Vos dernières observations' });
    const [item] = within(list).getAllByRole('listitem');
    expect(plain(item?.textContent ?? null)).toContain('samedi 3 octobre 2026, 16h : il pleut');
    expect(plain(item?.textContent ?? null)).toContain(
      'AROME : juste ; ARPEGE : faux ; ECMWF IFS : non noté',
    );
  });

  it('supprime une observation, au nom d’un bouton qui dit laquelle', () => {
    seed([
      observation(3, 'rain', [snapshot('arome', 0.8)]),
      observation(2, 'dry', [snapshot('arome', 0)]),
    ]);
    render(<Harness />);
    const button = screen.getByRole('button', {
      name: /^Supprimer l’observation du samedi 3 octobre 2026, 16h/,
    });
    fireEvent.click(button);
    expect(
      screen.queryByRole('button', { name: /Supprimer l’observation du samedi 3 octobre/ }),
    ).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('à 8 observations : nomme le modèle le plus souvent juste', () => {
    seed(
      Array.from({ length: 8 }, (_, index) =>
        observation(index + 1, 'rain', [snapshot('arome', 0.8), snapshot('arpege', 0)]),
      ),
    );
    render(<Harness />);
    expect(plain(screen.getByText(/a le plus souvent vu juste/).textContent)).toBe(
      'Sur 8 observations, AROME a le plus souvent vu juste : 8 sur 8.',
    );
  });

  it('ne montre que les observations du lieu', () => {
    seed([
      observation(3, 'rain', [snapshot('arome', 0.8)]),
      observation(2, 'rain', [snapshot('arome', 0.8)], 'ailleurs'),
    ]);
    render(<Harness />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(plain(screen.getByText(/^1 observation sur 8/).textContent)).toContain(
      '1 observation sur 8',
    );
  });
});
