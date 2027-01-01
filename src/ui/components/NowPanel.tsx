import type { ReactNode } from 'react';
import type { ConfidenceVerdict } from '../../domain/confidence';
import type { BlendedPoint } from '../../domain/modelCascade';
import { classifyPrecipitation, phaseInputOfPoint } from '../../domain/precipitationPhase';
import type { Preferences } from '../../domain/types';
import { describeFilledFrom } from '../fieldPresentation';
import { MISSING, compassPoint, formatCompact, formatInteger, formatOneDecimal } from '../format';
import { CONFIDENCE_LEVEL_LABELS, MODEL_LABELS } from '../modelPresentation';
import {
  SNOW_WATER_NOTE,
  conditionLabel,
  precipitationReadingLabel,
} from '../precipitationPresentation';
import type { SelectionExplanation } from '../selectionExplanation';
import { part } from '../parts';
import { WeatherSymbol } from '../symbols/WeatherSymbol';
import { WindArrow } from '../symbols/WindArrow';
import { convertWindSpeed, windUnitLabel } from '../windUnit';
import { ModelStamp } from './ModelStamp';
import styles from './NowPanel.module.css';

interface NowPanelProps {
  readonly point: BlendedPoint | null;
  readonly confidence: ConfidenceVerdict | null;
  readonly windUnit: Preferences['units']['wind'];
  readonly explanation: SelectionExplanation;
  readonly manual: boolean;
  readonly onExplain: () => void;
  /** Place sous le releve chiffre : le controle au dernier releve de station. */
  readonly children?: ReactNode;
}

function Reading({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className={styles.reading}>
      <dt>{label}</dt>
      <dd data-donnee>
        {value}
        {unit !== undefined && value !== MISSING && <span className="unit">{unit}</span>}
      </dd>
    </div>
  );
}

export function NowPanel({
  point,
  confidence,
  windUnit,
  explanation,
  manual,
  onExplain,
  children,
}: NowPanelProps) {
  if (point === null) {
    return (
      <div className={styles.main}>
        <p className={styles.empty}>
          Aucun modèle ne couvre l’instant présent pour ce lieu. Les échéances suivantes restent
          consultables dans l’onglet « Heures ».
        </p>
        {children}
      </div>
    );
  }

  // Pluie, neige ou melange : lu dans les quantites du modele, pas dans le seul code de temps.
  const { phase } = classifyPrecipitation(phaseInputOfPoint(point));
  const frozen = phase === 'snow' || phase === 'mixed';
  const condition = conditionLabel(point.weatherCode, phase);
  const unit = windUnitLabel(windUnit);
  const speed = convertWindSpeed(point.windSpeed.value, windUnit);
  const gust = convertWindSpeed(point.windGust.value, windUnit);
  const visibilityKm = point.visibility.value === null ? null : point.visibility.value / 1000;
  const filled = describeFilledFrom(point.filledFrom);

  return (
    <div className={styles.panel}>
      <div className={styles.main} {...part('now-main')}>
        <div className={styles.headline}>
          <WeatherSymbol
            code={point.weatherCode}
            cloudCover={point.cloudCover.value}
            isDay={point.isDay}
            phase={phase}
            size={72}
            className={styles.symbol}
            decorative
          />
          <div>
            <p className={styles.temperature} data-donnee {...part('now-temperature')}>
              {formatOneDecimal(point.temperature.value)}
              <span className={styles.degree}>°C</span>
            </p>
            <p className={styles.condition}>
              {condition ?? 'Temps présent non fourni'}
              {point.apparentTemperature.value !== null && (
                <>
                  {' · '}ressenti{' '}
                  <span
                    data-donnee
                  >{`${formatInteger(point.apparentTemperature.value)}\u00a0°C`}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <dl className={styles.readings} {...part('now-readings')}>
          <div className={styles.reading}>
            <dt>Vent</dt>
            <dd data-donnee className={styles.wind}>
              <WindArrow
                speedKmh={point.windSpeed.value}
                directionDeg={point.windDirection.value}
                size={28}
              />
              <span>
                {formatInteger(speed)}
                {speed !== null && <span className="unit">{unit}</span>}
                {point.windDirection.value !== null && (
                  <span className={styles.windFrom}>
                    {' '}
                    du {compassPoint(point.windDirection.value)}
                  </span>
                )}
              </span>
            </dd>
          </div>
          <Reading label="Rafales" value={formatInteger(gust)} unit={unit} />
          <Reading label="Humidité" value={formatInteger(point.humidity.value)} unit="%" />
          <Reading label="Rosée" value={formatOneDecimal(point.dewPoint.value)} unit="°C" />
          <Reading label="Pression" value={formatInteger(point.pressure.value)} unit="hPa" />
          <Reading label="Nébulosité" value={formatInteger(point.cloudCover.value)} unit="%" />
          <Reading label="Visibilité" value={formatCompact(visibilityKm)} unit="km" />
          <Reading
            label={precipitationReadingLabel(phase)}
            value={formatCompact(point.precipitation.value)}
            unit={frozen ? 'mm/h d’eau' : 'mm/h'}
          />
          {frozen && (
            <Reading label="Neige" value={formatCompact(point.snowfall.value)} unit="cm/h" />
          )}
        </dl>
        {frozen && <p className={`note ${styles.waterNote}`}>{SNOW_WATER_NOTE}</p>}
        {children}
      </div>

      <aside
        className={styles.margin}
        aria-label="Modèle retenu et justification"
        {...part('now-margin')}
      >
        <ModelStamp model={point.model} manual={manual} />
        <p className={`note ${styles.justification}`}>{explanation.headline}</p>
        <ul className={styles.reasons}>
          {explanation.reasons.slice(0, 2).map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        {confidence !== null && confidence.level !== 'unavailable' && (
          <p className={styles.confidence}>
            Confiance {CONFIDENCE_LEVEL_LABELS[confidence.level].toLowerCase()} :{' '}
            {confidence.modelCount} modèles comparés à cette heure.
          </p>
        )}
        {filled !== null && (
          <p className={styles.filled}>
            Complété, faute de donnée chez {MODEL_LABELS[point.model]} : {filled}.
          </p>
        )}
        <button type="button" className={styles.explain} onClick={onExplain}>
          Pourquoi ce modèle ?
        </button>
      </aside>
    </div>
  );
}
