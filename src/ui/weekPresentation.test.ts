import { describe, expect, it } from 'vitest';
import { dailyPoint } from '../../tests/factories';
import type { DailyValues } from '../../tests/factories';
import type { BlendedDay } from '../domain/dailyBlend';
import type { ModelId } from '../domain/types';
import { MODEL_LABELS } from './modelLabels';
import { daysAreFrozen, daysPhase, weekCumulSentence } from './weekPresentation';

/*
 * Le cumul de la semaine, dit avec ce qui tombe : tant que la semaine n'annonce que de la pluie (ou du
 * sec), la phrase reste celle d'avant ; elle change de mot des qu'une neige, un melange ou une phase
 * inconnue s'y trouve, et les centimetres de neige s'y ajoutent.
 */

const NBSP = '\u00a0';

function day(index: number, values: DailyValues, model: ModelId = 'arome'): BlendedDay {
  const date = new Date(Date.UTC(2026, 11, 28 + index)).toISOString().slice(0, 10);
  return { ...dailyPoint(date, values), model, filledFrom: {} };
}

/** Une semaine : `values` donne les jours, les suivants sont secs. */
function week(values: readonly DailyValues[], model: ModelId = 'arome'): BlendedDay[] {
  return Array.from({ length: 7 }, (_, index) => day(index, values[index] ?? {}, model));
}

const RAIN = { precipitationSum: 2, snowfallSum: 0, weatherCode: 61 } as const;
const SNOW = { precipitationSum: 5, snowfallSum: 3.5, weatherCode: 73 } as const;
// 5 mm d'eau dont 2,5 mm en neige (1,75 cm au rapport de 0,7 cm par mm) : la moitie, donc un melange.
const MIXED = { precipitationSum: 5, snowfallSum: 1.75, weatherCode: 61 } as const;

describe('weekCumulSentence : la semaine ne contient que de la pluie ou du sec', () => {
  it('garde la phrase d avant, avec les modeles de la semaine', () => {
    const models: readonly ModelId[] = [
      'arome',
      'arome',
      'arome',
      'icon_eu',
      'icon_eu',
      'ecmwf',
      'ecmwf',
    ];
    const days = week([
      { precipitationSum: 1.1, snowfallSum: 0, weatherCode: 61 },
      { precipitationSum: 0 },
      { precipitationSum: 3.4, snowfallSum: 0, weatherCode: 61 },
      { precipitationSum: 0.4, snowfallSum: 0, weatherCode: 61 },
      { precipitationSum: 5, snowfallSum: 0, weatherCode: 63 },
      { precipitationSum: 0 },
      { precipitationSum: 4.4, snowfallSum: 0, weatherCode: 63 },
    ]).map((one, index): BlendedDay => ({ ...one, model: models[index] ?? 'arome' }));
    expect(weekCumulSentence(days)).toBe(
      `Cumul de pluie prévu, aujourd’hui compris : 14,3${NBSP}mm sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}, ${MODEL_LABELS.icon_eu} et ${MODEL_LABELS.ecmwf}.`,
    );
  });

  it('dit « 0 mm » d une semaine seche, comme avant', () => {
    expect(weekCumulSentence(week([]))).toBe(
      `Cumul de pluie prévu, aujourd’hui compris : 0${NBSP}mm sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}.`,
    );
  });

  it('ne compte que les sept premiers jours', () => {
    const days = [...week([RAIN]), day(7, SNOW), day(8, SNOW)];
    expect(weekCumulSentence(days)).toBe(
      `Cumul de pluie prévu, aujourd’hui compris : 2${NBSP}mm sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}.`,
    );
  });

  it('dit « au moins » et le nombre de jours sans donnee, comme avant', () => {
    const days = week([RAIN, { precipitationSum: null }, RAIN, { precipitationSum: null }]);
    expect(weekCumulSentence(days)).toBe(
      `Cumul de pluie prévu, aujourd’hui compris : au moins 4${NBSP}mm sur 7${NBSP}jours, selon ${MODEL_LABELS.arome} (2${NBSP}jours sans donnée).`,
    );
  });

  it('dit « 1 jour » au singulier', () => {
    expect(weekCumulSentence(week([RAIN, { precipitationSum: null }]))).toBe(
      `Cumul de pluie prévu, aujourd’hui compris : au moins 2${NBSP}mm sur 7${NBSP}jours, selon ${MODEL_LABELS.arome} (1${NBSP}jour sans donnée).`,
    );
  });

  it('ne dit rien sans aucune valeur, jamais « 0 mm »', () => {
    expect(weekCumulSentence([])).toBeNull();
    expect(
      weekCumulSentence(week(Array.from({ length: 7 }, () => ({ precipitationSum: null })))),
    ).toBeNull();
  });
});

describe('weekCumulSentence : la semaine annonce de la neige', () => {
  it('parle de neige, en centimetres, avec l eau qu elle donne fondue', () => {
    expect(weekCumulSentence(week([SNOW, SNOW, SNOW, SNOW]))).toBe(
      `Cumul de neige prévu, aujourd’hui compris : 14${NBSP}cm de neige (20${NBSP}mm d’eau) sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}.`,
    );
  });

  it('dit de la neige sans hauteur quand le modele ne la donne pas', () => {
    const days = week([{ precipitationSum: 4, snowfallSum: null, weatherCode: 73 }]);
    expect(weekCumulSentence(days)).toBe(
      `Cumul de neige prévu, aujourd’hui compris : de la neige (4${NBSP}mm d’eau) sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}.`,
    );
  });

  it('garde « au moins » quand un jour n a pas de cumul', () => {
    const days = week([SNOW, { precipitationSum: null }]);
    expect(weekCumulSentence(days)).toBe(
      `Cumul de neige prévu, aujourd’hui compris : au moins 3,5${NBSP}cm de neige (5${NBSP}mm d’eau) sur 7${NBSP}jours, selon ${MODEL_LABELS.arome} (1${NBSP}jour sans donnée).`,
    );
  });
});

describe('weekCumulSentence : un melange, ou ce que le modele ne dit pas', () => {
  it('dit pluie et neige meles quand la semaine a de la pluie et de la neige', () => {
    expect(weekCumulSentence(week([RAIN, SNOW]))).toBe(
      `Cumul de pluie et de neige prévu, aujourd’hui compris : 7${NBSP}mm d’eau, pluie et neige mêlées (dont 3,5${NBSP}cm de neige) sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}.`,
    );
  });

  it('dit précipitations quand un jour mouille n a ni neige ni code de temps', () => {
    const days = week([{ precipitationSum: 5, snowfallSum: null, weatherCode: null }]);
    expect(weekCumulSentence(days)).toBe(
      `Cumul de précipitations prévu, aujourd’hui compris : 5${NBSP}mm de précipitations sur 7${NBSP}jours, selon ${MODEL_LABELS.arome}.`,
    );
  });
});

describe('daysPhase : ce que la prévision annonce sur tous ses jours', () => {
  it('dit sec, pluie ou neige selon ce que les jours annoncent', () => {
    expect(daysPhase(week([]))).toBe('dry');
    expect(daysPhase(week([RAIN]))).toBe('rain');
    expect(daysPhase(week([SNOW]))).toBe('snow');
  });

  it('dit pluie et neige mêlées quand la pluie et la neige se suivent dans la prévision', () => {
    expect(daysPhase(week([RAIN, SNOW]))).toBe('mixed');
  });

  it('lit aussi les jours après le septième, que le cumul de la semaine ne compte pas', () => {
    const days = [...week([RAIN]), day(7, SNOW)];
    expect(weekCumulSentence(days)).toContain('Cumul de pluie prévu');
    expect(daysPhase(days)).toBe('mixed');
  });

  it('dit inconnu quand un jour mouillé ne dit pas ce qui tombe, et sans aucun jour', () => {
    expect(daysPhase(week([{ precipitationSum: 5, snowfallSum: null, weatherCode: null }]))).toBe(
      'unknown',
    );
    expect(daysPhase([])).toBe('unknown');
  });
});

describe('daysAreFrozen : la liste des jours explique les millimètres', () => {
  it('dit oui dès qu’un jour est de neige ou de pluie et de neige', () => {
    expect(daysAreFrozen(week([SNOW]))).toBe(true);
    expect(daysAreFrozen(week([MIXED]))).toBe(true);
    // Un seul jour suffit, même après le septième : la liste les montre tous.
    expect(daysAreFrozen([...week([RAIN]), day(7, SNOW)])).toBe(true);
  });

  it('dit non pour la pluie, le sec, une phase inconnue et aucun jour', () => {
    expect(daysAreFrozen(week([]))).toBe(false);
    expect(daysAreFrozen(week([RAIN]))).toBe(false);
    // Une phase inconnue n'est pas de la neige : la liste ne la dit pas, c'est l'éventail qui le fait.
    expect(
      daysAreFrozen(week([{ precipitationSum: 5, snowfallSum: null, weatherCode: null }])),
    ).toBe(false);
    expect(daysAreFrozen([])).toBe(false);
  });
});
