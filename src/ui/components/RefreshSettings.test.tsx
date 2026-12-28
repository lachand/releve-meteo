import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { deleteDbForTests } from '../../data/cache/db';
import { saveRefreshRecord } from '../../data/cache/refreshStore';
import { RefreshSettings } from './RefreshSettings';

const NOW = new Date('2026-09-28T13:27:00Z');

beforeEach(async () => {
  resetMemoryDatasetStore();
  await deleteDbForTests();
});

afterEach(() => {
  delete (window as unknown as { ReleveAndroid?: unknown }).ReleveAndroid;
});

describe('RefreshSettings', () => {
  it('propose toutes les heures, toutes les 2 heures et jamais, avec le rythme retenu coche', () => {
    render(<RefreshSettings hours={2} onChange={vi.fn()} watchStatus={null} />);
    const group = screen.getByRole('radiogroup', { name: 'Rythme de l’actualisation' });
    const radios = screen.getAllByRole('radio');
    expect(group).toContainElement(radios[0] ?? null);
    expect(radios.map((radio) => (radio as HTMLInputElement).labels?.[0]?.textContent)).toEqual([
      'Toutes les heures',
      'Toutes les 2 heures',
      'Jamais',
    ]);
    expect(screen.getByRole('radio', { name: 'Toutes les 2 heures' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Toutes les heures' })).not.toBeChecked();
  });

  it('rend le choix a l appelant, sans rien changer d autre', async () => {
    const onChange = vi.fn();
    render(<RefreshSettings hours={1} onChange={onChange} watchStatus={null} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Jamais' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Toutes les 2 heures' }));
    expect(onChange).toHaveBeenLastCalledWith(2);
  });

  it('se laisse parcourir au clavier : fleches entre les trois choix, un seul arret de tabulation', async () => {
    const onChange = vi.fn();
    render(<RefreshSettings hours={1} onChange={onChange} watchStatus={null} />);
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: 'Toutes les heures' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith(2);
  });

  it('dit ce que fait le rythme choisi, ecran ouvert et application fermee', () => {
    const { rerender } = render(
      <RefreshSettings hours={1} onChange={vi.fn()} watchStatus="unsupported" />,
    );
    expect(
      screen.getByText(/Relevé ouvert, la prévision du lieu affiché est relue toutes/),
    ).toHaveTextContent('Application fermée : rien, ce navigateur ne le permet pas');
    rerender(<RefreshSettings hours={0} onChange={vi.fn()} watchStatus="on" />);
    expect(screen.getByText(/n’est relue qu’à l’ouverture d’un lieu/)).toHaveTextContent(
      'la prévision n’est pas relue à l’avance',
    );
  });

  it('dit le quota gratuit en clair', () => {
    render(<RefreshSettings hours={1} onChange={vi.fn()} watchStatus={null} />);
    expect(screen.getByText(/quota gratuit d’Open-Meteo/)).toBeInTheDocument();
  });

  it('dit qu aucune actualisation n a eu lieu quand rien n est enregistre', async () => {
    render(<RefreshSettings hours={1} onChange={vi.fn()} watchStatus={null} />);
    expect(
      await screen.findByText('Aucune actualisation en arrière-plan pour l’instant.'),
    ).toBeInTheDocument();
  });

  it('date la derniere actualisation menee application fermee', async () => {
    await saveRefreshRecord(
      { atMs: NOW.getTime(), source: 'service-worker', tried: 2, ok: 2, limited: false },
      NOW,
    );
    render(<RefreshSettings hours={1} onChange={vi.fn()} watchStatus="on" />);
    expect(
      await screen.findByText(
        'Dernière actualisation en arrière-plan : lundi 15h27 (navigateur), 2 lieux relus.',
      ),
    ).toBeInTheDocument();
  });

  it('relit l enregistrement au retour de l ecran : le contexte qui actualise n est pas la page', async () => {
    render(<RefreshSettings hours={1} onChange={vi.fn()} watchStatus="on" />);
    await screen.findByText('Aucune actualisation en arrière-plan pour l’instant.');
    await saveRefreshRecord(
      { atMs: NOW.getTime(), source: 'android', tried: 1, ok: 0, limited: true },
      NOW,
    );
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() =>
      expect(screen.getByText(/quota atteint/)).toHaveTextContent(
        'widgets Android), aucun lieu relu : le service gratuit a demandé d’attendre',
      ),
    );
  });

  it('dans l application Android, parle des widgets et d Android', () => {
    (window as unknown as { ReleveAndroid?: unknown }).ReleveAndroid = {
      refreshWidgets: vi.fn(),
    };
    render(<RefreshSettings hours={2} onChange={vi.fn()} watchStatus="unsupported" />);
    expect(screen.getByText(/Android recalcule les widgets/)).toHaveTextContent(
      'toutes les 2 heures',
    );
    expect(screen.queryByText(/ce navigateur ne le permet pas/)).not.toBeInTheDocument();
  });
});
