import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { formulaClimate } from '../../../tests/fixtures/climateFormula';
import { RecordsPanel } from './RecordsPanel';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

const CLIMATE = formulaClimate();

function show(over: Partial<ComponentProps<typeof RecordsPanel>> = {}) {
  return render(
    <RecordsPanel
      climate={CLIMATE}
      today="2026-09-28"
      model="arome"
      tempMax={20.5}
      tempMin={10}
      {...over}
    />,
  );
}

const cell = (container: HTMLElement, name: string): HTMLElement => {
  const found = container.querySelector<HTMLElement>(`[data-donnee="${name}"]`);
  if (found === null) {
    throw new Error(`cellule absente : ${name}`);
  }
  return found;
};

describe('RecordsPanel', () => {
  it('dit le rang du maximum et du minimum prevus, contre un recalcul independant', () => {
    // 28 septembre, serie fabriquee : maximum 20,5 : 108 jours plus bas sur 210 (51 %) ; minimum 10 : 81 plus bas,
    // 8 egaux, 121 plus hauts (rang moyen 40 %, soit « plus bas que celui de 60 % »). Valeurs de reference : Python.
    const { container } = show();
    expect(plain(cell(container, 'records-max-prevu').textContent ?? '')).toBe(
      'AROME prévoit un maximum de 21 °C aujourd’hui',
    );
    expect(plain(cell(container, 'records-max-rang').textContent ?? '')).toBe(
      'plus élevé que celui de 51 % des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation)',
    );
    expect(plain(cell(container, 'records-min-prevu').textContent ?? '')).toBe(
      'AROME prévoit un minimum de 10 °C aujourd’hui',
    );
    expect(plain(cell(container, 'records-min-rang').textContent ?? '')).toBe(
      'plus bas que celui de 60 % des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation)',
    );
  });

  it('ecrit les extremes des jours comparables avec leur date, contre le recalcul independant', () => {
    const { container } = show();
    expect(plain(cell(container, 'records-max-plus-bas').textContent ?? '')).toBe(
      '5,0 °C le 27 septembre 2014',
    );
    expect(plain(cell(container, 'records-max-plus-haut').textContent ?? '')).toBe(
      '35,0 °C le 29 septembre 2019',
    );
    expect(plain(cell(container, 'records-min-plus-bas').textContent ?? '')).toBe(
      '\u22123,0 °C le 1er octobre 1996',
    );
    expect(plain(cell(container, 'records-min-plus-haut').textContent ?? '')).toBe(
      '29,0 °C le 1er octobre 2002',
    );
  });

  it('range les extremes dans un tableau par serie, a legende et a entetes de ligne', () => {
    show();
    for (const [title, label] of [
      ['Maximum', 'maximum'],
      ['Minimum', 'minimum'],
    ] as const) {
      const table = screen.getByRole('table', {
        name: `${title} des jours comparables : 210 jours sur 30 ans, de 1991 à 2020 (réanalyse ERA5, estimation)`,
      });
      expect(
        within(table).getByRole('rowheader', { name: 'Le plus bas' }),
        label,
      ).toBeInTheDocument();
      expect(
        within(table).getByRole('rowheader', { name: 'Le plus haut' }),
        label,
      ).toBeInTheDocument();
      expect(within(table).getAllByRole('cell')).toHaveLength(2);
    }
    expect(screen.getAllByRole('table')).toHaveLength(2);
  });

  it('donne a chaque donnee sa provenance : prevu pour la prevision, estime pour la reanalyse', () => {
    const { container } = show();
    const cells = [...container.querySelectorAll('[data-donnee]')];
    expect(cells).toHaveLength(8);
    for (const element of cells) {
      const name = element.getAttribute('data-donnee') ?? '';
      expect(element.getAttribute('data-provenance')).toBe(
        name.endsWith('-prevu') ? 'forecast' : 'estimated',
      );
    }
  });

  it('ne dit aucun rang sans prevision pour aujourd hui, et garde les extremes', () => {
    const { container } = show({ model: null, tempMax: null, tempMin: null });
    expect(container.querySelector('[data-donnee$="-rang"]')).toBeNull();
    expect(container.querySelector('[data-donnee$="-prevu"]')).toBeNull();
    expect(cell(container, 'records-max-plus-haut')).toBeInTheDocument();
  });

  it('ne dit que le maximum quand le minimum prevu manque, sans le prendre pour zero', () => {
    const { container } = show({ tempMin: null });
    expect(cell(container, 'records-max-rang')).toBeInTheDocument();
    expect(container.querySelector('[data-donnee="records-min-rang"]')).toBeNull();
    expect(container.querySelector('[data-donnee="records-min-prevu"]')).toBeNull();
    // Les extremes du minimum restent : ils ne dependent pas de la prevision.
    expect(cell(container, 'records-min-plus-bas')).toBeInTheDocument();
  });

  it('ecrit « sans exception » pour une prevision au-dessus de tous les jours comparables', () => {
    const { container } = show({ tempMax: 40 });
    expect(plain(cell(container, 'records-max-rang').textContent ?? '')).toBe(
      'plus élevé que celui des 210 jours comparables, sans exception de 1991 à 2020 (réanalyse ERA5, estimation)',
    );
  });

  it('refuse un rang quand la serie a trop peu d annees', () => {
    const short = {
      dates: CLIMATE.dates.filter((date) => date < '2005-01-01'),
      tempMax: CLIMATE.tempMax.slice(0, CLIMATE.dates.filter((date) => date < '2005-01-01').length),
      tempMin: CLIMATE.tempMin.slice(0, CLIMATE.dates.filter((date) => date < '2005-01-01').length),
    };
    const { container } = show({ climate: short });
    expect(screen.getByText(/Pas assez de jours comparables/)).toBeInTheDocument();
    expect(container.querySelector('[data-donnee]')).toBeNull();
    expect(container.querySelector('table')).toBeNull();
  });

  it('n ecrit « record » que pour le nier, dans une phrase qui dit aussi « reanalyse », et jamais « depuis 1991 »', () => {
    const { container } = show({ tempMax: 40, tempMin: -10 });
    const text = plain(container.textContent ?? '');
    expect(text).not.toMatch(/depuis 1991/i);
    const sentences = text.split(/(?<=[.!?])\s+/);
    const withRecord = sentences.filter((sentence) => /record/i.test(sentence));
    expect(withRecord).toHaveLength(1);
    expect(withRecord[0]).toMatch(/réanalyse/);
    expect(withRecord[0]).toMatch(/ne sont pas des records de station/);
  });

  it('dit la definition des jours comparables et l indication d un rang indicatif', () => {
    show();
    expect(
      screen.getByText(/Jours comparables : les 7 jours autour de la date/),
    ).toBeInTheDocument();
    expect(screen.getByText(/il est indicatif/)).toBeInTheDocument();
  });
});
