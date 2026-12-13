import type { MarineHourly, SeaLevelOutlook, WaveOutlook } from '../../domain/marine';
import { WAVE_OUTLOOK_HOURS } from '../../domain/marine';
import { MISSING, compassPoint, formatHour } from '../format';
import type { DatasetState } from '../hooks/useDataset';
import {
  SEA_CAVEAT,
  SEA_COMPONENTS_NOTE,
  SEA_LEVEL_NOTE,
  SEA_TIDE_TIMES_NOTE,
  SEA_WATER_NOTE,
  currentSeaSentence,
  levelCell,
  metresCell,
  missingSeaSentence,
  peakSeaSentence,
  seaComponentsSentence,
  seaLevelSentence,
  seaProvision,
  seaTemperatureSentence,
  tideExtremeText,
} from '../marinePresentation';
import styles from './MarinePanel.module.css';

interface MarinePanelProps {
  readonly state: DatasetState<MarineHourly>;
  readonly outlook: WaveOutlook | null;
  readonly seaLevel: SeaLevelOutlook | null;
}

/** Une ligne toutes les trois heures, sur les 24 prochaines. */
const ROW_STEP = 3;
const ROW_COUNT = 9;
/** Une journée de marées : quatre pleines et basses mers, pas quarante-huit heures de liste. */
const TIDE_LIST_COUNT = 4;
const TABLE_LABEL = 'Mer, toutes les trois heures';
const TIDES_LABEL = 'Prochaines pleines et basses mers';

/**
 * Mer et houle d'un lieu du littoral : etat courant, houle et clapot, eau, niveau de la mer et
 * marees, pic, et heures a venir. Tout est une prevision de modele (`forecast`) ; une quantite que le
 * service ne fournit pas est dite, jamais montree comme nulle.
 */
export function MarinePanel({ state, outlook, seaLevel }: MarinePanelProps) {
  if (state.status === 'idle' || state.status === 'loading') {
    return <p className={styles.muted}>Lecture des vagues…</p>;
  }
  if (state.status === 'error') {
    return <p className={styles.muted}>Vagues indisponibles pour l’instant.</p>;
  }
  if (outlook === null) {
    return (
      <p className={styles.muted}>
        Le service ne donne pas de vagues pour ce point : il est peut-être trop à l’intérieur des
        terres.
      </p>
    );
  }
  const provision = seaProvision(outlook, seaLevel);
  const headline = currentSeaSentence(outlook);
  const components = seaComponentsSentence(outlook);
  const temperature = seaTemperatureSentence(outlook);
  const peak = peakSeaSentence(outlook, WAVE_OUTLOOK_HOURS);
  const level = seaLevel === null ? null : seaLevelSentence(seaLevel, WAVE_OUTLOOK_HOURS);
  const tide = seaLevel !== null && seaLevel.significant;
  const extremes = seaLevel === null ? [] : seaLevel.extremes.slice(0, TIDE_LIST_COUNT);
  const missing = missingSeaSentence(provision);
  const rows = outlook.hours.filter((_, index) => index % ROW_STEP === 0).slice(0, ROW_COUNT);
  return (
    <div className={styles.panel}>
      <p className={styles.headline} data-provenance={headline === null ? undefined : 'forecast'}>
        {headline ?? 'Hauteur actuelle inconnue.'}
      </p>
      {components !== null && <p data-provenance="forecast">{components}</p>}
      {temperature !== null && <p data-provenance="forecast">{temperature}</p>}
      {peak !== null && <p data-provenance="forecast">{peak}</p>}
      {level !== null && <p data-provenance="forecast">{level}</p>}
      {extremes.length > 0 && (
        <ul className={styles.tides} aria-label={TIDES_LABEL} data-provenance="forecast">
          {extremes.map((extreme) => (
            <li key={extreme.time}>{tideExtremeText(extreme)}</li>
          ))}
        </ul>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className={styles.scroller} role="region" aria-label={TABLE_LABEL} tabIndex={0}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Heure</th>
              <th scope="col">Vagues</th>
              <th scope="col">Période</th>
              <th scope="col">Du</th>
              {provision.components && <th scope="col">Houle</th>}
              {provision.components && <th scope="col">Clapot</th>}
              {tide && <th scope="col">Niveau</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((hour) => (
              <tr key={hour.time}>
                <th scope="row">{formatHour(hour.time)}</th>
                <td data-donnee data-provenance="forecast">
                  {metresCell(hour.height)}
                </td>
                <td data-donnee data-provenance="forecast">
                  {hour.period === null ? MISSING : `${Math.round(hour.period)}\u00a0s`}
                </td>
                <td data-donnee data-provenance="forecast">
                  {compassPoint(hour.direction)}
                </td>
                {provision.components && (
                  <td data-donnee data-provenance="forecast">
                    {metresCell(hour.swell.height)}
                  </td>
                )}
                {provision.components && (
                  <td data-donnee data-provenance="forecast">
                    {metresCell(hour.windWave.height)}
                  </td>
                )}
                {tide && (
                  <td data-donnee data-provenance="forecast">
                    {levelCell(hour.seaLevel)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {missing !== null && <p className={styles.caption}>{missing}</p>}
      <p className={styles.caption}>{SEA_CAVEAT}</p>
      {provision.components && <p className={styles.caption}>{SEA_COMPONENTS_NOTE}</p>}
      {temperature !== null && <p className={styles.caption}>{SEA_WATER_NOTE}</p>}
      {seaLevel !== null && (
        <p className={styles.caption}>
          {extremes.length > 0 ? `${SEA_LEVEL_NOTE} ${SEA_TIDE_TIMES_NOTE}` : SEA_LEVEL_NOTE}
        </p>
      )}
    </div>
  );
}
