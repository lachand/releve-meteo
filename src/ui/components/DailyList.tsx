import type { CSSProperties } from 'react';
import type { BlendedDay } from '../../domain/dailyBlend';
import { ENSEMBLE_GUST_KMH } from '../../domain/ensemble';
import type { EnsembleDay } from '../../domain/ensemble';
import { classifyPrecipitation, phaseInputOfDay } from '../../domain/precipitationPhase';
import type { Preferences } from '../../domain/types';
import {
  MISSING,
  compassPoint,
  formatCompact,
  formatDayMonth,
  formatInteger,
  formatPercent,
  formatTemperature,
  formatWeekday,
} from '../format';
import { MODEL_LABELS, modelColorVar } from '../modelPresentation';
import {
  SNOW_WATER_NOTE,
  conditionLabel,
  snowHeightPhrase,
  wetHoursPhrase,
} from '../precipitationPresentation';
import { WeatherSymbol } from '../symbols/WeatherSymbol';
import { convertWindSpeed, windUnitLabel } from '../windUnit';
import { daysAreFrozen } from '../weekPresentation';
import styles from './DailyList.module.css';

interface DailyListProps {
  readonly days: readonly BlendedDay[];
  readonly ensemble: readonly EnsembleDay[] | null;
  readonly windUnit: Preferences['units']['wind'];
  readonly today: string;
}

function range(days: readonly BlendedDay[]): { min: number; max: number } | null {
  const values: number[] = [];
  for (const day of days) {
    if (day.tempMin.value !== null) {
      values.push(day.tempMin.value);
    }
    if (day.tempMax.value !== null) {
      values.push(day.tempMax.value);
    }
  }
  if (values.length === 0) {
    return null;
  }
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** En deca, une probabilite d'ensemble n'est que du bruit : on ne l'ecrit pas. */
const NOTABLE_PROBABILITY = 0.1;

function notable(probability: number | null | undefined): boolean {
  return probability !== null && probability !== undefined && probability >= NOTABLE_PROBABILITY;
}

/**
 * Journées à venir : symbole, fourchette de température sur une échelle
 * commune (lecture d'un coup d'œil des tendances), cumul et durée de
 * pluie, rafale maximale, modèle retenu, et, quand l'ensemble ECMWF est
 * disponible, les probabilités de pluie, de gel et de rafales fortes qu'il
 * donne.
 */
export function DailyList({ days, ensemble, windUnit, today }: DailyListProps) {
  if (days.length === 0) {
    return <p className={styles.empty}>Aucune journée complète couverte par un modèle.</p>;
  }
  const scale = range(days);
  const unit = windUnitLabel(windUnit);
  const ensembleByDate = new Map((ensemble ?? []).map((day) => [day.date, day]));
  // Pluie, neige ou melange, jour par jour : lu dans les quantites, le code de temps en second.
  const phases = days.map((day) => classifyPrecipitation(phaseInputOfDay(day)).phase);
  // La meme lecture que la page : l'eventail d'ensemble ne redit pas la note quand la liste la donne.
  const anyFrozen = daysAreFrozen(days);

  return (
    <>
      <ol className={styles.list}>
        {days.map((day, position) => {
          const min = day.tempMin.value;
          const max = day.tempMax.value;
          const span = scale === null ? 1 : Math.max(1, scale.max - scale.min);
          const left = scale === null || min === null ? 0 : ((min - scale.min) / span) * 100;
          const right = scale === null || max === null ? 100 : ((max - scale.min) / span) * 100;
          const ens = ensembleByDate.get(day.date);
          const phase = phases[position] ?? 'unknown';
          const frozen = phase === 'snow' || phase === 'mixed';
          const wetHours = day.precipitationHours.value;
          const wet = wetHours !== null && wetHours > 0;
          const snow = wet && frozen ? snowHeightPhrase(day.snowfallSum.value) : null;
          const condition = conditionLabel(day.weatherCode, phase);
          const gust = convertWindSpeed(day.windGustMax.value, windUnit);
          return (
            <li key={day.date} className={styles.row}>
              <div className={styles.date}>
                <span className={styles.weekday}>
                  {day.date === today ? 'Aujourd’hui' : formatWeekday(day.date)}
                </span>
                <span className={styles.dayMonth}>{formatDayMonth(day.date)}</span>
              </div>
              <div className={styles.symbol} title={condition ?? undefined}>
                <WeatherSymbol code={day.weatherCode} phase={phase} size={34} />
                {condition === null && <span className="visually-hidden">temps non fourni</span>}
              </div>
              <div className={styles.temps}>
                <span className={styles.min} data-donnee>
                  {formatTemperature(min)}°
                </span>
                <span className={styles.track} aria-hidden="true">
                  <span
                    className={styles.bar}
                    style={{ '--l': `${left}%`, '--r': `${100 - right}%` } as CSSProperties}
                  />
                </span>
                <span className={styles.max} data-donnee>
                  {formatTemperature(max)}°
                </span>
              </div>
              <div className={styles.meta}>
                <div className={styles.rain}>
                  <span data-donnee className={styles.rainValue}>
                    {formatCompact(day.precipitationSum.value)}
                    <span className="unit">{frozen ? 'mm d’eau' : 'mm'}</span>
                  </span>
                  <span className={styles.detail}>
                    {wet ? wetHoursPhrase(wetHours, phase) : 'sec'}
                    {snow !== null && ` · ${snow}`}
                    {ens?.rainProbability !== undefined && ens.rainProbability !== null && (
                      <> · ens. {formatPercent(ens.rainProbability)}</>
                    )}
                    {notable(ens?.frostProbability) && (
                      <> · gel ens. {formatPercent(ens?.frostProbability ?? null)}</>
                    )}
                  </span>
                </div>
                <div className={styles.wind}>
                  <span data-donnee>
                    {gust === null ? MISSING : formatInteger(gust)}
                    {gust !== null && <span className="unit">{unit}</span>}
                  </span>
                  <span className={styles.detail}>
                    raf. max
                    {day.windDirectionDominant.value !== null &&
                      ` · vent du ${compassPoint(day.windDirectionDominant.value)}`}
                    {notable(ens?.gustProbability) && (
                      <>
                        {' '}
                        · {formatInteger(convertWindSpeed(ENSEMBLE_GUST_KMH, windUnit))}
                        {'\u00a0'}
                        {unit} et plus ens. {formatPercent(ens?.gustProbability ?? null)}
                      </>
                    )}
                  </span>
                </div>
                <div
                  className={styles.model}
                  style={{ '--model': modelColorVar(day.model) } as CSSProperties}
                >
                  <span className={styles.modelDot} aria-hidden="true" />
                  {MODEL_LABELS[day.model]}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {anyFrozen && <p className={styles.legend}>{SNOW_WATER_NOTE}</p>}
    </>
  );
}
