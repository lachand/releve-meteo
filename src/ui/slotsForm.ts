import { SLOT_BOUNDS, SLOTS, isSlotHours, readSlotThresholds } from '../domain/slots';
import type { Preferences, SlotThresholds } from '../domain/types';
import { convertWindSpeed, toKmh, windUnitLabel } from './windUnit';

/*
 * Le formulaire des seuils de « Quand ? » : le texte saisi (virgule ou point, vent dans l'unite choisie)
 * devient des seuils lisibles par le domaine, ou une phrase par champ qui dit ce qui ne va pas. Un champ
 * vide est « pas de limite », jamais 0.
 */

type WindUnit = Preferences['units']['wind'];

export interface SlotFormFields {
  readonly rain: string;
  /** Dans l'unite de vent choisie (km/h ou noeuds). */
  readonly gust: string;
  readonly tempMin: string;
  readonly tempMax: string;
  /** '' : toute la journee ; sinon '0' a '23'. */
  readonly fromHour: string;
  readonly toHour: string;
}

export type SlotFormField = keyof SlotFormFields;

export const EMPTY_SLOT_FORM: SlotFormFields = {
  rain: '',
  gust: '',
  tempMin: '',
  tempMax: '',
  fromHour: '',
  toHour: '',
};

export type SlotFormResult =
  | { readonly ok: true; readonly thresholds: SlotThresholds }
  | {
      readonly ok: false;
      readonly errors: Readonly<Partial<Record<SlotFormField, string>>>;
    };

/** Un nombre a la francaise : « 0,2 », jamais « 0.2 » a l'ecran. */
function numberText(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

/** Les champs qui montrent les seuils gardes. */
export function slotFormFrom(thresholds: SlotThresholds, windUnit: WindUnit): SlotFormFields {
  const gust = convertWindSpeed(thresholds.gustMaxKmh, windUnit);
  return {
    rain: thresholds.rainMaxMm === null ? '' : numberText(thresholds.rainMaxMm),
    gust: gust === null ? '' : numberText(gust),
    tempMin: thresholds.tempMinC === null ? '' : numberText(thresholds.tempMinC),
    tempMax: thresholds.tempMaxC === null ? '' : numberText(thresholds.tempMaxC),
    fromHour: thresholds.hours === null ? '' : String(thresholds.hours.fromHour),
    toHour: thresholds.hours === null ? '' : String(thresholds.hours.toHour),
  };
}

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** '' : pas de limite (null) ; un nombre ; ou 'invalid' quand ce n'est pas un nombre. */
function parseNumber(text: string): number | null | 'invalid' {
  const cleaned = text.trim().replace(',', '.').replace('\u2212', '-');
  if (cleaned === '') {
    return null;
  }
  return DECIMAL.test(cleaned) ? Number(cleaned) : 'invalid';
}

function outside(value: number, bounds: { readonly min: number; readonly max: number }): boolean {
  return value < bounds.min || value > bounds.max;
}

function boundText(value: number): string {
  return String(Math.round(value * 10) / 10).replace('.', ',');
}

const TEMPERATURE_RANGE = `La température va de \u2212${SLOT_BOUNDS.tempC.max} à ${SLOT_BOUNDS.tempC.max}\u00a0°C.`;

/** Lit le formulaire : des seuils, ou une phrase par champ fautif. */
export function parseSlotForm(fields: SlotFormFields, windUnit: WindUnit): SlotFormResult {
  const errors: Partial<Record<SlotFormField, string>> = {};

  const rain = parseNumber(fields.rain);
  if (rain === 'invalid') {
    errors.rain = 'Écrivez un nombre, par exemple 0,2.';
  } else if (rain !== null && outside(rain, SLOT_BOUNDS.rainMaxMm)) {
    errors.rain = `La pluie va de 0 à ${SLOT_BOUNDS.rainMaxMm.max}\u00a0mm par heure.`;
  }

  const typedGust = parseNumber(fields.gust);
  const gust =
    typedGust === 'invalid' || typedGust === null ? typedGust : toKmh(typedGust, windUnit);
  if (gust === 'invalid') {
    errors.gust = 'Écrivez un nombre, par exemple 40.';
  } else if (gust !== null && outside(gust, SLOT_BOUNDS.gustMaxKmh)) {
    const max = boundText(SLOT_BOUNDS.gustMaxKmh.max / toKmh(1, windUnit));
    errors.gust = `Les rafales vont de 0 à ${max}\u00a0${windUnitLabel(windUnit)}.`;
  }

  const tempMin = parseNumber(fields.tempMin);
  const tempMax = parseNumber(fields.tempMax);
  if (tempMin === 'invalid') {
    errors.tempMin = 'Écrivez un nombre, par exemple 8.';
  } else if (tempMin !== null && outside(tempMin, SLOT_BOUNDS.tempC)) {
    errors.tempMin = TEMPERATURE_RANGE;
  }
  if (tempMax === 'invalid') {
    errors.tempMax = 'Écrivez un nombre, par exemple 22.';
  } else if (tempMax !== null && outside(tempMax, SLOT_BOUNDS.tempC)) {
    errors.tempMax = TEMPERATURE_RANGE;
  }
  if (
    errors.tempMin === undefined &&
    errors.tempMax === undefined &&
    tempMin !== null &&
    tempMax !== null &&
    tempMin > tempMax
  ) {
    errors.tempMin = 'Le minimum dépasse le maximum.';
  }

  const hours = { fromHour: Number(fields.fromHour), toHour: Number(fields.toHour) };
  const noHours = fields.fromHour === '' && fields.toHour === '';
  if (fields.fromHour === '' && fields.toHour !== '') {
    errors.fromHour = 'Choisissez aussi l’heure de début.';
  } else if (fields.fromHour !== '' && fields.toHour === '') {
    errors.toHour = 'Choisissez aussi l’heure de fin.';
  } else if (!noHours && !isSlotHours(hours)) {
    errors.toHour = `La plage doit durer au moins ${SLOTS.minHours} heures.`;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    thresholds: readSlotThresholds({
      rainMaxMm: rain,
      gustMaxKmh: gust,
      tempMinC: tempMin,
      tempMaxC: tempMax,
      hours: noHours ? null : hours,
    }),
  };
}
