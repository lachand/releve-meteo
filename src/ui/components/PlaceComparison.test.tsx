import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { openValues } from '../../../tests/chartValues';
import type { ComparisonHour } from '../../domain/dayDigest';
import type { ModelId, Place } from '../../domain/types';
import type { FavouriteSnapshot } from '../hooks/useFavouriteSnapshots';
import { modelsSentence } from '../comparisonPresentation';
import { SNOW_WATER_NOTE } from '../precipitationPresentation';
import { PlaceComparison } from './PlaceComparison';

function place(name: string, alias: string | null = null): Place {
  return { id: name, name, latitude: 45, longitude: 5, elevation: 100, admin: null, alias };
}

function hours(models: readonly ModelId[]): ComparisonHour[] {
  return models.map((model, index) => ({
    time: `2026-09-28T${String(10 + index).padStart(2, '0')}:00`,
    temperature: 15 + index,
    precipitation: index === 1 ? null : 0,
    snowfall: index === 1 ? null : 0,
    weatherCode: index === 1 ? null : 1,
    model,
  }));
}

/** Un lieu de montagne : de la neige annoncee a chaque heure, 1,4 mm d'eau pour 1 cm de neige. */
function snowHours(models: readonly ModelId[]): ComparisonHour[] {
  return models.map((model, index) => ({
    time: `2026-09-28T${String(10 + index).padStart(2, '0')}:00`,
    temperature: -2 + index,
    precipitation: 1.4,
    snowfall: 1,
    weatherCode: 73,
    model,
  }));
}

function ready(name: string, models: readonly ModelId[], alias: string | null = null) {
  return {
    place: place(name, alias),
    status: 'ready',
    model: models[0] ?? null,
    manual: false,
    digest: null,
    point: null,
    hours: hours(models),
  } satisfies FavouriteSnapshot;
}

const LYON = ready('Lyon', ['arome', 'arome']);
const CHAMONIX = { ...ready('Chamonix', ['arome', 'arome']), hours: snowHours(['arome', 'arome']) };
const BREST = ready('Brest', ['arome', 'arpege'], 'Chez nous');
const NICE = ready('Nice', ['arome_france', 'arome_france']);

describe('modelsSentence', () => {
  it('nomme chaque modele une fois, dans l ordre ou ils se succedent', () => {
    expect(modelsSentence(hours(['arome', 'arome', 'arpege']))).toBe('AROME puis ARPEGE');
    expect(modelsSentence(hours(['arome', 'arome']))).toBe('AROME');
    expect(modelsSentence([])).toBe('');
  });
});

describe('PlaceComparison', () => {
  it('attend deux lieux dont la prevision est chargee', () => {
    const { rerender } = render(
      <PlaceComparison
        snapshots={[LYON, { place: place('Pau'), status: 'loading' }]}
        activePlaceId="Lyon"
      />,
    );
    expect(screen.getByText(/dès que la prévision de deux lieux est chargée/)).toBeInTheDocument();
    rerender(
      <PlaceComparison
        snapshots={[LYON, { place: place('Pau'), status: 'error' }, { ...NICE, hours: [] }]}
        activePlaceId="Lyon"
      />,
    );
    expect(screen.getByText(/dès que la prévision de deux lieux est chargée/)).toBeInTheDocument();
  });

  it('compare le lieu ouvert au suivant, et nomme le modele de chacun, sans le cacher', () => {
    render(<PlaceComparison snapshots={[BREST, LYON, NICE]} activePlaceId="Lyon" />);
    const legend = within(screen.getByRole('list', { name: 'Légende' }));
    expect(legend.getAllByRole('listitem')[0]).toHaveTextContent(
      'Lyon, trait plein : prévision AROME',
    );
    expect(legend.getAllByRole('listitem')[1]).toHaveTextContent(
      'Chez nous, trait tireté : prévision AROME puis ARPEGE',
    );
    expect(
      screen.getByRole('img', { name: /^Température, Lyon et Chez nous, 48 heures$/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /^Pluie par heure, Lyon et Chez nous/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/une partie de l’écart peut venir de deux modèles différents/),
    ).toBeInTheDocument();
  });

  it('donne, sous « Voir les valeurs » de chaque graphique, les deux lieux et le modèle de chacun', async () => {
    render(<PlaceComparison snapshots={[LYON, BREST]} activePlaceId="Lyon" />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await openValues('Température');
    const table = screen.getByRole('table', {
      name: /Température, Lyon et Chez nous, 48 heures \(prévue\)/,
    });
    const second = within(table).getAllByRole('row')[2] as HTMLElement;
    // 11 h : Lyon 16 °C selon AROME, Chez nous 16 °C selon ARPEGE (le modèle change d'une heure à l'autre).
    expect(
      within(second)
        .getAllByRole('cell')
        .map((cell) => cell.textContent?.replace(/\u00a0/g, ' ')),
    ).toEqual(['16,0 °C', 'AROME', '16,0 °C', 'ARPEGE']);
    // La pluie a son propre tableau, et une heure sans valeur y reste un tiret.
    await openValues('Pluie');
    const rain = screen.getByRole('table', { name: /Pluie par heure, Lyon et Chez nous/ });
    expect(
      within(within(rain).getAllByRole('row')[2] as HTMLElement).getAllByRole('cell')[0],
    ).toHaveTextContent('–');
  });

  it('laisse choisir les deux lieux, sans jamais comparer un lieu a lui-meme', async () => {
    const user = userEvent.setup();
    render(<PlaceComparison snapshots={[LYON, BREST, NICE]} activePlaceId="Lyon" />);
    const second = screen.getByLabelText('Second lieu');
    await user.selectOptions(second, 'Nice');
    expect(screen.getByRole('img', { name: /^Température, Lyon et Nice/ })).toBeInTheDocument();
    // Le premier lieu ne peut plus devenir le second, et inversement.
    expect(within(second).getByRole('option', { name: 'Lyon' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Premier lieu'), 'Chez nous');
    expect(
      screen.getByRole('img', { name: /^Température, Chez nous et Nice/ }),
    ).toBeInTheDocument();
  });

  it('retombe sur un autre lieu quand le lieu ouvert devient le second choisi', async () => {
    const user = userEvent.setup();
    const props = { snapshots: [LYON, BREST, NICE] };
    const { rerender } = render(<PlaceComparison {...props} activePlaceId="Lyon" />);
    await user.selectOptions(screen.getByLabelText('Second lieu'), 'Chez nous');
    // On ouvre alors le lieu choisi comme second : il passe premier, le second change.
    rerender(<PlaceComparison {...props} activePlaceId="Brest" />);
    expect(
      screen.getByRole('img', { name: /^Température, Chez nous et Lyon/ }),
    ).toBeInTheDocument();
  });

  it('prend le premier favori quand le lieu ouvert n est pas dans la liste', () => {
    render(<PlaceComparison snapshots={[BREST, NICE]} activePlaceId="ailleurs" />);
    expect(
      screen.getByRole('img', { name: /^Température, Chez nous et Nice/ }),
    ).toBeInTheDocument();
  });

  describe('quand un des deux lieux annonce de la neige', () => {
    it('dit « Précipitations par heure » et explique les millimètres, une fois', () => {
      render(<PlaceComparison snapshots={[LYON, CHAMONIX]} activePlaceId="Lyon" />);
      expect(
        screen.getByRole('img', {
          name: /^Précipitations par heure, Lyon et Chamonix, 48 heures$/,
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Pluie par heure/ })).not.toBeInTheDocument();
      expect(screen.getAllByText(SNOW_WATER_NOTE)).toHaveLength(1);
      // La température ne change pas.
      expect(
        screen.getByRole('img', { name: /^Température, Lyon et Chamonix, 48 heures$/ }),
      ).toBeInTheDocument();
    });

    it('compte les millimètres en eau dans le tableau des valeurs', async () => {
      render(<PlaceComparison snapshots={[LYON, CHAMONIX]} activePlaceId="Lyon" />);
      await openValues('Précipitations');
      const table = screen.getByRole('table', {
        name: /Précipitations par heure, Lyon et Chamonix, 48 heures \(prévue\)/,
      });
      const first = within(table).getAllByRole('row')[1] as HTMLElement;
      expect(
        within(first)
          .getAllByRole('cell')
          .map((cell) => cell.textContent?.replace(/\u00a0/g, ' ')),
      ).toEqual(['0,0 mm d’eau', 'AROME', '1,4 mm d’eau', 'AROME']);
    });
  });

  it('ne dit rien de la neige pour deux lieux qui n’annoncent que de la pluie ou du sec', () => {
    render(<PlaceComparison snapshots={[LYON, BREST]} activePlaceId="Lyon" />);
    expect(screen.queryByText(SNOW_WATER_NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Pluie par heure/ })).toBeInTheDocument();
  });
});
