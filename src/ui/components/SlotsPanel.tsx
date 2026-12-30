import { useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AlertPoint } from '../../domain/alerts';
import type { EnsembleHourly } from '../../domain/ensemble';
import { NO_SLOT_THRESHOLDS, SLOTS, findSlots, slotAgreement } from '../../domain/slots';
import type { LocalIsoHour, Preferences, SlotThresholds } from '../../domain/types';
import { hourName } from '../alertPresentation';
import { EMPTY_SLOT_FORM, parseSlotForm, slotFormFrom } from '../slotsForm';
import type { SlotFormField, SlotFormFields } from '../slotsForm';
import {
  agreementText,
  ensembleStatusOf,
  slotModelText,
  slotTitle,
  slotValueCells,
  slotsHeadline,
  thresholdsSentence,
} from '../slotsPresentation';
import { windUnitLabel } from '../windUnit';
import styles from './SlotsPanel.module.css';

interface SlotsPanelProps {
  /** Les seuils gardes sur l'appareil. */
  readonly thresholds: SlotThresholds;
  readonly onChange: (thresholds: SlotThresholds) => void;
  /** La cascade de modeles par index de timeline (null hors cascade). */
  readonly points: readonly (AlertPoint | null)[];
  readonly nowIndex: number;
  /** L'etiquette locale de l'heure courante ; null sans heure courante. */
  readonly nowTime: LocalIsoHour | null;
  readonly ensemble: EnsembleHourly | null;
  /** L'etat de lecture de l'ensemble : sans lui, la part des membres d'accord se dit « en cours » ou « indisponible ». */
  readonly ensembleState: 'idle' | 'loading' | 'ready' | 'error';
  readonly windUnit: Preferences['units']['wind'];
}

const HOUR_VALUES: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour);

/** L'ordre de lecture des champs : la premiere faute recoit le focus. */
const FIELD_ORDER: readonly SlotFormField[] = [
  'rain',
  'gust',
  'tempMin',
  'tempMax',
  'fromHour',
  'toHour',
];

/**
 * « Quand ? » avec mes seuils : l'utilisateur ecrit ce qu'il supporte, on liste les creneaux des heures qui
 * viennent ou la prevision du modele retenu reste dans ses limites. Une liste « selon vos seuils », jamais un
 * conseil. Chaque creneau nomme son modele, montre ses bascules et dit la part des membres de l'ensemble ECMWF
 * qui respectent aussi les seuils quand elle se calcule.
 */
export function SlotsPanel({
  thresholds,
  onChange,
  points,
  nowIndex,
  nowTime,
  ensemble,
  ensembleState,
  windUnit,
}: SlotsPanelProps) {
  const id = useId().replace(/:/g, '');
  const [fields, setFields] = useState<SlotFormFields>(() => slotFormFrom(thresholds, windUnit));
  const [errors, setErrors] = useState<Readonly<Partial<Record<SlotFormField, string>>>>({});
  const elements = useRef<Partial<Record<SlotFormField, HTMLElement | null>>>({});

  const search = useMemo(
    () => findSlots({ points, nowIndex: nowTime === null ? -1 : nowIndex, thresholds }),
    [points, nowIndex, nowTime, thresholds],
  );

  const edit = (field: SlotFormField, value: string) =>
    setFields((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = parseSlotForm(fields, windUnit);
    if (!result.ok) {
      setErrors(result.errors);
      // Le focus va sur la premiere faute, dans l'ordre de lecture du formulaire.
      for (const field of FIELD_ORDER) {
        if (result.errors[field] !== undefined) {
          elements.current[field]?.focus();
          break;
        }
      }
      return;
    }
    setErrors({});
    // Les champs montrent ce qui a ete garde (arrondi, vent dans l'unite choisie).
    setFields(slotFormFrom(result.thresholds, windUnit));
    onChange(result.thresholds);
  };

  const clear = () => {
    setFields(EMPTY_SLOT_FORM);
    setErrors({});
    onChange(NO_SLOT_THRESHOLDS);
    elements.current.rain?.focus();
  };

  const numberField = (field: 'rain' | 'gust' | 'tempMin' | 'tempMax', label: string) => {
    const error = errors[field];
    return (
      <div className={styles.field}>
        <label htmlFor={`${id}-${field}`}>{label}</label>
        <input
          id={`${id}-${field}`}
          ref={(element) => {
            elements.current[field] = element;
          }}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={fields[field]}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-${field}-erreur`}
          onChange={(event) => edit(field, event.target.value)}
        />
        {error !== undefined && (
          <span id={`${id}-${field}-erreur`} className={styles.error} role="alert">
            {error}
          </span>
        )}
      </div>
    );
  };

  const hourField = (field: 'fromHour' | 'toHour', label: string, empty: string) => {
    const error = errors[field];
    return (
      <div className={styles.field}>
        <label htmlFor={`${id}-${field}`}>{label}</label>
        <select
          id={`${id}-${field}`}
          ref={(element) => {
            elements.current[field] = element;
          }}
          value={fields[field]}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-${field}-erreur`}
          onChange={(event) => edit(field, event.target.value)}
        >
          <option value="">{empty}</option>
          {HOUR_VALUES.map((hour) => (
            <option key={hour} value={String(hour)}>
              {hourName(hour)}
            </option>
          ))}
        </select>
        {error !== undefined && (
          <span id={`${id}-${field}-erreur`} className={styles.error} role="alert">
            {error}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className={styles.panel}>
      <p className={styles.note}>
        Écrivez ce que vous supportez : la liste donne les créneaux des heures qui viennent où le
        modèle retenu prévoit des valeurs dans vos limites. Un créneau dure au moins{' '}
        {SLOTS.minHours} heures de suite ; une valeur absente le coupe. Le vent se lit en rafales,
        comme dans les alertes. Ce n’est pas un conseil : c’est une liste selon vos seuils, gardée
        sur cet appareil et la même pour tous les lieux.
      </p>
      <form className={styles.form} aria-label="Mes seuils" onSubmit={submit} noValidate>
        <div className={styles.fields}>
          {numberField('rain', 'Pluie, au plus (mm par heure)')}
          {numberField('gust', `Rafales, au plus (${windUnitLabel(windUnit)})`)}
          {numberField('tempMin', 'Température, au moins (°C)')}
          {numberField('tempMax', 'Température, au plus (°C)')}
          <fieldset className={styles.hours}>
            <legend>Heures de la journée</legend>
            {hourField('fromHour', 'De', 'Toute la journée')}
            {hourField('toHour', 'À', 'Choisir')}
          </fieldset>
        </div>
        <div className={styles.actions}>
          <button type="submit" className={styles.search}>
            Chercher les créneaux
          </button>
          <button type="button" className={styles.clear} onClick={clear}>
            Effacer mes seuils
          </button>
        </div>
      </form>
      <p className={styles.thresholds}>{thresholdsSentence(thresholds, windUnit)}</p>
      <p role="status" className={styles.headline}>
        {slotsHeadline(search)}
      </p>
      {search.status === 'ready' && nowTime !== null && search.slots.length > 0 && (
        <ol className={styles.list} aria-label="Créneaux selon vos seuils">
          {search.slots.map((slot) => (
            <li key={slot.start} className={styles.slot} data-provenance="forecast">
              <p className={styles.title}>{slotTitle(slot, nowTime)}</p>
              <p className={styles.model}>{slotModelText(slot)}</p>
              <ul className={styles.values}>
                {slotValueCells(slot, windUnit).map((cell) => (
                  <li key={cell.key}>
                    {cell.label} :{' '}
                    <span data-donnee={`creneau-${cell.key}`} data-provenance="forecast">
                      {cell.text}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={styles.agreement}>
                {agreementText(
                  slotAgreement({ ensemble, slot, thresholds }),
                  ensembleStatusOf(ensembleState),
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
