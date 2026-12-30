import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as store from '../../data/cache/rainCalibrationStore';
import type { RainOutcome, RainRecord } from '../../domain/rainCalibration';
import { addLocalDays } from '../../domain/time';
import { MISSING } from '../format';
import { RAIN_CAPTION, RAIN_EMPTY, RAIN_NOTE } from '../rainCalibrationPresentation';
import { RainCalibrationPanel } from './RainCalibrationPanel';

vi.mock('../../data/cache/rainCalibrationStore', () => ({ loadRainRecords: vi.fn() }));

function dateOf(index: number): string {
  return addLocalDays('2026-08-01T12:00', index).slice(0, 10);
}

/** Un jour tranche : annonce a `probability`, pluvieux ou sec, d'apres la station ou la reanalyse. */
function settled(
  index: number,
  probability: number,
  wet: boolean,
  source: RainOutcome['source'] = 'station',
): RainRecord {
  return {
    date: dateOf(index),
    probability,
    issuedAt: 1,
    outcome: { wet, mm: wet ? 4.2 : 0, source },
  };
}

/** `count` jours annonces a `probability`, dont les `wet` premiers pluvieux. */
function series(
  start: number,
  count: number,
  probability: number,
  wet: number,
  source: RainOutcome['source'] = 'station',
): RainRecord[] {
  return Array.from({ length: count }, (_, i) => settled(start + i, probability, i < wet, source));
}

function rowsOf(table: HTMLElement): HTMLElement[] {
  return within(table).getAllByRole('row');
}

afterEach(() => vi.mocked(store.loadRainRecords).mockReset());

describe('RainCalibrationPanel', () => {
  it('annonce la lecture, puis le debut du bilan quand rien n est encore garde', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue([]);
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(screen.getByText('Lecture du bilan…')).toBeInTheDocument();
    expect(await screen.findByText(RAIN_EMPTY)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('dit combien de jours attendent leur verification tant que rien n est tranche, sans tableau', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue([
      { date: dateOf(0), probability: 0.6, issuedAt: 1 },
      { date: dateOf(1), probability: 0.2, issuedAt: 1 },
    ]);
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(
      await screen.findByText(/2 jours annoncés attendent encore leur vérification/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Aucun jour annoncé n’est encore vérifié sur cet appareil.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(RAIN_EMPTY)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('montre les six tranches, la probabilite annoncee et la part de jours pluvieux observee', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue([
      ...series(0, 4, 0.05, 0),
      ...series(4, 10, 0.6, 6),
    ]);
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    const rows = rowsOf(await screen.findByRole('table'));
    // En-tete et six tranches, vides comprises : la page ne change pas de forme d'un jour a l'autre.
    expect(rows).toHaveLength(7);
    expect(
      within(rows[0] as HTMLElement)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Annoncé la veille', 'Jours', 'Annoncé en moyenne', 'Pluie observée', 'Lecture']);
    const cells = (row: HTMLElement | undefined) =>
      within(row as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent?.replace(/\u00a0/g, ' '));
    expect(within(rows[1] as HTMLElement).getByRole('rowheader')).toHaveTextContent(
      'Moins de 10 %',
    );
    expect(cells(rows[1])).toEqual([
      '4',
      '5 %',
      '0 jour sur 4 (0 %)',
      'en collecte : 4 jours sur 8',
    ]);
    expect(within(rows[4] as HTMLElement).getByRole('rowheader')).toHaveTextContent('50 à 70 %');
    expect(cells(rows[4])).toEqual([
      '10',
      '60 %',
      '6 jours sur 10 (60 %)',
      'cohérent avec ce qui était annoncé',
    ]);
    // Une tranche sans jour le dit, sans chiffre inventé : jamais « 0 % ».
    expect(within(rows[2] as HTMLElement).getByRole('rowheader')).toHaveTextContent('10 à 30 %');
    expect(cells(rows[2])).toEqual(['0', MISSING, MISSING, 'aucun jour']);
  });

  it('ne conclut pas avant assez de jours : la tranche et le total le disent en collecte', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue(series(0, 3, 0.6, 3));
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    const row = rowsOf(await screen.findByRole('table'))[4] as HTMLElement;
    expect(row).toHaveTextContent('en collecte : 3 jours sur 8');
    expect(row).not.toHaveTextContent(/plus souvent|moins souvent|cohérent/);
    expect(
      screen.getByText(/Pas encore assez de jours pour juger les probabilités/),
    ).toBeInTheDocument();
  });

  it('dit qu il a plu plus souvent qu annonce, par tranche et sur le total', async () => {
    // 40 jours annonces autour de 50 % : une vingtaine de jours pluvieux attendus, 35 observes.
    vi.mocked(store.loadRainRecords).mockResolvedValue([
      ...series(0, 20, 0.4, 18),
      ...series(20, 20, 0.6, 17),
    ]);
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    const rows = rowsOf(await screen.findByRole('table'));
    expect(within(rows[3] as HTMLElement).getByRole('rowheader')).toHaveTextContent('30 à 50 %');
    expect(rows[3]).toHaveTextContent('il a plu plus souvent qu’annoncé');
    expect(screen.getByText(/ont été pluvieux, pour 20,0 attendus/)).toHaveTextContent(
      'Sur 40 jours, 35 ont été pluvieux, pour 20,0 attendus d’après les probabilités annoncées : il a plu plus souvent qu’annoncé.',
    );
  });

  it('dit qu il a plu moins souvent qu annonce quand c est le cas', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue(series(0, 20, 0.8, 8));
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    const rows = rowsOf(await screen.findByRole('table'));
    expect(within(rows[5] as HTMLElement).getByRole('rowheader')).toHaveTextContent('70 à 90 %');
    expect(rows[5]).toHaveTextContent('il a plu moins souvent qu’annoncé');
  });

  it('porte la provenance : annonce en prevision, pluie observee ou estimee selon l origine du jour', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue([
      ...series(0, 5, 0.6, 3, 'station'),
      ...series(5, 5, 0.2, 1, 'reanalysis'),
    ]);
    const { container } = render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    const rows = rowsOf(await screen.findByRole('table'));
    const provenances = (row: HTMLElement | undefined) =>
      Array.from((row as HTMLElement).querySelectorAll('td[data-donnee]')).map((cell) =>
        cell.getAttribute('data-provenance'),
      );
    expect(provenances(rows[4])).toEqual(['forecast', 'observed']);
    expect(provenances(rows[2])).toEqual(['forecast', 'estimated']);
    // Une tranche sans jour n'a aucune donnee a etiqueter : une valeur absente n'a pas de provenance.
    expect(provenances(rows[1])).toEqual([]);
    expect(container.querySelector('[data-donnee]:not([data-provenance])')).toBeNull();
  });

  it('porte la provenance des chiffres de la conclusion, et aucune tant qu elle ne conclut pas', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce(series(0, 40, 0.5, 20));
    const first = render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(await screen.findByText(/ont été pluvieux, pour 20,0 attendus/)).toHaveAttribute(
      'data-provenance',
      'observed',
    );
    first.unmount();
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce([
      ...series(0, 39, 0.5, 20),
      ...series(39, 1, 0.5, 1, 'reanalysis'),
    ]);
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(await screen.findByText(/ont été pluvieux, pour 20,0 attendus/)).toHaveAttribute(
      'data-provenance',
      'estimated',
    );
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce(series(0, 3, 0.6, 3));
    render(<RainCalibrationPanel placeId="brest" refreshKey="a" />);
    expect(await screen.findByText(/Pas encore assez de jours pour juger/)).not.toHaveAttribute(
      'data-provenance',
    );
  });

  it('dit d ou vient chaque jour, la station ou la reanalyse estimee, et quand les deux se melangent', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce(series(0, 4, 0.6, 2, 'station'));
    const first = render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(
      await screen.findByText('Chaque jour est tranché d’après la pluie mesurée par la station.'),
    ).toBeInTheDocument();
    first.unmount();
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce([
      ...series(0, 4, 0.6, 2, 'station'),
      ...series(4, 2, 0.6, 1, 'reanalysis'),
    ]);
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(
      await screen.findByText(/4 jours tranchés d’après la station, 2 d’après la réanalyse ERA5/),
    ).toBeInTheDocument();
  });

  it('rend un tableau accessible : legende liee, region defilable au clavier, en-tete de ligne par tranche', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValue(series(0, 9, 0.6, 5));
    render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    const table = await screen.findByRole('table');
    expect(table).toHaveAccessibleName(RAIN_CAPTION);
    const region = screen.getByRole('region', { name: RAIN_CAPTION });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(table);
    // L'explication longue est un paragraphe a part : le nom du tableau reste une phrase courte.
    expect(screen.getByText(RAIN_NOTE)).toBeInTheDocument();
    for (const row of rowsOf(table).slice(1)) {
      expect(within(row).getByRole('rowheader')).toBeInTheDocument();
    }
  });

  it('relit le bilan quand un jour a pu etre tranche, sans repasser par la lecture', async () => {
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce([
      { date: dateOf(0), probability: 0.6, issuedAt: 1 },
    ]);
    const { rerender } = render(<RainCalibrationPanel placeId="lyon" refreshKey="a" />);
    expect(
      await screen.findByText(/1 jour annoncé attend encore sa vérification/),
    ).toBeInTheDocument();
    vi.mocked(store.loadRainRecords).mockResolvedValueOnce([settled(0, 0.6, true)]);
    rerender(<RainCalibrationPanel placeId="lyon" refreshKey="b" />);
    // Le bilan deja lu reste affiche pendant la relecture : pas de clignotement.
    expect(screen.queryByText('Lecture du bilan…')).not.toBeInTheDocument();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(store.loadRainRecords).toHaveBeenCalledTimes(2);
  });
});
