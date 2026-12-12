import { SELECTION_AUDIT } from '../../domain/selectionAudit';
import type { SelectionAudit } from '../../domain/selectionAudit';
import { formatLongDate, formatOneDecimal } from '../format';
import { MODEL_LABELS } from '../modelLabels';
import { auditHeadline, auditVerdict, fixedLines } from '../selectionAuditPresentation';
import styles from './SelectionAuditPanel.module.css';

interface SelectionAuditPanelProps {
  /** null : aucun jour commun au journal et à la confiance vérifiée. */
  readonly audit: SelectionAudit | null;
  /** Le journal ou la confiance vérifiée sont encore en lecture. */
  readonly loading: boolean;
}

const CAPTION_ID = 'audit-choix-legende';

/**
 * Le choix automatique du modèle était-il le bon ? Pour chaque jour déjà vérifié, le modèle dont
 * viennent les valeurs annoncées la veille est rapproché de celui qui s'est révélé le plus proche
 * de la mesure de la station. Rien n'est conclu avant assez de jours, et un modèle non noté un
 * jour n'est jamais rangé dernier : il est compté à part.
 */
export function SelectionAuditPanel({ audit, loading }: SelectionAuditPanelProps) {
  if (loading) {
    return <p className={styles.muted}>Lecture de l’audit…</p>;
  }
  if (audit === null) {
    return (
      <p className={styles.muted}>
        L’audit commence quand un jour est à la fois au journal et dans la confiance vérifiée :
        ouvrez ce lieu un jour, une station mesure le lendemain. Relevé n’affirme pas la justesse de
        son choix avant de l’avoir vérifiée.
      </p>
    );
  }
  const shown = audit.days.slice(0, SELECTION_AUDIT.shownDays);
  const lines = audit.conclusive ? fixedLines(audit) : [];
  return (
    <div className={styles.panel}>
      <p className={styles.headline}>{auditHeadline(audit)}</p>
      <p className={styles.verdict}>{auditVerdict(audit)}</p>
      {lines.length > 0 && (
        <ul className={styles.fixed} aria-label="Ce qu’aurait donné chaque modèle suivi seul">
          {lines.map((line) => (
            <li key={line} data-donnee>
              {line}
            </li>
          ))}
        </ul>
      )}
      <p id={CAPTION_ID} className={styles.caption}>
        Les {shown.length} derniers jours. Chaque jour : le modèle dont venaient les valeurs
        annoncées la veille (prévu), et celui dont la prévision de la veille s’est révélée la plus
        proche de la mesure de la station (mesuré).
      </p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className={styles.scroller} role="region" aria-labelledby={CAPTION_ID} tabIndex={0}>
        <table className={styles.table} aria-labelledby={CAPTION_ID}>
          <thead>
            <tr>
              <th scope="col">Jour</th>
              <th scope="col">Modèle retenu</th>
              <th scope="col">Le plus proche</th>
              <th scope="col">Écart</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((day) => (
              <tr key={day.date}>
                <th scope="row">{formatLongDate(day.date)}</th>
                <td>{MODEL_LABELS[day.retained]}</td>
                <td>{day.closest === null ? 'aucun' : MODEL_LABELS[day.closest]}</td>
                <td data-donnee>
                  {day.gap === null
                    ? 'non noté ce jour-là'
                    : day.rank === 1
                      ? 'le plus proche'
                      : `${formatOneDecimal(day.gap)}\u00a0°C`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Température seulement, comme le journal : le jour est jugé sur la température de chaque
        heure, alors que les valeurs annoncées sont le maximum et le minimum du jour. Station la
        plus proche, sur cet appareil.
        {audit.notCompared > 0 &&
          ` ${audit.notCompared} ${audit.notCompared > 1 ? 'jours ne sont pas comparés' : 'jour n’est pas comparé'} : le modèle retenu n’était pas noté par la station ce jour-là.`}
      </p>
    </div>
  );
}
