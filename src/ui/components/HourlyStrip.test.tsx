import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HourlyValues } from '../../../tests/factories';
import { buildBundle, buildHourlyTimeline } from '../../../tests/factories';
import { computeCascadeView } from '../hooks/useCascadeView';
import { MISSING } from '../format';
import { HourlyStrip } from './HourlyStrip';

// Minuit local (Europe/Paris, heure d'ete) le 17 aout 2026 : l'index 0 de la
// timeline construite a partir de cet instant correspond a une echeance nulle.
const NOW = new Date('2026-08-16T22:00:00Z');

describe('HourlyStrip', () => {
  it("affiche un etat vide quand aucune colonne n'est demandee", () => {
    const timeline = buildHourlyTimeline('2026-08-17T00:00', 3);
    const bundle = buildBundle({ timeline, models: ['arome'] });
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      NOW,
    );
    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={0} windUnit="kmh" caption="Test" />,
    );
    expect(screen.getByText('Aucune échéance couverte par un modèle.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('marque la colonne ou le modele change avec data-transition', () => {
    const timeline = buildHourlyTimeline('2026-08-17T00:00', 6);
    // AROME s'arrete a l'index 3 (plus de temperature au-dela) : la cascade
    // doit basculer sur ARPEGE, seul modele encore couvrant, a partir de la.
    const bundle = buildBundle({
      timeline,
      models: ['arome', 'arpege'],
      values: (model, index) => (model === 'arome' && index >= 3 ? { temperature: null } : {}),
    });
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      NOW,
    );
    expect(cascade.transitions.length).toBeGreaterThan(0);

    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={6} windUnit="kmh" caption="Test" />,
    );
    const headerCells = screen
      .getAllByRole('columnheader')
      .filter((cell) => cell.hasAttribute('scope') && cell.getAttribute('scope') === 'col');
    const transitionCells = headerCells.filter((cell) => cell.hasAttribute('data-transition'));
    expect(transitionCells).toHaveLength(cascade.transitions.length);

    // Le modele change bien de nom autour de la bascule marquee.
    const modelRow = screen.getByText('Modèle').closest('tr');
    expect(modelRow).not.toBeNull();
    expect(within(modelRow as HTMLElement).getAllByText('AROME').length).toBeGreaterThan(0);
    expect(within(modelRow as HTMLElement).getAllByText('ARPEGE').length).toBeGreaterThan(0);
  });

  it('ecrit la raison de la bascule sous le tableau, seulement si elle tombe dans la fenetre', () => {
    const timeline = buildHourlyTimeline('2026-08-17T00:00', 6);
    const bundle = buildBundle({
      timeline,
      models: ['arome', 'arpege'],
      values: (model, index) => (model === 'arome' && index >= 3 ? { temperature: null } : {}),
    });
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      NOW,
    );
    const { unmount } = render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={6} windUnit="kmh" caption="Test" />,
    );
    expect(screen.getByText(/AROME n’a plus de valeur à partir de là/)).toBeInTheDocument();
    unmount();
    // Fenetre de 3 heures : la bascule (a 3 h) n'est pas affichee, sa raison non plus.
    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={3} windUnit="kmh" caption="Test" />,
    );
    expect(screen.queryByText(/n’a plus de valeur/)).not.toBeInTheDocument();
  });

  it('ne marque aucune colonne quand le modele ne change pas sur la fenetre affichee', () => {
    const timeline = buildHourlyTimeline('2026-08-17T00:00', 4);
    const bundle = buildBundle({ timeline, models: ['arome'] });
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      NOW,
    );
    expect(cascade.transitions).toHaveLength(0);
    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={4} windUnit="kmh" caption="Test" />,
    );
    const headerCells = screen
      .getAllByRole('columnheader')
      .filter((cell) => cell.getAttribute('scope') === 'col');
    expect(headerCells.some((cell) => cell.hasAttribute('data-transition'))).toBe(false);
  });

  it('separe les jours : la colonne de minuit local porte le nom du jour', () => {
    const timeline = buildHourlyTimeline('2026-08-17T22:00', 4); // ...22h,23h,18-00h,18-01h
    const bundle = buildBundle({ timeline, models: ['arome'] });
    // now = 22h locales le 17 aout, pour couvrir toute la fenetre depuis l'index 0.
    const now = new Date('2026-08-17T20:00:00Z');
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      now,
    );
    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={4} windUnit="kmh" caption="Test" />,
    );
    expect(screen.getByText('mar. 18')).toBeInTheDocument();
    const headerCells = screen
      .getAllByRole('columnheader')
      .filter((cell) => cell.getAttribute('scope') === 'col');
    const newDayCells = headerCells.filter((cell) => cell.hasAttribute('data-new-day'));
    expect(newDayCells).toHaveLength(1);
    expect(within(newDayCells[0] as HTMLElement).getByText('00h')).toBeInTheDocument();
  });

  it('masque la ligne de probabilite quand toutes les valeurs restent sous 10 %', () => {
    const timeline = buildHourlyTimeline('2026-08-17T00:00', 3);
    const bundle = buildBundle({
      timeline,
      models: ['arome'],
      values: (_model, index) => ({
        precipitationProbability: [null, 5, 9][index] ?? null,
      }),
    });
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      NOW,
    );
    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={3} windUnit="kmh" caption="Test" />,
    );
    expect(screen.queryByText('Proba.')).not.toBeInTheDocument();
  });

  it("affiche la ligne de probabilite des qu'une valeur atteint 10 %", () => {
    const timeline = buildHourlyTimeline('2026-08-17T00:00', 3);
    const bundle = buildBundle({
      timeline,
      models: ['arome'],
      values: (_model, index) => ({
        precipitationProbability: [5, 15, null][index] ?? null,
      }),
    });
    const cascade = computeCascadeView(
      bundle,
      { terrain: null, verification: [], preferred: null },
      NOW,
    );
    render(
      <HourlyStrip bundle={bundle} cascade={cascade} hours={3} windUnit="kmh" caption="Test" />,
    );
    const probabilityRow = screen.getByText('Proba.').closest('tr');
    expect(probabilityRow).not.toBeNull();
    const row = within(probabilityRow as HTMLElement);
    expect(row.getByText('5%')).toBeInTheDocument();
    expect(row.getByText('15%')).toBeInTheDocument();
    expect(row.getAllByText(MISSING)).toHaveLength(1); // valeur absente pour le 3e point
  });

  describe('pluie, neige ou melange', () => {
    function strip(values: () => HourlyValues, hours = 4) {
      const timeline = buildHourlyTimeline('2026-08-17T00:00', hours);
      const bundle = buildBundle({ timeline, models: ['arome'], values });
      const cascade = computeCascadeView(
        bundle,
        { terrain: null, verification: [], preferred: null },
        NOW,
      );
      return render(
        <HourlyStrip
          bundle={bundle}
          cascade={cascade}
          hours={hours}
          windUnit="kmh"
          caption="Test"
        />,
      );
    }

    it('garde la ligne Pluie quand il ne tombe que de la pluie, sans note ni ligne de neige', () => {
      strip(() => ({ precipitation: 1.2, snowfall: 0, weatherCode: 61 }));
      expect(screen.getByRole('rowheader', { name: 'Pluie' })).toBeInTheDocument();
      expect(screen.queryByRole('rowheader', { name: 'Neige' })).not.toBeInTheDocument();
      expect(screen.queryByText(/millimètres d’eau/)).not.toBeInTheDocument();
    });

    it('dit Précip. et donne la neige en centimetres quand il neige', () => {
      strip(() => ({ precipitation: 1, snowfall: 0.7, weatherCode: 73 }));
      expect(screen.getByRole('rowheader', { name: 'Précip.' })).toBeInTheDocument();
      expect(screen.queryByRole('rowheader', { name: 'Pluie' })).not.toBeInTheDocument();
      const snowRow = screen.getByRole('rowheader', { name: 'Neige' }).closest('tr') as HTMLElement;
      const cells = within(snowRow).getAllByRole('cell');
      expect(cells).toHaveLength(4);
      expect(cells[0]).toHaveTextContent('0,7');
      expect(screen.getByText(/Les millimètres sont des millimètres d’eau/)).toBeInTheDocument();
      expect(screen.getByText(/La ligne «\sNeige\s» est en centimètres/)).toBeInTheDocument();
    });

    it('dessine le symbole de melange quand l eau tombe a moitie en neige', () => {
      const { container } = strip(() => ({ precipitation: 2, snowfall: 0.7, weatherCode: 61 }));
      expect(container.querySelectorAll('svg[data-phase="mixed"]')).toHaveLength(4);
      expect(screen.getByRole('rowheader', { name: 'Précip.' })).toBeInTheDocument();
      expect(screen.getByRole('rowheader', { name: 'Neige' })).toBeInTheDocument();
    });

    it('ne montre pas de ligne de neige pour des traces, et garde la ligne Pluie', () => {
      strip(() => ({ precipitation: 1, snowfall: 0.04, weatherCode: 61 }));
      expect(screen.getByRole('rowheader', { name: 'Pluie' })).toBeInTheDocument();
      expect(screen.queryByRole('rowheader', { name: 'Neige' })).not.toBeInTheDocument();
    });

    it('dit neige d apres le code seul sans inventer de hauteur : pas de ligne de neige', () => {
      strip(() => ({ precipitation: 1, snowfall: null, weatherCode: 73 }));
      expect(screen.getByRole('rowheader', { name: 'Précip.' })).toBeInTheDocument();
      expect(screen.queryByRole('rowheader', { name: 'Neige' })).not.toBeInTheDocument();
      expect(screen.getByText(/Les millimètres sont des millimètres d’eau/)).toBeInTheDocument();
    });

    it('dit Précip. sans parler de neige quand la phase est inconnue', () => {
      strip(() => ({ precipitation: 1, snowfall: null, weatherCode: 3 }));
      expect(screen.getByRole('rowheader', { name: 'Précip.' })).toBeInTheDocument();
      expect(screen.queryByText(/millimètres d’eau/)).not.toBeInTheDocument();
    });
  });
});
