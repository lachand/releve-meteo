import { Ticks } from 'chart.js';
import type { Scale, Tick } from 'chart.js';
import { describe, expect, it } from 'vitest';
import { Chart, axisY, tooltipNumber } from './chartTheme';

describe('chartTheme', () => {
  // Regression : les graduations suivaient la locale anglaise (« 1,026 »
  // pour 1 026 hPa, « 0.10 » mm).
  it('formate les graduations a la francaise', () => {
    expect(Chart.defaults.locale).toBe('fr-FR');
    expect(new Intl.NumberFormat(Chart.defaults.locale).format(1026)).toBe('1 026');
    expect(new Intl.NumberFormat(Chart.defaults.locale).format(0.1)).toBe('0,1');
  });
});

// Chart.js ecrit le moins avec un trait d'union (« -5 ») : DESIGN.md veut le vrai signe moins (U+2212).
describe('chartTheme : le vrai signe moins sur les graduations et les infobulles', () => {
  const MINUS = '\u2212';
  // Ce que `Ticks.formatters.numeric` lit de l'echelle : la locale du graphique et le format de ses graduations.
  const scale = {
    chart: { options: { locale: 'fr-FR' } },
    options: { ticks: {} },
  } as unknown as Scale;
  const ticksOf = (...values: number[]): Tick[] => values.map((value) => ({ value }) as Tick);

  function tickLabel(value: number, ticks: Tick[]): unknown {
    const callback = axisY('°C').ticks?.callback;
    return callback?.call(scale, value, 0, ticks);
  }

  it('ecrit une graduation negative avec le vrai signe moins', () => {
    expect(tickLabel(-5, ticksOf(-10, -5, 0, 5))).toBe(`${MINUS}5`);
    expect(tickLabel(-10, ticksOf(-10, -5, 0, 5))).toBe(`${MINUS}10`);
  });

  it('garde les decimales et la virgule de Chart.js', () => {
    expect(tickLabel(-1.5, ticksOf(-1.5, -1, -0.5, 0))).toBe(`${MINUS}1,5`);
    expect(tickLabel(2.5, ticksOf(0, 2.5, 5, 7.5))).toBe('2,5');
  });

  it('ne change ni zero ni une graduation positive, separateur de milliers compris', () => {
    const ticks = ticksOf(1020, 1022, 1024, 1026);
    expect(tickLabel(1026, ticks)).toBe(Ticks.formatters.numeric.call(scale, 1026, 3, ticks));
    expect(tickLabel(1026, ticks)).toBe('1\u202f026');
    expect(tickLabel(0, ticksOf(-5, 0, 5))).toBe('0');
  });

  it('tooltipNumber : le texte de Chart.js avec le vrai signe moins, jamais -0', () => {
    expect(tooltipNumber({ formattedValue: '-3,2' })).toBe(`${MINUS}3,2`);
    expect(tooltipNumber({ formattedValue: '-0' })).toBe('0');
    expect(tooltipNumber({ formattedValue: '12,5' })).toBe('12,5');
  });
});
