import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { snowOutlook, soilProfile, waterBalance } from '../../domain/soil';
import type { SoilHourly } from '../../domain/soil';
import type { DatasetState } from '../hooks/useDataset';
import {
  BALANCE_FORMULA,
  ET0_NOTE,
  SNOW_NOTE,
  SOIL_MOISTURE_NOTE,
  SOIL_SOURCE_NOTE,
  SOIL_STALE_NOTE,
  balanceCell,
  balanceSentence,
  dayLabel,
  millimetresCell,
  missingSoilSentence,
  moistureCell,
  moistureRange,
  moistureRows,
  snowSentence,
  soilNowSentence,
  soilProvision,
  temperatureCell,
  temperatureRange,
  temperatureRows,
} from '../soilPresentation';
import styles from './SoilPanel.module.css';

interface SoilPanelProps {
  readonly state: DatasetState<SoilHourly>;
  readonly now: Date;
}

const WATER_LABEL = 'Précipitations et évapotranspiration, jour par jour';
const TEMPERATURE_LABEL = 'Température du sol, maintenant et sur 48 heures';
const MOISTURE_LABEL = 'Humidité du sol, maintenant et sur 48 heures';

/** Un tableau large : il defile dans sa zone, qui prend le focus au clavier et dit ce qu'elle contient. */
function Scroller({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className={styles.scroller} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/**
 * Sol, neige et eau d'un lieu : le sol maintenant, la neige au sol, le bilan « précipitations moins ET0 » des sept
 * jours et les tableaux. Tout vient d'ICON (DWD) et est une prevision de modele (`forecast`) ; une quantite
 * qu'ICON ne donne pas pour ce point est dite, jamais montree comme nulle. Aucune phrase n'est un conseil.
 */
export function SoilPanel({ state, now }: SoilPanelProps) {
  const series = state.status === 'ready' ? state.value : null;
  const view = useMemo(
    () =>
      series === null
        ? null
        : {
            profile: soilProfile({ series, now }),
            snow: snowOutlook({ series, now }),
            balance: waterBalance({ series, now }),
          },
    [series, now],
  );
  if (state.status === 'idle' || state.status === 'loading') {
    return <p className={styles.muted}>Lecture du sol…</p>;
  }
  if (state.status === 'error' || view === null) {
    return <p className={styles.muted}>Sol et neige indisponibles pour l’instant.</p>;
  }
  const { profile, snow, balance } = view;
  const provision = soilProvision(profile, snow, balance);
  const missing = missingSoilSentence(provision);
  if (!provision.temperature && !provision.moisture && !provision.snow && !provision.water) {
    return <p className={styles.muted}>{missing}</p>;
  }
  const headline = soilNowSentence(profile);
  return (
    <div className={styles.panel}>
      {headline !== null && (
        <p className={styles.headline} data-provenance="forecast">
          {headline}
        </p>
      )}
      {provision.snow && <p data-provenance="forecast">{snowSentence(snow)}</p>}
      {provision.water && <p data-provenance="forecast">{balanceSentence(balance)}</p>}

      {provision.water && (
        <>
          <p className={styles.tableTitle}>{WATER_LABEL}</p>
          <Scroller label={WATER_LABEL}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Jour</th>
                  <th scope="col">Précipitations</th>
                  <th scope="col">ET0</th>
                  <th scope="col">Bilan</th>
                </tr>
              </thead>
              <tbody>
                {balance.days.map((day) => (
                  <tr key={day.date}>
                    <th scope="row">{dayLabel(day.date)}</th>
                    <td data-donnee data-provenance="forecast">
                      {millimetresCell(day.precipitation)}
                    </td>
                    <td data-donnee data-provenance="forecast">
                      {millimetresCell(day.et0)}
                    </td>
                    <td data-donnee data-provenance="forecast">
                      {balanceCell(day.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroller>
        </>
      )}

      {provision.temperature && (
        <>
          <p className={styles.tableTitle}>{TEMPERATURE_LABEL}</p>
          <Scroller label={TEMPERATURE_LABEL}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Profondeur</th>
                  <th scope="col">Maintenant</th>
                  <th scope="col">Sur 48 h</th>
                </tr>
              </thead>
              <tbody>
                {temperatureRows(profile).map(({ key, label, row }) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td data-donnee data-provenance="forecast">
                      {temperatureCell(row.now)}
                    </td>
                    <td data-donnee data-provenance="forecast">
                      {temperatureRange(row.min, row.max)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroller>
        </>
      )}

      {provision.moisture && (
        <>
          <p className={styles.tableTitle}>{MOISTURE_LABEL}</p>
          <Scroller label={MOISTURE_LABEL}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Couche</th>
                  <th scope="col">Maintenant</th>
                  <th scope="col">Sur 48 h</th>
                </tr>
              </thead>
              <tbody>
                {moistureRows(profile).map(({ key, label, row }) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td data-donnee data-provenance="forecast">
                      {moistureCell(row.now)}
                    </td>
                    <td data-donnee data-provenance="forecast">
                      {moistureRange(row.min, row.max)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroller>
        </>
      )}

      {missing !== null && <p className={styles.caption}>{missing}</p>}
      {state.status === 'ready' && state.stale && (
        <p className={styles.caption}>{SOIL_STALE_NOTE}</p>
      )}
      <p className={styles.caption}>{SOIL_SOURCE_NOTE}</p>
      {provision.water && <p className={styles.caption}>{`${ET0_NOTE} ${BALANCE_FORMULA}`}</p>}
      {provision.snow && <p className={styles.caption}>{SNOW_NOTE}</p>}
      {provision.moisture && <p className={styles.caption}>{SOIL_MOISTURE_NOTE}</p>}
    </div>
  );
}
