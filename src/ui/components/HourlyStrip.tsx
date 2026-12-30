import type { CSSProperties } from 'react';
import { classifyPrecipitation, phaseInputOfPoint } from '../../domain/precipitationPhase';
import type { ForecastBundle, Preferences } from '../../domain/types';
import {
  MISSING,
  compassPoint,
  formatCompact,
  formatDayShort,
  formatHour,
  formatInteger,
  formatTemperature,
} from '../format';
import type { CascadeView } from '../hooks/useCascadeView';
import { hourlyColumns } from '../hourlyColumns';
import { MODEL_LABELS, modelColorVar } from '../modelPresentation';
import { SNOW_WATER_NOTE, stripRowLabel } from '../precipitationPresentation';
import { WeatherSymbol } from '../symbols/WeatherSymbol';
import { WindArrow } from '../symbols/WindArrow';
import { weatherCodeLabel } from '../weatherCodePresentation';
import { convertWindSpeed, windUnitLabel } from '../windUnit';
import styles from './HourlyStrip.module.css';
import { SwitchReasons } from './SwitchReasons';

interface HourlyStripProps {
  readonly bundle: ForecastBundle;
  readonly cascade: CascadeView;
  readonly hours: number;
  readonly windUnit: Preferences['units']['wind'];
  /** Pas en heures entre deux colonnes. */
  readonly step?: number;
  readonly caption: string;
}

/** Seuil sous lequel la ligne de probabilite de pluie est omise, %. */
const PROBABILITY_WORTH_SHOWING = 10;

/** Echelle de la barre de pluie : 8 mm/h remplit la case. */
const RAIN_FULL_SCALE_MM = 8;

/** Neige fraiche, cm, en dessous de laquelle la ligne de neige est omise : des traces, pas de la neige. */
const SNOW_WORTH_SHOWING_CM = 0.1;

export function HourlyStrip({
  bundle,
  cascade,
  hours,
  windUnit,
  step = 1,
  caption,
}: HourlyStripProps) {
  const columns = hourlyColumns(bundle, cascade, hours, step);
  if (columns.length === 0) {
    return <p className={styles.empty}>Aucune échéance couverte par un modèle.</p>;
  }
  const unit = windUnitLabel(windUnit);
  const firstShown = columns[0]?.index ?? 0;
  const lastShown = columns.at(-1)?.index ?? 0;
  // La probabilite n'apporte rien quand elle reste partout sous 10 %.
  const showProbability = columns.some((c) => {
    const probability = c.point.precipitationProbability.value;
    return probability !== null && probability >= PROBABILITY_WORTH_SHOWING;
  });
  // Pluie, neige ou melange, heure par heure : lu dans les quantites, le code de temps en second.
  const phases = columns.map((c) => classifyPrecipitation(phaseInputOfPoint(c.point)).phase);
  const frozen = phases.some((phase) => phase === 'snow' || phase === 'mixed');
  // Une ligne de neige seulement quand une heure en annonce une hauteur : jamais de 0 cm par defaut.
  const showSnow = columns.some((c) => {
    const snow = c.point.snowfall.value;
    return snow !== null && snow >= SNOW_WORTH_SHOWING_CM;
  });

  return (
    // Zone defilante horizontalement : elle doit etre atteignable au clavier
    // pour defiler sans souris (regle axe scrollable-region-focusable).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className={styles.scroller} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="row" className={styles.rowHead}>
              Heure
            </th>
            {columns.map((c) => (
              <th
                key={c.index}
                scope="col"
                className={styles.col}
                data-new-day={c.newDay || undefined}
                data-transition={c.transition || undefined}
              >
                {c.newDay && <span className={styles.day}>{formatDayShort(c.time)}</span>}
                <span className={styles.hour}>{formatHour(c.time)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className={styles.rowHead}>
              Temps
            </th>
            {columns.map((c, position) => (
              <td key={c.index} className={styles.col} data-new-day={c.newDay || undefined}>
                <WeatherSymbol
                  code={c.point.weatherCode}
                  cloudCover={c.point.cloudCover.value}
                  isDay={c.point.isDay}
                  phase={phases[position]}
                  size={30}
                />
                {weatherCodeLabel(c.point.weatherCode) === null && (
                  <span className="visually-hidden">temps non fourni</span>
                )}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={styles.rowHead}>
              °C
            </th>
            {columns.map((c) => (
              <td
                key={c.index}
                className={`${styles.col} ${styles.temperature}`}
                data-new-day={c.newDay || undefined}
                data-donnee
              >
                {formatTemperature(c.point.temperature.value)}
                {c.point.temperature.value !== null && '°'}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={styles.rowHead}>
              {stripRowLabel(phases)}
            </th>
            {columns.map((c) => {
              const mm = c.point.precipitation.value;
              const height = mm === null ? 0 : Math.min(1, mm / RAIN_FULL_SCALE_MM);
              return (
                <td key={c.index} className={styles.col} data-new-day={c.newDay || undefined}>
                  <span className={styles.rainCell}>
                    <span
                      className={mm !== null && mm > 0 ? styles.rainBar : styles.rainBarDry}
                      style={{ '--h': `${Math.round(height * 100)}%` } as CSSProperties}
                      aria-hidden="true"
                    />
                    <span data-donnee className={mm !== null && mm > 0 ? styles.wet : styles.dry}>
                      {mm === null ? MISSING : formatCompact(mm)}
                    </span>
                  </span>
                </td>
              );
            })}
          </tr>
          {showSnow && (
            <tr>
              <th scope="row" className={styles.rowHead}>
                Neige
              </th>
              {columns.map((c) => {
                const snow = c.point.snowfall.value;
                return (
                  <td key={c.index} className={styles.col} data-new-day={c.newDay || undefined}>
                    <span
                      data-donnee
                      className={
                        snow !== null && snow >= SNOW_WORTH_SHOWING_CM ? styles.wet : styles.dry
                      }
                    >
                      {snow === null ? MISSING : formatCompact(snow)}
                      {snow !== null && <span className="visually-hidden"> cm</span>}
                    </span>
                  </td>
                );
              })}
            </tr>
          )}
          {showProbability && (
            <tr>
              <th scope="row" className={styles.rowHead}>
                Proba.
              </th>
              {columns.map((c) => (
                <td key={c.index} className={styles.col} data-new-day={c.newDay || undefined}>
                  <span className={styles.small} data-donnee>
                    {c.point.precipitationProbability.value === null
                      ? MISSING
                      : `${formatInteger(c.point.precipitationProbability.value)}%`}
                  </span>
                </td>
              ))}
            </tr>
          )}
          <tr>
            <th scope="row" className={styles.rowHead}>
              Vent
            </th>
            {columns.map((c) => {
              const speed = convertWindSpeed(c.point.windSpeed.value, windUnit);
              const gust = convertWindSpeed(c.point.windGust.value, windUnit);
              return (
                <td key={c.index} className={styles.col} data-new-day={c.newDay || undefined}>
                  <WindArrow
                    speedKmh={c.point.windSpeed.value}
                    directionDeg={c.point.windDirection.value}
                    size={30}
                  />
                  <span className={styles.small} data-donnee>
                    {formatInteger(speed)}
                    <span className="visually-hidden"> {unit}</span>
                  </span>
                  {gust !== null && (
                    <span className={styles.gust} data-donnee>
                      <span className="visually-hidden">rafales </span>
                      {formatInteger(gust)}
                    </span>
                  )}
                  {c.point.windDirection.value !== null && (
                    <span className={styles.windFrom}>
                      du {compassPoint(c.point.windDirection.value)}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row" className={styles.rowHead}>
              Modèle
            </th>
            {columns.map((c) => (
              <td
                key={c.index}
                className={`${styles.col} ${styles.modelCell}`}
                data-new-day={c.newDay || undefined}
                data-transition={c.transition || undefined}
                style={{ '--model': modelColorVar(c.point.model) } as CSSProperties}
              >
                <span className={styles.modelRule} aria-hidden="true" />
                <span
                  className={
                    c.transition || c === columns[0] ? styles.modelName : 'visually-hidden'
                  }
                >
                  {MODEL_LABELS[c.point.model]}
                </span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {(frozen || showSnow) && (
        <p className={styles.legend}>
          {SNOW_WATER_NOTE}
          {showSnow && ' La ligne «\u00a0Neige\u00a0» est en centimètres.'}
        </p>
      )}
      <p className={styles.legend}>
        Vent en {unit}, rafales en petit. La flèche montre où va le vent, plus épaisse quand il
        forcit ; « du SO » dit d’où il vient. Un filet tireté marque chaque changement de modèle.
      </p>
      <SwitchReasons
        timeline={bundle.timeline}
        switches={cascade.switches.filter(
          (entry) => entry.index >= firstShown && entry.index <= lastShown,
        )}
        title="Pourquoi le modèle change ici"
      />
    </div>
  );
}
