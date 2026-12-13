import { describe, expect, it } from 'vitest';
import type { SelectionAudit } from '../domain/selectionAudit';
import { auditHeadline, auditVerdict, fixedLines } from './selectionAuditPresentation';

const NBSP = '\u00a0';
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

function audit(overrides: Partial<SelectionAudit> = {}): SelectionAudit {
  return {
    days: [],
    compared: 12,
    notCompared: 0,
    closest: 7,
    topTwo: 10,
    meanGap: 0.3,
    retainedMeanMae: 0.9,
    // Du plus juste au moins juste, comme le domaine les rend.
    fixed: [
      { model: 'gfs', days: 12, meanMae: 0.7 },
      { model: 'icon_d2', days: 12, meanMae: 0.93 },
      { model: 'arome', days: 12, meanMae: 1.2 },
    ],
    conclusive: true,
    ...overrides,
  };
}

describe('auditHeadline', () => {
  it('dit combien de jours, combien de fois le modèle retenu était le plus proche, et l’écart moyen', () => {
    expect(plain(auditHeadline(audit()))).toBe(
      'Sur 12 jours comparés, le modèle retenu a été le plus proche de la mesure 7 fois, parmi les deux plus proches 10 fois ; écart moyen avec le meilleur après coup : 0,3 °C.',
    );
  });

  it('accorde un jour, une fois', () => {
    expect(plain(auditHeadline(audit({ compared: 1, closest: 1, topTwo: 1, meanGap: 0 })))).toBe(
      'Sur 1 jour comparé, le modèle retenu a été le plus proche de la mesure 1 fois, parmi les deux plus proches 1 fois ; écart moyen avec le meilleur après coup : 0,0 °C.',
    );
  });

  it('dit, sans chiffre inventé, qu’aucun jour n’est comparable', () => {
    expect(
      auditHeadline(
        audit({ compared: 0, notCompared: 3, meanGap: null, retainedMeanMae: null, fixed: [] }),
      ),
    ).toBe(
      'Aucun jour comparable pour l’instant : sur les 3 jours déjà vérifiés, le modèle retenu n’avait pas de mesure à comparer.',
    );
    expect(
      auditHeadline(
        audit({ compared: 0, notCompared: 1, meanGap: null, retainedMeanMae: null, fixed: [] }),
      ),
    ).toContain('sur le jour déjà vérifié, le modèle retenu n’avait pas de mesure');
  });
});

describe('auditVerdict', () => {
  it('ne juge pas le choix avant assez de jours', () => {
    expect(plain(auditVerdict(audit({ conclusive: false, compared: 4 })))).toBe(
      'Pas encore assez de jours pour juger le choix : 4 jours comparés sur 8 nécessaires.',
    );
    expect(plain(auditVerdict(audit({ conclusive: false, compared: 1 })))).toContain(
      '1 jour comparé sur 8',
    );
  });

  it('rappelle l’erreur du choix automatique sur ces jours quand il y a de quoi conclure', () => {
    expect(plain(auditVerdict(audit()))).toBe(
      'Sur les mêmes 12 jours, le choix automatique a donné 0,9 °C d’erreur moyenne. À titre de repère, ce qu’aurait donné chaque modèle suivi seul :',
    );
  });

  it('dit quand aucun autre modèle n’a été noté chaque jour', () => {
    expect(auditVerdict(audit({ fixed: [] }))).toBe(
      'Aucun autre modèle n’a été noté chacun de ces 12 jours : pas de repère à donner.',
    );
  });
});

describe('fixedLines', () => {
  it('compare chaque modèle suivi seul au choix automatique, du plus juste au moins juste', () => {
    expect(fixedLines(audit()).map(plain)).toEqual([
      'GFS seul : 0,7 °C, le choix automatique a fait moins bien de 0,2 °C.',
      'ICON-D2 seul : 0,9 °C, le choix automatique a fait aussi bien (écart sous 0,1 °C).',
      'AROME seul : 1,2 °C, le choix automatique a fait mieux de 0,3 °C.',
    ]);
  });

  it('dit « aussi bien » sous le seuil d’équivalence, de part et d’autre', () => {
    const lines = fixedLines(
      audit({
        retainedMeanMae: 1,
        fixed: [
          { model: 'arome', days: 12, meanMae: 0.95 },
          { model: 'gfs', days: 12, meanMae: 1.04 },
        ],
      }),
    );
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.includes('aussi bien'))).toBe(true);
  });

  it('ne rend rien sans jour compare', () => {
    expect(fixedLines(audit({ retainedMeanMae: null, compared: 0 }))).toEqual([]);
  });

  it('sépare le nombre de son unité d’une espace insécable', () => {
    expect(fixedLines(audit())[0]).toContain(`0,7${NBSP}°C`);
  });
});
