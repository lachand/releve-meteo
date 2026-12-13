import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBundle, buildHourlyTimeline } from '../../../tests/factories';
import type { RainOutlookHour } from '../../domain/ensemble';
import { computeCascadeView } from '../hooks/useCascadeView';
import { WhenPanel } from './WhenPanel';

const plain = (text: string | null): string => (text ?? '').replace(/[\u00a0\u202f]/g, ' ');

// Lundi 28 septembre 2026, 15 h a Paris (UTC+2) : l'heure courante est l'index 15.
const NOW = new Date('2026-09-28T13:00:00Z');
const timeline = buildHourlyTimeline('2026-09-28T00:00', 200);
// AROME s'arrete le mercredi 30 a 6 h : ARPEGE prend le relais.
const AROME_END = timeline.indexOf('2026-09-30T06:00');

function setup(
  options: {
    holes?: readonly number[];
    rainOutlook?: readonly RainOutlookHour[] | null;
    now?: Date;
  } = {},
) {
  const bundle = buildBundle({
    timeline,
    models: ['arome', 'arpege'],
    values: (model, index) => {
      if (options.holes?.includes(index) === true) {
        return { temperature: null };
      }
      if (model === 'arome') {
        return index >= AROME_END ? { temperature: null } : { temperature: 15 };
      }
      return { temperature: 14 };
    },
  });
  const cascade = computeCascadeView(
    bundle,
    { terrain: null, verification: [], preferred: null },
    options.now ?? NOW,
  );
  const view = render(
    <WhenPanel
      bundle={bundle}
      cascade={cascade}
      confidence={null}
      rainOutlook={options.rainOutlook ?? null}
    />,
  );
  return { bundle, cascade, ...view };
}

function answer(): string {
  return plain(screen.getByRole('status').textContent);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('WhenPanel', () => {
  it('propose les heures des trois jours qui viennent, à partir de ce soir', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Heures proposées' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((chip) => chip.textContent),
    ).toEqual([
      'Ce soir 20h',
      'Demain 08h',
      'Demain 14h',
      'Demain 20h',
      'Après-demain 08h',
      'Après-demain 14h',
      'Après-demain 20h',
      'Jeudi 08h',
      'Jeudi 14h',
    ]);
  });

  it('répond d’emblée pour la première heure proposée, sans rien annoncer de lui-même', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Ce soir 20h' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(answer()).toContain('Ce soir 20h');
    expect(answer()).toContain('AROME prévoit 15 °C.');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('change d’heure d’un appui sur une pastille : la phrase suit aussitôt, avec le modèle de cette heure', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Demain 14h' }));
    expect(screen.getByRole('button', { name: 'Demain 14h' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Ce soir 20h' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(answer()).toContain('Demain 14h');
    expect(answer()).toContain('AROME prévoit 15 °C.');
    // ARPEGE a une valeur a cette heure : l'ecart de l'autre modele est chiffre.
    expect(answer()).toContain('L’autre modèle s’en écarte de 1,0 °C');
    expect(screen.queryByText(/ce n’est plus AROME/)).toBeNull();
  });

  it('dit la bascule de modèle avec sa raison quand l’heure est au-delà du premier modèle', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Jeudi 14h' }));
    expect(answer()).toContain('ARPEGE prévoit 14 °C.');
    expect(answer()).toContain('Aucun autre modèle ne couvre cette heure : pas de comparaison.');
    expect(answer()).toContain('À cette heure, ce n’est plus AROME qui est retenu, mais ARPEGE.');
    // La raison : AROME n'a plus de valeur, ARPEGE prend le relais.
    const steps = within(screen.getByRole('status')).getAllByRole('listitem');
    expect(steps).toHaveLength(1);
    expect(plain(steps[0]?.textContent ?? '')).toMatch(/ARPEGE prend le relais/);
  });

  describe('curseur', () => {
    it('couvre les 72 prochaines heures, une heure par cran, et se lit en mots', () => {
      setup();
      const slider = screen.getByRole('slider', { name: /Une autre heure, jusqu’à 72 h/ });
      expect(slider).toHaveAttribute('min', '1');
      expect(slider).toHaveAttribute('max', '72');
      expect(slider).toHaveAttribute('step', '1');
      // Au depart, l'heure de la premiere pastille : ce soir 20 h, soit 5 h plus tard.
      expect(slider).toHaveValue('5');
      expect(slider).toHaveAttribute('aria-valuetext', 'aujourd’hui 20h, dans 5 h');
    });

    it('montre l’heure demandée aussitôt, mais ne change la phrase qu’une fois le curseur posé', () => {
      setup();
      const slider = screen.getByRole('slider');
      fireEvent.change(slider, { target: { value: '30' } });
      expect(slider).toHaveAttribute('aria-valuetext', 'demain 21h, dans 30 h');
      // La phrase lue n'a pas bouge : un lecteur d'ecran ne lit pas chaque cran.
      expect(answer()).toContain('Ce soir 20h');
      act(() => {
        vi.advanceTimersByTime(399);
      });
      expect(answer()).toContain('Ce soir 20h');
      act(() => {
        vi.advanceTimersByTime(2);
      });
      expect(answer()).toContain('Demain 21h');
      expect(answer()).toContain('AROME prévoit 15 °C.');
    });

    it('ne lit que la dernière position quand on le fait glisser', () => {
      setup();
      const slider = screen.getByRole('slider');
      for (const value of ['10', '20', '30', '40']) {
        fireEvent.change(slider, { target: { value } });
        act(() => {
          vi.advanceTimersByTime(100);
        });
      }
      // 4 mouvements a 100 ms d'intervalle : rien n'a ete lu en chemin.
      expect(answer()).toContain('Ce soir 20h');
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(answer()).toContain('Après-demain 07h');
      expect(answer().match(/prévoit/g)).toHaveLength(1);
    });

    it('désigne la pastille qui correspond, et aucune quand l’heure n’en a pas', () => {
      setup();
      const slider = screen.getByRole('slider');
      // +23 h : demain 14 h.
      fireEvent.change(slider, { target: { value: '23' } });
      expect(screen.getByRole('button', { name: 'Demain 14h' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      fireEvent.change(slider, { target: { value: '24' } });
      expect(screen.getAllByRole('button').some((chip) => chip.ariaPressed === 'true')).toBe(false);
    });

    it('une pastille prend la main sur un curseur en cours, sans attendre', () => {
      setup();
      fireEvent.change(screen.getByRole('slider'), { target: { value: '30' } });
      fireEvent.click(screen.getByRole('button', { name: 'Demain 08h' }));
      expect(answer()).toContain('Demain 08h');
      expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'demain 08h, dans 17 h');
      // Le delai du curseur ne ramene pas l'ancienne heure.
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(answer()).toContain('Demain 08h');
    });
  });

  describe('une heure sans prévision', () => {
    it('dit qu’aucun modèle ne couvre l’heure, sans aucune valeur', () => {
      const hole = timeline.indexOf('2026-09-29T09:00');
      setup({ holes: [hole] });
      fireEvent.change(screen.getByRole('slider'), { target: { value: String(hole - 15) } });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      const text = answer();
      expect(text).toContain('Demain 09h');
      expect(text).toMatch(/Aucun modèle ne couvre cette heure|n’a pas de température/);
      expect(text).toContain('pas de prévision');
      // Pas un seul chiffre apres l'heure demandee : rien n'est invente.
      expect(text.replace('Demain 09h', '')).not.toMatch(/\d/);
    });
  });

  describe('pluie de l’ensemble', () => {
    const hour = (time: string, overrides: Partial<RainOutlookHour> = {}): RainOutlookHour => ({
      time,
      probability: 0.4,
      median: 0.2,
      p90: 1.2,
      memberCount: 30,
      ...overrides,
    });

    it('n’affiche rien sur la pluie quand l’ensemble n’est pas là', () => {
      setup({ rainOutlook: null });
      expect(answer()).not.toContain('Pluie');
    });

    it('chiffre la part des scénarios de l’ensemble pour l’heure demandée', () => {
      setup({ rainOutlook: [hour('2026-09-28T20:00')] });
      expect(answer()).toContain(
        'Pluie : 40 % des 30 scénarios de l’ensemble annoncent de la pluie (0,1 mm ou plus)',
      );
    });

    it('dit l’absence de scénario pour une heure que l’ensemble ne couvre pas, jamais 0 %', () => {
      setup({ rainOutlook: [hour('2026-09-28T16:00')] });
      expect(answer()).toContain('Pluie : pas de scénario d’ensemble pour cette heure.');
      expect(answer()).not.toContain('0 %');
    });
  });

  it('ne rend rien quand la cascade ne couvre aucune heure à venir', () => {
    const { container } = setup({ now: new Date('2027-06-01T00:00:00Z') });
    expect(container).toBeEmptyDOMElement();
  });

  it('se limite à la fin de la cascade : ni pastille ni cran au-delà de ce qui est prévu', () => {
    // 2 h le 6 octobre : la timeline s'arrete a 7 h, soit cinq heures plus tard (et aucune pastille).
    setup({ now: new Date('2026-10-06T00:00:00Z') });
    expect(screen.getByRole('slider')).toHaveAttribute('max', '5');
    expect(within(screen.getByRole('group')).queryAllByRole('button')).toHaveLength(0);
    // Sans pastille, la reponse est celle de la premiere heure : l'heure qui suit maintenant.
    expect(answer()).toContain('Aujourd’hui 03h');
    expect(answer()).toContain('prévoit');
  });
});
