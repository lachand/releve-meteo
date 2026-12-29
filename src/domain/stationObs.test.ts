import { describe, expect, it } from 'vitest';
import {
  GROUND_STATE_CODES,
  STATION_OBS,
  altitudeGapMetres,
  groundStateOf,
  hasSoilOrSnow,
  isGroundStateCode,
  isOld,
  isUsable,
  kelvinToSoilCelsius,
  nearbyStations,
  plausibleSnowDepth,
  readingAgeMinutes,
  readingFrom,
} from './stationObs';
import type { ObsStation, StationReading } from './stationObs';

const NOW = new Date('2026-09-28T13:27:00Z');
const MINUTE = 60_000;

function station(overrides: Partial<ObsStation> = {}): ObsStation {
  return {
    id: '69029001',
    name: 'LYON-BRON',
    latitude: 45.7278,
    longitude: 4.9442,
    altitude: 198,
    ...overrides,
  };
}

function reading(overrides: Partial<StationReading> = {}): StationReading {
  return {
    validityMs: NOW.getTime() - 30 * MINUTE,
    soil: { cm10: 15.6, cm20: 15.1, cm50: 14.9, cm100: 14.2 },
    groundState: 1,
    snowDepthMetres: 0,
    ...overrides,
  };
}

describe('kelvinToSoilCelsius', () => {
  it('convertit des kelvins en degres Celsius, a un dixieme', () => {
    expect(kelvinToSoilCelsius(283.75)).toBe(10.6);
    expect(kelvinToSoilCelsius(273.15)).toBe(0);
    expect(kelvinToSoilCelsius(288.15)).toBe(15);
    expect(kelvinToSoilCelsius(268.65)).toBe(-4.5);
  });

  it('ne rend jamais « -0 » : un sol a 273,12 K vaut 0, pas -0', () => {
    const result = kelvinToSoilCelsius(273.12);
    expect(result).toBe(0);
    expect(Object.is(result, -0)).toBe(false);
  });

  it('garde les valeurs absentes absentes : null reste null, jamais zero', () => {
    expect(kelvinToSoilCelsius(null)).toBeNull();
  });

  it('refuse ce qui n est pas un nombre fini', () => {
    expect(kelvinToSoilCelsius(Number.NaN)).toBeNull();
    expect(kelvinToSoilCelsius(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('refuse une valeur hors de ce qu un sol peut avoir (probablement des degres Celsius, pas des kelvins)', () => {
    // Un capteur qui rendrait des degres Celsius (15,6) et non des kelvins donnerait « -257,5 » : on n'affiche rien.
    expect(kelvinToSoilCelsius(15.6)).toBeNull();
    expect(kelvinToSoilCelsius(STATION_OBS.soilKelvin.min - 0.01)).toBeNull();
    expect(kelvinToSoilCelsius(STATION_OBS.soilKelvin.max + 0.01)).toBeNull();
  });

  it('accepte les bornes de plausibilite', () => {
    expect(kelvinToSoilCelsius(STATION_OBS.soilKelvin.min)).toBe(-40);
    expect(kelvinToSoilCelsius(STATION_OBS.soilKelvin.max)).toBe(60);
  });
});

describe('plausibleSnowDepth', () => {
  it('garde une hauteur en metres, zero compris : zero est une mesure, « pas de neige »', () => {
    expect(plausibleSnowDepth(0)).toBe(0);
    expect(plausibleSnowDepth(0.42)).toBe(0.42);
    expect(plausibleSnowDepth(STATION_OBS.snowMetresMax)).toBe(STATION_OBS.snowMetresMax);
  });

  it('garde une absence absente', () => {
    expect(plausibleSnowDepth(null)).toBeNull();
  });

  it('refuse une hauteur negative, trop grande ou illisible', () => {
    expect(plausibleSnowDepth(-0.01)).toBeNull();
    expect(plausibleSnowDepth(STATION_OBS.snowMetresMax + 0.1)).toBeNull();
    expect(plausibleSnowDepth(Number.NaN)).toBeNull();
    expect(plausibleSnowDepth(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('groundStateOf', () => {
  it('reconnait les dix codes de la table officielle, de 0 a 9', () => {
    expect(GROUND_STATE_CODES).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const code of GROUND_STATE_CODES) {
      expect(groundStateOf(code)).toBe(code);
      expect(isGroundStateCode(code)).toBe(true);
    }
  });

  it('refuse un code hors table, decimal ou absent', () => {
    expect(groundStateOf(10)).toBeNull();
    expect(groundStateOf(-1)).toBeNull();
    expect(groundStateOf(1.5)).toBeNull();
    expect(groundStateOf(Number.NaN)).toBeNull();
    expect(groundStateOf(null)).toBeNull();
    expect(isGroundStateCode('1')).toBe(false);
    expect(isGroundStateCode(null)).toBe(false);
  });
});

describe('readingFrom', () => {
  const base = {
    validityMs: NOW.getTime(),
    t10: 288.75,
    t20: 288.25,
    t50: 288.05,
    t100: 287.35,
    groundState: 1,
    snowDepth: 0,
  };

  it('range les kelvins en degres, la neige en metres et l etat du sol en code', () => {
    expect(readingFrom(base)).toEqual({
      validityMs: NOW.getTime(),
      soil: { cm10: 15.6, cm20: 15.1, cm50: 14.9, cm100: 14.2 },
      groundState: 1,
      snowDepthMetres: 0,
    });
  });

  it('garde chaque valeur absente a null, sans toucher aux autres', () => {
    const result = readingFrom({
      ...base,
      t10: null,
      t20: null,
      t100: null,
      groundState: null,
      snowDepth: null,
    });
    expect(result.soil).toEqual({ cm10: null, cm20: null, cm50: 14.9, cm100: null });
    expect(result.groundState).toBeNull();
    expect(result.snowDepthMetres).toBeNull();
  });

  it('ecarte chaque valeur implausible sans en faire un zero', () => {
    const result = readingFrom({ ...base, t10: 15.6, groundState: 12, snowDepth: -3 });
    expect(result.soil.cm10).toBeNull();
    expect(result.groundState).toBeNull();
    expect(result.snowDepthMetres).toBeNull();
    expect(result.soil.cm20).toBe(15.1);
  });
});

describe('hasSoilOrSnow', () => {
  it('est vrai des qu une valeur de sol ou de neige existe, zero compris', () => {
    expect(hasSoilOrSnow(reading())).toBe(true);
    expect(
      hasSoilOrSnow(
        reading({
          soil: { cm10: null, cm20: null, cm50: null, cm100: null },
          groundState: null,
          snowDepthMetres: 0,
        }),
      ),
    ).toBe(true);
    expect(
      hasSoilOrSnow(
        reading({
          soil: { cm10: null, cm20: null, cm50: null, cm100: 0 },
          groundState: null,
          snowDepthMetres: null,
        }),
      ),
    ).toBe(true);
    expect(
      hasSoilOrSnow(
        reading({
          soil: { cm10: null, cm20: null, cm50: null, cm100: null },
          groundState: 0,
          snowDepthMetres: null,
        }),
      ),
    ).toBe(true);
  });

  it('est faux quand la station ne donne rien du sol ni de la neige', () => {
    expect(
      hasSoilOrSnow(
        reading({
          soil: { cm10: null, cm20: null, cm50: null, cm100: null },
          groundState: null,
          snowDepthMetres: null,
        }),
      ),
    ).toBe(false);
  });
});

describe('age de la mesure', () => {
  it('compte les minutes entieres depuis la mesure', () => {
    expect(readingAgeMinutes(reading({ validityMs: NOW.getTime() - 30 * MINUTE }), NOW)).toBe(30);
    expect(readingAgeMinutes(reading({ validityMs: NOW.getTime() - 89_999 }), NOW)).toBe(1);
    expect(readingAgeMinutes(reading({ validityMs: NOW.getTime() }), NOW)).toBe(0);
  });

  it('ne rend jamais un age negatif : une mesure « dans le futur » vaut 0', () => {
    expect(readingAgeMinutes(reading({ validityMs: NOW.getTime() + 5 * MINUTE }), NOW)).toBe(0);
  });

  it('dit ancienne une mesure de plus de 90 minutes, pas avant', () => {
    expect(isOld(reading({ validityMs: NOW.getTime() - 90 * MINUTE }), NOW)).toBe(false);
    expect(isOld(reading({ validityMs: NOW.getTime() - 91 * MINUTE }), NOW)).toBe(true);
  });

  it('n utilise plus une mesure de plus de trois heures, ni une station sans sol ni neige', () => {
    expect(isUsable(reading({ validityMs: NOW.getTime() - 180 * MINUTE }), NOW)).toBe(true);
    expect(isUsable(reading({ validityMs: NOW.getTime() - 181 * MINUTE }), NOW)).toBe(false);
    expect(
      isUsable(
        reading({
          soil: { cm10: null, cm20: null, cm50: null, cm100: null },
          groundState: null,
          snowDepthMetres: null,
        }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe('nearbyStations', () => {
  const lyon = { latitude: 45.7578, longitude: 4.832 };

  it('classe les stations du plus proche au plus loin, avec la distance a un dixieme de km', () => {
    const near = station({ id: '69029001', latitude: 45.7278, longitude: 4.9442 });
    const nearer = station({
      id: '69123002',
      name: 'LYON-ST EXUPERY',
      latitude: 45.7478,
      longitude: 4.85,
    });
    const result = nearbyStations([near, nearer], lyon.latitude, lyon.longitude);
    expect(result.map((entry) => entry.id)).toEqual(['69123002', '69029001']);
    // Distances recalculees a part (Python, rayon de 6371 km) : 1,785 km et 9,324 km.
    expect(result[0]?.distanceKm).toBe(1.8);
    expect(result[1]?.distanceKm).toBe(9.3);
  });

  it('ecarte les stations au-dela du rayon, garde celle qui est pile a la limite', () => {
    // Un degre de latitude vaut 111,195 km sur la sphere de haversineKm : 0,4497 degre = 50,0 km.
    const onTheLimit = station({
      id: '01000001',
      latitude: lyon.latitude + STATION_OBS.radiusKm / 111.19492664455873,
      longitude: lyon.longitude,
    });
    const beyond = station({
      id: '01000002',
      latitude: lyon.latitude + 0.46,
      longitude: lyon.longitude,
    });
    const result = nearbyStations([beyond, onTheLimit], lyon.latitude, lyon.longitude);
    expect(result.map((entry) => entry.id)).toEqual(['01000001']);
  });

  it('departage deux stations a la meme distance par leur numero', () => {
    const a = station({ id: '02000002', latitude: 45.8, longitude: 4.832 });
    const b = station({ id: '01000001', latitude: 45.8, longitude: 4.832 });
    const result = nearbyStations([a, b], lyon.latitude, lyon.longitude);
    expect(result.map((entry) => entry.id)).toEqual(['01000001', '02000002']);
  });

  it('ecarte une station aux coordonnees illisibles', () => {
    const broken = station({ id: '03000003', latitude: Number.NaN });
    expect(nearbyStations([broken], lyon.latitude, lyon.longitude)).toEqual([]);
  });

  it('ne rend rien quand la liste est vide ou que le lieu est loin de toute station', () => {
    expect(nearbyStations([], lyon.latitude, lyon.longitude)).toEqual([]);
    expect(nearbyStations([station()], 43.3, 5.4)).toEqual([]);
  });

  it('garde les attributs de la station, altitude absente comprise', () => {
    const noAltitude = station({ altitude: null });
    const [entry] = nearbyStations([noAltitude], 45.7278, 4.9442);
    expect(entry).toMatchObject({ id: '69029001', name: 'LYON-BRON', altitude: null });
    expect(entry?.distanceKm).toBe(0);
  });
});

describe('altitudeGapMetres', () => {
  it('dit combien la station est plus haute (positif) ou plus basse (negatif) que le lieu', () => {
    expect(altitudeGapMetres(station({ altitude: 198 }), 170)).toBe(28);
    expect(altitudeGapMetres(station({ altitude: 1035 }), 1800)).toBe(-765);
    expect(altitudeGapMetres(station({ altitude: 198.4 }), 198)).toBe(0);
  });

  it('ne dit rien quand l altitude de la station est inconnue', () => {
    expect(altitudeGapMetres(station({ altitude: null }), 170)).toBeNull();
  });

  it('ne rend jamais « -0 »', () => {
    expect(Object.is(altitudeGapMetres(station({ altitude: 169.6 }), 170), -0)).toBe(false);
  });
});
