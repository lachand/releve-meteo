import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { buildHourlyTimeline, hourlyPoint } from '../../../tests/factories';
import type { AlertPoint } from '../../domain/alerts';
import type { ModelId } from '../../domain/types';
import { AstroPanel } from './AstroPanel';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

// Lyon, lundi 28 septembre 2026, 15 h 27 a Paris (13 h 27 UTC).
const LYON = { latitude: 45.7578, longitude: 4.832 } as const;
const NOW = new Date('2026-09-28T13:27:00Z');
const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 72);

/** La nuit de 19 h 56 a 7 h 07 : douze etiquettes, de 20 h a 7 h ; le reste n'a pas d'importance (50 %). */
const NIGHT_CLOUDS: Readonly<Record<string, number>> = {
  '2026-09-28T20:00': 5,
  '2026-09-28T21:00': 10,
  '2026-09-28T22:00': 15,
  '2026-09-28T23:00': 20,
  '2026-09-29T00:00': 30,
  '2026-09-29T01:00': 40,
  '2026-09-29T02:00': 55,
  '2026-09-29T03:00': 70,
  '2026-09-29T04:00': 80,
  '2026-09-29T05:00': 90,
  '2026-09-29T06:00': 95,
  '2026-09-29T07:00': 100,
};

function points(
  over: (time: string) => { cloud?: number | null; model?: ModelId; filled?: ModelId } = () => ({}),
): AlertPoint[] {
  return TIMELINE.map((time) => {
    const mine = over(time);
    const cloud = 'cloud' in mine ? (mine.cloud ?? null) : (NIGHT_CLOUDS[time] ?? 50);
    return {
      ...hourlyPoint(time, { cloudCover: cloud }),
      model: mine.model ?? 'icon_d2',
      ...(mine.filled === undefined ? {} : { filledFrom: { cloudCover: mine.filled } }),
    };
  });
}

function show(over: Partial<ComponentProps<typeof AstroPanel>> = {}) {
  return render(<AstroPanel {...LYON} now={NOW} points={points()} {...over} />);
}

/** « 19h53 » -> minutes depuis minuit. */
function minutes(text: string): number {
  const match = /^(\d{2})h(\d{2})?$/.exec(text.trim());
  if (match === null) {
    throw new Error(`heure illisible : ${text}`);
  }
  return Number(match[1]) * 60 + Number(match[2] ?? '0');
}

function cell(id: string): string {
  const element = document.querySelector(`[data-donnee="${id}"]`);
  if (element === null) {
    throw new Error(`valeur absente : ${id}`);
  }
  return plain(element.textContent ?? '');
}

describe('AstroPanel', () => {
  it('dit la phase et l eclairement de la lune, calcules', () => {
    show();
    // PyEphem : 95,62 % le 28 septembre 2026 a 13 h 27 UTC, une gibbeuse decroissante (deux jours apres la pleine lune).
    expect(cell('astro-lune-phase')).toMatch(
      /^Gibbeuse décroissante, 9[56] % du disque éclairé\.$/,
    );
  });

  it('donne le lever et le coucher de la lune du jour a une minute pres de PyEphem', () => {
    show();
    // PyEphem, Lyon, jour de Paris du 28 septembre : lever 19 h 53, coucher 9 h 41.
    expect(Math.abs(minutes(cell('astro-lune-lever')) - (19 * 60 + 53))).toBeLessThanOrEqual(1);
    expect(Math.abs(minutes(cell('astro-lune-coucher')) - (9 * 60 + 41))).toBeLessThanOrEqual(1);
  });

  it('donne la prochaine pleine lune et la prochaine nouvelle lune, avec le jour et l heure', () => {
    show();
    // PyEphem : pleine lune le lundi 26 octobre a 5 h 12, nouvelle lune le samedi 10 octobre a 17 h 50.
    expect(cell('astro-pleine-lune')).toMatch(/^lundi 26 octobre, 05h(0\d|1\d|2[0-5])$/);
    expect(cell('astro-nouvelle-lune')).toMatch(/^samedi 10 octobre, 17h(4\d|5\d)$/);
  });

  it('donne les trois crepuscules, matin et soir, a une minute pres de PyEphem', () => {
    show();
    // PyEphem, Lyon, 28 septembre : civil 7 h 05 / 19 h 56, nautique 6 h 31 / 20 h 31, astronomique 5 h 55 / 21 h 06.
    const expected: readonly [string, number][] = [
      ['civil-matin', 7 * 60 + 5],
      ['civil-soir', 19 * 60 + 56],
      ['nautical-matin', 6 * 60 + 31],
      ['nautical-soir', 20 * 60 + 31],
      ['astronomical-matin', 5 * 60 + 55],
      ['astronomical-soir', 21 * 60 + 6],
    ];
    for (const [key, at] of expected) {
      expect(Math.abs(minutes(cell(`astro-crepuscule-${key}`)) - at)).toBeLessThanOrEqual(1);
    }
    expect(screen.getByRole('table', { name: /crépuscules aujourd’hui/i })).toBeInTheDocument();
  });

  it('dit la nuit, sa nebulosite moyenne prevue et chaque tranche, avec le modele nomme', () => {
    show();
    expect(cell('astro-nuit-moyenne')).toMatch(
      /^Cette nuit, de 19h5[5-7] à 07h0[6-8] : nébulosité moyenne prévue de 51 %\.$/,
    );
    const list = screen.getByRole('list', { name: 'Nébulosité prévue de la nuit' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => plain(item.textContent ?? '')),
    ).toEqual([
      'De 20h à 00h : ciel dégagé, nébulosité de 5 à 20 %.',
      'De 00h à 04h : ciel variable, nébulosité de 30 à 70 %.',
      'De 04h à 08h : ciel couvert, nébulosité de 80 à 100 %.',
    ]);
    expect(screen.getByText(/^Modèle : ICON-D2\./)).toBeInTheDocument();
  });

  it('chaque valeur d astronomie est « calculee », chaque valeur de nuages est « prevue », aucune sans provenance', () => {
    const { container } = show();
    const all = [...container.querySelectorAll('[data-donnee]')];
    expect(all.length).toBeGreaterThan(10);
    for (const element of all) {
      const name = element.getAttribute('data-donnee') ?? '';
      const provenance = element.getAttribute('data-provenance');
      expect(provenance, name).toBe(name.startsWith('astro-nuit') ? 'forecast' : 'computed');
    }
  });

  it('dit que le modele retenu n a pas la nebulosite et d ou elle vient', () => {
    show({
      points: points((time) =>
        time in NIGHT_CLOUDS ? { model: 'arome', filled: 'icon_d2' } : { model: 'arome' },
      ),
    });
    expect(
      screen.getByText(/AROME n’a pas la nébulosité pour ces heures : elle vient d’ICON-D2\./),
    ).toBeInTheDocument();
  });

  it('une bascule de modele au milieu de la nuit se lit, avec l heure', () => {
    show({
      points: points((time) =>
        time >= '2026-09-29T03:00' ? { model: 'icon_eu' } : { model: 'icon_d2' },
      ),
    });
    expect(
      screen.getByText(/Modèles : ICON-D2 de 20h à 03h, puis ICON-EU de 03h à 08h\./),
    ).toBeInTheDocument();
  });

  it('une valeur absente reste absente : la tranche le dit, aucune nebulosite a 0 %', () => {
    show({ points: points((time) => (time in NIGHT_CLOUDS ? { cloud: null } : {})) });
    expect(cell('astro-nuit-tranche')).toBe('De 20h à 08h : nébulosité absente.');
    expect(document.querySelector('[data-donnee="astro-nuit-moyenne"]')).toBeNull();
    expect(screen.getByText('Aucune valeur de nébulosité pour cette nuit.')).toBeInTheDocument();
  });

  it('sans prevision pour la nuit, le dit et ne liste rien', () => {
    show({ points: [] });
    expect(
      screen.getByText('Les prévisions ne couvrent pas la nuit qui vient.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
    // La lune et les crepuscules ne dependent pas des previsions.
    expect(cell('astro-lune-phase')).not.toBe('');
  });

  it('au nord du cercle polaire en ete : pas de nuit, « aucun » explique', () => {
    show({ latitude: 70, longitude: 25, now: new Date('2026-06-21T10:00:00Z') });
    expect(
      screen.getByText(
        'Pas de nuit ici dans les 36 prochaines heures : le soleil ne descend pas à 6° sous l’horizon.',
      ),
    ).toBeInTheDocument();
    expect(cell('astro-crepuscule-civil-matin')).toBe('aucun');
    expect(
      screen.getByText(
        '« aucun » : le soleil ne franchit pas ce seuil aujourd’hui, à cette latitude.',
      ),
    ).toBeInTheDocument();
  });

  it('une lune sans lever ce jour-la le dit, sans inventer d heure', () => {
    // PyEphem, Lyon : le 9 janvier 2026 (jour de Paris), la lune ne se leve pas (elle se leve la veille puis le lendemain).
    show({
      now: new Date('2026-01-09T10:00:00Z'),
      points: [],
    });
    expect(cell('astro-lune-lever')).toBe('pas de lever aujourd’hui');
  });

  // Mesure du 1er janvier : avec le style Lisible (grands caracteres), a 380 px, le tableau des crepuscules
  // depasse sa zone et defile de cote ; une zone qui defile sans prendre le focus est hors de portee du
  // clavier (axe : scrollable-region-focusable). Le carnet n'y echappait que parce que son texte est plus petit.
  it('chaque tableau qui peut defiler est une region nommee, atteignable au clavier', () => {
    show();
    for (const name of [
      'La lune aujourd’hui (calculé, heure de Paris)',
      'Les crépuscules aujourd’hui (calculé, heure de Paris)',
    ]) {
      const region = screen.getByRole('region', { name });
      expect(region).toHaveAttribute('tabindex', '0');
      expect(within(region).getByRole('table')).toBeInTheDocument();
    }
  });

  it('ne juge jamais la nuit : ni « bonne », ni « belle », ni « ideale », ni conseil', () => {
    const { container } = show();
    expect(container.textContent).not.toMatch(
      /bonne nuit|belle nuit|idéal|recommand|conseill|parfait/i,
    );
  });
});
