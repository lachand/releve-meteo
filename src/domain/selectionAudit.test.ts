import { describe, expect, it } from 'vitest';
import type { CalibrationRecord } from './calibration';
import type { JournalEntry } from './journal';
import { SELECTION_AUDIT, auditSelection } from './selectionAudit';
import type { ModelId } from './types';

/*
 * Le choix automatique du modele etait-il le bon ? On rapproche, jour par jour, le modele dont
 * viennent les valeurs annoncees la veille (calibration) de l'erreur mesuree de chaque modele
 * (journal). Rien n'est conclu avant assez de jours, rien n'est devine : un modele retenu qui
 * n'a pas ete note ce jour-la est « non compare », jamais range dernier.
 */

function entry(date: string, errors: readonly (readonly [ModelId, number])[]): JournalEntry {
  return {
    date,
    stationName: 'Lyon / Bron',
    hours: 24,
    observedMin: 10,
    observedMax: 20,
    // Du plus proche au plus eloigne, comme le journal l'ecrit.
    models: [...errors]
      .sort((a, b) => a[1] - b[1])
      .map(([model, mae]) => ({ model, mae, bias: 0 })),
  };
}

function record(date: string, model: ModelId): CalibrationRecord {
  return { date, level: 'high', error: 1, model, issuedAt: 1 };
}

describe('auditSelection', () => {
  it('ne rend rien sans jour commun au journal et à la calibration', () => {
    expect(auditSelection([], [])).toBeNull();
    expect(
      auditSelection([entry('2026-09-27', [['arome', 1]])], [record('2026-09-26', 'arome')]),
    ).toBeNull();
  });

  it('range le modèle retenu parmi ceux de la mesure, et dit son écart avec le meilleur', () => {
    const audit = auditSelection(
      [
        entry('2026-09-27', [
          ['arome', 1.5],
          ['icon_d2', 0.9],
          ['gfs', 2.4],
        ]),
      ],
      [record('2026-09-27', 'arome')],
    );
    expect(audit?.days).toEqual([
      {
        date: '2026-09-27',
        retained: 'arome',
        closest: 'icon_d2',
        rank: 2,
        gap: 0.6,
        retainedMae: 1.5,
        bestMae: 0.9,
      },
    ]);
    expect(audit).toMatchObject({ compared: 1, notCompared: 0, closest: 0, topTwo: 1 });
    expect(audit?.meanGap).toBeCloseTo(0.6, 10);
    expect(audit?.retainedMeanMae).toBe(1.5);
  });

  it('un modèle à égalité avec le meilleur est le plus proche : le rang compte les strictement meilleurs', () => {
    const audit = auditSelection(
      [
        entry('2026-09-27', [
          ['arome', 1],
          ['icon_d2', 1],
          ['gfs', 3],
        ]),
      ],
      [record('2026-09-27', 'icon_d2')],
    );
    expect(audit?.days[0]).toMatchObject({ rank: 1, gap: 0, closest: 'arome' });
    expect(audit?.closest).toBe(1);
  });

  it('compte à part un jour où le modèle retenu n’a pas été noté, sans le ranger dernier', () => {
    const audit = auditSelection(
      [
        entry('2026-09-27', [
          ['arome', 1],
          ['gfs', 2],
        ]),
        entry('2026-09-26', [['icon_d2', 1]]),
      ],
      [record('2026-09-27', 'arome'), record('2026-09-26', 'ecmwf')],
    );
    expect(audit?.days.map((day) => [day.date, day.rank, day.gap])).toEqual([
      ['2026-09-27', 1, 0],
      ['2026-09-26', null, null],
    ]);
    expect(audit).toMatchObject({ compared: 1, notCompared: 1 });
    // Le meilleur de ce jour reste dit : le journal sait qui était le plus proche.
    expect(audit?.days[1]).toMatchObject({ closest: 'icon_d2', retainedMae: null, bestMae: 1 });
  });

  it('un jour du journal sans aucun modèle noté est non comparé, sans modèle le plus proche', () => {
    const audit = auditSelection([entry('2026-09-27', [])], [record('2026-09-27', 'arome')]);
    expect(audit?.days).toEqual([
      {
        date: '2026-09-27',
        retained: 'arome',
        closest: null,
        rank: null,
        gap: null,
        retainedMae: null,
        bestMae: null,
      },
    ]);
    expect(audit).toMatchObject({ compared: 0, notCompared: 1 });
  });

  it('range les jours du plus récent au plus ancien, quel que soit l’ordre des listes', () => {
    const audit = auditSelection(
      [entry('2026-09-25', [['arome', 1]]), entry('2026-09-27', [['arome', 1]])],
      [record('2026-09-27', 'arome'), record('2026-09-25', 'arome')],
    );
    expect(audit?.days.map((day) => day.date)).toEqual(['2026-09-27', '2026-09-25']);
  });

  it('n’a rien à moyenner quand aucun jour n’est comparable', () => {
    const audit = auditSelection(
      [entry('2026-09-27', [['arome', 1]])],
      [record('2026-09-27', 'ecmwf')],
    );
    expect(audit).toMatchObject({
      compared: 0,
      notCompared: 1,
      meanGap: null,
      retainedMeanMae: null,
      fixed: [],
      conclusive: false,
    });
  });

  describe('si l’on avait suivi un seul modèle', () => {
    // Trois jours : le choix automatique prend AROME deux fois, ICON-D2 une fois ; ICON-D2 est noté
    // chaque jour, GFS manque le dernier jour (hors de sa portée) : son échantillon n'est pas le même.
    const journal = [
      entry('2026-09-27', [
        ['arome', 0.8],
        ['icon_d2', 1.2],
        ['gfs', 2],
      ]),
      entry('2026-09-26', [
        ['arome', 1.6],
        ['icon_d2', 0.6],
        ['gfs', 1.8],
      ]),
      entry('2026-09-25', [
        ['arome', 1],
        ['icon_d2', 0.8],
      ]),
    ];
    const calibration = [
      record('2026-09-27', 'arome'),
      record('2026-09-26', 'icon_d2'),
      record('2026-09-25', 'arome'),
    ];

    it('compare le choix automatique à chaque modèle noté sur tous les jours comparés, du plus juste au moins juste', () => {
      const audit = auditSelection(journal, calibration);
      // Choix : 0,8 puis 0,6 puis 1,0 : moyenne 0,8.
      expect(audit?.retainedMeanMae).toBeCloseTo(0.8, 10);
      // ARome seul : 0,8 / 1,6 / 1,0 = 1,13 ; ICON-D2 seul : 1,2 / 0,6 / 0,8 = 0,87. GFS manque un jour : écarté.
      expect(audit?.fixed.map((f) => [f.model, f.days])).toEqual([
        ['icon_d2', 3],
        ['arome', 3],
      ]);
      expect(audit?.fixed[0]?.meanMae).toBeCloseTo(0.8667, 3);
      expect(audit?.fixed[1]?.meanMae).toBeCloseTo(1.1333, 3);
    });

    it('départage deux modèles à égalité par l’ordre habituel des modèles', () => {
      const tie = [
        entry('2026-09-27', [
          ['gfs', 1],
          ['arome', 1],
        ]),
      ];
      const audit = auditSelection(tie, [record('2026-09-27', 'arome')]);
      expect(audit?.fixed.map((f) => f.model)).toEqual(['arome', 'gfs']);
    });
  });

  it('ne conclut qu’à partir du nombre de jours comparés demandé', () => {
    const days = Array.from({ length: SELECTION_AUDIT.minDays }, (_, i) =>
      String(10 + i).padStart(2, '0'),
    );
    const journal = days.map((day) => entry(`2026-09-${day}`, [['arome', 1]]));
    const calibration = days.map((day) => record(`2026-09-${day}`, 'arome'));
    expect(auditSelection(journal.slice(1), calibration.slice(1))?.conclusive).toBe(false);
    expect(auditSelection(journal, calibration)?.conclusive).toBe(true);
  });

  it('un jour non comparable ne compte pas parmi les jours pour conclure', () => {
    const days = Array.from({ length: SELECTION_AUDIT.minDays }, (_, i) =>
      String(10 + i).padStart(2, '0'),
    );
    const journal = days.map((day) => entry(`2026-09-${day}`, [['arome', 1]]));
    const calibration = days.map((day, i) => record(`2026-09-${day}`, i === 0 ? 'ecmwf' : 'arome'));
    expect(auditSelection(journal, calibration)).toMatchObject({
      compared: SELECTION_AUDIT.minDays - 1,
      conclusive: false,
    });
  });
});
