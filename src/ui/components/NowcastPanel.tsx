import type { Nowcast } from '../../data/mappers/nowcastMapper';
import { NOWCAST_RAIN_MM, summarizeNowcast } from '../../domain/nowcast';
import type { PrecipitationPhase } from '../../domain/precipitationPhase';
import { leadHoursFrom } from '../../domain/time';
import { formatHour } from '../format';
import { nowcastSentence, nowcastSourceLine } from '../nowcastPresentation';
import type { DatasetState } from '../hooks/useDataset';
import { precipitationHeading } from '../precipitationPresentation';
import { nowcastValues } from '../valuesTables';
import { ChartValues } from './ChartValues';
import styles from './NowcastPanel.module.css';
import { ValuesTable } from './ValuesTable';

interface NowcastPanelProps {
  readonly state: DatasetState<Nowcast>;
  readonly now: Date;
  /**
   * Ce qui tombe dans les deux prochaines heures, lu dans la prevision horaire du modele retenu : le quart
   * d'heure ne donne que de l'eau. Sans elle, les mots d'avant (pluie, mm).
   */
  readonly phase?: PrecipitationPhase;
}

/** Échelle verticale : 2 mm par quart d'heure remplit la hauteur. */
const FULL_SCALE_MM = 2;

export function NowcastPanel({ state, now, phase = 'dry' }: NowcastPanelProps) {
  const heading = precipitationHeading(phase);
  if (state.status === 'idle') {
    return null;
  }
  if (state.status === 'loading') {
    return (
      <div
        className={styles.skeleton}
        role="status"
        aria-busy="true"
        aria-label="Chargement du nowcast"
      />
    );
  }
  if (state.status === 'error') {
    return <p className={styles.muted}>{heading} au quart d’heure indisponible pour le moment.</p>;
  }
  const { times, precipitation } = state.value;
  const summary = summarizeNowcast(times, precipitation, now);
  const steps = times
    .map((time, index) => ({ time, value: precipitation[index] ?? null }))
    .filter((step) => leadHoursFrom(now, step.time) * 60 > -15);

  return (
    <div className={styles.panel}>
      <p className={styles.sentence}>{nowcastSentence(summary, phase)}</p>
      <div
        className={styles.chart}
        role="img"
        aria-label={`${heading} par quart d'heure sur deux heures`}
      >
        {steps.map((step) => {
          const value = step.value;
          const ratio = value === null ? 0 : Math.min(1, value / FULL_SCALE_MM);
          return (
            <div key={step.time} className={styles.step}>
              <span
                className={value !== null && value >= NOWCAST_RAIN_MM ? styles.barWet : styles.bar}
                style={{ height: `${Math.max(2, Math.round(ratio * 100))}%` }}
                data-missing={value === null || undefined}
              />
              <span className={styles.tick}>
                {step.time.endsWith(':00') ? formatHour(step.time) : ''}
              </span>
            </div>
          );
        })}
      </div>
      <ChartValues label={`${heading} au quart d’heure sur deux heures`}>
        <ValuesTable data={nowcastValues(steps, phase)} />
      </ChartValues>
      <p className={styles.source}>{nowcastSourceLine(phase)}</p>
    </div>
  );
}
