import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildBundle, buildHourlyTimeline } from '../../../tests/factories';
import {
  readQuickObservations,
  resetMemoryQuickObservationsForTests,
} from '../../data/cache/quickObservationsStore';
import { QuickObservationBar } from './QuickObservationBar';
import { useQuickObservations } from '../hooks/useQuickObservations';

const plain = (text: string | null): string => (text ?? '').replace(/[\u00a0\u202f]/g, ' ');

const timeline = buildHourlyTimeline('2026-09-28T00:00', 48);
const NOW = new Date('2026-09-28T13:27:00Z');
const NOW_INDEX = 16;

function Harness({ holes = false }: { readonly holes?: boolean }) {
  const store = useQuickObservations();
  const bundle = buildBundle({
    timeline,
    models: ['arome', 'arpege'],
    values: (model, index) => {
      if (index !== NOW_INDEX) {
        return {};
      }
      if (model === 'arome') {
        return { precipitation: 0.8, snowfall: 0, visibility: 20000, weatherCode: 61 };
      }
      return holes
        ? { precipitation: null, snowfall: null, visibility: null, weatherCode: null }
        : { precipitation: 0, snowfall: 0, visibility: 20000, weatherCode: 3 };
    },
  });
  return (
    <>
      <QuickObservationBar bundle={bundle} nowIndex={NOW_INDEX} now={NOW} store={store} />
      <span data-testid="count">{store.observations.length}</span>
    </>
  );
}

afterEach(() => {
  localStorage.clear();
  resetMemoryQuickObservationsForTests();
});

describe('QuickObservationBar', () => {
  it('propose quatre gestes de 44 px au moins, dans un groupe nommé', () => {
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'Ce que vous voyez dehors' });
    const names = within(group)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names).toEqual(['Il pleut', 'Sec', 'Brouillard', 'Neige']);
  });

  it('au départ, rien n’est dit ni annulable', () => {
    render(<Harness />);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull();
  });

  it('note le geste, fige ce que chaque modèle prévoyait et le dit tout de suite', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Il pleut' }));
    expect(plain(screen.getByRole('status').textContent)).toBe(
      'Noté : il pleut. Ce que les modèles prévoyaient pour 16h : AROME : de la pluie (0,8 mm) ; ARPEGE : pas de pluie (0 mm).',
    );
    expect(screen.getByTestId('count').textContent).toBe('1');
    const [saved] = readQuickObservations();
    expect(saved?.nature).toBe('rain');
    expect(saved?.hour).toBe('2026-09-28T16:00');
    expect(saved?.takenAt).toBe(NOW.getTime());
    expect(saved?.models.map((entry) => entry.precipitation)).toEqual([0.8, 0]);
  });

  it('une valeur que le modèle n’a pas donnée reste « non noté » : jamais « sec », jamais zéro', () => {
    render(<Harness holes />);
    fireEvent.click(screen.getByRole('button', { name: 'Sec' }));
    expect(plain(screen.getByRole('status').textContent)).toContain('ARPEGE : non noté');
    const [saved] = readQuickObservations();
    expect(saved?.models.find((entry) => entry.model === 'arpege')?.precipitation).toBeNull();
  });

  it('un second geste dans la même heure remplace le premier au lieu de s’y ajouter', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Il pleut' }));
    fireEvent.click(screen.getByRole('button', { name: 'Brouillard' }));
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(readQuickObservations()[0]?.nature).toBe('fog');
  });

  it('« Annuler » retire le geste et la confirmation', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Neige' }));
    expect(screen.getByTestId('count').textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByTestId('count').textContent).toBe('0');
    expect(readQuickObservations()).toEqual([]);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull();
  });
});
