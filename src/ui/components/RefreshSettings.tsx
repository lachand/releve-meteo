import { REFRESH_CHOICES } from '../../domain/refresh';
import type { RefreshHours } from '../../domain/refresh';
import { androidApp } from '../../pwa/androidApp';
import type { WatchStatus } from '../../pwa/backgroundWatch';
import { useRefreshRecord } from '../hooks/useRefreshRecord';
import {
  REFRESH_LABELS,
  REFRESH_QUOTA_SENTENCE,
  closedAppSentence,
  lastRefreshSentence,
  openPageSentence,
  refreshPlatform,
} from '../refreshPresentation';
import styles from './Settings.module.css';

/*
 * Reglage de l'actualisation automatique des previsions : toutes les heures, toutes les 2 heures, ou jamais.
 * Chaque phrase dit ce que l'appareil fera vraiment, ecran ouvert comme application fermee, et la derniere
 * actualisation menee en arriere-plan est datee : rien n'est promis que la plateforme ne tient pas.
 */

interface RefreshSettingsProps {
  readonly hours: RefreshHours;
  readonly onChange: (hours: RefreshHours) => void;
  /** Etat de la veille du navigateur, ou null quand il n'est pas connu. Sans effet dans l'application Android. */
  readonly watchStatus: WatchStatus | null;
}

export function RefreshSettings({ hours, onChange, watchStatus }: RefreshSettingsProps) {
  const last = useRefreshRecord();
  // L'appel passe toujours par l'objet du pont : une methode Java detachee ne s'execute pas.
  const platform = refreshPlatform({
    android: androidApp()?.refreshWidgets !== undefined,
    watchStatus,
  });
  return (
    <section className={styles.section} aria-labelledby="actualisation-titre">
      <p className="eyebrow" id="actualisation-titre">
        Actualisation automatique
      </p>
      <div className={styles.timing} role="radiogroup" aria-label="Rythme de l’actualisation">
        {REFRESH_CHOICES.map((choice) => (
          <label key={choice} className={styles.checkRow}>
            <input
              type="radio"
              name="refresh-hours"
              checked={hours === choice}
              onChange={() => onChange(choice)}
            />
            <span>{REFRESH_LABELS[choice]}</span>
          </label>
        ))}
      </div>
      <p className={styles.explanation} aria-live="polite">
        {openPageSentence(hours)} {closedAppSentence(hours, platform)}
      </p>
      <p className={styles.explanation}>{lastRefreshSentence(last)}</p>
      <p className={`${styles.explanation} ${styles.hint}`}>{REFRESH_QUOTA_SENTENCE}</p>
    </section>
  );
}
