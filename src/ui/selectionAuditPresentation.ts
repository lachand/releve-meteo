import { SELECTION_AUDIT } from '../domain/selectionAudit';
import type { SelectionAudit } from '../domain/selectionAudit';
import { formatInteger, formatOneDecimal } from './format';
import { MODEL_LABELS } from './modelLabels';

/*
 * Les phrases de l'audit du choix automatique. Chaque chiffre dit sur combien de jours il repose,
 * et rien n'est conclu avant assez de jours. La mesure est celle de la station, la prevision celle
 * de la veille : l'audit ne dit rien d'autre.
 */

const NBSP = '\u00a0';

function days(count: number, one: string, many: string): string {
  return `${formatInteger(count)}${NBSP}${count > 1 ? many : one}`;
}

function degrees(value: number | null): string {
  return `${formatOneDecimal(value)}${NBSP}°C`;
}

/** Aucun jour n'est encore commun au journal et a la confiance verifiee : on le dit, on ne conclut pas. */
export const AUDIT_EMPTY_SENTENCE =
  'L’audit commence quand un jour est à la fois au journal et dans la confiance vérifiée : ouvrez ce lieu un jour, une station mesure le lendemain.';

/** « Sur 12 jours comparés, le modèle retenu a été le plus proche de la mesure 7 fois, ... ». */
export function auditHeadline(audit: SelectionAudit): string {
  if (audit.compared === 0) {
    const checked =
      audit.notCompared > 1
        ? `sur les ${formatInteger(audit.notCompared)} jours déjà vérifiés`
        : 'sur le jour déjà vérifié';
    return `Aucun jour comparable pour l’instant : ${checked}, le modèle retenu n’avait pas de mesure à comparer.`;
  }
  const times = (count: number) => `${formatInteger(count)}${NBSP}fois`;
  return `Sur ${days(audit.compared, 'jour comparé', 'jours comparés')}, le modèle retenu a été le plus proche de la mesure ${times(audit.closest)}, parmi les deux plus proches ${times(audit.topTwo)} ; écart moyen avec le meilleur après coup : ${degrees(audit.meanGap)}.`;
}

/** Ce que l'audit permet de conclure : rien avant assez de jours, puis un repère chiffré. */
export function auditVerdict(audit: SelectionAudit): string {
  if (!audit.conclusive) {
    return `Pas encore assez de jours pour juger le choix : ${days(audit.compared, 'jour comparé', 'jours comparés')} sur ${SELECTION_AUDIT.minDays} nécessaires.`;
  }
  if (audit.fixed.length === 0) {
    return `Aucun autre modèle n’a été noté chacun de ces ${formatInteger(audit.compared)} jours : pas de repère à donner.`;
  }
  return `Sur les mêmes ${formatInteger(audit.compared)} jours, le choix automatique a donné ${degrees(audit.retainedMeanMae)} d’erreur moyenne. À titre de repère, ce qu’aurait donné chaque modèle suivi seul :`;
}

/** Une ligne par modèle suivi seul, face au choix automatique, du plus juste au moins juste. */
export function fixedLines(audit: SelectionAudit): readonly string[] {
  const chosen = audit.retainedMeanMae;
  if (chosen === null) {
    return [];
  }
  return audit.fixed.map(({ model, meanMae }) => {
    const gap = meanMae - chosen;
    const verdict =
      Math.abs(gap) < SELECTION_AUDIT.equivalentDegrees
        ? `a fait aussi bien (écart sous ${formatOneDecimal(SELECTION_AUDIT.equivalentDegrees)}${NBSP}°C)`
        : gap > 0
          ? `a fait mieux de ${degrees(gap)}`
          : `a fait moins bien de ${degrees(-gap)}`;
    return `${MODEL_LABELS[model]} seul : ${degrees(meanMae)}, le choix automatique ${verdict}.`;
  });
}
