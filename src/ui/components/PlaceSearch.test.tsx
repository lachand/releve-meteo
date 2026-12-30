import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../tests/msw';
import type { Place } from '../../domain/types';
import { PlaceSearch } from './PlaceSearch';

function recentPlace(name: string, admin: string | null, index: number): Place {
  return {
    id: `45.${String(index).padStart(4, '0')}:5.0000`,
    name,
    latitude: 45 + index / 10000,
    longitude: 5,
    elevation: 200,
    admin,
    alias: null,
  };
}

describe('PlaceSearch', () => {
  it('affiche les resultats et selectionne un lieu au clic', async () => {
    server.use(
      http.get('https://geocoding-api.open-meteo.com/v1/search', () =>
        HttpResponse.json({
          results: [
            {
              latitude: 45.484,
              longitude: 5.4759,
              name: 'Virieu',
              elevation: 415,
              admin2: 'Isère',
            },
          ],
        }),
      ),
    );
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={onSelect} />);

    await user.type(screen.getByLabelText('Chercher une commune'), 'Virieu');

    const option = await screen.findByRole('button', { name: 'Virieu, Isère' });
    await user.click(option);

    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Virieu', admin: 'Isère' }),
    );
  });

  it('invite a agir quand la recherche ne trouve aucun resultat', async () => {
    server.use(
      http.get('https://geocoding-api.open-meteo.com/v1/search', () =>
        HttpResponse.json({ results: [] }),
      ),
    );
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={vi.fn()} />);

    await user.type(screen.getByLabelText('Chercher une commune'), 'Xyzabc');

    expect(await screen.findByText(/Aucune commune trouvee/)).toBeInTheDocument();
  });

  it('desactive le bouton de geolocalisation quand elle est indisponible', () => {
    const originalGeolocation = navigator.geolocation;
    // @ts-expect-error simule un navigateur sans API de geolocalisation
    delete navigator.geolocation;

    render(<PlaceSearch onSelect={vi.fn()} />);
    expect(screen.getByLabelText('Utiliser ma position')).toBeDisabled();

    Object.defineProperty(navigator, 'geolocation', {
      value: originalGeolocation,
      configurable: true,
    });
  });
});

describe('PlaceSearch : lieux récents', () => {
  const RECENTS = [recentPlace('Annecy', 'Haute-Savoie', 1), recentPlace('Gap', 'Hautes-Alpes', 2)];

  it('ne propose rien tant que la recherche n’a pas le focus', () => {
    render(<PlaceSearch onSelect={vi.fn()} recents={RECENTS} onClearRecents={vi.fn()} />);
    expect(screen.queryByRole('group', { name: 'Lieux récents' })).not.toBeInTheDocument();
  });

  it('propose les lieux récents quand la recherche prend le focus, et ouvre celui qu’on choisit', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={onSelect} recents={RECENTS} onClearRecents={vi.fn()} />);

    await user.click(screen.getByLabelText('Chercher une commune'));

    const group = screen.getByRole('group', { name: 'Lieux récents' });
    expect(group).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gap, Hautes-Alpes' }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gap' }));
    // Le choix ferme la liste.
    expect(screen.queryByRole('group', { name: 'Lieux récents' })).not.toBeInTheDocument();
  });

  it('nomme un lieu sans département par son seul nom', async () => {
    const user = userEvent.setup();
    render(
      <PlaceSearch
        onSelect={vi.fn()}
        recents={[recentPlace('Point 45,76° N, 4,84° E', null, 3)]}
        onClearRecents={vi.fn()}
      />,
    );
    await user.click(screen.getByLabelText('Chercher une commune'));
    expect(screen.getByRole('button', { name: 'Point 45,76° N, 4,84° E' })).toBeInTheDocument();
  });

  it('ne montre aucun groupe sans lieu récent', async () => {
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={vi.fn()} recents={[]} onClearRecents={vi.fn()} />);
    await user.click(screen.getByLabelText('Chercher une commune'));
    expect(screen.queryByRole('group', { name: 'Lieux récents' })).not.toBeInTheDocument();
  });

  it('laisse la place aux résultats dès qu’on tape', async () => {
    server.use(
      http.get('https://geocoding-api.open-meteo.com/v1/search', () =>
        HttpResponse.json({ results: [] }),
      ),
    );
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={vi.fn()} recents={RECENTS} onClearRecents={vi.fn()} />);

    await user.click(screen.getByLabelText('Chercher une commune'));
    expect(screen.getByRole('group', { name: 'Lieux récents' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Chercher une commune'), 'Xy');
    expect(screen.queryByRole('group', { name: 'Lieux récents' })).not.toBeInTheDocument();
  });

  it('se ferme quand le focus quitte la recherche', async () => {
    const user = userEvent.setup();
    render(
      <>
        <PlaceSearch onSelect={vi.fn()} recents={RECENTS} onClearRecents={vi.fn()} />
        <button type="button">Ailleurs</button>
      </>,
    );
    await user.click(screen.getByLabelText('Chercher une commune'));
    expect(screen.getByRole('group', { name: 'Lieux récents' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ailleurs' }));
    expect(screen.queryByRole('group', { name: 'Lieux récents' })).not.toBeInTheDocument();
  });

  it('s’atteint au clavier : Tab depuis la recherche mène aux lieux récents', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={onSelect} recents={RECENTS} onClearRecents={vi.fn()} />);

    await user.click(screen.getByLabelText('Chercher une commune'));
    await user.tab(); // le bouton de position
    await user.tab(); // le premier lieu récent
    expect(screen.getByRole('button', { name: 'Annecy, Haute-Savoie' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'Annecy' }));
  });

  it('efface la liste à la demande', async () => {
    const onClearRecents = vi.fn();
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={vi.fn()} recents={RECENTS} onClearRecents={onClearRecents} />);

    await user.click(screen.getByLabelText('Chercher une commune'));
    await user.click(screen.getByRole('button', { name: 'Effacer cette liste' }));
    expect(onClearRecents).toHaveBeenCalledTimes(1);
  });

  it('ne propose pas d’effacer quand on ne sait pas le faire', async () => {
    const user = userEvent.setup();
    render(<PlaceSearch onSelect={vi.fn()} recents={RECENTS} />);
    await user.click(screen.getByLabelText('Chercher une commune'));
    expect(screen.queryByRole('button', { name: 'Effacer cette liste' })).not.toBeInTheDocument();
  });
});
