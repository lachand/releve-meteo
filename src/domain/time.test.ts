import { describe, expect, it } from 'vitest';
import {
  addLocalDays,
  calendarDaysBetween,
  hasDstTransition,
  hoursBetween,
  indexOfNow,
  leadHoursFrom,
  localIsoFromUtc,
  utcMsFromLocalIso,
} from './time';

describe('localIsoFromUtc', () => {
  it('convertit en heure d ete (UTC+2) et d hiver (UTC+1)', () => {
    expect(localIsoFromUtc(Date.UTC(2026, 7, 17, 12))).toBe('2026-08-17T14:00');
    expect(localIsoFromUtc(Date.UTC(2026, 0, 5, 23))).toBe('2026-01-06T00:00');
  });

  it('fait l aller-retour avec utcMsFromLocalIso', () => {
    const utc = Date.UTC(2026, 9, 25, 3);
    expect(utcMsFromLocalIso(localIsoFromUtc(utc))).toBe(utc);
  });
});

describe('hoursBetween', () => {
  it('compte 24h sur une journee ordinaire', () => {
    expect(hoursBetween('2026-08-17T00:00', '2026-08-18T00:00')).toBe(24);
  });

  it("compte 23h en traversant le passage a l'heure d'ete (dernier dimanche de mars)", () => {
    expect(hoursBetween('2026-03-29T00:00', '2026-03-30T00:00')).toBe(23);
  });

  it("compte 25h en traversant le passage a l'heure d'hiver (dernier dimanche d'octobre)", () => {
    expect(hoursBetween('2026-10-25T00:00', '2026-10-26T00:00')).toBe(25);
  });

  it('leve une erreur sur un format invalide', () => {
    expect(() => hoursBetween('17/08/2026', '2026-08-18T00:00')).toThrow(
      "Format d'instant local invalide",
    );
  });
});

describe('leadHoursFrom', () => {
  it('est positive pour un point futur', () => {
    expect(leadHoursFrom(new Date('2026-08-17T10:00:00+02:00'), '2026-08-17T14:00')).toBe(4);
  });

  it('est negative pour un point passe', () => {
    expect(leadHoursFrom(new Date('2026-08-17T10:00:00+02:00'), '2026-08-17T08:00')).toBe(-2);
  });

  it('est nulle quand le point correspond exactement a now', () => {
    expect(leadHoursFrom(new Date('2026-08-17T10:00:00+02:00'), '2026-08-17T10:00')).toBe(0);
  });
});

describe('indexOfNow', () => {
  const timeline = ['2026-08-17T10:00', '2026-08-17T11:00', '2026-08-17T12:00'];

  it('retourne -1 si tous les points sont passes', () => {
    expect(indexOfNow(timeline, new Date('2026-08-18T00:00:00+02:00'))).toBe(-1);
  });

  it("retourne l'index du point egal a now", () => {
    expect(indexOfNow(timeline, new Date('2026-08-17T11:00:00+02:00'))).toBe(1);
  });

  it('retourne 0 si now precede tous les points', () => {
    expect(indexOfNow(timeline, new Date('2026-08-17T00:00:00+02:00'))).toBe(0);
  });
});

describe('hasDstTransition', () => {
  it('est vrai sur une serie de mars traversant le changement', () => {
    const timeline = [
      '2026-03-28T22:00',
      '2026-03-28T23:00',
      '2026-03-29T00:00',
      '2026-03-29T01:00',
      '2026-03-29T03:00',
    ];
    expect(hasDstTransition(timeline)).toBe(true);
  });

  it("est faux sur une serie d'aout", () => {
    const timeline = ['2026-08-17T10:00', '2026-08-17T11:00', '2026-08-17T12:00'];
    expect(hasDstTransition(timeline)).toBe(false);
  });

  it('est faux sur une timeline vide', () => {
    expect(hasDstTransition([])).toBe(false);
  });
});

describe('calendarDaysBetween', () => {
  it('compte les jours civils entre deux heures murales, pas les heures', () => {
    expect(calendarDaysBetween('2026-09-28T14:00', '2026-09-28T23:00')).toBe(0);
    expect(calendarDaysBetween('2026-09-28T14:00', '2026-09-29T00:00')).toBe(1);
    expect(calendarDaysBetween('2026-09-28T23:59', '2026-09-29T00:00')).toBe(1);
    expect(calendarDaysBetween('2026-09-28T14:00', '2026-10-01T08:00')).toBe(3);
  });

  it('passe les fins de mois et d’année, et les années bissextiles', () => {
    expect(calendarDaysBetween('2026-12-31T20:00', '2027-01-01T08:00')).toBe(1);
    expect(calendarDaysBetween('2026-02-28T20:00', '2026-03-01T08:00')).toBe(1);
    expect(calendarDaysBetween('2028-02-28T20:00', '2028-03-01T08:00')).toBe(2);
  });

  it('ne se laisse pas décaler par un changement d’heure (jours de 23 h et de 25 h)', () => {
    expect(calendarDaysBetween('2026-03-28T22:00', '2026-03-29T08:00')).toBe(1);
    expect(calendarDaysBetween('2026-03-29T08:00', '2026-03-30T08:00')).toBe(1);
    expect(calendarDaysBetween('2026-10-24T22:00', '2026-10-25T08:00')).toBe(1);
    expect(calendarDaysBetween('2026-10-25T08:00', '2026-10-26T08:00')).toBe(1);
  });

  it('est négatif quand la seconde date précède la première', () => {
    expect(calendarDaysBetween('2026-09-29T08:00', '2026-09-28T20:00')).toBe(-1);
  });

  it('refuse une heure qui n’est pas au format local', () => {
    expect(() => calendarDaysBetween('28/09/2026', '2026-09-29T08:00')).toThrow(
      "Format d'instant local invalide",
    );
    expect(() => calendarDaysBetween('2026-09-28T14:00', 'demain')).toThrow(
      "Format d'instant local invalide",
    );
  });
});

describe('addLocalDays', () => {
  it('avance de jours civils, heure et minute conservees', () => {
    expect(addLocalDays('2026-12-13T12:34', 1)).toBe('2026-12-14T12:34');
    expect(addLocalDays('2026-12-13T00:00', 7)).toBe('2026-12-20T00:00');
    expect(addLocalDays('2026-12-13T23:59', 0)).toBe('2026-12-13T23:59');
  });

  it('passe les fins de mois, d annee et le 29 fevrier', () => {
    expect(addLocalDays('2026-12-31T08:00', 1)).toBe('2027-01-01T08:00');
    expect(addLocalDays('2027-02-28T08:00', 1)).toBe('2027-03-01T08:00');
    expect(addLocalDays('2028-02-28T08:00', 1)).toBe('2028-02-29T08:00');
  });

  it('compte des jours civils, pas 24 heures : un changement d heure ne decale rien', () => {
    expect(addLocalDays('2026-10-24T07:00', 1)).toBe('2026-10-25T07:00');
    expect(addLocalDays('2027-03-27T07:00', 1)).toBe('2027-03-28T07:00');
  });

  it('refuse un instant mal forme', () => {
    expect(() => addLocalDays('demain', 1)).toThrow("Format d'instant local invalide");
  });
});
