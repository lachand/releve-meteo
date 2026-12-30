import { describe, expect, it } from 'vitest';
import { AERODROME_AGE, aerodromeObservation, reportAgeMinutes } from './aerodromes';
import type { AerodromeReport } from './aerodromes';

/*
 * Le bulletin d'aerodrome le plus proche d'un lieu : meme exigence de proximite que la station de
 * controle (30 km et 200 m de denivele, domain/stations.ts), et un bulletin trop ancien ne decrit
 * plus le temps de maintenant. Une distance et un denivele sont toujours rendus : c'est ce qui dit
 * jusqu'ou la mesure vaut pour le lieu.
 */

/** 2026-12-13T12:00:00Z. */
const NOW = new Date(Date.UTC(2026, 11, 13, 12, 0, 0));
const MINUTE_MS = 60_000;

function report(overrides: Partial<AerodromeReport> = {}): AerodromeReport {
  return {
    id: 'LFLY',
    name: 'Lyon/Bron',
    latitude: 45.727,
    longitude: 4.944,
    elevation: 200,
    observedAtMs: NOW.getTime() - 20 * MINUTE_MS,
    temperature: 9,
    dewPoint: 6,
    windDirection: 250,
    windVariable: false,
    windSpeed: 20,
    windGust: null,
    pressure: 1015,
    visibility: 10000,
    weather: null,
    sky: 'OVC',
    bulletin: 'METAR LFLY 131140Z 25011KT 9999 OVC012 09/06 Q1015',
    ...overrides,
  };
}

/** Lyon 6e, 170 m. */
const PLACE = { latitude: 45.7578, longitude: 4.832, elevation: 170 };

function observe(reports: readonly AerodromeReport[], place = PLACE, now = NOW) {
  return aerodromeObservation({ ...place, reports, now });
}

describe('reportAgeMinutes', () => {
  it('compte les minutes depuis l heure du bulletin', () => {
    expect(reportAgeMinutes(report(), NOW)).toBe(20);
    expect(reportAgeMinutes(report({ observedAtMs: NOW.getTime() }), NOW)).toBe(0);
    expect(reportAgeMinutes(report({ observedAtMs: NOW.getTime() - 90 * 1000 }), NOW)).toBe(2);
  });

  it('ne rend jamais un age negatif quand l horloge de l appareil retarde', () => {
    expect(reportAgeMinutes(report({ observedAtMs: NOW.getTime() + 5 * MINUTE_MS }), NOW)).toBe(0);
  });
});

describe('aerodromeObservation', () => {
  it('retient l aerodrome le plus proche et dit la distance et le denivele', () => {
    const farther = report({
      id: 'LFLL',
      name: 'Lyon/St-Exupéry',
      latitude: 45.726,
      longitude: 5.078,
      elevation: 234,
    });
    const result = observe([farther, report()]);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.match.report.id).toBe('LFLY');
    expect(result.match.distanceKm).toBeGreaterThan(8);
    expect(result.match.distanceKm).toBeLessThan(10);
    expect(result.match.elevationDelta).toBe(30);
    expect(result.match.ageMinutes).toBe(20);
    expect(result.old).toBe(false);
  });

  it('ne rend rien quand aucun aerodrome n est assez proche ou assez a la meme altitude', () => {
    expect(observe([])).toEqual({ status: 'none' });
    // Hors des 30 km.
    expect(observe([report({ latitude: 46.2, longitude: 5.2 })])).toEqual({ status: 'none' });
    // A portee, mais 250 m plus haut : un autre temps.
    expect(observe([report({ elevation: 420 })])).toEqual({ status: 'none' });
    // Altitude inconnue : seulement a moins d'un tiers de la distance maximale (10 km).
    const farWithoutElevation = report({ elevation: null, latitude: 45.726, longitude: 5.078 });
    expect(observe([farWithoutElevation])).toEqual({ status: 'none' });
    const closeWithoutElevation = observe([report({ elevation: null })]);
    expect(closeWithoutElevation.status).toBe('ready');
    if (closeWithoutElevation.status !== 'ready') return;
    expect(closeWithoutElevation.match.elevationDelta).toBeNull();
  });

  it('dit qu un bulletin est ancien passe une heure et demie, sans le retirer', () => {
    const at = (minutes: number) =>
      observe([report({ observedAtMs: NOW.getTime() - minutes * MINUTE_MS })]);
    const edge = at(AERODROME_AGE.oldAfterMinutes);
    const past = at(AERODROME_AGE.oldAfterMinutes + 1);
    expect(edge.status === 'ready' && edge.old).toBe(false);
    expect(past.status === 'ready' && past.old).toBe(true);
    const last = at(AERODROME_AGE.usableUntilMinutes);
    expect(last.status === 'ready' && last.old).toBe(true);
  });

  it('prefere un aerodrome un peu plus loin au bulletin trop ancien d un aerodrome plus proche', () => {
    const staleNear = report({
      id: 'LFLY',
      observedAtMs: NOW.getTime() - (AERODROME_AGE.usableUntilMinutes + 1) * MINUTE_MS,
    });
    const freshFar = report({
      id: 'LFLL',
      name: 'Lyon/St-Exupéry',
      latitude: 45.726,
      longitude: 5.078,
      elevation: 234,
    });
    const result = observe([staleNear, freshFar]);
    expect(result.status === 'ready' && result.match.report.id).toBe('LFLL');
  });

  it('dit que le bulletin est trop ancien quand tous les aerodromes a portee le sont', () => {
    const old = report({
      observedAtMs: NOW.getTime() - (AERODROME_AGE.usableUntilMinutes + 1) * MINUTE_MS,
    });
    const result = observe([old]);
    expect(result.status).toBe('expired');
    if (result.status !== 'expired') return;
    expect(result.match.report.id).toBe('LFLY');
    expect(result.match.ageMinutes).toBe(AERODROME_AGE.usableUntilMinutes + 1);
  });

  it('ne modifie pas la liste qu on lui donne', () => {
    const reports = [report(), report({ id: 'LFLL', latitude: 45.726, longitude: 5.078 })];
    const snapshot = JSON.stringify(reports);
    observe(reports);
    expect(JSON.stringify(reports)).toBe(snapshot);
  });
});
