import { useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  collectBackup,
  parseBackup,
  restoreBackup,
  summarizeBackup,
} from '../../data/cache/backup';
import type { BackupFailure, ParsedBackup } from '../../data/cache/backup';
import { shareFileWithApp } from '../../pwa/androidFiles';
import styles from './Settings.module.css';

const FAILURES: Readonly<Record<BackupFailure, string>> = {
  unreadable: 'Ce fichier n’est pas lisible : ce n’est pas un fichier JSON.',
  foreign: 'Ce fichier n’est pas une sauvegarde de Relevé.',
  version: 'Cette sauvegarde vient d’une version de Relevé que cette version ne sait pas lire.',
};

function plural(count: number, one: string, many: string): string {
  return `${count}\u00a0${count > 1 ? many : one}`;
}

/** « a », « a et b », « a, b et c » : une liste qui se lit. */
function listed(items: readonly string[]): string {
  const last = items.at(-1);
  return items.length < 2 || last === undefined
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} et ${last}`;
}

interface BackupPanelProps {
  /** Appelé une fois la sauvegarde appliquée : la page se recharge pour tout relire. */
  readonly onRestored: () => void;
}

/**
 * Sauvegarde et restauration des données locales. Le fichier reste chez
 * l'utilisateur : rien n'est envoyé ailleurs, et les clés d'API ne sont pas
 * exportées.
 */
export function BackupPanel({ onRestored }: BackupPanelProps) {
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const exportBackup = async () => {
    const backup = await collectBackup(new Date());
    const name = `releve-sauvegarde-${backup.exportedAt.slice(0, 10)}.json`;
    const content = JSON.stringify(backup, null, 2);
    // Dans l'application Android, une WebView ne telecharge rien : la feuille de partage d'Android
    // s'ouvre, et la page dit ce qui est vrai (elle ne sait pas ce que l'utilisateur en fera).
    const file = new File([content], name, { type: 'application/json' });
    if (await shareFileWithApp(file, 'Sauvegarde de Relevé')) {
      setMessage('Choisissez où garder la sauvegarde.');
      return;
    }
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('Sauvegarde exportée.');
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) {
      return;
    }
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      setPending(null);
      setMessage(FAILURES[parsed.failure]);
      return;
    }
    setPending(parsed.backup);
    setMessage(null);
  };

  const apply = async () => {
    if (pending === null) {
      return;
    }
    await restoreBackup(pending, new Date());
    setPending(null);
    setMessage('Sauvegarde restaurée.');
    onRestored();
  };

  const summary = pending === null ? null : summarizeBackup(pending);
  const history =
    summary === null
      ? []
      : [
          summary.journalDays > 0
            ? plural(summary.journalDays, 'jour de journal', 'jours de journal')
            : null,
          summary.calibrationDays > 0
            ? plural(
                summary.calibrationDays,
                'jour de confiance vérifiée',
                'jours de confiance vérifiée',
              )
            : null,
          summary.rainDays > 0
            ? plural(summary.rainDays, 'jour de pluie annoncée', 'jours de pluie annoncée')
            : null,
        ].filter((part): part is string => part !== null);
  const extras =
    summary === null || summary.quickObservations === 0
      ? history
      : [
          ...history,
          plural(summary.quickObservations, 'observation rapide', 'observations rapides'),
        ];
  return (
    <section className={styles.section} aria-labelledby="sauvegarde-titre">
      <p className="eyebrow" id="sauvegarde-titre">
        Sauvegarde
      </p>
      <p className={styles.explanation}>
        Exporte vos favoris, alertes, réglages, choix de modèle, notifications, mesures de Mon
        relevé et observations rapides dans un fichier que vous gardez, pour les retrouver sur un
        autre appareil. L’historique de fiabilité (journal des prévisions, confiance vérifiée,
        probabilités de pluie annoncées) en fait partie : au-delà de 30 jours, rien ne peut le
        recalculer. Rien n’est envoyé ailleurs, et les clés d’API saisies ici ne sont pas exportées.
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.purgeButton} onClick={() => void exportBackup()}>
          Exporter mes données
        </button>
        <label className={styles.purgeButton}>
          Restaurer une sauvegarde
          <input
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={(event) => void readFile(event)}
          />
        </label>
      </div>
      {summary !== null && pending !== null && (
        <div role="group" aria-label="Sauvegarde à restaurer">
          <p className={styles.explanation}>
            Cette sauvegarde contient {plural(summary.favourites, 'favori', 'favoris')},{' '}
            {plural(summary.alerts, 'alerte', 'alertes')} et{' '}
            {plural(summary.modelChoices, 'choix de modèle', 'choix de modèle')}
            {summary.ownReadings > 0 &&
              `, plus ${plural(summary.ownReadings, 'saisie de Mon relevé', 'saisies de Mon relevé')}`}
            .{extras.length > 0 && ` Elle porte aussi ${listed(extras)}.`}
            {pending.dropped > 0 &&
              ` ${plural(pending.dropped, 'élément invalide a été ignoré', 'éléments invalides ont été ignorés')}.`}{' '}
            La restaurer remplace vos favoris, alertes, réglages et choix actuels.
            {history.length > 0 &&
              ' L’historique de fiabilité est réuni à celui de cet appareil, qui l’emporte jour par jour.'}
            {summary !== null &&
              summary.quickObservations > 0 &&
              ' Les observations rapides sont réunies à celles de cet appareil, qui l’emporte heure par heure.'}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.purgeButtonConfirm}
              onClick={() => void apply()}
            >
              Remplacer mes données
            </button>
            <button type="button" className={styles.purgeButton} onClick={() => setPending(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {message !== null && (
        <p className={styles.status} role="status">
          {message}
        </p>
      )}
    </section>
  );
}
