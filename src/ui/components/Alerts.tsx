import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AIR_DEFAULT_THRESHOLDS, AIR_VARIABLES } from '../../domain/airAlerts';
import type { AirHit } from '../../domain/airAlerts';
import { isPaused, isValidHours, pauseUntilUtcMs } from '../../domain/alertSchedule';
import type { PauseChoice } from '../../domain/alertSchedule';
import { ALERT_HORIZON_HOURS } from '../../domain/alerts';
import type { AlertHit } from '../../domain/alerts';
import type { ProbabilityHit } from '../../domain/probabilityAlerts';
import type { SpreadHit } from '../../domain/spreadAlerts';
import type {
  AirVariable,
  AlertHours,
  AlertRule,
  NewAlertRule,
  Preferences,
  WeatherVariable,
} from '../../domain/types';
import {
  AIR_UNITS,
  AIR_VARIABLE_LABELS,
  ALERT_COMPARATOR_LABELS,
  ALERT_VARIABLE_LABELS,
  PAUSE_CHOICE_LABELS,
  airHitSentence,
  alertUnit,
  hitSentence,
  hoursPhrase,
  hourName,
  pauseSentence,
  probabilityHitSentence,
  ruleSentence,
  spreadHitSentence,
} from '../alertPresentation';
import { toKmh } from '../windUnit';
import styles from './Alerts.module.css';

/*
 * Alertes personnelles (BACKLOG.md Lot 7) : seuils choisis pour ce lieu,
 * evalues a chaque ouverture sur 72 h. Relevé n'a pas de serveur : hors de
 * la veille en arriere-plan (Reglages), il ne peut pas prevenir quand
 * l'application est fermee, et le dit.
 */

type WindUnit = Preferences['units']['wind'];

const VARIABLES: readonly WeatherVariable[] = ['temperature', 'precipitation', 'wind'];

/** Les heures de prevision qui comptent : toute la journee, deux plages usuelles, ou au choix. */
type HoursChoice = 'all' | 'day' | 'night' | 'custom';

const HOURS_PRESETS = {
  day: { fromHour: 7, toHour: 22 },
  night: { fromHour: 22, toHour: 7 },
} as const satisfies Readonly<Record<string, AlertHours>>;

const HOUR_VALUES: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour);

const PAUSE_CHOICES: readonly PauseChoice[] = ['day', 'tomorrow', 'week'];

/** Bandeau des regles franchies, en tete du releve. Rien si aucune. */
export function AlertBanner({
  hits,
  spreadHits = [],
  airHits = [],
  probabilityHits = [],
  windUnit,
}: {
  readonly hits: readonly AlertHit[];
  /** Regles d'ecart entre modeles depassees. */
  readonly spreadHits?: readonly SpreadHit[];
  /** Regles d'air, de pollens et d'UV depassees. */
  readonly airHits?: readonly AirHit[];
  /** Regles en probabilite (part des membres de l'ensemble) atteintes. */
  readonly probabilityHits?: readonly ProbabilityHit[];
  readonly windUnit: WindUnit;
}) {
  const total = hits.length + spreadHits.length + airHits.length + probabilityHits.length;
  if (total === 0) {
    return null;
  }
  return (
    <section className={styles.banner} aria-labelledby="alertes-franchies">
      <h2 id="alertes-franchies" className={styles.bannerTitle}>
        {total === 1 ? 'Votre alerte est franchie' : 'Vos alertes sont franchies'}
      </h2>
      <ul className={styles.hits}>
        {hits.map((hit) => (
          <li key={hit.rule.id}>
            <strong>{ruleSentence(hit.rule, windUnit)}</strong> : {hitSentence(hit, windUnit)}.
          </li>
        ))}
        {spreadHits.map((hit) => (
          <li key={hit.rule.id}>
            <strong>{ruleSentence(hit.rule, windUnit)}</strong> : {spreadHitSentence(hit, windUnit)}
            .
          </li>
        ))}
        {probabilityHits.map((hit) => (
          <li key={hit.rule.id}>
            <strong>{ruleSentence(hit.rule, windUnit)}</strong> : {probabilityHitSentence(hit)}.
          </li>
        ))}
        {airHits.map((hit) => (
          <li key={hit.rule.id}>
            <strong>{ruleSentence(hit.rule, windUnit)}</strong> : {airHitSentence(hit)}.
          </li>
        ))}
      </ul>
    </section>
  );
}

interface AlertRulesEditorProps {
  readonly placeId: string;
  readonly placeName: string;
  readonly rules: readonly AlertRule[];
  readonly windUnit: WindUnit;
  /** Maintenant : une pause finit a l'instant dit, la liste doit le savoir. */
  readonly now: Date;
  readonly onAdd: (rule: NewAlertRule) => void;
  readonly onToggle: (id: string) => void;
  readonly onRemove: (id: string) => void;
  /** Met la regle en pause jusqu'a cet instant (epoch ms), ou la reprend (null). */
  readonly onPause: (id: string, untilUtcMs: number | null) => void;
}

/** Regles de ce lieu : liste, activation, suppression, ajout. */
export function AlertRulesEditor({
  placeId,
  placeName,
  rules,
  windUnit,
  now,
  onAdd,
  onToggle,
  onRemove,
  onPause,
}: AlertRulesEditorProps) {
  const id = useId().replace(/:/g, '');
  const [kind, setKind] = useState<'value' | 'spread' | 'probability' | 'air'>('value');
  const [variable, setVariable] = useState<WeatherVariable>('temperature');
  const [airVariable, setAirVariable] = useState<AirVariable>('uv');
  const [comparator, setComparator] = useState<AlertRule['comparator']>('lt');
  const [threshold, setThreshold] = useState('2');
  const [probability, setProbability] = useState('40');
  const [hoursChoice, setHoursChoice] = useState<HoursChoice>('all');
  const [fromHour, setFromHour] = useState(8);
  const [toHour, setToHour] = useState(20);
  const probabilityValue = Number(probability.replace(',', '.'));
  const probabilityValid =
    kind !== 'probability' ||
    (probability.trim() !== '' && probabilityValue > 0 && probabilityValue <= 100);
  const parsed = Number(threshold.replace(',', '.'));
  const hours: AlertHours | null =
    hoursChoice === 'all'
      ? null
      : hoursChoice === 'custom'
        ? { fromHour, toHour }
        : HOURS_PRESETS[hoursChoice];
  const hoursValid = hours === null || isValidHours(hours);
  const valid =
    threshold.trim() !== '' && Number.isFinite(parsed) && probabilityValid && hoursValid;

  // Le focus suit l'action : le bouton qu'on vient d'activer disparait avec le changement d'etat.
  const pendingFocus = useRef<{
    readonly ruleId: string;
    readonly target: 'resume' | 'pause';
    readonly from: readonly AlertRule[];
  } | null>(null);
  useEffect(() => {
    const pending = pendingFocus.current;
    if (pending === null || pending.from === rules) {
      return;
    }
    pendingFocus.current = null;
    document.getElementById(`${id}-${pending.target}-${pending.ruleId}`)?.focus();
  }, [id, rules]);

  const pause = (rule: AlertRule, untilUtcMs: number | null) => {
    pendingFocus.current = {
      ruleId: rule.id,
      target: untilUtcMs === null ? 'pause' : 'resume',
      from: rules,
    };
    onPause(rule.id, untilUtcMs);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) {
      return;
    }
    // Pas de plage choisie : pas de champ, la regle garde la forme qu'elle avait avant les plages.
    const schedule = hours === null ? {} : { hours };
    if (kind === 'air') {
      // Air, pollens et UV : toujours « au-dessus de », sur la prevision CAMS.
      onAdd({
        placeId,
        kind,
        variable: airVariable,
        comparator: 'gt',
        threshold: parsed,
        enabled: true,
        ...schedule,
      });
      return;
    }
    const converted = variable === 'wind' ? toKmh(parsed, windUnit) : parsed;
    // Une regle de valeur ne porte pas de `kind` : meme forme qu'avant l'alerte d'ecart.
    const rule: NewAlertRule =
      kind === 'spread'
        ? { placeId, variable, comparator: 'gt', threshold: converted, enabled: true, kind }
        : kind === 'probability'
          ? {
              placeId,
              variable,
              comparator,
              threshold: converted,
              enabled: true,
              kind,
              probability: Math.round(probabilityValue),
            }
          : { placeId, variable, comparator, threshold: converted, enabled: true };
    onAdd({ ...rule, ...schedule });
  };

  return (
    <div className={styles.editor}>
      <p className={styles.note}>
        Évaluées à chaque ouverture du relevé, sur les {ALERT_HORIZON_HOURS} prochaines heures, avec
        le modèle retenu heure par heure ; une alerte « modèles en désaccord » compare à la place le
        plus haut et le plus bas des modèles disponibles ; une alerte en probabilité compte la part
        des scénarios de l’ensemble ECMWF qui franchissent le seuil (une proportion de trajectoires
        plausibles, pas un risque étalonné) ; une alerte d’air, de pollens ou d’UV suit la prévision
        CAMS Europe, toujours « au-dessus de ». La plage d’heures limite les heures de prévision qui
        comptent, pas le moment où vous êtes prévenu ; une alerte en pause se tait jusqu’à l’heure
        dite, puis reprend d’elle-même. Sans serveur, Relevé ne peut vous prévenir application
        fermée que par la veille en arrière-plan, là où le navigateur la permet (Réglages).
      </p>

      {rules.length === 0 ? (
        <p className={styles.muted}>Aucune alerte pour {placeName}.</p>
      ) : (
        <ul className={styles.rules} aria-label={`Alertes pour ${placeName}`}>
          {rules.map((rule) => {
            const sentence = ruleSentence(rule, windUnit);
            const until = rule.pausedUntilUtcMs;
            return (
              <li key={rule.id} className={styles.rule}>
                <label className={styles.toggle}>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => onToggle(rule.id)}
                  />
                  <span>{sentence}</span>
                </label>
                <button
                  type="button"
                  className={styles.remove}
                  onClick={() => onRemove(rule.id)}
                  aria-label={`Supprimer l’alerte ${sentence}`}
                >
                  Supprimer
                </button>
                {until !== undefined && isPaused(rule, now) ? (
                  <p className={styles.pauseState}>
                    <span>{pauseSentence(until)}</span>
                    <button
                      type="button"
                      id={`${id}-resume-${rule.id}`}
                      className={styles.resume}
                      onClick={() => pause(rule, null)}
                      aria-label={`Reprendre l’alerte ${sentence}`}
                    >
                      Reprendre
                    </button>
                  </p>
                ) : rule.enabled ? (
                  <details className={styles.pause}>
                    <summary
                      id={`${id}-pause-${rule.id}`}
                      className={styles.pauseSummary}
                      aria-label={`Mettre en pause l’alerte ${sentence}`}
                    >
                      Mettre en pause
                    </summary>
                    <div
                      role="group"
                      className={styles.pauseChoices}
                      aria-label={`Mettre en pause l’alerte ${sentence}`}
                    >
                      {PAUSE_CHOICES.map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          className={styles.pauseChoice}
                          onClick={() => pause(rule, pauseUntilUtcMs(choice, now))}
                        >
                          {PAUSE_CHOICE_LABELS[choice]}
                        </button>
                      ))}
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <form className={styles.form} onSubmit={submit} aria-label="Nouvelle alerte">
        <label className={styles.field} htmlFor={`${id}-type`}>
          <span>Type</span>
          <select
            id={`${id}-type`}
            value={kind}
            onChange={(event) => {
              const next = event.target.value as 'value' | 'spread' | 'probability' | 'air';
              setKind(next);
              if (next === 'air') {
                setThreshold(String(AIR_DEFAULT_THRESHOLDS[airVariable]));
              }
            }}
          >
            <option value="value">Valeur franchie</option>
            <option value="spread">Modèles en désaccord</option>
            <option value="probability">Probabilité (ensemble)</option>
            <option value="air">Air, pollens ou UV</option>
          </select>
        </label>
        <label className={styles.field} htmlFor={`${id}-grandeur`}>
          <span>Grandeur</span>
          {kind === 'air' ? (
            <select
              id={`${id}-grandeur`}
              value={airVariable}
              onChange={(event) => {
                const next = event.target.value as AirVariable;
                setAirVariable(next);
                setThreshold(String(AIR_DEFAULT_THRESHOLDS[next]));
              }}
            >
              {AIR_VARIABLES.map((option) => (
                <option key={option} value={option}>
                  {AIR_VARIABLE_LABELS[option]}
                </option>
              ))}
            </select>
          ) : (
            <select
              id={`${id}-grandeur`}
              value={variable}
              onChange={(event) => setVariable(event.target.value as WeatherVariable)}
            >
              {VARIABLES.map((option) => (
                <option key={option} value={option}>
                  {ALERT_VARIABLE_LABELS[option]}
                </option>
              ))}
            </select>
          )}
        </label>
        {(kind === 'value' || kind === 'probability') && (
          <label className={styles.field} htmlFor={`${id}-sens`}>
            <span>Sens</span>
            <select
              id={`${id}-sens`}
              value={comparator}
              onChange={(event) => setComparator(event.target.value as AlertRule['comparator'])}
            >
              <option value="lt">{ALERT_COMPARATOR_LABELS.lt}</option>
              <option value="gt">{ALERT_COMPARATOR_LABELS.gt}</option>
            </select>
          </label>
        )}
        <label className={styles.field} htmlFor={`${id}-seuil`}>
          <span>
            {kind === 'spread' ? 'Écart entre modèles' : 'Seuil'}{' '}
            {kind === 'air'
              ? AIR_UNITS[airVariable] === ''
                ? '(indice)'
                : `(${AIR_UNITS[airVariable]})`
              : `(${alertUnit(variable, windUnit)})`}
          </span>
          <input
            id={`${id}-seuil`}
            type="text"
            inputMode="decimal"
            value={threshold}
            aria-invalid={!valid}
            onChange={(event) => setThreshold(event.target.value)}
          />
        </label>
        {kind === 'probability' && (
          <label className={styles.field} htmlFor={`${id}-proba`}>
            <span>Au moins (% des scénarios)</span>
            <input
              id={`${id}-proba`}
              type="text"
              inputMode="decimal"
              value={probability}
              aria-invalid={!probabilityValid}
              onChange={(event) => setProbability(event.target.value)}
            />
          </label>
        )}
        <label className={styles.field} htmlFor={`${id}-heures`}>
          <span>Heures concernées</span>
          <select
            id={`${id}-heures`}
            value={hoursChoice}
            onChange={(event) => setHoursChoice(event.target.value as HoursChoice)}
          >
            <option value="all">Toute la journée</option>
            <option value="day">Journée ({hoursPhrase(HOURS_PRESETS.day)})</option>
            <option value="night">Nuit ({hoursPhrase(HOURS_PRESETS.night)})</option>
            <option value="custom">Autres heures</option>
          </select>
        </label>
        {hoursChoice === 'custom' && (
          <>
            <label className={styles.field} htmlFor={`${id}-debut`}>
              <span>Heure de début</span>
              <select
                id={`${id}-debut`}
                value={fromHour}
                onChange={(event) => setFromHour(Number(event.target.value))}
              >
                {HOUR_VALUES.map((hour) => (
                  <option key={hour} value={hour}>
                    {hourName(hour)}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field} htmlFor={`${id}-fin`}>
              <span>Heure de fin</span>
              <select
                id={`${id}-fin`}
                value={toHour}
                aria-invalid={!hoursValid}
                aria-describedby={hoursValid ? undefined : `${id}-heures-aide`}
                onChange={(event) => setToHour(Number(event.target.value))}
              >
                {HOUR_VALUES.map((hour) => (
                  <option key={hour} value={hour}>
                    {hourName(hour)}
                  </option>
                ))}
              </select>
            </label>
            {!hoursValid && (
              <p id={`${id}-heures-aide`} className={styles.hint}>
                Choisissez deux heures différentes.
              </p>
            )}
          </>
        )}
        <button type="submit" className={styles.add} disabled={!valid}>
          Ajouter
        </button>
      </form>
    </div>
  );
}
