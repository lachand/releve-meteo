import { lazy, useState } from 'react';
import type { RefreshHours } from '../../domain/refresh';
import type { Preferences } from '../../domain/types';
import type { ApkUpdate } from '../hooks/useApkUpdate';
import type { BackgroundWatch } from '../hooks/useBackgroundWatch';
import { ApkUpdatePanel } from './ApkUpdatePanel';
import { BackupPanel } from './BackupPanel';
import { DiagnosticPanel } from './DiagnosticPanel';
import { DirectionPicker } from './DirectionPicker';
import { failureText } from '../lazyFailure';
import { LazyBoundary } from './LazyBoundary';
import { OfflineMapsPanel } from './OfflineMapsPanel';
import { RefreshSettings } from './RefreshSettings';
import { part } from '../parts';
import styles from './Settings.module.css';
import { WatchSettings } from './WatchSettings';

// Les reglages des cles de Meteo-France (bulletin d'avalanche, mesures des stations) ne servent qu'a ceux qui en
// veulent une : leur code (et celui de leurs phrases) n'est charge qu'a l'ouverture des reglages.
const AvalancheKeyPanel = lazy(() =>
  import('./AvalancheKeyPanel').then((m) => ({ default: m.AvalancheKeyPanel })),
);
const StationObsKeyPanel = lazy(() =>
  import('./StationObsKeyPanel').then((m) => ({ default: m.StationObsKeyPanel })),
);

interface SettingsProps {
  readonly preferences: Preferences;
  readonly onSetWindUnit: (wind: Preferences['units']['wind']) => void;
  readonly onSetTheme: (theme: Preferences['theme']) => void;
  /** Direction visuelle (DESIGN.md section 10) ; absente, le choix du style n'est pas montre. */
  readonly onSetDirection?: (direction: Preferences['direction']) => void;
  /** Lecture rapide ; absente, la case n'est pas montree. */
  readonly onSetQuickReading?: (quick: boolean) => void;
  /** Rythme de l'actualisation automatique des previsions ; absente, la section n'est pas montree. */
  readonly onSetRefreshHours?: (hours: RefreshHours) => void;
  /** Puissance crete solaire ; absente, la section n'est pas montree. */
  readonly onSetPeakKwp?: (peakKwp: number | null) => void;
  /** Cle de l'API des bulletins d'avalanche de Meteo-France ; absente, la section n'est pas montree. */
  readonly onSetMeteoFranceKey?: (key: string | null) => void;
  /**
   * Cle de l'API « Donnees d'observation » de Meteo-France (le sol et la neige mesures a une station), quand elle
   * est distincte de celle du bulletin ; absente, son champ n'est pas montre.
   */
  readonly onSetMeteoFranceObservationsKey?: (key: string | null) => void;
  /** Sauvegarde et restauration ; absente, la section n'est pas montrée. */
  readonly onRestored?: () => void;
  readonly onPurge: () => Promise<void>;
  readonly onClose: () => void;
  /** Veille en arriere-plan ; absente, la section n'est pas montree. */
  readonly watch?: BackgroundWatch;
  /** Mises a jour de l'application Android ; absentes, ou hors de l'application, la section n'est pas montree. */
  readonly apkUpdate?: ApkUpdate;
}

export function Settings({
  preferences,
  onSetWindUnit,
  onSetTheme,
  onSetDirection,
  onSetQuickReading,
  onSetRefreshHours,
  onSetPeakKwp,
  onSetMeteoFranceKey,
  onSetMeteoFranceObservationsKey,
  onRestored,
  onPurge,
  onClose,
  watch,
  apkUpdate,
}: SettingsProps) {
  const [confirmingPurge, setConfirmingPurge] = useState(false);
  const [peakText, setPeakText] = useState(() => String(preferences.solar.peakKwp ?? ''));
  const [purged, setPurged] = useState(false);

  async function handlePurgeClick(): Promise<void> {
    if (!confirmingPurge) {
      setConfirmingPurge(true);
      return;
    }
    await onPurge();
    setConfirmingPurge(false);
    setPurged(true);
  }

  return (
    <div className={styles.overlay} {...part('settings')}>
      <div className={styles.header}>
        <h2>Réglages</h2>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Fermer">
          ✕
        </button>
      </div>

      <section className={styles.section}>
        <p className="eyebrow">Unités</p>
        <label className={styles.field}>
          Vitesse du vent
          <select
            value={preferences.units.wind}
            onChange={(event) => onSetWindUnit(event.target.value as Preferences['units']['wind'])}
          >
            <option value="kmh">km/h</option>
            <option value="kt">nœuds</option>
          </select>
        </label>
      </section>

      <section className={styles.section}>
        <p className="eyebrow">Thème</p>
        <label className={styles.field}>
          Apparence
          <select
            value={preferences.theme}
            onChange={(event) => onSetTheme(event.target.value as Preferences['theme'])}
          >
            <option value="auto">Automatique</option>
            <option value="light">Clair</option>
            <option value="dark">Sombre</option>
          </select>
        </label>
        {onSetDirection !== undefined && (
          <DirectionPicker value={preferences.direction} onChange={onSetDirection} />
        )}
      </section>

      {onSetQuickReading !== undefined && (
        <section className={styles.section}>
          <p className="eyebrow">Lecture</p>
          <label className={styles.checkRow}>
            <input
              type="checkbox"
              checked={preferences.display.quick}
              onChange={(event) => onSetQuickReading(event.target.checked)}
            />
            <span>
              Lecture rapide : l’accueil ne garde que le bulletin du moment, les précipitations au
              quart d’heure et le créneau sec, en grand. Les vigilances, vos alertes et le bulletin
              d’avalanche, si vous l’avez réglé, restent affichés, et toutes les autres vues restent
              à un onglet.
            </span>
          </label>
        </section>
      )}

      {onSetPeakKwp !== undefined && (
        <section className={styles.section}>
          <p className="eyebrow">Solaire (facultatif)</p>
          <label className={styles.field}>
            Puissance crête installée (kWc)
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={peakText}
              onChange={(event) => {
                setPeakText(event.target.value);
                const text = event.target.value.trim().replace(',', '.');
                onSetPeakKwp(text === '' ? null : Number(text));
              }}
            />
          </label>
          <p className={styles.explanation}>
            Laissez vide pour ne rien afficher. La production est une estimation, pas une mesure :
            le rayonnement prévu converti par cette puissance, avec 20 % de pertes forfaitaires,
            sans tenir compte de l’orientation ni des masques. Enregistrée sur cet appareil.
          </p>
        </section>
      )}

      {onSetMeteoFranceKey !== undefined && (
        <LazyBoundary
          fallback={<p className={styles.explanation}>Chargement du réglage de la clé…</p>}
          failure={failureText('Ce réglage')}
        >
          <AvalancheKeyPanel
            savedKey={preferences.apiKeys.meteofrance}
            onSave={onSetMeteoFranceKey}
          />
          {onSetMeteoFranceObservationsKey !== undefined && (
            <StationObsKeyPanel
              savedKey={preferences.apiKeys.meteofranceObservations}
              bulletinKeySaved={preferences.apiKeys.meteofrance !== null}
              onSave={onSetMeteoFranceObservationsKey}
            />
          )}
        </LazyBoundary>
      )}

      {onSetRefreshHours !== undefined && (
        <RefreshSettings
          hours={preferences.refresh.hours}
          onChange={onSetRefreshHours}
          watchStatus={watch?.status ?? null}
        />
      )}

      {watch !== undefined && <WatchSettings watch={watch} />}

      {apkUpdate !== undefined && apkUpdate.installed !== null && (
        <ApkUpdatePanel update={apkUpdate} />
      )}

      <OfflineMapsPanel favourites={preferences.favourites} />

      {onRestored !== undefined && <BackupPanel onRestored={onRestored} />}

      <DiagnosticPanel />

      <section className={styles.section}>
        <p className="eyebrow">Données locales</p>
        <p className={styles.explanation}>
          Efface les prévisions et communes en cache, les favoris, et remet les réglages à zéro sur
          cet appareil. Ne touche à rien côté serveur, il n'y en a pas.
        </p>
        <button
          type="button"
          className={confirmingPurge ? styles.purgeButtonConfirm : styles.purgeButton}
          onClick={() => {
            void handlePurgeClick();
          }}
        >
          {confirmingPurge ? 'Confirmer la purge' : 'Purger les données locales'}
        </button>
        {purged && <p className={styles.status}>Données locales effacées.</p>}
      </section>
    </div>
  );
}
