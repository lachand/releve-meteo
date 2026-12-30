import type { ReactNode } from 'react';
import { isUsable } from '../../domain/stationObs';
import type { StationObsData } from '../../domain/stationObs';
import type { DatasetState } from '../hooks/useDataset';
import {
  STATION_OBS_KELVIN_NOTE,
  STATION_OBS_KEY_BUTTON,
  STATION_OBS_LOADING,
  STATION_OBS_NO_KEY,
  STATION_OBS_SOURCE_NOTE,
  STATION_OBS_STALE_NOTE,
  STATION_OBS_TEMPERATURE_LABEL,
  STATION_OBS_TEMPERATURE_MISSING,
  STATION_OBS_TITLE,
  failureSentence,
  groundStateSentence,
  hasTemperatures,
  measuredSentence,
  noStationSentence,
  oldSentence,
  passedOverSentence,
  refusesKey,
  snowSentence,
  stationLine,
  temperatureRows,
  tooOldSentence,
} from '../stationObsPresentation';
import styles from './StationObsPanel.module.css';

interface StationObsPanelProps {
  readonly state: DatasetState<StationObsData>;
  readonly now: Date;
  /** L'altitude du lieu, lue dans la prevision (0 : inconnue). */
  readonly elevation: number;
  readonly onOpenSettings: () => void;
}

function Block({ children }: { readonly children: ReactNode }) {
  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>{STATION_OBS_TITLE}</h3>
      {children}
    </div>
  );
}

function KeyButton({ onClick }: { readonly onClick: () => void }) {
  return (
    <div className={styles.actions}>
      <button type="button" className={styles.button} onClick={onClick}>
        {STATION_OBS_KEY_BUTTON}
      </button>
    </div>
  );
}

/** Sans cle : une phrase et le bouton des reglages. Rien n'est demande a Météo-France. */
export function StationObsNoKey({ onOpenSettings }: { readonly onOpenSettings: () => void }) {
  return (
    <Block>
      <p>{STATION_OBS_NO_KEY}</p>
      <KeyButton onClick={onOpenSettings} />
    </Block>
  );
}

function Footer({ stale, kelvin }: { readonly stale: boolean; readonly kelvin: boolean }) {
  return (
    <>
      {stale && <p className={styles.caveat}>{STATION_OBS_STALE_NOTE}</p>}
      <p className={styles.caption}>{STATION_OBS_SOURCE_NOTE}</p>
      {kelvin && <p className={styles.caption}>{STATION_OBS_KELVIN_NOTE}</p>}
    </>
  );
}

/**
 * Le sol et la neige mesures a la station de Météo-France la plus proche : son nom, son numero, sa distance
 * et son altitude, l'age de la mesure, les temperatures du sol a 10, 20, 50 et 100 cm, l'etat du sol et la
 * neige. Chaque valeur est une MESURE (`observed`), jamais melee a la prevision d'ICON du reste du feuillet.
 * Une valeur que la station ne publie pas est dite « non mesuree », jamais montree comme un zero ; une
 * mesure trop vieille pour dire l'etat d'aujourd'hui n'est pas montree.
 */
export function StationObsPanel({ state, now, elevation, onOpenSettings }: StationObsPanelProps) {
  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <Block>
        <p className={styles.muted}>{STATION_OBS_LOADING}</p>
      </Block>
    );
  }
  if (state.status === 'error') {
    return (
      <Block>
        <p>{failureSentence(state.failure)}</p>
        {refusesKey(state.failure) && <KeyButton onClick={onOpenSettings} />}
      </Block>
    );
  }
  const { value: data, stale } = state;
  const { found } = data;
  if (found === null) {
    return (
      <Block>
        <p>{noStationSentence(data)}</p>
        <Footer stale={stale} kelvin={false} />
      </Block>
    );
  }
  const { station, reading } = found;
  if (!isUsable(reading, now)) {
    return (
      <Block>
        <p>{tooOldSentence(station, reading, now)}</p>
        <Footer stale={stale} kelvin={false} />
      </Block>
    );
  }
  const old = oldSentence(reading, now);
  const temperatures = hasTemperatures(reading.soil);
  return (
    <Block>
      <p className={styles.station}>{stationLine(station, elevation)}</p>
      {data.passedOver > 0 && (
        <p className={styles.caveat}>{passedOverSentence(data.passedOver)}</p>
      )}
      <p className={styles.age}>{measuredSentence(reading, now)}</p>
      {old !== null && <p className={styles.caveat}>{old}</p>}
      {temperatures ? (
        <table className={styles.table} aria-label={STATION_OBS_TEMPERATURE_LABEL}>
          <thead>
            <tr>
              <th scope="col">Profondeur</th>
              <th scope="col">Mesure</th>
            </tr>
          </thead>
          <tbody>
            {temperatureRows(reading.soil).map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td data-donnee data-provenance="observed">
                  {row.text}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p data-provenance="observed">{STATION_OBS_TEMPERATURE_MISSING}</p>
      )}
      <p data-provenance="observed">{groundStateSentence(reading.groundState)}</p>
      <p data-provenance="observed">{snowSentence(reading.snowDepthMetres)}</p>
      <Footer stale={stale} kelvin={temperatures} />
    </Block>
  );
}
