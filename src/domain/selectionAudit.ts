import type { CalibrationRecord } from './calibration';
import type { JournalEntry } from './journal';
import { MODEL_ORDER } from './models';
import type { ModelId } from './types';

/*
 * Le choix automatique du modele etait-il le bon ? Chaque jour qui est a la fois au journal (ce
 * que la station a mesure, et l'erreur de chaque modele prevue la veille) et dans la calibration
 * (le modele dont viennent les valeurs annoncees la veille) est rapproche : le modele retenu
 * a-t-il ete le plus proche de la mesure ? Rien n'est devine : un modele retenu qui n'a pas ete
 * note ce jour-la est « non compare », jamais range dernier, et rien n'est conclu avant assez de
 * jours (comme la confiance verifiee). Temperature seulement, comme le journal.
 */

export const SELECTION_AUDIT = {
  /** Jours comparés minimum pour conclure sur le choix du modele. */
  minDays: 8,
  /** Jours montres dans le tableau. */
  shownDays: 14,
  /** Sous cet ecart de moyenne (°C), deux erreurs sont dites equivalentes. */
  equivalentDegrees: 0.1,
} as const;

export interface AuditedDay {
  readonly date: string;
  /** Modele dont viennent les valeurs annoncees la veille. */
  readonly retained: ModelId;
  /** Modele le plus proche de la mesure ce jour-la (le premier, a egalite) ; null sans modele note. */
  readonly closest: ModelId | null;
  /** Rang du modele retenu parmi les modeles notes (1 = le plus proche, ex aequo compris) ; null s'il n'est pas note. */
  readonly rank: number | null;
  /** Erreur du modele retenu moins celle du plus proche, °C (jamais negative) ; null s'il n'est pas note. */
  readonly gap: number | null;
  /** Erreur absolue moyenne de la temperature horaire du modele retenu, °C. */
  readonly retainedMae: number | null;
  /** Celle du plus proche de la mesure, °C. */
  readonly bestMae: number | null;
}

/** Ce qu'aurait donne un seul modele suivi tous les jours, sur les jours ou le choix automatique est compare. */
export interface FixedModelResult {
  readonly model: ModelId;
  readonly days: number;
  /** Erreur absolue moyenne de ses previsions de la veille, °C. */
  readonly meanMae: number;
}

export interface SelectionAudit {
  /** Les jours communs au journal et a la calibration, du plus recent au plus ancien. */
  readonly days: readonly AuditedDay[];
  /** Jours ou le modele retenu a une erreur mesuree. */
  readonly compared: number;
  /** Jours communs ou il n'en a pas (modele non note ce jour-la) : comptes a part. */
  readonly notCompared: number;
  /** Jours compares ou le modele retenu etait le plus proche de la mesure. */
  readonly closest: number;
  /** Jours compares ou il etait parmi les deux plus proches. */
  readonly topTwo: number;
  /** Ecart moyen avec le plus proche apres coup, °C ; null sans jour compare. */
  readonly meanGap: number | null;
  /** Erreur moyenne du choix automatique sur les jours compares, °C ; null sans jour compare. */
  readonly retainedMeanMae: number | null;
  /** Les modeles notes sur tous les jours compares, du plus juste au moins juste. */
  readonly fixed: readonly FixedModelResult[];
  /** Assez de jours compares pour dire si le choix a ete le bon. */
  readonly conclusive: boolean;
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** L'audit du choix automatique, ou null quand aucun jour n'est commun au journal et a la calibration. */
export function auditSelection(
  journal: readonly JournalEntry[],
  calibration: readonly CalibrationRecord[],
): SelectionAudit | null {
  const entries = new Map(journal.map((entry) => [entry.date, entry]));
  const days: AuditedDay[] = [];
  // Les jours ou le modele retenu a une erreur : rang, ecart, erreur, toujours des nombres.
  const scored: {
    readonly date: string;
    readonly rank: number;
    readonly gap: number;
    readonly mae: number;
  }[] = [];
  for (const record of calibration) {
    const entry = entries.get(record.date);
    if (entry === undefined) {
      continue;
    }
    const leader = entry.models.reduce<(typeof entry.models)[number] | null>(
      (best, candidate) => (best === null || candidate.mae < best.mae ? candidate : best),
      null,
    );
    const retained = entry.models.find((candidate) => candidate.model === record.model);
    const own =
      retained === undefined
        ? null
        : {
            mae: retained.mae,
            // Ex aequo compris : le rang est 1 + le nombre de modeles strictement meilleurs.
            rank: 1 + entry.models.filter((candidate) => candidate.mae < retained.mae).length,
            // Le modele retenu fait partie des modeles notes : il y en a au moins un.
            gap: retained.mae - Math.min(...entry.models.map((candidate) => candidate.mae)),
          };
    days.push({
      date: record.date,
      retained: record.model,
      closest: leader === null ? null : leader.model,
      rank: own === null ? null : own.rank,
      gap: own === null ? null : own.gap,
      retainedMae: own === null ? null : own.mae,
      bestMae: leader === null ? null : leader.mae,
    });
    if (own !== null) {
      scored.push({ date: record.date, rank: own.rank, gap: own.gap, mae: own.mae });
    }
  }
  if (days.length === 0) {
    return null;
  }
  days.sort((a, b) => b.date.localeCompare(a.date));

  const fixed = MODEL_ORDER.flatMap((model): FixedModelResult[] => {
    const maes = scored.flatMap((day) => {
      const own = entries.get(day.date)?.models.find((candidate) => candidate.model === model);
      return own === undefined ? [] : [own.mae];
    });
    return scored.length > 0 && maes.length === scored.length
      ? [{ model, days: scored.length, meanMae: mean(maes) }]
      : [];
  }).sort(
    (a, b) => a.meanMae - b.meanMae || MODEL_ORDER.indexOf(a.model) - MODEL_ORDER.indexOf(b.model),
  );

  return {
    days,
    compared: scored.length,
    notCompared: days.length - scored.length,
    closest: scored.filter((day) => day.rank === 1).length,
    topTwo: scored.filter((day) => day.rank <= 2).length,
    meanGap: scored.length === 0 ? null : mean(scored.map((day) => day.gap)),
    retainedMeanMae: scored.length === 0 ? null : mean(scored.map((day) => day.mae)),
    fixed,
    conclusive: scored.length >= SELECTION_AUDIT.minDays,
  };
}
