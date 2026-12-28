import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { buildHourlyTimeline, hourlyPoint } from '../../../tests/factories';
import type { AlertPoint } from '../../domain/alerts';
import type { EnsembleHourly } from '../../domain/ensemble';
import { NO_SLOT_THRESHOLDS } from '../../domain/slots';
import type { LocalIsoHour, ModelId, SlotThresholds } from '../../domain/types';
import { SlotsPanel } from './SlotsPanel';

// Lundi 28 septembre 2026, 0 h locale : l'heure courante est l'index 10 (10 h).
const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 120);
const NOW_INDEX = 10;

interface Hour {
  readonly rain?: number | null;
  readonly gust?: number | null;
  readonly temperature?: number | null;
  readonly model?: ModelId;
}

function pointsOf(hour: (index: number) => Hour = () => ({})): AlertPoint[] {
  return TIMELINE.map((time: LocalIsoHour, index) => {
    const over = hour(index);
    return {
      ...hourlyPoint(time, {
        precipitation: 'rain' in over ? (over.rain ?? null) : 0,
        windGust: 'gust' in over ? (over.gust ?? null) : 10,
        temperature: 'temperature' in over ? (over.temperature ?? null) : 14,
      }),
      model: over.model ?? 'arome',
    };
  });
}

function ensembleOf(
  count: number,
  rainy: (member: number, index: number) => boolean,
): EnsembleHourly {
  const members = Array.from({ length: count }, (_, member) => member);
  const column = (value: (member: number, index: number) => number) =>
    members.map((member) => TIMELINE.map((_, index) => value(member, index)));
  return {
    timeline: TIMELINE,
    temperature: column(() => 14),
    precipitation: column((member, index) => (rainy(member, index) ? 2 : 0)),
    windGust: column(() => 10),
  };
}

const NOW_TIME = TIMELINE[NOW_INDEX] ?? '';

interface HarnessProps {
  readonly initial?: SlotThresholds;
  readonly points?: readonly (AlertPoint | null)[];
  readonly ensemble?: EnsembleHourly | null;
  readonly ensembleState?: 'idle' | 'loading' | 'ready' | 'error';
  readonly windUnit?: 'kmh' | 'kt';
  readonly nowIndex?: number;
  readonly onChange?: (thresholds: SlotThresholds) => void;
}

/** Le panneau avec un etat de seuils vivant, comme dans l'application. */
function Harness({
  initial = NO_SLOT_THRESHOLDS,
  points = pointsOf(),
  ensemble = null,
  ensembleState = 'ready',
  windUnit = 'kmh',
  nowIndex = NOW_INDEX,
  onChange,
}: HarnessProps) {
  const [thresholds, setThresholds] = useState(initial);
  return (
    <SlotsPanel
      thresholds={thresholds}
      onChange={(next) => {
        setThresholds(next);
        onChange?.(next);
      }}
      points={points}
      nowIndex={nowIndex}
      nowTime={nowIndex === -1 ? null : NOW_TIME}
      ensemble={ensemble}
      ensembleState={ensembleState}
      windUnit={windUnit}
    />
  );
}

function plain(text: string | null): string {
  return (text ?? '').replace(/\u00a0/g, ' ');
}

describe('SlotsPanel : sans seuil', () => {
  it('invite a ecrire un seuil, sans rien lister ni juger', () => {
    render(<Harness />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Écrivez au moins un seuil de pluie, de rafales ou de température',
    );
    expect(screen.queryByRole('list', { name: 'Créneaux selon vos seuils' })).toBeNull();
    expect(
      screen.getByText('Aucun seuil de pluie, de rafales ou de température écrit.'),
    ).toBeVisible();
  });

  it('dit que ce n est pas un conseil et que les seuils restent sur l appareil', () => {
    render(<Harness />);
    expect(document.body.textContent).toContain('Ce n’est pas un conseil');
    expect(document.body.textContent).toContain('gardée sur cet appareil');
  });

  it('offre des champs etiquetes, au bon format de saisie', () => {
    render(<Harness />);
    const form = screen.getByRole('form', { name: 'Mes seuils' });
    for (const name of [
      'Pluie, au plus (mm par heure)',
      'Rafales, au plus (km/h)',
      'Température, au moins (°C)',
      'Température, au plus (°C)',
    ]) {
      const field = within(form).getByLabelText(name);
      expect(field).toHaveAttribute('inputmode', 'decimal');
      expect(field).toHaveValue('');
    }
    expect(within(form).getByLabelText('De')).toHaveValue('');
    expect(within(form).getByRole('option', { name: 'Toute la journée' })).toBeInTheDocument();
    // Les deux listes (de, a) offrent les vingt-quatre heures, minuit compris.
    expect(within(form).getAllByRole('option', { name: 'minuit' })).toHaveLength(2);
    expect(within(form).getAllByRole('option', { name: /^23\sh$/ })).toHaveLength(2);
  });

  it('dit les rafales dans l unite choisie', () => {
    render(<Harness windUnit="kt" />);
    expect(screen.getByLabelText('Rafales, au plus (kt)')).toBeInTheDocument();
  });
});

describe('SlotsPanel : chercher des creneaux', () => {
  it('liste les creneaux, leur modele et leurs valeurs prevues, selon les seuils', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    // De la pluie de 14 h a 15 h : deux creneaux sans pluie aujourd'hui (de 11 h a 14 h, de 16 h a minuit).
    render(
      <Harness
        onChange={onChange}
        points={pointsOf((index) => ({ rain: index === 14 || index === 15 ? 1.2 : 0 }))}
      />,
    );
    await user.type(screen.getByLabelText('Pluie, au plus (mm par heure)'), '0,2');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));

    expect(onChange).toHaveBeenCalledWith({ ...NO_SLOT_THRESHOLDS, rainMaxMm: 0.2 });
    expect(plain(screen.getByText(/^Vos seuils/).textContent)).toBe(
      'Vos seuils : pluie d’au plus 0,2 mm par heure.',
    );
    expect(plain(screen.getByRole('status').textContent)).toMatch(
      /^Selon vos seuils, \d+ créneaux dans les 72 prochaines heures\.$/,
    );

    const list = screen.getByRole('list', { name: 'Créneaux selon vos seuils' });
    const slots = within(list).getAllByRole('listitem', {});
    const first = slots.find((slot) => slot.getAttribute('data-provenance') === 'forecast');
    expect(first).toBeDefined();
    const firstSlot = within(list).getAllByText(/^Aujourd’hui, de 11h à 14h/)[0];
    expect(plain(firstSlot?.textContent ?? '')).toBe('Aujourd’hui, de 11h à 14h (3 heures)');
    expect(within(list).getAllByText('Modèle : AROME.').length).toBeGreaterThan(0);
  });

  it('porte la provenance « prevu » sur chaque creneau et chaque valeur', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText('Rafales, au plus (km/h)'), '40');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    const list = screen.getByRole('list', { name: 'Créneaux selon vos seuils' });
    const items = list.querySelectorAll(':scope > li');
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item).toHaveAttribute('data-provenance', 'forecast');
    }
    const values = list.querySelectorAll('[data-donnee]');
    expect(values.length).toBe(items.length);
    for (const value of values) {
      expect(value).toHaveAttribute('data-donnee', 'creneau-gust');
      expect(value).toHaveAttribute('data-provenance', 'forecast');
      expect(plain(value.textContent)).toBe('au plus 10 km/h');
    }
  });

  it('dit qu aucun creneau ne respecte les seuils, sans proposer de seuil plus large', async () => {
    const user = userEvent.setup();
    render(<Harness points={pointsOf(() => ({ rain: 3 }))} />);
    await user.type(screen.getByLabelText('Pluie, au plus (mm par heure)'), '0');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(plain(screen.getByRole('status').textContent)).toBe(
      'Selon vos seuils, aucun créneau d’au moins 2 heures dans les 72 prochaines heures.',
    );
    expect(screen.queryByRole('list', { name: 'Créneaux selon vos seuils' })).toBeNull();
    expect(plain(screen.getByText(/^Vos seuils/).textContent)).toBe('Vos seuils : aucune pluie.');
  });

  it('nomme la bascule de modele a l interieur d un creneau', async () => {
    const user = userEvent.setup();
    render(<Harness points={pointsOf((index) => ({ model: index < 14 ? 'arome' : 'icon_d2' }))} />);
    await user.type(screen.getByLabelText('Température, au moins (°C)'), '5');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(plain(document.body.textContent)).toContain(
      'Modèles : AROME de 11h à 14h, puis ICON-D2 de 14h à',
    );
  });

  it('dit la part des membres de l ensemble ECMWF d accord, source nommee', async () => {
    const user = userEvent.setup();
    // 51 membres ; 13 d'entre eux annoncent de la pluie a 12 h : 38 respectent le seuil sur le creneau.
    render(<Harness ensemble={ensembleOf(51, (member, index) => member < 13 && index === 12)} />);
    await user.type(screen.getByLabelText('Pluie, au plus (mm par heure)'), '0,2');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(plain(document.body.textContent)).toContain(
      'Ensemble ECMWF : 38 membres sur 51 respectent aussi vos seuils sur tout le créneau.',
    );
  });

  it.each([
    ['loading', 'Ensemble ECMWF : lecture en cours, la part des membres d’accord viendra.'],
    ['error', 'Ensemble ECMWF indisponible : aucune part de membres d’accord n’est donnée.'],
  ] as const)('dit pourquoi l ensemble ne donne pas de part (%s)', (state, sentence) => {
    render(
      <Harness
        initial={{ ...NO_SLOT_THRESHOLDS, rainMaxMm: 0.2 }}
        ensembleState={state}
        ensemble={null}
      />,
    );
    const list = screen.getByRole('list', { name: 'Créneaux selon vos seuils' });
    const lines = within(list).getAllByText(/^Ensemble ECMWF/);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(plain(line.textContent)).toBe(sentence);
    }
  });

  it('chiffre les rafales dans l unite choisie, du champ aux creneaux', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness windUnit="kt" onChange={onChange} />);
    await user.type(screen.getByLabelText('Rafales, au plus (kt)'), '25');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(onChange).toHaveBeenCalledWith({ ...NO_SLOT_THRESHOLDS, gustMaxKmh: 46.3 });
    expect(plain(screen.getByText(/^Vos seuils/).textContent)).toBe(
      'Vos seuils : rafales d’au plus 25 kt.',
    );
    expect(plain(document.body.textContent)).toContain('au plus 5 kt');
  });

  it('ne dit rien a chercher sans heure courante', async () => {
    const user = userEvent.setup();
    render(<Harness nowIndex={-1} />);
    await user.type(screen.getByLabelText('Pluie, au plus (mm par heure)'), '0,2');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Pas de prévision exploitable pour chercher des créneaux, pour le moment.',
    );
  });
});

describe('SlotsPanel : ce qui est ecrit, garde et relu', () => {
  const written: SlotThresholds = {
    rainMaxMm: 0.2,
    gustMaxKmh: 40,
    tempMinC: 8,
    tempMaxC: 22.5,
    hours: { fromHour: 9, toHour: 18 },
  };

  it('relit les seuils gardes dans les champs', () => {
    render(<Harness initial={written} />);
    expect(screen.getByLabelText('Pluie, au plus (mm par heure)')).toHaveValue('0,2');
    expect(screen.getByLabelText('Rafales, au plus (km/h)')).toHaveValue('40');
    expect(screen.getByLabelText('Température, au moins (°C)')).toHaveValue('8');
    expect(screen.getByLabelText('Température, au plus (°C)')).toHaveValue('22,5');
    expect(screen.getByLabelText('De')).toHaveValue('9');
    expect(screen.getByLabelText('À')).toHaveValue('18');
    expect(plain(screen.getByText(/^Vos seuils/).textContent)).toBe(
      'Vos seuils : pluie d’au plus 0,2 mm par heure, rafales d’au plus 40 km/h, température de 8 à 22,5 °C, de 9 h à 18 h.',
    );
  });

  it('garde une plage d heures choisie dans les listes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(screen.getByLabelText('Pluie, au plus (mm par heure)'), '0,2');
    await user.selectOptions(screen.getByLabelText('De'), '9');
    await user.selectOptions(screen.getByLabelText('À'), '18');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(onChange).toHaveBeenCalledWith({
      ...NO_SLOT_THRESHOLDS,
      rainMaxMm: 0.2,
      hours: { fromHour: 9, toHour: 18 },
    });
    expect(plain(screen.getByText(/^Vos seuils/).textContent)).toBe(
      'Vos seuils : pluie d’au plus 0,2 mm par heure, de 9 h à 18 h.',
    );
  });

  it('efface les seuils et vide les champs, sans rien supposer', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={written} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Effacer mes seuils' }));
    expect(onChange).toHaveBeenCalledWith(NO_SLOT_THRESHOLDS);
    expect(screen.getByLabelText('Pluie, au plus (mm par heure)')).toHaveValue('');
    expect(screen.getByLabelText('De')).toHaveValue('');
    expect(screen.getByLabelText('Pluie, au plus (mm par heure)')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Écrivez au moins un seuil');
  });
});

describe('SlotsPanel : fautes de saisie', () => {
  it('dit la faute pres du champ, le relie, met le focus dessus et ne garde rien', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const rain = screen.getByLabelText('Pluie, au plus (mm par heure)');
    await user.type(rain, 'beaucoup');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));

    expect(onChange).not.toHaveBeenCalled();
    expect(rain).toHaveAttribute('aria-invalid', 'true');
    expect(rain).toHaveFocus();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Écrivez un nombre, par exemple 0,2.');
    expect(rain).toHaveAttribute('aria-describedby', alert.id);
  });

  it('met le focus sur la premiere faute de la page et dit toutes les autres', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText('Rafales, au plus (km/h)'), '500');
    await user.type(screen.getByLabelText('Température, au plus (°C)'), 'chaud');
    await user.selectOptions(screen.getByLabelText('De'), '9');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(screen.getByLabelText('Rafales, au plus (km/h)')).toHaveFocus();
    const messages = screen.getAllByRole('alert').map((node) => plain(node.textContent));
    expect(messages).toEqual([
      'Les rafales vont de 0 à 300 km/h.',
      'Écrivez un nombre, par exemple 22.',
      'Choisissez aussi l’heure de fin.',
    ]);
    expect(screen.getByLabelText('À')).toHaveAttribute('aria-invalid', 'true');
  });

  it('retire les fautes une fois la saisie corrigee', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const rain = screen.getByLabelText('Pluie, au plus (mm par heure)');
    await user.type(rain, 'x');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(rain);
    await user.type(rain, '0,5');
    await user.click(screen.getByRole('button', { name: 'Chercher les créneaux' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rain).toHaveAttribute('aria-invalid', 'false');
    expect(rain).toHaveValue('0,5');
  });
});
