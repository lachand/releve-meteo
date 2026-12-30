import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../tests/msw';
import { deleteDbForTests } from './cache/db';
import { getDataset, resetMemoryDatasetStore, setDataset } from './cache/datasetStore';
import { loadCalibration } from './cache/calibrationStore';
import { loadJournal } from './cache/journalStore';
import { loadRainRecords } from './cache/rainCalibrationStore';
import { recordOutlook } from './cache/outlookStore';
import { readDiagnostics, resetDiagnosticsForTests } from './cache/diagnostics';
import { resetMemoryForecastStore, setCachedForecast } from './cache/forecastStore';
import { resetMemoryGeocodingStore } from './cache/geocodingStore';
import {
  FORECAST_DAYS,
  getAerodromeReports,
  getAirQuality,
  getApkRelease,
  KEY_TEST_MASSIF_ID,
  getAvalanche,
  testAvalancheKey,
  getClimate,
  getEnsemble,
  getForecast,
  getForecastGrid,
  getLightning,
  getSatellite,
  getSpreadGrid,
  getNowcast,
  getObsStations,
  getRiver,
  getSoil,
  getStationObs,
  getStationReport,
  testStationObsKey,
  getVerifications,
  getVigilance,
  loadDepartments,
  loadStations,
  PAST_DAYS,
  resetDepartmentsForTests,
  resetStationsForTests,
  searchPlaces,
  settleRainWithReanalysis,
} from './repository';
import type { ForecastBundle, Place } from '../domain/types';
import departments from '../../public/data/departements-fr.json';
import relayFrance from '../../tests/fixtures/live/relay-france.json';
import { VIGILANCE_BUCKET, rhoneBulletin } from '../../tests/fixtures/vigilance';
import { vigilanceHandlers } from '../../tests/vigilanceMsw';
import { OBSERVATIONS_URL } from './clients/observations';
import { APK_RELEASE_URL } from './clients/apkRelease';
import { AVALANCHE_API_URL } from './clients/avalanche';
import apiMontBlancRaw from '../../tests/fixtures/live/avalanche-bra-api-mont-blanc.xml?raw';
import hauteBigorreRaw from '../../tests/fixtures/live/avalanche-bra-haute-bigorre.xml?raw';
import massifsFile from '../../public/data/massifs-bra.json';
import apkRelease from '../../tests/fixtures/live/github-release-apk-latest.json';
import { soilResponse } from '../../tests/fixtures/soil';
import {
  ALL_SENSORS,
  FIXTURE_STATIONS,
  NO_SENSORS,
  hourlyJson,
  stationListCsv,
} from '../../tests/fixtures/stationObs';
import { buildStationListUrl } from './clients/stationObs';
import hubeauProbeLyon from '../../tests/fixtures/live/hubeau-probe-lyon.json';
import hubeauSaoneLyon from '../../tests/fixtures/live/hubeau-series-saone-lyon.json';
import hubeauStationsLyon from '../../tests/fixtures/live/hubeau-stations-lyon.json';

const place: Place = {
  id: '45.4900:5.4700',
  name: 'Val de Virieu',
  latitude: 45.49,
  longitude: 5.47,
  elevation: 468,
  admin: 'Isère',
  alias: null,
};

function forecastPayload(temperature: number) {
  return {
    latitude: 45.49,
    longitude: 5.47,
    elevation: 468,
    timezone: 'Europe/Paris',
    utc_offset_seconds: 7200,
    hourly: {
      time: ['2026-08-17T00:00'],
      temperature_2m: [temperature],
      precipitation: [0],
      wind_speed_10m: [5],
      wind_gusts_10m: [10],
      wind_direction_10m: [180],
      pressure_msl: [1013],
      dew_point_2m: [8],
      cloud_cover: [50],
      shortwave_radiation: [0],
      weather_code: [1],
    },
  };
}

beforeEach(async () => {
  localStorage.removeItem('meteo-fr:diagnostics');
  resetDiagnosticsForTests();
  await deleteDbForTests();
  resetMemoryForecastStore();
  resetMemoryGeocodingStore();
  resetMemoryDatasetStore();
  resetStationsForTests();
  resetDepartmentsForTests();
});

describe('getForecast', () => {
  it('zero requete reseau au deuxieme appel dans le TTL', async () => {
    let calls = 0;
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () => {
        calls += 1;
        return HttpResponse.json(forecastPayload(14));
      }),
    );
    await getForecast({ place, models: ['arome'] });
    await getForecast({ place, models: ['arome'] });
    expect(calls).toBe(1);
  });

  it('une requete apres expiration du cache', async () => {
    const staleBundle: ForecastBundle = {
      place,
      fetchedAt: 0,
      timeline: ['2026-08-17T00:00'],
      series: {},
    };
    await setCachedForecast(
      { placeId: place.id, models: ['arome'], pastDays: PAST_DAYS, forecastDays: FORECAST_DAYS },
      staleBundle,
      0,
      1, // expiresAt tres ancien : deja expire
    );
    let calls = 0;
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () => {
        calls += 1;
        return HttpResponse.json(forecastPayload(16));
      }),
    );
    const result = await getForecast({ place, models: ['arome'] });
    expect(calls).toBe(1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.fromCache).toBe(false);
      expect(result.value.stale).toBe(false);
    }
  });

  it('force une requete meme si le cache est valide quand forceRefresh est demande', async () => {
    let calls = 0;
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () => {
        calls += 1;
        return HttpResponse.json(forecastPayload(14));
      }),
    );
    await getForecast({ place, models: ['arome'] });
    await getForecast({ place, models: ['arome'], forceRefresh: true });
    expect(calls).toBe(2);
  });

  it('deduplique deux appels concurrents sur la meme cle en une seule requete', async () => {
    let calls = 0;
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () => {
        calls += 1;
        return HttpResponse.json(forecastPayload(14));
      }),
    );
    const [first, second] = await Promise.all([
      getForecast({ place, models: ['arome'] }),
      getForecast({ place, models: ['arome'] }),
    ]);
    expect(calls).toBe(1);
    expect(first).toEqual(second);
  });

  it('sert le cache expire avec stale:true quand le reseau echoue', async () => {
    const staleBundle: ForecastBundle = {
      place,
      fetchedAt: 0,
      timeline: ['2026-08-17T00:00'],
      series: {},
    };
    await setCachedForecast(
      { placeId: place.id, models: ['arome'], pastDays: PAST_DAYS, forecastDays: FORECAST_DAYS },
      staleBundle,
      0,
      1,
    );
    server.use(http.get('https://api.open-meteo.com/v1/forecast', () => HttpResponse.error()));
    const result = await getForecast({ place, models: ['arome'] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stale).toBe(true);
      expect(result.value.fromCache).toBe(true);
      expect(result.value.bundle).toEqual(staleBundle);
    }
  });

  it("retourne un HttpResult d'echec hors ligne sans cache", async () => {
    server.use(http.get('https://api.open-meteo.com/v1/forecast', () => HttpResponse.error()));
    const result = await getForecast({ place, models: ['arome'] });
    expect(result.ok).toBe(false);
  });

  describe('horloge donnee par l appelant', () => {
    const START = new Date('2026-08-17T00:30:00Z');
    const MINUTE = 60_000;

    it('date la lecture et sa duree de vie de l instant donne, pas de l horloge de la machine', async () => {
      let calls = 0;
      server.use(
        http.get('https://api.open-meteo.com/v1/forecast', () => {
          calls += 1;
          return HttpResponse.json(forecastPayload(14));
        }),
      );
      const first = await getForecast({ place, models: ['arome'], now: START });
      expect(first.ok && first.value.bundle.fetchedAt).toBe(START.getTime());
      // 59 minutes plus tard : la copie gardee suffit.
      await getForecast({ place, models: ['arome'], now: new Date(START.getTime() + 59 * MINUTE) });
      expect(calls).toBe(1);
      // 61 minutes plus tard : elle est perimee, le service est relu.
      await getForecast({ place, models: ['arome'], now: new Date(START.getTime() + 61 * MINUTE) });
      expect(calls).toBe(2);
    });
  });

  describe('pourquoi une copie est servie perimee', () => {
    const staleBundle: ForecastBundle = {
      place,
      fetchedAt: 0,
      timeline: ['2026-08-17T00:00'],
      series: {},
    };
    const key = {
      placeId: place.id,
      models: ['arome'] as const,
      pastDays: PAST_DAYS,
      forecastDays: FORECAST_DAYS,
    };

    it('dit l echec du service quand la copie perimee est servie, pour ne pas l oublier', async () => {
      await setCachedForecast({ ...key, models: ['arome'] }, staleBundle, 0, 1);
      server.use(http.get('https://api.open-meteo.com/v1/forecast', () => HttpResponse.error()));
      const result = await getForecast({ place, models: ['arome'] });
      expect(result.ok && result.value.failure).toEqual({ kind: 'network' });
    });

    it('dit la limite d appels et le delai demande, pour que l appelant n insiste pas', async () => {
      await setCachedForecast({ ...key, models: ['arome'] }, staleBundle, 0, 1);
      server.use(
        http.get(
          'https://api.open-meteo.com/v1/forecast',
          () => new HttpResponse(null, { status: 429, headers: { 'retry-after': '120' } }),
        ),
      );
      const result = await getForecast({ place, models: ['arome'], forceRefresh: true });
      expect(result.ok && result.value.stale).toBe(true);
      expect(result.ok && result.value.failure).toEqual({
        kind: 'rate_limited',
        retryAfterMs: 120_000,
      });
    });

    it('ne dit aucun echec quand le service a repondu, ou quand le cache suffit', async () => {
      server.use(
        http.get('https://api.open-meteo.com/v1/forecast', () =>
          HttpResponse.json(forecastPayload(14)),
        ),
      );
      const network = await getForecast({ place, models: ['arome'] });
      expect(network.ok && network.value.failure).toBeUndefined();
      const cached = await getForecast({ place, models: ['arome'] });
      expect(cached.ok && cached.value.fromCache).toBe(true);
      expect(cached.ok && cached.value.failure).toBeUndefined();
    });
  });

  it('propage un echec malformed du mapper sans le masquer', async () => {
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ latitude: 45.49, longitude: 5.47 }),
      ),
    );
    const result = await getForecast({ place, models: ['arome'] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.kind).toBe('malformed');
    }
  });
});

describe('journal de diagnostic', () => {
  it('note la reussite de la prevision, puis son echec, chacun a part', async () => {
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json(forecastPayload(12)),
      ),
    );
    await getForecast({ place, models: ['arome'] });
    const afterSuccess = readDiagnostics().forecast;
    expect(afterSuccess.lastSuccess).not.toBeNull();
    expect(afterSuccess.lastFailure).toBeNull();

    server.use(http.get('https://api.open-meteo.com/v1/forecast', () => HttpResponse.error()));
    await getForecast({ place, models: ['arome'], forceRefresh: true });
    const afterFailure = readDiagnostics().forecast;
    expect(afterFailure.lastSuccess).toBe(afterSuccess.lastSuccess);
    expect(afterFailure.lastFailure?.kind).toBe('network');
  });

  it('note une reponse de prevision illisible comme un echec', async () => {
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ latitude: 45.49, longitude: 5.47 }),
      ),
    );
    await getForecast({ place, models: ['arome'] });
    expect(readDiagnostics().forecast.lastFailure?.kind).toBe('malformed');
  });

  it('note les jeux secondaires sous leur propre source, et rien quand le cache suffit', async () => {
    let calls = 0;
    server.use(
      http.get('https://air-quality-api.open-meteo.com/v1/air-quality', () => {
        calls += 1;
        return HttpResponse.json({ hourly: { time: ['2026-09-28T00:00'], european_aqi: [10] } });
      }),
    );
    await getAirQuality(place);
    const first = readDiagnostics().airQuality.lastSuccess;
    expect(first).not.toBeNull();
    expect(readDiagnostics().forecast.lastSuccess).toBeNull();
    await getAirQuality(place);
    expect(calls).toBe(1);
    expect(readDiagnostics().airQuality.lastSuccess).toBe(first);
  });
});

describe('searchPlaces', () => {
  it('propage les resultats de recherche', async () => {
    server.use(
      http.get('https://geocoding-api.open-meteo.com/v1/search', () =>
        HttpResponse.json({
          results: [{ latitude: 45.49, longitude: 5.47, name: 'Virieu', elevation: 415 }],
        }),
      ),
    );
    const result = await searchPlaces('Virieu');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]?.name).toBe('Virieu');
    }
  });

  it('zero requete reseau au deuxieme appel dans le TTL', async () => {
    let calls = 0;
    server.use(
      http.get('https://geocoding-api.open-meteo.com/v1/search', () => {
        calls += 1;
        return HttpResponse.json({ results: [] });
      }),
    );
    await searchPlaces('Virieu');
    await searchPlaces('virieu'); // meme requete normalisee
    expect(calls).toBe(1);
  });
});

describe('getAirQuality (throughCache : frais / reseau / perime / echec)', () => {
  const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

  it('effectue une requete reseau quand rien n est en cache et memorise le resultat', async () => {
    let calls = 0;
    server.use(
      http.get(AQ_URL, () => {
        calls += 1;
        return HttpResponse.json({ hourly: { time: ['2026-09-28T00:00'], european_aqi: [10] } });
      }),
    );
    const result = await getAirQuality(place);
    expect(calls).toBe(1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stale).toBe(false);
      expect(result.value.value.europeanAqi).toEqual([10]);
    }
  });

  it('zero requete reseau au deuxieme appel dans le TTL (frais depuis le cache)', async () => {
    let calls = 0;
    server.use(
      http.get(AQ_URL, () => {
        calls += 1;
        return HttpResponse.json({ hourly: { time: ['2026-09-28T00:00'], european_aqi: [10] } });
      }),
    );
    await getAirQuality(place);
    const second = await getAirQuality(place);
    expect(calls).toBe(1);
    if (second.ok) {
      expect(second.value.stale).toBe(false);
    }
  });

  it('sert la copie perimee avec stale:true quand le reseau echoue', async () => {
    await setDataset('airQuality', place.id, { europeanAqi: [1] }, 0, 1); // deja expire
    server.use(http.get(AQ_URL, () => HttpResponse.error()));
    const result = await getAirQuality(place);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stale).toBe(true);
      expect(result.value.value.europeanAqi).toEqual([1]);
    }
  });

  it("retourne un HttpResult d'echec quand le reseau echoue sans rien en cache", async () => {
    server.use(http.get(AQ_URL, () => HttpResponse.error()));
    const result = await getAirQuality(place);
    expect(result.ok).toBe(false);
  });
});

describe('getSoil (ICON : sol, neige et evapotranspiration)', () => {
  const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

  it('lit le service une fois, garde la reponse trois heures et note la lecture dans le journal', async () => {
    let calls = 0;
    let requested = '';
    server.use(
      http.get(FORECAST_URL, ({ request }) => {
        calls += 1;
        requested = new URL(request.url).searchParams.get('models') ?? '';
        return HttpResponse.json(soilResponse());
      }),
    );
    const first = await getSoil(place);
    const second = await getSoil(place);
    expect(calls).toBe(1);
    expect(requested).toBe('icon_seamless');
    expect(first.ok && first.value.value.timeline).toHaveLength(168);
    expect(second.ok && second.value.stale).toBe(false);
    expect((await readDiagnostics()).soil.lastSuccess).not.toBeNull();
  });

  it('sert la copie perimee, dite perimee, quand le service echoue', async () => {
    await setDataset('soil', place.id, { timeline: ['2026-09-28T00:00'] }, 0, 1); // deja expire
    server.use(http.get(FORECAST_URL, () => new HttpResponse(null, { status: 429 })));
    const result = await getSoil(place);
    expect(result.ok && result.value.stale).toBe(true);
    expect((await readDiagnostics()).soil.lastFailure?.kind).toBe('rate_limited');
  });

  it('dit l echec quand rien n est garde', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.error()));
    expect((await getSoil(place)).ok).toBe(false);
  });
});

describe('getRiver (Hub\u2019Eau : cours d\u2019eau)', () => {
  const STATIONS = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations';
  const OBSERVATIONS = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr';
  const lyon: Place = {
    id: '45.7578:4.8320',
    name: 'Lyon',
    latitude: 45.7578,
    longitude: 4.832,
    elevation: 170,
    admin: 'Rh\u00f4ne',
    alias: null,
  };
  /** L'instant des captures : 15 minutes apres la derniere mesure de la Saone. */
  const CAPTURED_AT = new Date('2026-12-29T06:15:12Z');

  function serve(requested: string[]): void {
    server.use(
      http.get(STATIONS, ({ request }) => {
        requested.push(request.url);
        return HttpResponse.json(hubeauStationsLyon);
      }),
      http.get(OBSERVATIONS, ({ request }) => {
        requested.push(request.url);
        const codes = new URL(request.url).searchParams.get('code_entite') ?? '';
        return HttpResponse.json(codes.includes(',') ? hubeauProbeLyon : hubeauSaoneLyon);
      }),
    );
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lit le service une fois (trois lectures), garde la reponse dix minutes et note la lecture dans le journal', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(CAPTURED_AT);
    const requested: string[] = [];
    serve(requested);
    const first = await getRiver(lyon);
    const second = await getRiver(lyon);
    expect(requested).toHaveLength(3);
    expect(first.ok && first.value.value.station?.code).toBe('U472002001');
    expect(first.ok && first.value.value.series[0]?.points).toHaveLength(281);
    expect(first.ok && first.value.fetchedAt).toBe(CAPTURED_AT.getTime());
    expect(second.ok && second.value.stale).toBe(false);
    expect(second.ok && second.value.fetchedAt).toBe(CAPTURED_AT.getTime());
    expect((await readDiagnostics()).river.lastSuccess).toBe(CAPTURED_AT.getTime());
    // Rien du lieu ne part vers le service : ni sa latitude ni sa longitude exactes.
    expect(requested.some((url) => url.includes('45.7578') || url.includes('4.832'))).toBe(false);
  });

  it('relit le service une fois les dix minutes ecoulees', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(CAPTURED_AT);
    const requested: string[] = [];
    serve(requested);
    await getRiver(lyon);
    vi.setSystemTime(CAPTURED_AT.getTime() + 11 * 60_000);
    const later = await getRiver(lyon);
    expect(requested).toHaveLength(6);
    expect(later.ok && later.value.fetchedAt).toBe(CAPTURED_AT.getTime() + 11 * 60_000);
  });

  it('sert la copie perimee, dite perimee, quand le service echoue', async () => {
    await setDataset(
      'river',
      lyon.id,
      { nearest: null, station: null, series: [], neighbours: [] },
      0,
      1,
    );
    server.use(http.get(STATIONS, () => new HttpResponse(null, { status: 429 })));
    const result = await getRiver(lyon);
    expect(result.ok && result.value.stale).toBe(true);
    expect((await readDiagnostics()).river.lastFailure?.kind).toBe('rate_limited');
  });

  it('dit l echec quand rien n est garde', async () => {
    server.use(http.get(STATIONS, () => HttpResponse.error()));
    expect((await getRiver(lyon)).ok).toBe(false);
  });
});

describe('getClimate', () => {
  const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

  function serveNormals(elevations: string[]) {
    server.use(
      http.get(ARCHIVE_URL, ({ request }) => {
        elevations.push(new URL(request.url).searchParams.get('elevation') ?? 'absent');
        return HttpResponse.json({
          daily: { time: ['1991-01-01'], temperature_2m_max: [5], temperature_2m_min: [1] },
        });
      }),
    );
  }

  it('demande les normales a l altitude du lieu', async () => {
    const elevations: string[] = [];
    serveNormals(elevations);
    await getClimate(place);
    expect(elevations).toEqual(['468']);
  });

  it('garde les normales par altitude : un meme lieu a 0 m puis a 161 m demande deux fois', async () => {
    // Une normale au niveau de la mer n'est pas celle du lieu (6,5 degres par kilometre) : la copie
    // gardee un mois pour un lieu sans altitude ne doit jamais servir au lieu resolu.
    const elevations: string[] = [];
    serveNormals(elevations);
    const unresolved: Place = { ...place, elevation: 0 };
    const resolved: Place = { ...place, elevation: 161 };
    await getClimate(unresolved);
    await getClimate(resolved);
    await getClimate(resolved);
    expect(elevations).toEqual(['0', '161']);
  });
});

describe('getEnsemble', () => {
  it('recupere les membres ECMWF ENS et les met en cache', async () => {
    let calls = 0;
    server.use(
      http.get('https://ensemble-api.open-meteo.com/v1/ensemble', () => {
        calls += 1;
        return HttpResponse.json({ hourly: { time: ['2026-09-28T00:00'], temperature_2m: [10] } });
      }),
    );
    const first = await getEnsemble(place);
    await getEnsemble(place);
    expect(calls).toBe(1);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.value.value.temperature).toEqual([[10]]);
    }
  });
});

describe('getNowcast', () => {
  const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

  it('recupere et mappe la precipitation au pas de 15 minutes', async () => {
    server.use(
      http.get(FORECAST_URL, () =>
        HttpResponse.json({
          latitude: 45.49,
          longitude: 5.47,
          elevation: 468,
          timezone: 'Europe/Paris',
          utc_offset_seconds: 7200,
          minutely_15: { time: ['2026-09-28T14:15'], precipitation: [0.2] },
        }),
      ),
    );
    const result = await getNowcast(place);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.value.precipitation).toEqual([0.2]);
    }
  });

  it('propage un echec malformed quand minutely_15 est absent du payload', async () => {
    server.use(
      http.get(FORECAST_URL, () =>
        HttpResponse.json({
          latitude: 45.49,
          longitude: 5.47,
          elevation: 468,
          timezone: 'Europe/Paris',
          utc_offset_seconds: 7200,
        }),
      ),
    );
    const result = await getNowcast(place);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.kind).toBe('malformed');
    }
  });
});

describe('getVerifications', () => {
  const STATIONS_URL = 'http://localhost:3000/data/stations-fr.json';
  const PREVIOUS_RUNS_URL = 'https://previous-runs-api.open-meteo.com/v1/forecast';
  const REANALYSIS_URL = 'https://archive-api.open-meteo.com/v1/archive';

  it('se replie sur ERA5 quand aucune station de stations-fr.json ne correspond', async () => {
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([])),
      http.get(PREVIOUS_RUNS_URL, () =>
        HttpResponse.json({
          hourly: { time: ['2026-09-15T10:00'], temperature_2m_previous_day1: [15] },
        }),
      ),
      http.get(REANALYSIS_URL, () =>
        HttpResponse.json({
          hourly: {
            time: ['2026-09-15T10:00'],
            temperature_2m: [14],
            precipitation: [0],
            wind_speed_10m: [10],
          },
        }),
      ),
    );
    const result = await getVerifications(place, ['arome']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value.references.every((r) => r.provenance === 'estimated')).toBe(true);
  });

  it("propage l'echec quand previous-runs-api repond en erreur", async () => {
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([])),
      http.get(PREVIOUS_RUNS_URL, () => new HttpResponse(null, { status: 500 })),
      http.get(REANALYSIS_URL, () =>
        HttpResponse.json({ hourly: { time: ['2026-09-15T10:00'], temperature_2m: [14] } }),
      ),
    );
    const result = await getVerifications(place, ['arome']);
    expect(result.ok).toBe(false);
  });
});

describe('loadStations', () => {
  const STATIONS_URL = 'http://localhost:3000/data/stations-fr.json';

  it('retourne le tableau du fichier JSON quand il est servi', async () => {
    server.use(
      http.get(STATIONS_URL, () =>
        HttpResponse.json([
          {
            id: '07145',
            name: 'Grenoble - St Geoirs',
            latitude: 45.36,
            longitude: 5.33,
            elevation: 384,
          },
        ]),
      ),
    );
    const stations = await loadStations();
    expect(stations).toHaveLength(1);
    expect(stations[0]?.id).toBe('07145');
  });

  it('retourne un tableau vide quand le fichier est absent (404)', async () => {
    server.use(http.get(STATIONS_URL, () => new HttpResponse(null, { status: 404 })));
    expect(await loadStations()).toEqual([]);
  });

  it("retourne un tableau vide quand le corps n'est pas un tableau", async () => {
    server.use(http.get(STATIONS_URL, () => HttpResponse.json({ oops: true })));
    expect(await loadStations()).toEqual([]);
  });

  it('memorise le resultat : un seul appel reseau pour plusieurs lectures', async () => {
    let calls = 0;
    server.use(
      http.get(STATIONS_URL, () => {
        calls += 1;
        return HttpResponse.json([]);
      }),
    );
    await loadStations();
    await loadStations();
    expect(calls).toBe(1);
  });
});

describe('getStationReport', () => {
  const STATIONS_URL = 'http://localhost:3000/data/stations-fr.json';
  const HEADER = 'year,month,day,hour,temp,temp_source,rhum,rhum_source';

  /** Compresse un texte en gzip via l'API Web standard. */
  async function gzip(text: string): Promise<Uint8Array> {
    const body = new Response(text).body;
    if (body === null) {
      return new Uint8Array();
    }
    const compressed = body.pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(compressed).arrayBuffer());
  }

  const nearby = {
    id: '07480',
    name: 'Lyon / Bron',
    latitude: 45.5,
    longitude: 5.5,
    elevation: 450,
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ne telecharge rien quand aucune station ne represente le lieu', async () => {
    let meteostatCalls = 0;
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([])),
      http.get('https://data.meteostat.net/hourly/:year/:station', () => {
        meteostatCalls += 1;
        return new HttpResponse(null, { status: 404 });
      }),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value).toEqual({
      match: null,
      records: [],
      models: null,
      previousDay: null,
      snapshots: [],
    });
    expect(meteostatCalls).toBe(0);
  });

  it('garde les releves des 60 dernieres heures et lit les modeles au point de la station', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    const pointRequests: URL[] = [];
    const previousRequests: URL[] = [];
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get('https://api.open-meteo.com/v1/forecast', ({ request }) => {
        pointRequests.push(new URL(request.url));
        return HttpResponse.json({
          hourly: { time: ['2026-09-28T11:00', '2026-09-28T12:00'], temperature_2m: [24.1, 25.2] },
        });
      }),
      http.get('https://previous-runs-api.open-meteo.com/v1/forecast', ({ request }) => {
        previousRequests.push(new URL(request.url));
        return HttpResponse.json({
          hourly: { time: ['2026-09-27T12:00'], temperature_2m_previous_day1: [21.5] },
        });
      }),
      http.get('https://data.meteostat.net/hourly/2026/07480.csv.gz', async () => {
        const body = [
          HEADER,
          '2026,9,25,10,9.0,metar,80,metar', // plus de 60 h : ignore
          '2026,9,26,10,12.0,metar,80,metar', // hier n'est pas encore sorti de la fenetre
          '2026,9,28,9,25.0,metar,41,metar',
          '2026,9,28,10,26.0,metar,37,metar',
        ].join('\n');
        return new HttpResponse(await gzip(body));
      }),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const report = result.value.value;
    expect(report.match?.station.id).toBe('07480');
    expect(report.records.map((record) => record.time)).toEqual([
      '2026-09-26T12:00',
      '2026-09-28T11:00',
      '2026-09-28T12:00',
    ]);
    expect(report.records[2]?.temperature).toEqual({ value: 26, provenance: 'observed' });
    // Station a station : coordonnees et altitude de la station, pas du lieu.
    expect(pointRequests).toHaveLength(1);
    expect(pointRequests[0]?.searchParams.get('latitude')).toBe('45.5');
    expect(pointRequests[0]?.searchParams.get('longitude')).toBe('5.5');
    expect(pointRequests[0]?.searchParams.get('elevation')).toBe('450');
    expect(report.models?.temperature.arome).toEqual([24.1, 25.2]);
    // Hier, prevu la veille : meme point et meme altitude que la station.
    expect(previousRequests).toHaveLength(1);
    expect(previousRequests[0]?.searchParams.get('latitude')).toBe('45.5');
    expect(previousRequests[0]?.searchParams.get('elevation')).toBe('450');
    expect(report.previousDay?.temperature.arome).toEqual([21.5]);
  });

  it('garde le bilan d hier au journal du lieu, et rien quand la station manque de mesures', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    // Hier 27 septembre, heures locales 2 h a 23 h : 22 mesures et autant de previsions de la veille.
    const day = Array.from({ length: 22 }, (_, i) => i);
    const times = day.map((i) => `2026-09-27T${String(2 + i).padStart(2, '0')}:00`);
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ hourly: { time: ['2026-09-28T11:00'], temperature_2m: [24] } }),
      ),
      http.get('https://previous-runs-api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({
          hourly: { time: times, temperature_2m_previous_day1: day.map((i) => 15 + i / 2) },
        }),
      ),
      http.get('https://data.meteostat.net/hourly/2026/07480.csv.gz', async () => {
        const rows = day.map((i) => `2026,9,27,${i},${(14 + i / 2).toFixed(1)},metar,70,metar`);
        return new HttpResponse(await gzip([HEADER, ...rows].join('\n')));
      }),
    );
    expect(await loadJournal(place.id)).toEqual([]);
    // Hier a midi (10 h UTC), Relevé avait annonce 21 / 14 °C avec confiance elevee, 24 h avant.
    const issuedAt = new Date('2026-09-27T10:00:00Z').getTime() - 24 * 60 * 60 * 1000;
    await recordOutlook(
      place.id,
      {
        issuedAt,
        days: [
          {
            date: '2026-09-27',
            model: 'arome',
            tempMax: 21,
            tempMin: 14,
            rain: 0,
            confidence: 'high',
          },
        ],
      },
      new Date(issuedAt),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(true);
    // La confiance dite la veille est rapprochee de l'erreur mesuree : |21 - 24,5| et |14 - 14|.
    expect(await loadCalibration(place.id)).toEqual([
      { date: '2026-09-27', level: 'high', error: 1.75, model: 'arome', issuedAt },
    ]);
    const journal = await loadJournal(place.id);
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({
      date: '2026-09-27',
      stationName: 'Lyon / Bron',
      hours: 22,
      observedMin: 14,
    });
    expect(journal[0]?.models[0]?.model).toBe('arome');
    // Une prevision de la veille vaut une mesure de plus d'un degre ici : l'ecart est dit, pas lisse.
    expect(journal[0]?.models[0]?.mae).toBeCloseTo(1, 5);
  });

  it('ne laisse rien au journal quand les mesures d hier manquent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ hourly: { time: ['2026-09-28T11:00'], temperature_2m: [24] } }),
      ),
      http.get(
        'https://data.meteostat.net/hourly/2026/07480.csv.gz',
        async () =>
          new HttpResponse(await gzip([HEADER, '2026,9,28,10,26.0,metar,37,metar'].join('\n'))),
      ),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(true);
    expect(await loadJournal(place.id)).toEqual([]);
  });

  it('enregistre un instantane des 12 heures a venir a chaque lecture, sans en empiler deux pour une meme heure', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    const time = Array.from(
      { length: 15 },
      (_, i) => `2026-09-28T${String(10 + i).padStart(2, '0')}:00`,
    );
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ hourly: { time, temperature_2m: time.map((_, i) => 20 + i) } }),
      ),
      http.get('https://data.meteostat.net/hourly/2026/07480.csv.gz', async () => {
        return new HttpResponse(
          await gzip([HEADER, '2026,9,28,10,26.0,metar,37,metar'].join('\n')),
        );
      }),
    );
    const first = await getStationReport(place, ['arome']);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const snapshots = first.value.value.snapshots;
    expect(snapshots).toHaveLength(1);
    // 15 h 27 locales : relevee a 15 h, puis 16 h a 24 h (la serie s'arrete a minuit).
    expect(snapshots[0]?.issuedAt).toBe('2026-09-28T15:00');
    expect(snapshots[0]?.timeline[0]).toBe('2026-09-28T16:00');
    expect(snapshots[0]?.temperature.arome?.[0]).toBe(26);

    expect(snapshots[0]?.timeline).toHaveLength(9);

    // Deux heures plus tard, la station est relue : un second instantane s'ajoute au premier.
    vi.setSystemTime(new Date('2026-09-28T15:27:00Z'));
    const second = await getStationReport(place, ['arome']);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.value.snapshots.map((s) => s.issuedAt)).toEqual([
      '2026-09-28T15:00',
      '2026-09-28T17:00',
    ]);
  });

  it('rend les releves sans modeles quand le point de station ne repond pas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get(
        'https://api.open-meteo.com/v1/forecast',
        () => new HttpResponse(null, { status: 400 }),
      ),
      http.get('https://data.meteostat.net/hourly/2026/07480.csv.gz', async () => {
        return new HttpResponse(
          await gzip([HEADER, '2026,9,28,10,26.0,metar,37,metar'].join('\n')),
        );
      }),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value.records).toHaveLength(1);
    expect(result.value.value.models).toBeNull();
    // Les previsions de la veille ne sont pas simulees ici : refusees, donc absentes.
    expect(result.value.value.previousDay).toBeNull();
  });

  it("garde l'annee precedente quand le fichier de la nouvelle annee manque", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T05:00:00Z'));
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ hourly: { time: [], temperature_2m: [] } }),
      ),
      http.get(
        'https://data.meteostat.net/hourly/2026/07480.csv.gz',
        async () =>
          new HttpResponse(await gzip([HEADER, '2026,12,31,22,3.0,metar,90,metar'].join('\n'))),
      ),
      http.get(
        'https://data.meteostat.net/hourly/2027/07480.csv.gz',
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value.records.map((record) => record.time)).toEqual(['2026-12-31T23:00']);
  });

  describe('probabilites de pluie annoncees', () => {
    const RAIN_HEADER = 'year,month,day,hour,temp,temp_source,prcp,prcp_source';

    /** Hier 27 septembre, heures UTC 0 a 21 (locales 2 h a 23 h) : `rainAt` donne le cumul de chaque heure. */
    async function stationWithRain(hours: number, rainAt: (hour: number) => string) {
      const rows = Array.from(
        { length: hours },
        (_, hour) => `2026,9,27,${hour},15.0,metar,${rainAt(hour)},metar`,
      );
      server.use(
        http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
        http.get('https://api.open-meteo.com/v1/forecast', () =>
          HttpResponse.json({ hourly: { time: ['2026-09-28T11:00'], temperature_2m: [24] } }),
        ),
        http.get(
          'https://data.meteostat.net/hourly/2026/07480.csv.gz',
          async () => new HttpResponse(await gzip([RAIN_HEADER, ...rows].join('\n'))),
        ),
      );
    }

    async function announcedYesterday(): Promise<void> {
      const issuedAt = new Date('2026-09-27T10:00:00Z').getTime() - 24 * 60 * 60 * 1000;
      await setDataset(
        'rainCalibration',
        place.id,
        [{ date: '2026-09-27', probability: 0.6, issuedAt }],
        issuedAt,
        issuedAt + 1e9,
      );
    }

    it('tranche le jour annonce pluvieux d apres la pluie mesuree par la station', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
      await announcedYesterday();
      await stationWithRain(22, (hour) => (hour === 9 ? '2.4' : '0.0'));
      expect((await getStationReport(place, ['arome'])).ok).toBe(true);
      expect((await loadRainRecords(place.id))[0]?.outcome).toEqual({
        wet: true,
        mm: 2.4,
        source: 'station',
      });
    });

    it('tranche le jour sec quand la station a mesure assez d heures', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
      await announcedYesterday();
      await stationWithRain(22, () => '0.0');
      expect((await getStationReport(place, ['arome'])).ok).toBe(true);
      expect((await loadRainRecords(place.id))[0]?.outcome).toEqual({
        wet: false,
        mm: 0,
        source: 'station',
      });
    });

    it('laisse le jour en attente quand la station n a pas mesure la pluie : jamais un jour sec devine', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
      await announcedYesterday();
      // Dix heures de pluie mesuree seulement : de quoi dire « pas plus de 1 mm connu », pas « sec ».
      await stationWithRain(22, (hour) => (hour < 10 ? '0.0' : ''));
      expect((await getStationReport(place, ['arome'])).ok).toBe(true);
      const records = await loadRainRecords(place.id);
      expect(records).toHaveLength(1);
      expect(records[0]?.outcome).toBeUndefined();
    });
  });

  it('propage l echec quand aucun fichier ne repond', async () => {
    server.use(
      http.get(STATIONS_URL, () => HttpResponse.json([nearby])),
      http.get('https://api.open-meteo.com/v1/forecast', () =>
        HttpResponse.json({ hourly: { time: [], temperature_2m: [] } }),
      ),
      http.get(
        'https://data.meteostat.net/hourly/:year/:station',
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    const result = await getStationReport(place, ['arome']);
    expect(result.ok).toBe(false);
  });
});

describe('settleRainWithReanalysis', () => {
  const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

  afterEach(() => {
    vi.useRealTimers();
  });

  function hoursOf(date: string, rainAt: (hour: number) => number) {
    const hours = Array.from({ length: 24 }, (_, hour) => hour);
    return {
      time: hours.map((hour) => `${date}T${String(hour).padStart(2, '0')}:00`),
      precipitation: hours.map(rainAt),
    };
  }

  async function announced(date: string): Promise<void> {
    await setDataset(
      'rainCalibration',
      place.id,
      [{ date, probability: 0.3, issuedAt: 1 }],
      1,
      Date.now() + 1e9,
    );
  }

  it('ne demande rien quand aucun jour annonce n attend sa reanalyse', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    let calls = 0;
    server.use(
      http.get(ARCHIVE_URL, () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    // Hier : la reanalyse n'a pas encore ce jour-la.
    await announced('2026-09-27');
    const result = await settleRainWithReanalysis(place);
    expect(result).toMatchObject({ ok: true, value: { value: { settled: 0 } } });
    expect(calls).toBe(0);
  });

  it('tranche les jours anciens d apres la reanalyse, une requete pour tous, au point du lieu', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    const urls: URL[] = [];
    server.use(
      http.get(ARCHIVE_URL, ({ request }) => {
        urls.push(new URL(request.url));
        return HttpResponse.json({
          hourly: hoursOf('2026-09-18', (hour) => (hour === 14 ? 3.2 : 0)),
        });
      }),
    );
    await announced('2026-09-18');
    const result = await settleRainWithReanalysis(place);
    expect(result).toMatchObject({ ok: true, value: { value: { settled: 1 } } });
    expect(urls).toHaveLength(1);
    expect(urls[0]?.searchParams.get('latitude')).toBe('45.49');
    expect(urls[0]?.searchParams.get('longitude')).toBe('5.47');
    expect(urls[0]?.searchParams.get('start_date')).toBe('2026-09-18');
    expect(urls[0]?.searchParams.get('end_date')).toBe('2026-09-18');
    expect((await loadRainRecords(place.id))[0]?.outcome).toEqual({
      wet: true,
      mm: 3.2,
      source: 'reanalysis',
    });
  });

  it('laisse le jour en attente quand la reanalyse ne repond pas, et rend l echec', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    server.use(http.get(ARCHIVE_URL, () => new HttpResponse(null, { status: 400 })));
    await announced('2026-09-18');
    const result = await settleRainWithReanalysis(place);
    expect(result.ok).toBe(false);
    expect((await loadRainRecords(place.id))[0]?.outcome).toBeUndefined();
  });

  it('ne compte aucun jour tranche quand la reanalyse ne couvre pas encore le jour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T13:27:00Z'));
    server.use(
      http.get(ARCHIVE_URL, () =>
        HttpResponse.json({ hourly: { time: ['2026-09-18T00:00'], precipitation: [null] } }),
      ),
    );
    await announced('2026-09-18');
    const result = await settleRainWithReanalysis(place);
    expect(result).toMatchObject({ ok: true, value: { value: { settled: 0 } } });
    expect((await loadRainRecords(place.id))[0]?.outcome).toBeUndefined();
  });
});

describe('getForecastGrid', () => {
  it('interroge toute la grille en une requete et la met en cache par modele', async () => {
    const requests: URL[] = [];
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        const count = url.searchParams.get('latitude')?.split(',').length ?? 0;
        return HttpResponse.json(
          Array.from({ length: count }, () => ({
            hourly: { time: ['2026-09-28T16:00'], temperature_2m: [21], precipitation: [0] },
          })),
        );
      }),
    );
    const first = await getForecastGrid(place, 'arome');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.value.points).toHaveLength(81);
    expect(first.value.value.temperature[0]).toHaveLength(81);

    await getForecastGrid(place, 'arome');
    expect(requests).toHaveLength(1);
    await getForecastGrid(place, 'ecmwf');
    expect(requests).toHaveLength(2);
    expect(requests[1]?.searchParams.get('models')).toBe('ecmwf_ifs025');
  });
});

describe('getSpreadGrid', () => {
  const FORECAST = 'https://api.open-meteo.com/v1/forecast';
  /** Chaque modele annonce une temperature differente : 10, 12, 15, 11 degres. */
  const TEMPERATURES: Record<string, number> = {
    meteofrance_arome_france: 10,
    meteofrance_arpege_europe: 12,
    ecmwf_ifs025: 15,
    gfs_seamless: 11,
  };

  it('compare les grilles des quatre modeles et rend l ecart de chaque case', async () => {
    server.use(
      http.get(FORECAST, ({ request }) => {
        const url = new URL(request.url);
        const count = url.searchParams.get('latitude')?.split(',').length ?? 0;
        const temperature = TEMPERATURES[url.searchParams.get('models') ?? ''] ?? 0;
        return HttpResponse.json(
          Array.from({ length: count }, () => ({
            hourly: {
              time: ['2026-09-28T16:00'],
              temperature_2m: [temperature],
              precipitation: [0],
            },
          })),
        );
      }),
    );
    const result = await getSpreadGrid(place);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value.models).toEqual(['arome_france', 'arpege', 'ecmwf', 'gfs']);
    expect(result.value.value.grid.temperature[0]?.[0]).toBe(5);
    expect(result.value.stale).toBe(false);
  });

  it('ecarte un modele qui ne repond pas, tant qu il en reste deux', async () => {
    server.use(
      http.get(FORECAST, ({ request }) => {
        const url = new URL(request.url);
        const model = url.searchParams.get('models') ?? '';
        if (model === 'gfs_seamless') {
          return new HttpResponse(null, { status: 500 });
        }
        const count = url.searchParams.get('latitude')?.split(',').length ?? 0;
        return HttpResponse.json(
          Array.from({ length: count }, () => ({
            hourly: {
              time: ['2026-09-28T16:00'],
              temperature_2m: [TEMPERATURES[model] ?? 0],
              precipitation: [0],
            },
          })),
        );
      }),
    );
    const result = await getSpreadGrid(place);
    expect(result.ok && result.value.value.models).toEqual(['arome_france', 'arpege', 'ecmwf']);
  });

  it('rend l echec quand moins de deux modeles repondent', async () => {
    server.use(http.get(FORECAST, () => new HttpResponse(null, { status: 500 })));
    const result = await getSpreadGrid(place);
    expect(result.ok).toBe(false);
  });

  it('dit « moins de deux grilles » quand les grilles ne s alignent pas', async () => {
    server.use(
      http.get(FORECAST, ({ request }) => {
        const url = new URL(request.url);
        const model = url.searchParams.get('models') ?? '';
        const count = url.searchParams.get('latitude')?.split(',').length ?? 0;
        // Un instant different par modele : aucune grille ne s'aligne sur une autre.
        return HttpResponse.json(
          Array.from({ length: count }, () => ({
            hourly: {
              time: [
                `2026-09-28T${String(10 + Object.keys(TEMPERATURES).indexOf(model)).padStart(2, '0')}:00`,
              ],
              temperature_2m: [1],
              precipitation: [0],
            },
          })),
        );
      }),
    );
    const result = await getSpreadGrid(place);
    expect(result).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
  });
});

describe('getVigilance', () => {
  const DEPARTMENTS_URL = 'http://localhost:3000/data/departements-fr.json';
  const lyon: Place = { ...place, id: '45.7485:4.8467', latitude: 45.7485, longitude: 4.8467 };

  it('lit le bulletin du departement du lieu, puis sert le cache dans le TTL', async () => {
    const counts = { listings: 0, documents: 0 };
    server.use(
      http.get(DEPARTMENTS_URL, () => HttpResponse.json(departments)),
      ...vigilanceHandlers(rhoneBulletin(), { counts }),
    );
    const first = await getVigilance(lyon);
    const second = await getVigilance(lyon);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.value.department).toEqual({ code: '69', name: 'Rhône' });
    expect(first.value.value.bulletin?.department).toBe('69');
    expect(first.value.value.bulletin?.issuedUtcMs).toBe(Date.parse('2026-09-28T14:00:00Z'));
    // Le second appel vient du cache : ni liste ni fichier.
    expect(counts).toEqual({ listings: 1, documents: 1 });
  });

  it('ne demande rien pour un lieu hors des departements', async () => {
    const counts = { listings: 0, documents: 0 };
    server.use(
      http.get(DEPARTMENTS_URL, () => HttpResponse.json(departments)),
      ...vigilanceHandlers(rhoneBulletin(), { counts }),
    );
    const result = await getVigilance({ ...place, id: 'geneve', latitude: 46.2, longitude: 6.15 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.value).toEqual({ department: null, bulletin: null });
    expect(counts).toEqual({ listings: 0, documents: 0 });
  });

  it("remonte l'echec du service de vigilance", async () => {
    server.use(
      http.get(DEPARTMENTS_URL, () => HttpResponse.json(departments)),
      http.get(`${VIGILANCE_BUCKET}/`, () => new HttpResponse(null, { status: 404 })),
    );
    const result = await getVigilance(lyon);
    expect(result.ok).toBe(false);
  });

  it("remonte l'echec du fichier de bulletin", async () => {
    server.use(
      http.get(DEPARTMENTS_URL, () => HttpResponse.json(departments)),
      ...vigilanceHandlers(rhoneBulletin(), { documentStatus: 404 }),
    );
    const result = await getVigilance(lyon);
    expect(result).toMatchObject({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 404' } });
  });

  it('se contente de contours vides quand le fichier manque, et ne le charge qu une fois', async () => {
    let calls = 0;
    server.use(
      http.get(DEPARTMENTS_URL, () => {
        calls += 1;
        return new HttpResponse(null, { status: 404 });
      }),
    );
    expect(await loadDepartments()).toEqual([]);
    expect(await loadDepartments()).toEqual([]);
    expect(calls).toBe(1);
  });
});

describe('getLightning', () => {
  const CAPABILITIES_URL = 'https://view.eumetsat.int/geoserver/mtg_fd/li_afa/ows';
  const LYON = { latitude: 45.75, longitude: 4.85 };

  beforeEach(() => {
    localStorage.removeItem('meteo-fr:diagnostics');
    resetDiagnosticsForTests();
  });

  it('rend les images et note la lecture reussie au journal', async () => {
    server.use(
      http.get(CAPABILITIES_URL, () =>
        HttpResponse.text('<Dimension name="time" default="2026-10-01T11:30:00Z">x</Dimension>'),
      ),
    );
    const result = await getLightning(LYON);
    expect(result.ok).toBe(true);
    expect(readDiagnostics().lightning.lastSuccess).not.toBeNull();
  });

  it("note l'echec de la lecture au journal", async () => {
    server.use(http.get(CAPABILITIES_URL, () => HttpResponse.error()));
    const failed = await getLightning(LYON);
    expect(failed.ok).toBe(false);
    expect(readDiagnostics().lightning.lastFailure?.kind).toBe('network');
  });

  it("ne note pas une lecture interrompue par l'utilisateur", async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = await getLightning(LYON, controller.signal);
    expect(aborted).toMatchObject({ ok: false, failure: { kind: 'aborted' } });
    expect(readDiagnostics().lightning.lastFailure).toBeNull();
  });
});

describe('getSatellite', () => {
  const CAPABILITIES_URL = 'https://view.eumetsat.int/geoserver/mtg_fd/ir105_hrfi/ows';
  const LYON = { latitude: 45.76, longitude: 4.84 };

  beforeEach(() => {
    localStorage.removeItem('meteo-fr:diagnostics');
    resetDiagnosticsForTests();
  });

  it('rend les images et note la lecture reussie au journal', async () => {
    server.use(
      http.get(CAPABILITIES_URL, () =>
        HttpResponse.text('<Dimension name="time" default="2026-12-13T15:00:00Z">x</Dimension>'),
      ),
    );
    const result = await getSatellite('infrared', LYON);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.frames).toHaveLength(13);
    expect(readDiagnostics().satellite.lastSuccess).not.toBeNull();
  });

  it("note l'echec de la lecture au journal", async () => {
    server.use(http.get(CAPABILITIES_URL, () => HttpResponse.error()));
    const failed = await getSatellite('infrared', LYON);
    expect(failed.ok).toBe(false);
    expect(readDiagnostics().satellite.lastFailure?.kind).toBe('network');
  });

  it("ne note pas une lecture interrompue par l'utilisateur", async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = await getSatellite('infrared', LYON, controller.signal);
    expect(aborted).toMatchObject({ ok: false, failure: { kind: 'aborted' } });
    expect(readDiagnostics().satellite.lastFailure).toBeNull();
  });
});

describe('getAerodromeReports', () => {
  it('lit le fichier du relais une fois, le garde dans le TTL et note la lecture au journal', async () => {
    let calls = 0;
    server.use(
      http.get(OBSERVATIONS_URL, () => {
        calls += 1;
        return HttpResponse.json(relayFrance);
      }),
    );
    const first = await getAerodromeReports();
    const second = await getAerodromeReports();
    expect(calls).toBe(1);
    expect(first.ok && first.value.value).toHaveLength(63);
    expect(first.ok && first.value.stale).toBe(false);
    expect(second.ok && second.value.stale).toBe(false);
    expect(readDiagnostics().observations.lastSuccess).not.toBeNull();
    expect(readDiagnostics().observations.lastFailure).toBeNull();
  });

  it('sert la copie gardee, dite perimee, quand le relais ne repond plus', async () => {
    const kept = { ...relayFrance, stations: relayFrance.stations.slice(0, 2) };
    server.use(http.get(OBSERVATIONS_URL, () => HttpResponse.json(kept)));
    await getAerodromeReports();
    // Le TTL est passe : le jeu gardé est perime, le reseau tombe.
    await setDataset('observations', 'france', [{ id: 'LFLL' }], 0, 1);
    server.use(http.get(OBSERVATIONS_URL, () => HttpResponse.error()));
    const result = await getAerodromeReports();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.stale).toBe(true);
    expect(result.value.value).toEqual([{ id: 'LFLL' }]);
    expect(readDiagnostics().observations.lastFailure?.kind).toBe('network');
  });

  it('rend l echec quand le relais n existe pas encore et que rien n est garde', async () => {
    server.use(http.get(OBSERVATIONS_URL, () => new HttpResponse(null, { status: 404 })));
    const result = await getAerodromeReports();
    expect(result.ok).toBe(false);
    expect(readDiagnostics().observations.lastFailure).toMatchObject({ kind: 'malformed' });
  });
});

describe('getApkRelease', () => {
  it('lit la publication une fois, la garde six heures et note la lecture au journal', async () => {
    let calls = 0;
    server.use(
      http.get(APK_RELEASE_URL, () => {
        calls += 1;
        return HttpResponse.json(apkRelease);
      }),
    );
    const first = await getApkRelease();
    const second = await getApkRelease();
    expect(calls).toBe(1);
    expect(first.ok && first.value.value.sizeBytes).toBe(6127612);
    expect(first.ok && first.value.stale).toBe(false);
    expect(second.ok && second.value.stale).toBe(false);
    expect(readDiagnostics().apkRelease.lastSuccess).not.toBeNull();
    expect(readDiagnostics().apkRelease.lastFailure).toBeNull();
  });

  it('relit quand on le demande, sans attendre la fin des six heures', async () => {
    let calls = 0;
    server.use(
      http.get(APK_RELEASE_URL, () => {
        calls += 1;
        return HttpResponse.json(apkRelease);
      }),
    );
    await getApkRelease();
    await getApkRelease({ force: true });
    await getApkRelease();
    expect(calls).toBe(2);
  });

  it('sert la copie gardee, dite perimee, quand GitHub ne repond plus', async () => {
    const kept = { published: null, sha256: null, sizeBytes: 1234, uploadedAtUtcMs: null };
    // Le TTL est passe : la copie gardee est perimee, le reseau tombe.
    await setDataset('apkRelease', 'apk-latest', kept, 0, 1);
    server.use(http.get(APK_RELEASE_URL, () => HttpResponse.error()));
    const result = await getApkRelease();
    expect(result.ok && result.value).toMatchObject({ stale: true, value: kept });
    expect(readDiagnostics().apkRelease.lastFailure?.kind).toBe('network');
  });

  it('une relecture demandee qui echoue sert aussi la copie gardee', async () => {
    const kept = { published: null, sha256: null, sizeBytes: 1234, uploadedAtUtcMs: null };
    await setDataset('apkRelease', 'apk-latest', kept, Date.now(), Date.now() + 3_600_000);
    server.use(http.get(APK_RELEASE_URL, () => new HttpResponse(null, { status: 403 })));
    const result = await getApkRelease({ force: true });
    expect(result.ok && result.value).toMatchObject({ stale: true, value: kept });
  });

  it('rend l echec quand la limite de GitHub est atteinte et que rien n est garde', async () => {
    server.use(http.get(APK_RELEASE_URL, () => new HttpResponse(null, { status: 403 })));
    const result = await getApkRelease();
    expect(result.ok).toBe(false);
    expect(readDiagnostics().apkRelease.lastFailure).not.toBeNull();
  });
});

describe('getAvalanche', () => {
  const KEY = 'cle-secrete-abcdef-123456';
  const OTHER_KEY = 'autre-cle-abcdef-654321';
  const xml = (body = hauteBigorreRaw): Response =>
    new HttpResponse(body, { headers: { 'Content-Type': 'application/xml' } });

  it('lit le bulletin avec la cle, le garde une demi-heure et note la lecture au journal', async () => {
    let calls = 0;
    server.use(
      http.get(AVALANCHE_API_URL, () => {
        calls += 1;
        return xml();
      }),
    );
    const first = await getAvalanche(66, KEY);
    const second = await getAvalanche(66, KEY);
    expect(calls).toBe(1);
    expect(first.ok && first.value.value.massifId).toBe(66);
    expect(first.ok && first.value.stale).toBe(false);
    expect(second.ok && second.value.stale).toBe(false);
    expect(readDiagnostics().avalanche.lastSuccess).not.toBeNull();
    expect(readDiagnostics().avalanche.lastFailure).toBeNull();
  });

  it('garde un bulletin par massif, et non par cle : changer de cle ne relit rien, un autre massif si', async () => {
    const asked: string[] = [];
    server.use(
      http.get(AVALANCHE_API_URL, ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('id-massif') ?? '');
        return xml();
      }),
    );
    await getAvalanche(66, KEY);
    await getAvalanche(66, OTHER_KEY);
    expect(asked).toEqual(['66']);
  });

  it('ne laisse la cle ni dans la copie gardee ni dans le journal de diagnostic', async () => {
    server.use(http.get(AVALANCHE_API_URL, () => new HttpResponse(null, { status: 401 })));
    await getAvalanche(66, KEY);
    server.use(http.get(AVALANCHE_API_URL, () => xml()));
    await getAvalanche(66, KEY, { force: true });
    const stored = await getDatasetForTest(66);
    expect(JSON.stringify(stored)).not.toContain(KEY);
    expect(JSON.stringify(readDiagnostics())).not.toContain(KEY);
    expect(localStorage.getItem('meteo-fr:diagnostics') ?? '').not.toContain(KEY);
  });

  it('sert la copie gardee, dite perimee, quand le service ne repond plus', async () => {
    const kept = { massifId: 66 } as never;
    await setDataset('avalanche', '66', kept, 0, 1);
    server.use(http.get(AVALANCHE_API_URL, () => HttpResponse.error()));
    const result = await getAvalanche(66, KEY);
    expect(result.ok && result.value).toMatchObject({ stale: true, value: kept });
    expect(readDiagnostics().avalanche.lastFailure?.kind).toBe('network');
  });

  it('ne sert jamais la copie gardee quand la cle est refusee : le refus se dit', async () => {
    await setDataset('avalanche', '66', { massifId: 66 } as never, 0, 1);
    for (const status of [401, 403]) {
      server.use(http.get(AVALANCHE_API_URL, () => new HttpResponse(null, { status })));
      const result = await getAvalanche(66, KEY);
      expect(result, `HTTP ${status}`).toEqual({
        ok: false,
        failure: { kind: 'malformed', detail: `HTTP ${status}` },
      });
    }
  });

  it('une absence de bulletin (404) rend la copie gardee, car le service a repondu sans refuser la cle', async () => {
    await setDataset('avalanche', '66', { massifId: 66 } as never, 0, 1);
    server.use(http.get(AVALANCHE_API_URL, () => new HttpResponse(null, { status: 404 })));
    const result = await getAvalanche(66, KEY);
    expect(result.ok && result.value.stale).toBe(true);
  });

  it('relit quand on le demande, sans attendre la fin des trente minutes', async () => {
    let calls = 0;
    server.use(
      http.get(AVALANCHE_API_URL, () => {
        calls += 1;
        return xml();
      }),
    );
    await getAvalanche(66, KEY);
    await getAvalanche(66, KEY, { force: true });
    expect(calls).toBe(2);
  });

  it('rend l echec quand le service repond autre chose qu un bulletin et que rien n est garde', async () => {
    server.use(http.get(AVALANCHE_API_URL, () => new HttpResponse('<html>Portail</html>')));
    const result = await getAvalanche(66, KEY);
    expect(result.ok).toBe(false);
    expect(readDiagnostics().avalanche.lastFailure?.kind).toBe('malformed');
  });
});

describe('testAvalancheKey', () => {
  const KEY = 'cle-secrete-abcdef-123456';

  it('essaie la cle sur le Mont-Blanc, dont le numero est celui du contour de ce nom', () => {
    expect(massifsFile.massifs.find((massif) => massif.id === KEY_TEST_MASSIF_ID)?.name).toBe(
      'Mont-Blanc',
    );
  });

  it('lit le bulletin avec la cle dans l’en-tete, une seule fois, sans rien garder ni noter', async () => {
    const seen: { apikey: string | null; url: string }[] = [];
    server.use(
      http.get(AVALANCHE_API_URL, ({ request }) => {
        seen.push({ apikey: request.headers.get('apikey'), url: request.url });
        return new HttpResponse(apiMontBlancRaw, { headers: { 'Content-Type': 'text/xml' } });
      }),
    );
    const result = await testAvalancheKey(KEY);
    expect(result.ok && result.value.massifId).toBe(3);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.apikey).toBe(KEY);
    expect(seen[0]?.url).not.toContain(KEY);
    expect(new URL(seen[0]?.url ?? '').searchParams.get('id-massif')).toBe('3');
    // Un essai n'est pas une lecture : ni copie gardee, ni ligne au journal de diagnostic.
    expect(await getDatasetForTest(3)).toBeNull();
    expect(readDiagnostics().avalanche.lastSuccess).toBeNull();
  });

  it('rend un refus tel quel, sans reessayer, sans le noter ni citer la cle', async () => {
    let calls = 0;
    server.use(
      http.get(AVALANCHE_API_URL, () => {
        calls += 1;
        return HttpResponse.json({ code: '900901' }, { status: 401 });
      }),
    );
    const result = await testAvalancheKey(KEY);
    expect(result).toEqual({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 401' } });
    expect(calls).toBe(1);
    expect(readDiagnostics().avalanche.lastFailure).toBeNull();
    expect(JSON.stringify(result)).not.toContain(KEY);
  });
});

describe('testStationObsKey', () => {
  const KEY = 'cle-observations-abcdef-123456';

  it('lit la liste des stations avec la cle dans l’en-tete, une seule fois, sans rien garder ni noter', async () => {
    const seen: { apikey: string | null; url: string }[] = [];
    server.use(
      http.get(buildStationListUrl(), ({ request }) => {
        seen.push({ apikey: request.headers.get('apikey'), url: request.url });
        return new HttpResponse(stationListCsv());
      }),
    );
    const result = await testStationObsKey(KEY);
    expect(result.ok && result.value).toHaveLength(4);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.apikey).toBe(KEY);
    expect(seen[0]?.url).not.toContain(KEY);
    // Un essai n'est pas une lecture : ni copie gardee de la liste, ni ligne au journal de diagnostic.
    expect(await getDataset('obsStations', 'france')).toBeNull();
    expect(readDiagnostics().obsStations.lastSuccess).toBeNull();
  });

  it('ne lit pas la mesure d’une station : seule la liste est demandee', async () => {
    const asked: string[] = [];
    server.use(
      http.get(buildStationListUrl(), ({ request }) => {
        asked.push(new URL(request.url).pathname);
        return new HttpResponse(stationListCsv());
      }),
      http.get(
        'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire',
        ({ request }) => {
          asked.push(new URL(request.url).pathname);
          return new HttpResponse('[]');
        },
      ),
    );
    await testStationObsKey(KEY);
    expect(asked).toEqual([new URL(buildStationListUrl()).pathname]);
  });

  it('rend un refus tel quel, sans reessayer, sans le noter ni citer la cle', async () => {
    let calls = 0;
    server.use(
      http.get(buildStationListUrl(), () => {
        calls += 1;
        return HttpResponse.json({ code: '900901' }, { status: 401 });
      }),
    );
    const result = await testStationObsKey(KEY);
    expect(result).toEqual({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 401' } });
    expect(calls).toBe(1);
    expect(readDiagnostics().obsStations.lastFailure).toBeNull();
    expect(JSON.stringify(result)).not.toContain(KEY);
  });

  it('ne reessaie pas non plus une panne : un essai qui echoue le dit tout de suite', async () => {
    let calls = 0;
    server.use(
      http.get(buildStationListUrl(), () => {
        calls += 1;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    const result = await testStationObsKey(KEY);
    expect(result.ok).toBe(false);
    expect(calls).toBe(1);
  });
});

describe('getObsStations et getStationObs (K3b : sol et neige mesures a une station)', () => {
  const KEY = 'cle-secrete-abcdef-123456';
  const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';
  const CAPTURED_AT = new Date('2026-09-28T13:27:00Z');
  const recent = CAPTURED_AT.getTime() - 30 * 60_000;
  const [BRON, EXUPERY] = FIXTURE_STATIONS as readonly [
    (typeof FIXTURE_STATIONS)[number],
    (typeof FIXTURE_STATIONS)[number],
  ];
  const lyon: Place = {
    id: '45.7578:4.8320',
    name: 'Lyon',
    latitude: 45.7578,
    longitude: 4.832,
    elevation: 170,
    admin: 'Rhône',
    alias: null,
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Sert la liste et la mesure de chaque station ; compte les lectures de chaque sorte. */
  function serve(answers: Readonly<Record<string, string | number>> = {}) {
    const counts = { list: 0, hourly: [] as string[], keys: [] as (string | null)[] };
    server.use(
      http.get(buildStationListUrl(), ({ request }) => {
        counts.list += 1;
        counts.keys.push(request.headers.get('apikey'));
        return new HttpResponse(stationListCsv());
      }),
      http.get(HORAIRE, ({ request }) => {
        const id = new URL(request.url).searchParams.get('id_station') ?? '';
        counts.hourly.push(id);
        counts.keys.push(request.headers.get('apikey'));
        const answer = answers[id];
        if (typeof answer === 'number') {
          return new HttpResponse(null, { status: answer });
        }
        return new HttpResponse(answer ?? hourlyJson(BRON, recent, ALL_SENSORS));
      }),
    );
    return counts;
  }

  function atCapture() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(CAPTURED_AT);
  }

  it('lit la liste une fois par jour, avec la cle dans l’en-tete, et note la lecture au journal', async () => {
    atCapture();
    const counts = serve();
    const first = await getObsStations(KEY);
    const second = await getObsStations(KEY);
    expect(counts.list).toBe(1);
    expect(first.ok && first.value.value).toHaveLength(4);
    expect(second.ok && second.value.stale).toBe(false);
    expect(counts.keys).toEqual([KEY]);
    expect(readDiagnostics().obsStations.lastSuccess).not.toBeNull();
    vi.setSystemTime(new Date(CAPTURED_AT.getTime() + 25 * 3_600_000));
    await getObsStations(KEY);
    expect(counts.list).toBe(2);
  });

  it('lit la liste puis la plus proche station, rend sa mesure et garde le tout une demi-heure', async () => {
    atCapture();
    const counts = serve();
    const first = await getStationObs(lyon, KEY);
    const second = await getStationObs(lyon, KEY);
    expect(first.ok && first.value.value.found?.station.id).toBe('69029001');
    expect(first.ok && first.value.value.found?.reading.soil.cm10).toBe(15.6);
    expect(first.ok && first.value.stale).toBe(false);
    expect(second.ok && second.value.fetchedAt).toBe(CAPTURED_AT.getTime());
    expect(counts.list).toBe(1);
    expect(counts.hourly).toEqual(['69029001']);
    expect(readDiagnostics().stationObs.lastSuccess).not.toBeNull();
    // Passee la demi-heure, la mesure est relue, la liste non.
    vi.setSystemTime(new Date(CAPTURED_AT.getTime() + 31 * 60_000));
    await getStationObs(lyon, KEY);
    expect(counts.list).toBe(1);
    expect(counts.hourly).toEqual(['69029001', '69029001']);
  });

  it('relit la mesure sur demande, sans relire la liste', async () => {
    atCapture();
    const counts = serve();
    await getStationObs(lyon, KEY);
    await getStationObs(lyon, KEY, { force: true });
    expect(counts.list).toBe(1);
    expect(counts.hourly).toHaveLength(2);
  });

  it('ne met la cle ni dans une adresse, ni dans une copie gardee, ni dans le journal', async () => {
    atCapture();
    const urls: string[] = [];
    server.use(
      http.get(buildStationListUrl(), ({ request }) => {
        urls.push(request.url);
        return new HttpResponse(stationListCsv());
      }),
      http.get(HORAIRE, ({ request }) => {
        urls.push(request.url);
        return new HttpResponse(hourlyJson(BRON, recent, ALL_SENSORS));
      }),
    );
    await getStationObs(lyon, KEY);
    expect(urls.join(' ')).not.toContain(KEY);
    // Ni la position du lieu : la liste est nationale, la mesure se demande par le numero de la station.
    expect(urls.join(' ')).not.toMatch(/45\.75|4\.83/);
    const stored = JSON.stringify([
      await getDataset('obsStations', 'france'),
      await getDataset('stationObs', lyon.id),
    ]);
    expect(stored).not.toContain(KEY);
    expect(JSON.stringify(readDiagnostics())).not.toContain(KEY);
    expect(localStorage.getItem('meteo-fr:diagnostics') ?? '').not.toContain(KEY);
  });

  it('dit « aucune station » sans rien lire de plus quand le lieu est loin de toutes', async () => {
    atCapture();
    const counts = serve();
    const paris: Place = { ...lyon, id: '48.8566:2.3522', latitude: 48.8566, longitude: 2.3522 };
    const result = await getStationObs(paris, KEY);
    expect(result.ok && result.value.value).toEqual({
      radiusKm: 50,
      nearby: 0,
      passedOver: 0,
      found: null,
    });
    expect(counts.hourly).toEqual([]);
  });

  it('passe a la deuxieme station quand la premiere ne mesure rien', async () => {
    atCapture();
    const counts = serve({
      '69029001': hourlyJson(BRON, recent, NO_SENSORS),
      '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS),
    });
    const result = await getStationObs(lyon, KEY);
    expect(result.ok && result.value.value.found?.station.id).toBe('69299001');
    expect(counts.hourly).toEqual(['69029001', '69299001']);
  });

  it('sert la copie gardee de la mesure, dite perimee, quand le service ne repond plus', async () => {
    const kept = { radiusKm: 50, nearby: 1, passedOver: 1, found: null } as const;
    await setDataset('stationObs', lyon.id, kept, 0, 1);
    await setDataset('obsStations', 'france', [BRON], 0, Date.now() + 3_600_000);
    server.use(http.get(HORAIRE, () => HttpResponse.error()));
    const result = await getStationObs(lyon, KEY);
    expect(result.ok && result.value).toMatchObject({ stale: true, value: kept });
    expect(readDiagnostics().stationObs.lastFailure?.kind).toBe('network');
  });

  it('lit la mesure avec la copie gardee de la liste quand la liste ne repond plus', async () => {
    atCapture();
    const kept = [BRON];
    await setDataset('obsStations', 'france', kept, 0, 1);
    const counts = serve();
    server.use(http.get(buildStationListUrl(), () => HttpResponse.error()));
    const result = await getStationObs(lyon, KEY);
    expect(result.ok && result.value.value.found?.station.id).toBe('69029001');
    expect(result.ok && result.value.stale).toBe(false);
    expect(counts.hourly).toEqual(['69029001']);
    expect(readDiagnostics().obsStations.lastFailure?.kind).toBe('network');
    expect(readDiagnostics().stationObs.lastSuccess).not.toBeNull();
  });

  it('ne sert jamais la copie gardee quand la cle est refusee ou sans abonnement : le refus se dit', async () => {
    await setDataset(
      'stationObs',
      lyon.id,
      { radiusKm: 50, nearby: 1, passedOver: 1, found: null },
      0,
      1,
    );
    await setDataset('obsStations', 'france', [], 0, 1);
    for (const status of [401, 403]) {
      server.use(http.get(buildStationListUrl(), () => new HttpResponse(null, { status })));
      const result = await getStationObs(lyon, KEY);
      expect(result, `HTTP ${status}`).toEqual({
        ok: false,
        failure: { kind: 'malformed', detail: `HTTP ${status}` },
      });
      expect(readDiagnostics().obsStations.lastFailure?.kind).toBe('malformed');
    }
  });

  it('rend le refus de la mesure (403) tel quel, noté sous la source de la mesure', async () => {
    atCapture();
    serve({ '69029001': 403 });
    const result = await getStationObs(lyon, KEY);
    expect(result).toEqual({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 403' } });
    expect(readDiagnostics().stationObs.lastFailure?.kind).toBe('malformed');
    expect(readDiagnostics().obsStations.lastFailure).toBeNull();
  });

  it('rend l’echec quand la liste est illisible et que rien n’est garde', async () => {
    server.use(http.get(buildStationListUrl(), () => new HttpResponse('<html>Portail</html>')));
    const result = await getStationObs(lyon, KEY);
    expect(result.ok).toBe(false);
    expect(readDiagnostics().obsStations.lastFailure?.kind).toBe('malformed');
  });
});

function getDatasetForTest(massifId: number): Promise<unknown> {
  return getDataset('avalanche', String(massifId));
}
