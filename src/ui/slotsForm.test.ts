import { describe, expect, it } from 'vitest';
import { NO_SLOT_THRESHOLDS } from '../domain/slots';
import type { SlotThresholds } from '../domain/types';
import { EMPTY_SLOT_FORM, parseSlotForm, slotFormFrom } from './slotsForm';
import type { SlotFormFields } from './slotsForm';

function plain(text: string | undefined): string {
  return (text ?? '').replace(/\u00a0/g, ' ');
}

function fields(over: Partial<SlotFormFields>): SlotFormFields {
  return { ...EMPTY_SLOT_FORM, ...over };
}

const WRITTEN: SlotThresholds = {
  rainMaxMm: 0.2,
  gustMaxKmh: 40,
  tempMinC: 8,
  tempMaxC: 22.5,
  hours: { fromHour: 9, toHour: 18 },
};

describe('slotFormFrom', () => {
  it('montre des champs vides quand aucun seuil n est garde', () => {
    expect(slotFormFrom(NO_SLOT_THRESHOLDS, 'kmh')).toEqual(EMPTY_SLOT_FORM);
  });

  it('ecrit les seuils gardes a la francaise, le vent dans l unite choisie', () => {
    expect(slotFormFrom(WRITTEN, 'kmh')).toEqual({
      rain: '0,2',
      gust: '40',
      tempMin: '8',
      tempMax: '22,5',
      fromHour: '9',
      toHour: '18',
    });
    // 40 km/h = 21,6 noeuds.
    expect(slotFormFrom(WRITTEN, 'kt').gust).toBe('21,6');
  });
});

describe('parseSlotForm : ce qui est accepte', () => {
  it('lit des champs vides comme « aucun seuil », jamais comme zero', () => {
    expect(parseSlotForm(EMPTY_SLOT_FORM, 'kmh')).toEqual({
      ok: true,
      thresholds: NO_SLOT_THRESHOLDS,
    });
  });

  it('lit un seuil a zero : « aucune pluie » est un seuil', () => {
    const result = parseSlotForm(fields({ rain: '0', gust: '0' }), 'kmh');
    expect(result).toEqual({
      ok: true,
      thresholds: { ...NO_SLOT_THRESHOLDS, rainMaxMm: 0, gustMaxKmh: 0 },
    });
  });

  it('accepte la virgule, le point, les espaces et le moins typographique', () => {
    const result = parseSlotForm(
      fields({ rain: ' 0,2 ', tempMin: '\u22123,5', tempMax: '4.5', gust: '40' }),
      'kmh',
    );
    expect(result).toEqual({
      ok: true,
      thresholds: {
        ...NO_SLOT_THRESHOLDS,
        rainMaxMm: 0.2,
        gustMaxKmh: 40,
        tempMinC: -3.5,
        tempMaxC: 4.5,
      },
    });
  });

  it('range le vent saisi en noeuds en km/h', () => {
    const result = parseSlotForm(fields({ gust: '25' }), 'kt');
    expect(result).toEqual({
      ok: true,
      thresholds: { ...NO_SLOT_THRESHOLDS, gustMaxKmh: 46.3 },
    });
  });

  it('lit une plage d heures, minuit compris', () => {
    expect(parseSlotForm(fields({ fromHour: '9', toHour: '18' }), 'kmh')).toMatchObject({
      ok: true,
      thresholds: { hours: { fromHour: 9, toHour: 18 } },
    });
    expect(parseSlotForm(fields({ fromHour: '22', toHour: '6' }), 'kmh')).toMatchObject({
      ok: true,
      thresholds: { hours: { fromHour: 22, toHour: 6 } },
    });
    expect(parseSlotForm(fields({ fromHour: '0', toHour: '7' }), 'kmh')).toMatchObject({
      ok: true,
      thresholds: { hours: { fromHour: 0, toHour: 7 } },
    });
  });

  it('relit ce qu elle a ecrit (aller et retour)', () => {
    for (const unit of ['kmh', 'kt'] as const) {
      const result = parseSlotForm(slotFormFrom(WRITTEN, unit), unit);
      expect(result.ok).toBe(true);
      if (result.ok) {
        // En noeuds, 40 km/h devient 21,6 kt puis 40,0 km/h : l'arrondi est a un dixieme de km/h.
        expect(result.thresholds.rainMaxMm).toBe(0.2);
        expect(result.thresholds.tempMaxC).toBe(22.5);
        expect(result.thresholds.gustMaxKmh).toBeCloseTo(40, 0);
        expect(result.thresholds.hours).toEqual({ fromHour: 9, toHour: 18 });
      }
    }
  });
});

describe('parseSlotForm : ce qui est refuse, champ par champ', () => {
  function errorsOf(over: Partial<SlotFormFields>, unit: 'kmh' | 'kt' = 'kmh') {
    const result = parseSlotForm(fields(over), unit);
    if (result.ok) {
      throw new Error('formulaire accepte a tort');
    }
    return Object.fromEntries(Object.entries(result.errors).map(([k, v]) => [k, plain(v)]));
  }

  it('refuse un texte qui n est pas un nombre', () => {
    expect(errorsOf({ rain: 'peu', gust: 'fort', tempMin: 'froid', tempMax: '1e2' })).toEqual({
      rain: 'Écrivez un nombre, par exemple 0,2.',
      gust: 'Écrivez un nombre, par exemple 40.',
      tempMin: 'Écrivez un nombre, par exemple 8.',
      tempMax: 'Écrivez un nombre, par exemple 22.',
    });
  });

  it('refuse un seuil hors de ses bornes, en disant les bornes', () => {
    expect(errorsOf({ rain: '51' })).toEqual({ rain: 'La pluie va de 0 à 50 mm par heure.' });
    expect(errorsOf({ rain: '-1' })).toEqual({ rain: 'La pluie va de 0 à 50 mm par heure.' });
    expect(errorsOf({ gust: '301' })).toEqual({ gust: 'Les rafales vont de 0 à 300 km/h.' });
    // En noeuds, la borne est dite en noeuds : 300 km/h = 162 kt.
    expect(errorsOf({ gust: '200' }, 'kt')).toEqual({ gust: 'Les rafales vont de 0 à 162 kt.' });
    expect(errorsOf({ tempMin: '-61' })).toEqual({
      tempMin: 'La température va de \u221260 à 60 °C.',
    });
    expect(errorsOf({ tempMax: '61' })).toEqual({
      tempMax: 'La température va de \u221260 à 60 °C.',
    });
  });

  it('refuse un minimum au-dessus du maximum', () => {
    expect(errorsOf({ tempMin: '20', tempMax: '10' })).toEqual({
      tempMin: 'Le minimum dépasse le maximum.',
    });
    // Un minimum egal au maximum est une temperature exacte, pas une erreur.
    expect(parseSlotForm(fields({ tempMin: '10', tempMax: '10' }), 'kmh').ok).toBe(true);
    // Une autre faute sur ces champs passe d'abord.
    expect(errorsOf({ tempMin: '20', tempMax: 'chaud' })).toEqual({
      tempMax: 'Écrivez un nombre, par exemple 22.',
    });
  });

  it('refuse une plage d heures a moitie choisie, ou trop courte', () => {
    expect(errorsOf({ fromHour: '9' })).toEqual({ toHour: 'Choisissez aussi l’heure de fin.' });
    expect(errorsOf({ toHour: '18' })).toEqual({
      fromHour: 'Choisissez aussi l’heure de début.',
    });
    expect(errorsOf({ fromHour: '9', toHour: '9' })).toEqual({
      toHour: 'La plage doit durer au moins 2 heures.',
    });
    expect(errorsOf({ fromHour: '9', toHour: '10' })).toEqual({
      toHour: 'La plage doit durer au moins 2 heures.',
    });
    expect(errorsOf({ fromHour: '23', toHour: '0' })).toEqual({
      toHour: 'La plage doit durer au moins 2 heures.',
    });
  });

  it('dit toutes les fautes d un coup', () => {
    expect(Object.keys(errorsOf({ rain: 'x', gust: 'y', fromHour: '9' })).sort()).toEqual([
      'gust',
      'rain',
      'toHour',
    ]);
  });
});
