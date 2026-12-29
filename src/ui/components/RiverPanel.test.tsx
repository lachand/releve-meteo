import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import probeLyonRaw from '../../../tests/fixtures/live/hubeau-probe-lyon.json?raw';
import rhonePerracheRaw from '../../../tests/fixtures/live/hubeau-series-rhone-perrache.json?raw';
import saoneLyonRaw from '../../../tests/fixtures/live/hubeau-series-saone-lyon.json?raw';
import yzeronRaw from '../../../tests/fixtures/live/hubeau-series-yzeron.json?raw';
import stationsLyonRaw from '../../../tests/fixtures/live/hubeau-stations-lyon.json?raw';
import { server } from '../../../tests/msw';
import { withoutStations } from '../../../tests/fixtures/river';
import { fetchRiver } from '../../data/clients/river';
import type { RiverData } from '../../domain/river';
import type { DatasetState } from '../hooks/useDataset';
import {
  RIVER_ERROR,
  RIVER_HEIGHT_NOTE,
  RIVER_LOADING,
  RIVER_NO_THRESHOLD_NOTE,
  RIVER_SOURCE_NOTE,
  RIVER_STALE_NOTE,
  VIGICRUES_URL,
} from '../riverPresentation';
import { RiverPanel } from './RiverPanel';

/*
 * Le feuillet « Cours d'eau », lu sur les vraies captures de Hub'Eau (Lyon, 29 decembre 2026 a 06:15 UTC)
 * par le vrai client : la Saone a 0,9 km, le Rhone a Perrache (debit seul), au pont Morand, et l'Yzeron.
 */

const NBSP = '\u00a0';
const LYON = { latitude: 45.7578, longitude: 4.832 };
/** 07 h 30 a Lyon, une demi-heure apres la derniere mesure de la Saone (06:00 UTC). */
const NOW = new Date('2026-12-29T06:30:00Z');

const STATIONS_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations';
const OBSERVATIONS_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr';
const SAONE = 'U472002001';
const PERRACHE = 'V300002002';
const MORAND = 'V300002001';
const YZERON = 'V301502002';

const stations = JSON.parse(stationsLyonRaw) as unknown;
const probe = JSON.parse(probeLyonRaw) as unknown;
const series: Readonly<Record<string, unknown>> = {
  [SAONE]: JSON.parse(saoneLyonRaw),
  [PERRACHE]: JSON.parse(rhonePerracheRaw),
  [YZERON]: JSON.parse(yzeronRaw),
};

/** Lit Lyon par le vrai client, sur les captures ; `silent` : stations qui n'ont rien transmis. */
async function lyon(silent: readonly string[] = [], at: Date = NOW): Promise<RiverData> {
  server.use(
    http.get(STATIONS_URL, () => HttpResponse.json(stations as never)),
    http.get(OBSERVATIONS_URL, ({ request }) => {
      const code = new URL(request.url).searchParams.get('code_entite') ?? '';
      return HttpResponse.json(
        (code.includes(',')
          ? withoutStations(probe, silent)
          : (series[code] ?? { data: [] })) as never,
      );
    }),
  );
  const result = await fetchRiver(LYON.latitude, LYON.longitude, at.getTime());
  if (!result.ok) {
    throw new Error('lecture impossible');
  }
  return result.value;
}

/**
 * Un texte exact, espaces insecables comprises : la normalisation de Testing Library les remplace par des
 * espaces ordinaires, et le feuillet ecrit une espace insecable entre un nombre et son unite.
 */
function exactly(expected: string) {
  return (_content: string, element: Element | null): boolean =>
    element !== null && element.children.length === 0 && element.textContent === expected;
}

function ready(value: RiverData, stale = false): DatasetState<RiverData> {
  return { status: 'ready', value, fetchedAt: 0, stale };
}

function panel(state: DatasetState<RiverData>, now: Date = NOW) {
  return render(<RiverPanel state={state} now={now} />);
}

describe('RiverPanel', () => {
  it('dit la lecture en cours, puis l indisponibilite, sans valeur inventee', () => {
    const { rerender } = panel({ status: 'loading' });
    expect(screen.getByText(RIVER_LOADING)).toBeInTheDocument();
    rerender(<RiverPanel state={{ status: 'idle' }} now={NOW} />);
    expect(screen.getByText(RIVER_LOADING)).toBeInTheDocument();
    rerender(
      <RiverPanel
        state={{ status: 'error', failure: { kind: 'rate_limited', retryAfterMs: 1000 } }}
        now={NOW}
      />,
    );
    expect(screen.getByText(RIVER_ERROR)).toBeInTheDocument();
    // Un quota atteint n'est pas dit ici : la panne se lit dans le journal de diagnostic.
    expect(screen.queryByText(/quota/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('dit qu aucune station n est en service pres du lieu, sans courbe ni lien', () => {
    panel(ready({ nearest: null, station: null, series: [], neighbours: [] }));
    expect(
      screen.getByText(
        'Aucune station de mesure de cours d’eau n’est en service à moins de 20 km de ce lieu.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('lit la station la plus proche : son nom, sa distance, son code', async () => {
    panel(ready(await lyon()));
    expect(
      screen.getByText(
        /^La Saône à Lyon \[Pont La Feuillée\], à 0,9 km du lieu \(station U472002001\)\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('donne la hauteur mesuree avec son heure, son age, sa tendance, son etendue et son etat', async () => {
    const { container } = panel(ready(await lyon()));
    const card = within(
      screen.getByRole('heading', { name: 'Hauteur d’eau' }).parentElement as HTMLElement,
    );
    const value = container.querySelector('strong') as HTMLElement;
    expect(value.textContent).toBe(`2,24${NBSP}m`);
    expect(value).toHaveAttribute('data-donnee');
    expect(value).toHaveAttribute('data-provenance', 'observed');
    expect(card.getByText('Mesure de 07h, il y a 30 min.')).toBeInTheDocument();
    // 2 237 mm a 06:00 UTC, 2 228 mm trois heures plus tot : 9 mm, soit 1 cm.
    expect(
      card.getByText(exactly(`En hausse de 1${NBSP}cm depuis 3${NBSP}h.`)),
    ).toBeInTheDocument();
    expect(card.getByText(exactly(`Sur 48${NBSP}h : de 2,13 à 2,33${NBSP}m.`))).toBeInTheDocument();
    expect(
      card.getByText('Donnée brute, pas encore validée. Valeur mesurée par la station.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /^Hauteur d’eau à La Saône à Lyon \[Pont La Feuillée\], du /,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voir les valeurs/ })).toBeInTheDocument();
    // Un seul graphique : la Saone n'a que la hauteur.
    expect(screen.queryByRole('heading', { name: 'Débit' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
  });

  it('donne les trois stations voisines, de la plus proche a la plus lointaine, chaque valeur avec sa provenance', async () => {
    const { container } = panel(ready(await lyon()));
    const list = screen.getByRole('list', { name: 'Autres stations proches' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent(/Perrache.*à 1,1 km :\s*débit 446/);
    expect(items[1]).toHaveTextContent(/Morand.*à 1,3 km :\s*hauteur d’eau 0,[45]\d/);
    const yzeron = items[2] as HTMLElement;
    expect(yzeron).toHaveTextContent(/Yzeron à Francheville - Pont, à 5,2 km :/);
    // La hauteur de l'Yzeron est mesuree, son debit est calcule par le producteur : jamais dit mesure.
    const height = within(yzeron).getByText(/^hauteur d’eau 0,30/);
    expect(height).toHaveAttribute('data-provenance', 'observed');
    const discharge = within(yzeron).getByText(/^débit 399/);
    expect(discharge).toHaveAttribute('data-provenance', 'estimated');
    expect(discharge.textContent).toBe(
      `débit 399${NBSP}l/s, calculé par le producteur (il y a 30${NBSP}min)`,
    );
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
  });

  it('dit ce que le service ne donne pas (aucun seuil), renvoie a Vigicrues et nomme la source', async () => {
    panel(ready(await lyon()));
    expect(screen.getByText(new RegExp(RIVER_NO_THRESHOLD_NOTE))).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Vigicrues/ });
    expect(link).toHaveAttribute('href', VIGICRUES_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getByText(RIVER_SOURCE_NOTE)).toBeInTheDocument();
    expect(screen.getByText(RIVER_HEIGHT_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(RIVER_STALE_NOTE)).not.toBeInTheDocument();
  });

  it('ne dit jamais qu un niveau est haut, bas ou dangereux, et ne donne aucune consigne', async () => {
    const { container } = panel(ready(await lyon()));
    // Le lien vers Vigicrues et la note qui dit « aucun seuil » nomment ces mots pour les écarter.
    const copy = container.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('a').forEach((link) => link.remove());
    const text = (copy.textContent ?? '').replace(RIVER_NO_THRESHOLD_NOTE, '');
    expect(text).not.toMatch(/danger|alerte|évacu|crue|inond|vigilance|normal/i);
    // Aucune valeur « prevue » : ce sont des mesures.
    expect(container.querySelectorAll('[data-provenance="forecast"]')).toHaveLength(0);
  });

  it('dit que la copie est enregistree quand le service ne repond plus', async () => {
    panel(ready(await lyon(), true));
    expect(screen.getByText(RIVER_STALE_NOTE)).toBeInTheDocument();
  });

  it('passe a la station suivante quand la plus proche se tait, et le dit', async () => {
    const { container } = panel(ready(await lyon([SAONE])));
    expect(
      screen.getByText(
        /^La station la plus proche, La Saône à Lyon \[Pont La Feuillée\] \(à 0,9 km\), n’a rien transmis depuis plus de 3 h : celle-ci est la plus proche qui l’a fait\.$/,
      ),
    ).toBeInTheDocument();
    // Perrache n'a qu'un debit, mesure toutes les heures.
    expect(screen.getByText(/Perrache.*à 1,1 km du lieu/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Débit' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hauteur d’eau' })).not.toBeInTheDocument();
    // Sans hauteur, rien a dire de l'echelle de la station.
    expect(screen.queryByText(RIVER_HEIGHT_NOTE)).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
  });

  it('dit estime d un debit calcule par le producteur, et le dit en toutes lettres', async () => {
    const { container } = panel(ready(await lyon([SAONE, PERRACHE, MORAND])));
    expect(screen.getByText(/Yzeron à Francheville - Pont, à 5,2 km du lieu/)).toBeInTheDocument();
    const discharge = within(
      screen.getByRole('heading', { name: 'Débit' }).parentElement as HTMLElement,
    );
    const value = discharge.getByText(/l\/s$/);
    expect(value).toHaveAttribute('data-provenance', 'estimated');
    expect(
      discharge.getByText(
        'Donnée brute, pas encore validée. Valeur calculée par le producteur à partir d’autres mesures (la hauteur, par exemple), pas mesurée directement.',
      ),
    ).toBeInTheDocument();
    // Deux graphiques : la hauteur d'abord, puis le debit.
    const titles = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(['Hauteur d’eau', 'Débit']);
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
  });

  it('dit « mesure ancienne » d une station qui n a rien transmis depuis plus de deux heures', async () => {
    const at = new Date('2026-12-29T08:45:00Z');
    panel(ready(await lyon([], at)), at);
    // Samedi... la mesure de 07h date de 2 h 45 : ancienne, mais encore lue (moins de trois heures).
    expect(
      screen.getByText('Mesure ancienne : la station n’a rien transmis depuis plus de 2 h.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Mesure de 07h, il y a 2 h 45.')).toBeInTheDocument();
  });

  it('dit que les stations proches se taisent, sans courbe, quand aucune n a transmis depuis trois heures', async () => {
    const at = new Date('2026-12-29T10:30:00Z');
    panel(ready(await lyon([], at)), at);
    expect(
      screen.getByText(
        /^Les stations proches n’ont rien transmis depuis plus de 3 h\. La plus proche : La Saône à Lyon \[Pont La Feuillée\], à 0,9 km\.$/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    // Le renvoi vers la vigilance officielle reste utile : c'est la source des crues.
    expect(screen.getByRole('link', { name: /Vigicrues/ })).toHaveAttribute('href', VIGICRUES_URL);
  });

  it('relit les ages a l heure donnee : une copie gardee vieillit', async () => {
    const data = await lyon();
    const { rerender } = panel(ready(data));
    expect(screen.getByText('Mesure de 07h, il y a 30 min.')).toBeInTheDocument();
    rerender(<RiverPanel state={ready(data)} now={new Date('2026-12-29T07:30:00Z')} />);
    expect(screen.getByText('Mesure de 07h, il y a 1 h 30.')).toBeInTheDocument();
  });
});
