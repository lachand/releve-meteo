import { useEffect, useId, useState } from 'react';
import { briefingAt } from '../../domain/briefing';
import type { ConfidenceVerdict } from '../../domain/confidence';
import type { RainOutlookHour } from '../../domain/ensemble';
import { classifyPrecipitation, phaseInputOfPoint } from '../../domain/precipitationPhase';
import { calendarDaysBetween } from '../../domain/time';
import type { ForecastBundle, LocalIsoHour } from '../../domain/types';
import { lastCoveredIndex, whenPicks, whenWindow } from '../../domain/whenPicks';
import type { CascadeView } from '../cascadeView';
import { whenAnswer, whenChipLabel, whenPhrase } from '../whenPresentation';
import styles from './WhenPanel.module.css';

interface WhenPanelProps {
  readonly bundle: ForecastBundle;
  readonly cascade: CascadeView;
  readonly confidence: readonly ConfidenceVerdict[] | null;
  /** Pluie probable heure par heure d'apres l'ensemble ; null sans ensemble. */
  readonly rainOutlook: readonly RainOutlookHour[] | null;
}

/** Une heure demandee : son index et son etiquette, pour la retrouver quand la timeline se renouvelle. */
interface Request {
  readonly index: number;
  readonly time: LocalIsoHour;
}

/** Le curseur est lu apres ce delai sans mouvement : un lecteur d'ecran ne lit pas chaque cran. */
const SETTLE_MS = 400;

function resolve(
  request: Request | null,
  timeline: readonly LocalIsoHour[],
  first: number,
  last: number,
): number | null {
  if (request === null) {
    return null;
  }
  const index =
    timeline[request.index] === request.time ? request.index : timeline.indexOf(request.time);
  return index >= first && index <= last ? index : null;
}

/**
 * « Quand ? » : le bulletin pour n'importe quelle heure des 72 prochaines heures. Des pastilles
 * (ce soir, demain matin, demain 14h...) et un curseur choisissent l'heure ; la reponse est la phrase
 * du bulletin pour cette heure, avec le modele retenu a ce moment-la. Quand le modele n'est plus celui
 * d'aujourd'hui, la bascule est dite avec sa raison. Rien n'est invente au-dela de la cascade.
 */
export function WhenPanel({ bundle, cascade, confidence, rainOutlook }: WhenPanelProps) {
  const sliderId = useId();
  // Ce que l'on vient de demander (immediat), et ce qui est lu a l'ecran et au lecteur d'ecran
  // (immediat pour une pastille, retarde pour le curseur).
  const [requested, setRequested] = useState<Request | null>(null);
  const [settled, setSettled] = useState<Request | null>(null);

  useEffect(() => {
    if (requested === settled) {
      return;
    }
    const timer = window.setTimeout(() => setSettled(requested), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [requested, settled]);

  const { timeline } = bundle;
  const { nowIndex } = cascade;
  const span = whenWindow({ nowIndex, lastIndex: lastCoveredIndex(cascade.points) });
  if (span === null) {
    return null;
  }
  const picks = whenPicks({ timeline, nowIndex, lastIndex: lastCoveredIndex(cascade.points) });
  const fallback = picks[0]?.index ?? span.first;
  const requestedIndex = resolve(requested, timeline, span.first, span.last) ?? fallback;
  const shownIndex = resolve(settled, timeline, span.first, span.last) ?? fallback;

  const nowTime = timeline[nowIndex];
  const dayOffsetOf = (index: number): number => {
    const time = timeline[index];
    return nowTime === undefined || time === undefined ? 0 : calendarDaysBetween(nowTime, time);
  };

  const shownTime = timeline[shownIndex] ?? '';
  const point = cascade.points[shownIndex] ?? null;
  const briefing =
    point === null
      ? null
      : briefingAt({
          bundle,
          index: shownIndex,
          active: { model: point.model, temperature: point.temperature.value },
          verdict: confidence?.[shownIndex] ?? null,
        });
  const answer = whenAnswer({
    time: shownTime,
    dayOffset: dayOffsetOf(shownIndex),
    pick: picks.find((candidate) => candidate.index === shownIndex) ?? null,
    point,
    briefing,
    nowModel: cascade.activeModel,
    switches: cascade.switches
      .filter((entry) => entry.index > nowIndex && entry.index <= shownIndex)
      .map((entry) => ({ time: timeline[entry.index] ?? '', reason: entry })),
    rain:
      rainOutlook === null
        ? undefined
        : (rainOutlook.find((hour) => hour.time === shownTime) ?? null),
    // Ce qui tombe a cette heure, d'apres le modele retenu : les scenarios de l'ensemble ne le disent pas.
    phase: point === null ? 'dry' : classifyPrecipitation(phaseInputOfPoint(point)).phase,
  });

  const request = (index: number, immediately: boolean) => {
    const time = timeline[index];
    if (time === undefined) {
      return;
    }
    const next = { index, time };
    setRequested(next);
    if (immediately) {
      setSettled(next);
    }
  };

  const requestedTime = timeline[requestedIndex] ?? '';
  const requestedPhrase = whenPhrase(dayOffsetOf(requestedIndex), requestedTime);
  const hoursAhead = requestedIndex - nowIndex;

  return (
    <div className={styles.when}>
      <p className={styles.hint}>
        Choisissez une heure : le bulletin dit ce que prévoit le modèle retenu à ce moment-là.
      </p>
      <div role="group" aria-label="Heures proposées" className={styles.chips}>
        {picks.map((pick) => (
          <button
            key={pick.index}
            type="button"
            className={styles.chip}
            aria-pressed={pick.index === requestedIndex}
            onClick={() => request(pick.index, true)}
          >
            {whenChipLabel(pick, timeline[pick.index] ?? '')}
          </button>
        ))}
      </div>
      <div className={styles.slider}>
        <div className={styles.sliderHead}>
          <label htmlFor={sliderId} className="eyebrow">
            Une autre heure, jusqu’à {span.last - nowIndex} h
          </label>
          {/* Lu par le curseur lui-meme (aria-valuetext) : ce texte-ci n'est pas annonce deux fois. */}
          <span className={styles.sliderValue} aria-hidden="true">
            {requestedPhrase}
          </span>
        </div>
        <input
          id={sliderId}
          type="range"
          className={styles.range}
          min={1}
          max={span.last - nowIndex}
          step={1}
          value={hoursAhead}
          aria-valuetext={`${requestedPhrase}, dans ${hoursAhead} h`}
          onChange={(event) => request(nowIndex + Number(event.target.value), false)}
        />
      </div>
      <div role="status" className={styles.answer}>
        <p className={styles.sentence}>
          <strong className={styles.lead}>{answer.lead}</strong> {answer.sentence}
        </p>
        {answer.transition !== null && (
          <div className={styles.transition}>
            <p>{answer.transition.headline}</p>
            <ul>
              {answer.transition.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
        )}
        {answer.rain !== null && <p className={styles.rain}>{answer.rain}</p>}
      </div>
    </div>
  );
}
