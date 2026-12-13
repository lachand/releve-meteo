import { render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AirHit } from '../../domain/airAlerts';
import type { AlertHit } from '../../domain/alerts';
import type { ProbabilityHit } from '../../domain/probabilityAlerts';
import type { SpreadHit } from '../../domain/spreadAlerts';
import type { AlertRule, NewAlertRule } from '../../domain/types';
import { AlertBanner, AlertRulesEditor } from './Alerts';

const frost: AlertRule = {
  id: 'gel',
  placeId: 'lyon',
  variable: 'temperature',
  comparator: 'lt',
  threshold: 2,
  enabled: true,
};

describe('AlertBanner', () => {
  it("ne rend rien quand aucune alerte n'est franchie", () => {
    const { container } = render(<AlertBanner hits={[]} windUnit="kmh" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('dit chaque alerte franchie, quand et selon quel modele', () => {
    const hit: AlertHit = {
      rule: frost,
      first: { time: '2026-09-29T04:00', value: 1.5, model: 'arpege' },
      extreme: { time: '2026-09-29T05:00', value: 0.4, model: 'arpege' },
      hours: 3,
    };
    render(<AlertBanner hits={[hit]} windUnit="kmh" />);
    const banner = screen.getByRole('region', { name: 'Votre alerte est franchie' });
    expect(banner).toHaveTextContent(
      'Température sous 2 °C : dès mardi 04h, jusqu’à 0,4 °C mardi 05h selon ARPEGE, 3 h au total.',
    );
  });
});

describe('AlertBanner, probabilite', () => {
  it('annonce la part des scenarios de l ensemble, source nommee', () => {
    const rule: AlertRule = {
      ...frost,
      id: 'proba',
      threshold: 0,
      kind: 'probability',
      probability: 40,
    };
    const hit: ProbabilityHit = {
      rule,
      first: { time: '2026-09-29T04:00', share: 0.45 },
      peak: { time: '2026-09-29T04:00', share: 0.45 },
      hours: 1,
      anyTime: 0.6,
      memberCount: 51,
    };
    render(<AlertBanner hits={[]} probabilityHits={[hit]} windUnit="kmh" />);
    const banner = screen.getByRole('region', { name: 'Votre alerte est franchie' });
    expect(banner).toHaveTextContent('pour au moins 40 % des scénarios de l’ensemble');
    expect(banner).toHaveTextContent('45 % des 51 scénarios de l’ensemble ECMWF');
  });
});

describe('AlertBanner, modeles en desaccord', () => {
  const spreadRule: AlertRule = {
    ...frost,
    id: 'ecart',
    comparator: 'gt',
    threshold: 3,
    kind: 'spread',
  };
  const crossing = {
    time: '2026-09-29T07:00' as const,
    variable: 'temperature' as const,
    spread: 6,
    modelCount: 4,
    high: { model: 'arome' as const, value: 16 },
    low: { model: 'arpege' as const, value: 10 },
  };
  const spreadHit: SpreadHit = { rule: spreadRule, first: crossing, extreme: crossing, hours: 1 };

  it('annonce un desaccord seul, avec les deux modeles extremes nommes', () => {
    render(<AlertBanner hits={[]} spreadHits={[spreadHit]} windUnit="kmh" />);
    const banner = screen.getByRole('region', { name: 'Votre alerte est franchie' });
    expect(banner).toHaveTextContent(
      'Modèles en désaccord de plus de 3 °C sur la température : dès mardi 07h, 6 °C d’écart (AROME 16 °C, ARPEGE 10 °C), une heure.',
    );
  });

  it('compte une alerte de valeur et un desaccord ensemble', () => {
    const hit: AlertHit = {
      rule: frost,
      first: { time: '2026-09-29T04:00', value: 1.5, model: 'arpege' },
      extreme: { time: '2026-09-29T04:00', value: 1.5, model: 'arpege' },
      hours: 1,
    };
    render(<AlertBanner hits={[hit]} spreadHits={[spreadHit]} windUnit="kmh" />);
    expect(screen.getByRole('region', { name: 'Vos alertes sont franchies' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('AlertBanner, air, pollens et UV', () => {
  const airRule: AlertRule = {
    id: 'pollen',
    kind: 'air',
    placeId: 'lyon',
    variable: 'pollen',
    comparator: 'gt',
    threshold: 80,
    enabled: true,
  };
  const peak = { time: '2026-09-29T12:00' as const, value: 150, pollen: 'birch' };
  const airHit: AirHit = { rule: airRule, first: peak, extreme: peak, hours: 2 };

  it('annonce une alerte d air seule, avec le pollen en cause et la source CAMS', () => {
    render(<AlertBanner hits={[]} airHits={[airHit]} windUnit="kmh" />);
    const banner = screen.getByRole('region', { name: 'Votre alerte est franchie' });
    expect(banner).toHaveTextContent(
      'Pollens au-dessus de 80 grains/m³ : dès mardi 12h, 150 grains/m³ (bouleau), 2 h au total, prévision CAMS Europe.',
    );
  });
});

describe('AlertRulesEditor', () => {
  // Dimanche 13 decembre 2026, 12h a Paris.
  const NOW = new Date('2026-12-13T11:00:00Z');

  function renderEditor(
    overrides: { readonly rules?: readonly AlertRule[]; readonly windUnit?: 'kmh' | 'kt' } = {},
  ) {
    const onAdd = vi.fn<(rule: NewAlertRule) => void>();
    const onToggle = vi.fn<(id: string) => void>();
    const onRemove = vi.fn<(id: string) => void>();
    const onPause = vi.fn<(id: string, untilUtcMs: number | null) => void>();
    render(
      <AlertRulesEditor
        placeId="lyon"
        placeName="Lyon"
        rules={overrides.rules ?? [frost]}
        windUnit={overrides.windUnit ?? 'kmh'}
        now={NOW}
        onAdd={onAdd}
        onToggle={onToggle}
        onRemove={onRemove}
        onPause={onPause}
      />,
    );
    return { onAdd, onToggle, onRemove, onPause };
  }

  it('dit que les alertes ne sont evaluees qu a l ouverture, faute de serveur', () => {
    renderEditor();
    expect(
      screen.getByText(
        /Sans serveur, Relevé ne peut vous prévenir application fermée que par la veille/,
      ),
    ).toBeInTheDocument();
  });

  it('liste les regles du lieu, les active, les desactive et les supprime', async () => {
    const user = userEvent.setup();
    const props = renderEditor();
    const list = within(screen.getByRole('list', { name: 'Alertes pour Lyon' }));
    const checkbox = list.getByRole('checkbox', { name: /^Température sous 2\s°C$/ });
    expect(checkbox).toBeChecked();
    await user.click(checkbox);
    expect(props.onToggle).toHaveBeenCalledWith('gel');
    await user.click(
      list.getByRole('button', { name: /^Supprimer l’alerte Température sous 2\s°C$/ }),
    );
    expect(props.onRemove).toHaveBeenCalledWith('gel');
  });

  it('ajoute une regle de rafales, seuil saisi en noeuds et enregistre en km/h', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [], windUnit: 'kt' });
    expect(screen.getByText('Aucune alerte pour Lyon.')).toBeInTheDocument();
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    await user.selectOptions(form.getByLabelText('Grandeur'), 'wind');
    await user.selectOptions(form.getByLabelText('Sens'), 'gt');
    const threshold = form.getByLabelText('Seuil (kt)');
    await user.clear(threshold);
    await user.type(threshold, '30');
    await user.click(form.getByRole('button', { name: 'Ajouter' }));
    expect(props.onAdd).toHaveBeenCalledOnce();
    const added = props.onAdd.mock.calls[0]?.[0];
    expect(added).toMatchObject({
      placeId: 'lyon',
      variable: 'wind',
      comparator: 'gt',
      enabled: true,
    });
    expect(added?.threshold).toBeCloseTo(55.56, 2);
  });

  it('accepte la virgule decimale et refuse un seuil illisible', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [] });
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    const threshold = form.getByLabelText('Seuil (°C)');
    await user.clear(threshold);
    await user.type(threshold, 'abc');
    expect(form.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
    await user.clear(threshold);
    await user.type(threshold, '-1,5');
    await user.click(form.getByRole('button', { name: 'Ajouter' }));
    expect(props.onAdd.mock.calls[0]?.[0]?.threshold).toBe(-1.5);
  });

  it('ajoute une regle d ecart entre modeles : sans sens, toujours au-dessus, dans l unite de la grandeur', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [] });
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    expect(form.getByLabelText('Sens')).toBeInTheDocument();
    await user.selectOptions(form.getByLabelText('Type'), 'spread');
    expect(form.queryByLabelText('Sens')).not.toBeInTheDocument();
    const threshold = form.getByLabelText('Écart entre modèles (°C)');
    await user.clear(threshold);
    await user.type(threshold, '4');
    await user.click(form.getByRole('button', { name: 'Ajouter' }));
    expect(props.onAdd).toHaveBeenCalledWith({
      placeId: 'lyon',
      variable: 'temperature',
      comparator: 'gt',
      threshold: 4,
      enabled: true,
      kind: 'spread',
    });
  });

  it('ajoute une regle en probabilite : un sens, un seuil et un pourcentage de scenarios', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [] });
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    await user.selectOptions(form.getByLabelText('Type'), 'probability');
    const threshold = form.getByLabelText('Seuil (°C)');
    await user.clear(threshold);
    await user.type(threshold, '0');
    const share = form.getByLabelText('Au moins (% des scénarios)');
    await user.clear(share);
    await user.type(share, '30');
    await user.click(form.getByRole('button', { name: 'Ajouter' }));
    expect(props.onAdd).toHaveBeenCalledWith({
      placeId: 'lyon',
      variable: 'temperature',
      comparator: 'lt',
      threshold: 0,
      enabled: true,
      kind: 'probability',
      probability: 30,
    });
  });

  it('refuse un pourcentage hors de 1 a 100', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [] });
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    await user.selectOptions(form.getByLabelText('Type'), 'probability');
    const share = form.getByLabelText('Au moins (% des scénarios)');
    for (const bad of ['0', '150', '']) {
      await user.clear(share);
      if (bad !== '') {
        await user.type(share, bad);
      }
      expect(form.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
    }
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  it('ne met pas de type dans une regle de valeur, comme avant l alerte d ecart', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [] });
    await user.click(
      within(screen.getByRole('form', { name: 'Nouvelle alerte' })).getByRole('button', {
        name: 'Ajouter',
      }),
    );
    expect(props.onAdd.mock.calls[0]?.[0]).not.toHaveProperty('kind');
  });

  it('liste une regle d ecart avec sa phrase', () => {
    renderEditor({
      rules: [{ ...frost, id: 'ecart', comparator: 'gt', threshold: 3, kind: 'spread' }],
    });
    expect(
      screen.getByRole('checkbox', {
        name: /^Modèles en désaccord de plus de 3\s°C sur la température$/,
      }),
    ).toBeChecked();
  });

  it('ajoute une regle d air, de pollens ou d UV : toujours au-dessus, seuil propose par grandeur', async () => {
    const user = userEvent.setup();
    const props = renderEditor({ rules: [] });
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    await user.selectOptions(form.getByLabelText('Type'), 'air');
    expect(form.queryByLabelText('Sens')).not.toBeInTheDocument();
    // L'UV est le premier choix, avec son seuil usuel et sans unite : un indice.
    expect(form.getByLabelText('Grandeur')).toHaveValue('uv');
    expect(form.getByLabelText('Seuil (indice)')).toHaveValue('6');
    await user.selectOptions(form.getByLabelText('Grandeur'), 'pollen');
    const threshold = form.getByLabelText('Seuil (grains/m³)');
    expect(threshold).toHaveValue('80');
    await user.clear(threshold);
    await user.type(threshold, '120');
    await user.click(form.getByRole('button', { name: 'Ajouter' }));
    expect(props.onAdd).toHaveBeenCalledWith({
      placeId: 'lyon',
      kind: 'air',
      variable: 'pollen',
      comparator: 'gt',
      threshold: 120,
      enabled: true,
    });
  });

  it('remet le seuil usuel de la grandeur quand on change de type pour l air', async () => {
    const user = userEvent.setup();
    renderEditor({ rules: [] });
    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    await user.selectOptions(form.getByLabelText('Type'), 'air');
    await user.selectOptions(form.getByLabelText('Grandeur'), 'pm25');
    expect(form.getByLabelText('Seuil (µg/m³)')).toHaveValue('25');
  });

  describe('heures concernees', () => {
    const form = () => within(screen.getByRole('form', { name: 'Nouvelle alerte' }));

    it('propose toute la journee d abord, et ne met alors aucune plage dans la regle', async () => {
      const user = userEvent.setup();
      const props = renderEditor({ rules: [] });
      const field = form().getByLabelText('Heures concernées');
      expect(field).toHaveValue('all');
      expect(
        within(field)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual([
        'Toute la journée',
        'Journée (de 7\u00a0h à 22\u00a0h)',
        'Nuit (de 22\u00a0h à 7\u00a0h)',
        'Autres heures',
      ]);
      await user.click(form().getByRole('button', { name: 'Ajouter' }));
      expect(props.onAdd.mock.calls[0]?.[0]).not.toHaveProperty('hours');
    });

    it('enregistre la plage de la nuit, et dit que ce sont des heures de prevision', async () => {
      const user = userEvent.setup();
      const props = renderEditor({ rules: [] });
      expect(screen.getByText(/limite les heures de prévision qui comptent/)).toBeInTheDocument();
      await user.selectOptions(form().getByLabelText('Heures concernées'), 'night');
      await user.click(form().getByRole('button', { name: 'Ajouter' }));
      expect(props.onAdd.mock.calls[0]?.[0]).toMatchObject({ hours: { fromHour: 22, toHour: 7 } });
    });

    it('ouvre deux listes d heures pour d autres heures, minuit compris comme fin', async () => {
      const user = userEvent.setup();
      const props = renderEditor({ rules: [] });
      expect(form().queryByLabelText('Heure de début')).not.toBeInTheDocument();
      await user.selectOptions(form().getByLabelText('Heures concernées'), 'custom');
      await user.selectOptions(form().getByLabelText('Heure de début'), '18');
      await user.selectOptions(form().getByLabelText('Heure de fin'), '0');
      expect(form().getByRole('option', { name: 'minuit', selected: true })).toBeInTheDocument();
      await user.click(form().getByRole('button', { name: 'Ajouter' }));
      expect(props.onAdd.mock.calls[0]?.[0]).toMatchObject({ hours: { fromHour: 18, toHour: 0 } });
    });

    it('refuse deux heures identiques, et le dit', async () => {
      const user = userEvent.setup();
      const props = renderEditor({ rules: [] });
      await user.selectOptions(form().getByLabelText('Heures concernées'), 'custom');
      await user.selectOptions(form().getByLabelText('Heure de début'), '9');
      await user.selectOptions(form().getByLabelText('Heure de fin'), '9');
      expect(form().getByRole('button', { name: 'Ajouter' })).toBeDisabled();
      expect(form().getByLabelText('Heure de fin')).toHaveAttribute('aria-invalid', 'true');
      expect(form().getByText('Choisissez deux heures différentes.')).toBeInTheDocument();
      expect(form().getByLabelText('Heure de fin')).toHaveAccessibleDescription(
        'Choisissez deux heures différentes.',
      );
      expect(props.onAdd).not.toHaveBeenCalled();
      await user.selectOptions(form().getByLabelText('Heure de fin'), '10');
      expect(form().getByRole('button', { name: 'Ajouter' })).toBeEnabled();
      expect(form().queryByText('Choisissez deux heures différentes.')).not.toBeInTheDocument();
    });

    it('met la plage dans la phrase de la regle listee', () => {
      renderEditor({ rules: [{ ...frost, hours: { fromHour: 22, toHour: 7 } }] });
      expect(
        screen.getByRole('checkbox', { name: /^Température sous 2\s°C, de 22\sh à 7\sh$/ }),
      ).toBeChecked();
    });

    it('ajoute la plage aux autres types de regle', async () => {
      const user = userEvent.setup();
      const props = renderEditor({ rules: [] });
      await user.selectOptions(form().getByLabelText('Type'), 'air');
      await user.selectOptions(form().getByLabelText('Heures concernées'), 'day');
      await user.click(form().getByRole('button', { name: 'Ajouter' }));
      expect(props.onAdd.mock.calls[0]?.[0]).toMatchObject({
        kind: 'air',
        hours: { fromHour: 7, toHour: 22 },
      });
    });
  });

  describe('pause', () => {
    const list = () => within(screen.getByRole('list', { name: 'Alertes pour Lyon' }));

    it('propose trois durees, repliees sous « Mettre en pause »', async () => {
      const user = userEvent.setup();
      const props = renderEditor();
      const summary = list().getByText('Mettre en pause');
      expect(summary.closest('details')).not.toHaveAttribute('open');
      await user.click(summary);
      const group = within(
        list().getByRole('group', { name: /^Mettre en pause l’alerte Température sous 2\s°C$/ }),
      );
      expect(group.getAllByRole('button').map((button) => button.textContent)).toEqual([
        '24 heures',
        'Jusqu’à demain matin',
        'Une semaine',
      ]);
      await user.click(group.getByRole('button', { name: '24 heures' }));
      expect(props.onPause).toHaveBeenCalledWith('gel', Date.parse('2026-12-14T11:00:00Z'));
    });

    it('compte demain matin a 7 h du lieu, et la semaine en jours pleins', async () => {
      const user = userEvent.setup();
      const props = renderEditor();
      await user.click(list().getByText('Mettre en pause'));
      await user.click(list().getByRole('button', { name: 'Jusqu’à demain matin' }));
      expect(props.onPause).toHaveBeenLastCalledWith('gel', Date.parse('2026-12-14T06:00:00Z'));
      await user.click(list().getByRole('button', { name: 'Une semaine' }));
      expect(props.onPause).toHaveBeenLastCalledWith('gel', Date.parse('2026-12-20T11:00:00Z'));
    });

    it('dit jusqu a quand une regle est en pause, et la reprend', async () => {
      const user = userEvent.setup();
      const until = Date.parse('2026-12-14T06:00:00Z');
      const props = renderEditor({ rules: [{ ...frost, pausedUntilUtcMs: until }] });
      expect(list().getByText('En pause jusqu’à lundi 07h')).toBeInTheDocument();
      expect(list().queryByText('Mettre en pause')).not.toBeInTheDocument();
      await user.click(
        list().getByRole('button', { name: /^Reprendre l’alerte Température sous 2\s°C$/ }),
      );
      expect(props.onPause).toHaveBeenCalledWith('gel', null);
    });

    it('traite une pause depassee comme une regle sans pause', () => {
      renderEditor({ rules: [{ ...frost, pausedUntilUtcMs: NOW.getTime() }] });
      expect(list().queryByText(/En pause jusqu’à/)).not.toBeInTheDocument();
      expect(list().getByText('Mettre en pause')).toBeInTheDocument();
    });

    it('ne propose pas de pause pour une regle desactivee, mais montre celle qui court', () => {
      const until = Date.parse('2026-12-14T06:00:00Z');
      renderEditor({
        rules: [
          { ...frost, id: 'off', enabled: false },
          { ...frost, id: 'off-pause', enabled: false, pausedUntilUtcMs: until },
        ],
      });
      expect(list().queryByText('Mettre en pause')).not.toBeInTheDocument();
      expect(list().getByText('En pause jusqu’à lundi 07h')).toBeInTheDocument();
    });

    it('rend le focus : au bouton Reprendre apres une pause, au menu apres la reprise', async () => {
      const user = userEvent.setup();
      function Stateful() {
        const [rules, setRules] = useState<readonly AlertRule[]>([frost]);
        return (
          <AlertRulesEditor
            placeId="lyon"
            placeName="Lyon"
            rules={rules}
            windUnit="kmh"
            now={NOW}
            onAdd={() => undefined}
            onToggle={() => undefined}
            onRemove={() => undefined}
            onPause={(id, until) =>
              setRules((current) =>
                current.map((rule) => {
                  if (rule.id !== id) {
                    return rule;
                  }
                  const { pausedUntilUtcMs: _ignored, ...rest } = rule;
                  return until === null ? rest : { ...rest, pausedUntilUtcMs: until };
                }),
              )
            }
          />
        );
      }
      render(<Stateful />);
      await user.click(list().getByText('Mettre en pause'));
      await user.click(list().getByRole('button', { name: 'Une semaine' }));
      const resume = list().getByRole('button', { name: /^Reprendre l’alerte/ });
      expect(resume).toHaveFocus();
      await user.click(resume);
      expect(list().getByText('Mettre en pause')).toHaveFocus();
    });
  });
});
