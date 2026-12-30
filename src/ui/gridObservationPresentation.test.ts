import { describe, expect, it } from 'vitest';
import type { AerodromeReport } from '../domain/aerodromes';
import { gridPoints } from '../domain/grid';
import type { ForecastGrid, GridSeries } from '../domain/grid';
import type { GridObservation } from '../domain/gridLayers';
import { observationList, observationTags } from './gridObservationPresentation';

/*
 * Les mesures d'aerodromes posees sur la carte de prevision : etiquette datee sur la carte, et phrase
 * pour qui ne la voit pas. Une mesure absente du bulletin est dite absente, jamais lue comme un zero ;
 * la mesure (observe) et la case (prevu) restent deux valeurs distinctes.
 */

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

function report(over: Partial<AerodromeReport> & { readonly id: string }): AerodromeReport {
  return {
    name: `Aerodrome ${over.id}`,
    latitude: 45.1,
    longitude: 5.1,
    elevation: 250,
    observedAtMs: 0,
    temperature: 4,
    dewPoint: 1,
    windDirection: 140,
    windVariable: false,
    windSpeed: 9,
    windGust: null,
    pressure: 1015,
    visibility: 10000,
    weather: null,
    sky: null,
    bulletin: null,
    ...over,
  };
}

function observation(
  over: Partial<AerodromeReport> & { readonly id: string },
  extra: Partial<Omit<GridObservation, 'report'>> = {},
): GridObservation {
  return {
    report: report(over),
    ageMinutes: 20,
    old: false,
    pointIndex: 4,
    distanceKm: 15.3,
    direction: 'E',
    ...extra,
  };
}

const series = (value: number | null): GridSeries => [Array.from({ length: 9 }, () => value)];

function gridOf(over: Partial<ForecastGrid> = {}): ForecastGrid {
  return {
    model: 'arome',
    provenance: 'forecast',
    points: gridPoints({ latitude: 45, longitude: 5 }, 3, 10),
    stepKm: 10,
    times: ['2026-09-28T12:00'],
    temperature: series(3.4),
    precipitation: series(0),
    windSpeed: series(18),
    windDirection: series(200),
    windGusts: series(31),
    snowfall: series(0),
    cape: series(null),
    weatherCode: series(null),
    ...over,
  };
}

describe('observationTags', () => {
  const lfll = observation({ id: 'LFLL', temperature: -2.4, windSpeed: 18, windDirection: 140 });

  it('ecrit la temperature mesuree avec son unite, le vrai signe moins et l age du bulletin', () => {
    const [tag] = observationTags({ observations: [lfll], layer: 'temperature', windUnit: 'kmh' });
    expect(tag).toMatchObject({
      id: 'LFLL',
      latitude: 45.1,
      longitude: 5.1,
      age: '20 min',
      old: false,
    });
    expect(plain(tag?.text ?? '')).toBe('\u22122 °C');
    expect(tag?.heading).toBeNull();
  });

  it('ecrit le vent dans l unite choisie et tourne la fleche vers ou il va', () => {
    const [kmh] = observationTags({ observations: [lfll], layer: 'vent', windUnit: 'kmh' });
    expect(plain(kmh?.text ?? '')).toBe('18 km/h');
    expect(kmh?.heading).toBe(320);
    const [kt] = observationTags({ observations: [lfll], layer: 'vent', windUnit: 'kt' });
    expect(plain(kt?.text ?? '')).toBe('10 kt');
  });

  it('ne dessine pas de fleche par vent calme, direction variable ou inconnue', () => {
    const calm = observation({ id: 'LFAA', windSpeed: 3 });
    const variable = observation({ id: 'LFAB', windDirection: null, windVariable: true });
    const tags = observationTags({
      observations: [calm, variable],
      layer: 'vent',
      windUnit: 'kmh',
    });
    expect(tags.map((tag) => tag.heading)).toEqual([null, null]);
    expect(plain(tags[0]?.text ?? '')).toBe('3 km/h');
  });

  it('pose la rafale mesuree et rien quand le bulletin n en signale pas', () => {
    const gusty = observation({ id: 'LFAA', windGust: 52 });
    const none = observation({ id: 'LFAB', windGust: null });
    const tags = observationTags({
      observations: [gusty, none],
      layer: 'rafales',
      windUnit: 'kmh',
    });
    expect(tags.map((tag) => tag.id)).toEqual(['LFAA']);
    expect(plain(tags[0]?.text ?? '')).toBe('52 km/h');
  });

  it('ecarte l aerodrome dont le bulletin ne donne pas la grandeur de la couche', () => {
    const noTemperature = observation({ id: 'LFAA', temperature: null });
    expect(
      observationTags({ observations: [noTemperature], layer: 'temperature', windUnit: 'kmh' }),
    ).toEqual([]);
    const noWind = observation({ id: 'LFAB', windSpeed: null });
    expect(observationTags({ observations: [noWind], layer: 'vent', windUnit: 'kmh' })).toEqual([]);
  });

  it('transmet l anciennete d un bulletin de plus d une heure et demie', () => {
    const old = observation({ id: 'LFAA' }, { ageMinutes: 100, old: true });
    const [tag] = observationTags({ observations: [old], layer: 'temperature', windUnit: 'kmh' });
    expect(tag).toMatchObject({ age: '1 h 40', old: true });
  });

  it('ne pose rien sur les couches que le relais ne mesure pas', () => {
    for (const layer of ['pluie', 'neige', 'orage'] as const) {
      expect(observationTags({ observations: [lfll], layer, windUnit: 'kmh' })).toEqual([]);
    }
  });
});

describe('observationList', () => {
  const lfll = observation(
    { id: 'LFLL', name: 'Lyon-Saint-Exupéry', temperature: 4, elevation: 250 },
    { distanceKm: 15.3, direction: 'E' },
  );

  it('dit pour la temperature la mesure, son age, l altitude, et la case prevue a cote', () => {
    const list = observationList({
      observations: [lfll],
      grid: gridOf(),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(list?.title).toBe('Mesures d’aérodromes (observé)');
    expect(list?.items).toHaveLength(1);
    const [item] = list?.items ?? [];
    expect(plain(item?.where ?? '')).toBe(
      'Lyon-Saint-Exupéry (LFLL), à 15 km à l’est, altitude 250 m',
    );
    expect(plain(item?.measured ?? '')).toBe('4 °C');
    expect(item?.age).toBe('20 min');
    expect(item?.old).toBe(false);
    expect(plain(item?.forecast ?? '')).toBe('3 °C');
  });

  it('situe un aerodrome sur le lieu sans direction inventee', () => {
    const here = observation({ id: 'LFAA', name: 'Ici' }, { distanceKm: 0, direction: null });
    const list = observationList({
      observations: [here],
      grid: gridOf(),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(plain(list?.items[0]?.where ?? '')).toBe('Ici (LFAA), sur le lieu, altitude 250 m');
  });

  it('omet l altitude quand le releve ne la donne pas', () => {
    const noAltitude = observation({ id: 'LFAA', name: 'Ici', elevation: null });
    const list = observationList({
      observations: [noAltitude],
      grid: gridOf(),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(plain(list?.items[0]?.where ?? '')).toBe('Ici (LFAA), à 15 km à l’est');
  });

  it('dit le vent mesure avec sa direction, et le vent prevu avec la sienne', () => {
    const list = observationList({
      observations: [lfll],
      grid: gridOf(),
      index: 0,
      layer: 'vent',
      windUnit: 'kmh',
    });
    expect(plain(list?.items[0]?.measured ?? '')).toBe('9 km/h du SE');
    expect(plain(list?.items[0]?.forecast ?? '')).toBe('18 km/h du S');
  });

  it('dit calme, direction variable, ou vent non rapporte, sans en faire une mesure a zero', () => {
    const calm = observation({ id: 'LFAA', windSpeed: 0, windDirection: null });
    const variable = observation({
      id: 'LFAB',
      windSpeed: 3,
      windDirection: null,
      windVariable: true,
    });
    const none = observation({ id: 'LFAC', windSpeed: null });
    const list = observationList({
      observations: [calm, variable, none],
      grid: gridOf(),
      index: 0,
      layer: 'vent',
      windUnit: 'kmh',
    });
    expect(list?.items.map((item) => plain(item.measured ?? 'ABSENT'))).toEqual([
      'calme',
      '3 km/h, direction variable',
      'ABSENT',
    ]);
    expect(list?.items[2]?.absent).toBe('vent non rapporté dans le bulletin');
  });

  it('dit pour les rafales qu aucune n est signalee, ce qui n est pas une rafale nulle', () => {
    const gusty = observation({ id: 'LFAA', windGust: 52 });
    const none = observation({ id: 'LFAB', windGust: null });
    const list = observationList({
      observations: [gusty, none],
      grid: gridOf(),
      index: 0,
      layer: 'rafales',
      windUnit: 'kmh',
    });
    expect(plain(list?.items[0]?.measured ?? '')).toBe('52 km/h');
    expect(plain(list?.items[0]?.forecast ?? '')).toBe('31 km/h');
    expect(list?.items[1]?.measured).toBeNull();
    expect(list?.items[1]?.absent).toBe(
      'aucune rafale signalée dans le bulletin (ce n’est pas une rafale nulle)',
    );
  });

  it('dit qu une case sans valeur prevue n en a pas, sans la lire comme zero', () => {
    const list = observationList({
      observations: [lfll],
      grid: gridOf({ temperature: series(null) }),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(list?.items[0]?.forecast).toBeNull();
  });

  it('dit ancien un bulletin de plus d une heure et demie', () => {
    const old = observation({ id: 'LFAA' }, { ageMinutes: 100, old: true });
    const list = observationList({
      observations: [old],
      grid: gridOf(),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(list?.items[0]).toMatchObject({ age: '1 h 40', old: true });
  });

  it('dit, sans liste, qu aucun bulletin recent ne tombe dans la zone', () => {
    const list = observationList({
      observations: [],
      grid: gridOf(),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(list?.items).toEqual([]);
    expect(list?.note).toBe('Aucun bulletin d’aérodrome récent dans la zone de la carte.');
  });

  it('rappelle, quand il y a des mesures, que la case n est pas l aerodrome', () => {
    const list = observationList({
      observations: [lfll],
      grid: gridOf(),
      index: 0,
      layer: 'temperature',
      windUnit: 'kmh',
    });
    expect(plain(list?.note ?? '')).toBe(
      'La case donne la valeur calculée au centre de sa maille de 10 km, pas à l’aérodrome : le relief et l’altitude peuvent expliquer un écart.',
    );
  });

  it('ne dit rien des couches que le relais ne mesure pas', () => {
    for (const layer of ['pluie', 'neige', 'orage'] as const) {
      expect(
        observationList({ observations: [lfll], grid: gridOf(), index: 0, layer, windUnit: 'kmh' }),
      ).toBeNull();
    }
  });
});
