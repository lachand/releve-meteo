import { fetchMarine } from './clients/marine';
import type { MarineHourly } from '../domain/marine';
import { fetchSoil } from './clients/soil';
import type { SoilHourly } from '../domain/soil';
import { fetchClimate } from './clients/climate';
import type { ClimateDaily } from '../domain/normals';
import { recordDiagnostic } from './cache/diagnostics';
import type { DiagnosticSource } from './cache/diagnostics';
import type { AerodromeReport } from '../domain/aerodromes';
import type { AvalancheBulletin } from '../domain/avalanche';
import { CACHE_TTL_MS } from '../domain/constants';
import { departmentAt } from '../domain/departments';
import type { Department } from '../domain/departments';
import type { EnsembleHourly } from '../domain/ensemble';
import { FORECAST_GRID, SPREAD_GRID_MODELS, gridPoints, spreadGrid } from '../domain/grid';
import type { ForecastGrid, SpreadGrid } from '../domain/grid';
import { journalEntryFrom } from '../domain/journal';
import { takeSnapshot } from '../domain/leadScores';
import type { ForecastSnapshot } from '../domain/leadScores';
import type { StationModelSeries, StationRecord } from '../domain/stationCheck';
import type { StationMatch } from '../domain/stations';
import type { PreviousDaySeries } from '../domain/ownReadings';
import { yesterdayReview } from '../domain/yesterdayReview';
import type { ForecastBundle, ModelId, Place } from '../domain/types';
import type { VigilanceBulletin } from '../domain/vigilance';
import type { SatelliteProductId } from '../domain/satellite';
import { fetchAirQuality } from './clients/airQuality';
import { fetchPreviousDay } from './clients/previousDay';
import type { AirQualitySeries } from './clients/airQuality';
import { fetchEnsemble } from './clients/ensemble';
import { fetchForecastGrid } from './clients/forecastGrid';
import { fetchLightningFrames } from './clients/lightning';
import { fetchSatelliteFrames } from './clients/satellite';
import { fetchApkRelease } from './clients/apkRelease';
import type { ApkRelease } from './clients/apkRelease';
import { fetchObservations } from './clients/observations';
import { fetchRainReanalysis } from './clients/rainReanalysis';
import type { LightningFrames } from './clients/lightning';
import type { SatelliteFrames } from './clients/satellite';
import { fetchPlaces } from './clients/geocoding';
import { httpStatusOf, request } from './clients/http';
import type { HttpFailure, HttpResult } from './clients/http';
import { fetchStationYear, parseStationRecords } from './clients/meteostat';
import { stationFor } from './clients/stations';
import {
  fetchForecast,
  fetchNowcast,
  fetchStationPoint,
  fetchStationPreviousDay,
} from './clients/openMeteo';
import { fetchVerifications } from './clients/verification';
import { fetchVigilance } from './clients/vigilance';
import type { VerificationReport } from './clients/verification';
import { getDataset, setDataset } from './cache/datasetStore';
import type { DatasetKind } from './cache/datasetStore';
import { getCachedPlaces, normalizeQuery, setCachedPlaces } from './cache/geocodingStore';
import { getCachedForecast, setCachedForecast } from './cache/forecastStore';
import { recordCalibration } from './cache/calibrationStore';
import { recordJournal } from './cache/journalStore';
import {
  loadRainRecords,
  pendingRainWindow,
  settleRainFromReanalysis,
  settleRainFromStation,
} from './cache/rainCalibrationStore';
import { loadSnapshots, recordSnapshot } from './cache/snapshotStore';
import { mapNowcast } from './mappers/nowcastMapper';
import type { Nowcast } from './mappers/nowcastMapper';
import { mapOpenMeteoResponse } from './mappers/openMeteoMapper';
import { enqueue } from './queue';

export interface ForecastRequest {
  readonly place: Place;
  readonly models: readonly ModelId[];
  readonly forceRefresh?: boolean;
}

export interface ForecastResult {
  readonly bundle: ForecastBundle;
  readonly fromCache: boolean;
  readonly stale: boolean; // servi hors ligne au dela du TTL
  readonly missingModels: readonly ModelId[];
}

/**
 * Un jour passe : les 24 dernieres heures s'affichent en 'estimated',
 * pour situer la prevision par rapport a ce qui vient de se passer.
 * Dix jours de deterministe : ECMWF et GFS portent la fin de la cascade,
 * l'ensemble ECMWF (15 jours) prend le relais dans la vue longue.
 */
export const PAST_DAYS = 1;
export const FORECAST_DAYS = 10;

function missingModelsOf(request: ForecastRequest, bundle: ForecastBundle): readonly ModelId[] {
  return request.models.filter((model) => bundle.series[model] === undefined);
}

export async function getForecast(request: ForecastRequest): Promise<HttpResult<ForecastResult>> {
  const cacheKey = {
    placeId: request.place.id,
    models: request.models,
    pastDays: PAST_DAYS,
    forecastDays: FORECAST_DAYS,
  };
  const now = Date.now();
  const cached = await getCachedForecast(cacheKey);

  if (!request.forceRefresh && cached !== null && cached.expiresAt > now) {
    return {
      ok: true,
      value: {
        bundle: cached.bundle,
        fromCache: true,
        stale: false,
        missingModels: missingModelsOf(request, cached.bundle),
      },
    };
  }

  const queueKey = `forecast:${cacheKey.placeId}|${[...cacheKey.models].sort().join(',')}|${cacheKey.pastDays}|${cacheKey.forecastDays}`;
  return enqueue(queueKey, async () => {
    const response = await fetchForecast({
      latitude: request.place.latitude,
      longitude: request.place.longitude,
      models: request.models,
      pastDays: PAST_DAYS,
      forecastDays: FORECAST_DAYS,
    });

    recordDiagnostic('forecast', response, now);
    if (!response.ok) {
      if (cached !== null) {
        return {
          ok: true,
          value: {
            bundle: cached.bundle,
            fromCache: true,
            stale: true,
            missingModels: missingModelsOf(request, cached.bundle),
          },
        } satisfies HttpResult<ForecastResult>;
      }
      return response;
    }

    const mapped = mapOpenMeteoResponse({
      place: request.place,
      requestedModels: request.models,
      response: response.value,
      now: new Date(now),
      fetchedAt: now,
    });
    if (!mapped.ok) {
      recordDiagnostic('forecast', mapped, now);
      return mapped;
    }

    await setCachedForecast(cacheKey, mapped.value.bundle, now, now + CACHE_TTL_MS.forecast);
    return {
      ok: true,
      value: {
        bundle: mapped.value.bundle,
        fromCache: false,
        stale: false,
        missingModels: mapped.value.missingModels,
      },
    } satisfies HttpResult<ForecastResult>;
  });
}

export async function searchPlaces(query: string): Promise<HttpResult<readonly Place[]>> {
  const now = Date.now();
  const cached = await getCachedPlaces(query);
  if (cached !== null && cached.expiresAt > now) {
    return { ok: true, value: cached.places };
  }

  return enqueue(`geocoding:${normalizeQuery(query)}`, async () => {
    const result = await fetchPlaces({ query });
    if (result.ok) {
      await setCachedPlaces(query, result.value, now, now + CACHE_TTL_MS.geocoding);
    }
    return result;
  });
}

/** Resultat d'un jeu de donnees secondaire, avec son horodatage. */
export interface DatasetResult<T> {
  readonly value: T;
  readonly fetchedAt: number;
  readonly stale: boolean;
}

/**
 * Lecture a travers le cache generique : frais -> cache ; sinon reseau ;
 * reseau en echec -> copie perimee si elle existe (stale), sinon l'echec.
 */
async function throughCache<T>(input: {
  readonly kind: DatasetKind;
  readonly placeId: string;
  readonly ttlMs: number;
  readonly fetcher: () => Promise<HttpResult<T>>;
  /** Relire meme si la copie gardee est fraiche (un bouton « Verifier maintenant »). */
  readonly force?: boolean;
  /**
   * Cet echec laisse-t-il servir la copie gardee ? Oui par defaut. Un refus qui doit se dire (une cle
   * d'API refusee) repond non : servir l'ancienne copie le cacherait.
   */
  readonly serveStaleOn?: (failure: HttpFailure) => boolean;
}): Promise<HttpResult<DatasetResult<T>>> {
  const now = Date.now();
  const cached = await getDataset<T>(input.kind, input.placeId);
  if (input.force !== true && cached !== null && cached.expiresAt > now) {
    return { ok: true, value: { value: cached.value, fetchedAt: cached.storedAt, stale: false } };
  }
  return enqueue(`${input.kind}:${input.placeId}`, async () => {
    const result = await input.fetcher();
    recordDiagnostic(input.kind as DiagnosticSource, result, Date.now());
    if (!result.ok) {
      if (cached !== null && (input.serveStaleOn?.(result.failure) ?? true)) {
        return {
          ok: true,
          value: { value: cached.value, fetchedAt: cached.storedAt, stale: true },
        } satisfies HttpResult<DatasetResult<T>>;
      }
      return result;
    }
    await setDataset(input.kind, input.placeId, result.value, now, now + input.ttlMs);
    return {
      ok: true,
      value: { value: result.value, fetchedAt: now, stale: false },
    } satisfies HttpResult<DatasetResult<T>>;
  });
}

export function getEnsemble(place: Place): Promise<HttpResult<DatasetResult<EnsembleHourly>>> {
  return throughCache({
    kind: 'ensemble',
    placeId: place.id,
    ttlMs: CACHE_TTL_MS.ensemble,
    fetcher: () => fetchEnsemble(place.latitude, place.longitude),
  });
}

/** Ce que chaque modele annoncait la veille au point du lieu, 30 jours : la reference de Mon relevé. */
export function getPreviousDay(
  place: Place,
  models: readonly ModelId[],
): Promise<HttpResult<DatasetResult<PreviousDaySeries>>> {
  return throughCache({
    kind: 'previousDay',
    placeId: `${place.id}|${[...models].sort().join(',')}`,
    ttlMs: CACHE_TTL_MS.previousDay,
    fetcher: () =>
      fetchPreviousDay({
        latitude: place.latitude,
        longitude: place.longitude,
        elevation: place.elevation,
        models,
      }),
  });
}

export { loadStations, resetStationsForTests } from './clients/stations';

export async function getVerifications(
  place: Place,
  models: readonly ModelId[],
): Promise<HttpResult<DatasetResult<VerificationReport>>> {
  const station = await stationFor(place);
  return throughCache({
    kind: 'verification',
    placeId: `${place.id}|${[...models].sort().join(',')}`,
    ttlMs: CACHE_TTL_MS.verification,
    fetcher: () =>
      fetchVerifications({
        latitude: place.latitude,
        longitude: place.longitude,
        models,
        station,
        now: new Date(),
      }),
  });
}

/**
 * Verification deja en cache pour ce lieu, meme perimee, sans jamais
 * interroger le reseau : pour les apercus (carte des favoris), ou une
 * erreur mesuree la semaine passee vaut mieux que pas d'erreur du tout.
 */
export async function peekVerifications(
  place: Place,
  models: readonly ModelId[],
): Promise<VerificationReport | null> {
  const cached = await getDataset<VerificationReport>(
    'verification',
    `${place.id}|${[...models].sort().join(',')}`,
  );
  return cached?.value ?? null;
}

/**
 * Normales 1991-2020 du lieu (maxima et minima quotidiens, ERA5), gardees un mois. La cle porte
 * l'altitude : la normale d'un lieu a 0 m (altitude pas encore resolue) n'est pas celle du meme lieu
 * a 161 m, et ne doit jamais lui servir.
 */
export function getClimate(place: Place): Promise<HttpResult<DatasetResult<ClimateDaily>>> {
  return throughCache({
    kind: 'normals',
    placeId: `${place.id}|${Math.round(place.elevation)}`,
    ttlMs: CACHE_TTL_MS.normals,
    fetcher: () =>
      fetchClimate({
        latitude: place.latitude,
        longitude: place.longitude,
        elevation: place.elevation,
      }),
  });
}

/** Vagues du lieu (heure par heure, 3 jours), pour le littoral. */
export function getMarine(place: Place): Promise<HttpResult<DatasetResult<MarineHourly>>> {
  return throughCache({
    kind: 'marine',
    placeId: place.id,
    ttlMs: CACHE_TTL_MS.marine,
    fetcher: () => fetchMarine(place.latitude, place.longitude),
  });
}

/**
 * Sol, neige et evapotranspiration du lieu d'apres ICON (heure par heure, sept jours). La cle est le
 * lieu : la requete ne porte pas l'altitude, que le sol du modele ne corrige pas.
 */
export function getSoil(place: Place): Promise<HttpResult<DatasetResult<SoilHourly>>> {
  return throughCache({
    kind: 'soil',
    placeId: place.id,
    ttlMs: CACHE_TTL_MS.soil,
    fetcher: () => fetchSoil(place.latitude, place.longitude),
  });
}

export function getAirQuality(place: Place): Promise<HttpResult<DatasetResult<AirQualitySeries>>> {
  return throughCache({
    kind: 'airQuality',
    placeId: place.id,
    ttlMs: CACHE_TTL_MS.airQuality,
    fetcher: () => fetchAirQuality(place.latitude, place.longitude),
  });
}

export function getNowcast(place: Place): Promise<HttpResult<DatasetResult<Nowcast>>> {
  return throughCache({
    kind: 'nowcast',
    placeId: place.id,
    ttlMs: CACHE_TTL_MS.nowcast,
    fetcher: async () => {
      const result = await fetchNowcast(place.latitude, place.longitude);
      return result.ok ? mapNowcast(result.value) : result;
    },
  });
}

/** Releves recents de la station representative du lieu. */
export interface StationReport {
  /** null : aucune station ne represente ce lieu. */
  readonly match: StationMatch | null;
  readonly records: readonly StationRecord[];
  /**
   * Temperatures des modeles au point et a l'altitude de la station, pour
   * une comparaison station a station ; null si indisponibles.
   */
  readonly models: StationModelSeries | null;
  /**
   * Temperatures prevues la veille (`previous_day1`) au meme point, avant-hier
   * et hier, pour « hier, prevu contre reel » ; null si indisponibles.
   */
  readonly previousDay: StationModelSeries | null;
  /**
   * Instantanes horaires enregistres par l'application pour cette station
   * (echeances de 1 a 12 h), du plus ancien au plus recent. Vide tant que
   * rien n'a ete collecte.
   */
  readonly snapshots: readonly ForecastSnapshot[];
}

/**
 * Profondeur du releve, heures : de quoi calculer l'ecart recent meme
 * quand la station publie avec retard ou se tait la nuit, et couvrir
 * la journee d'hier entiere (jusqu'a 49 h en arriere un jour de changement
 * d'heure) pour la comparer a ce qui etait prevu.
 */
export const STATION_REPORT_HOURS = 60;

const HOUR_MS = 60 * 60 * 1000;

export async function getStationReport(
  place: Place,
  models: readonly ModelId[],
): Promise<HttpResult<DatasetResult<StationReport>>> {
  const match = await stationFor(place);
  if (match === null) {
    const report: StationReport = {
      match: null,
      records: [],
      models: null,
      previousDay: null,
      snapshots: [],
    };
    return { ok: true, value: { value: report, fetchedAt: Date.now(), stale: false } };
  }
  return throughCache({
    kind: 'station',
    placeId: `${place.id}|${[...models].sort().join(',')}`,
    ttlMs: CACHE_TTL_MS.station,
    fetcher: async (): Promise<HttpResult<StationReport>> => {
      const now = Date.now();
      const since = now - STATION_REPORT_HOURS * HOUR_MS;
      // Modeles lus au point et a l'altitude de la station, en parallele des
      // releves : la comparaison se fait station a station.
      const stationPoint = {
        latitude: match.station.latitude,
        longitude: match.station.longitude,
        elevation: match.station.elevation,
        models,
      };
      const modelsAtStation = fetchStationPoint(stationPoint);
      const forecastsOfYesterday = fetchStationPreviousDay(stationPoint);
      // Deux fichiers annuels les premieres heures de janvier. Le fichier
      // de l'annee qui commence peut manquer : on garde ce qui repond.
      const years = [
        ...new Set([new Date(since).getUTCFullYear(), new Date(now).getUTCFullYear()]),
      ];
      const records: StationRecord[] = [];
      let failure: HttpResult<StationReport> | null = null;
      for (const year of years) {
        const text = await fetchStationYear(match.station.id, year);
        if (text.ok) {
          records.push(...parseStationRecords(text.value, since));
        } else {
          failure = text;
        }
      }
      // Sans valeurs de modele, le releve reste utile : rendu sans ecart.
      const atStation = await modelsAtStation;
      const ofYesterday = await forecastsOfYesterday;
      // Chaque lecture de la station enregistre les 12 heures a venir de chaque
      // modele : une fois la mesure publiee, elles servent a noter les echeances courtes.
      const snapshot = atStation.ok ? takeSnapshot(atStation.value, new Date(now)) : null;
      const snapshots =
        snapshot === null
          ? await loadSnapshots(match.station.id)
          : await recordSnapshot(match.station.id, snapshot, new Date(now));
      if (failure !== null && records.length === 0) {
        return failure;
      }
      // Le bilan d'hier entre au journal de l'appareil : il survit a la fenetre de
      // 30 jours de la verification. Un jour sans bilan ne laisse rien.
      const review = yesterdayReview({
        records,
        forecasts: ofYesterday.ok ? ofYesterday.value : null,
        now: new Date(now),
      });
      if (review !== null) {
        const entry = journalEntryFrom(review, match.station.name);
        await recordJournal(place.id, entry, new Date(now));
        // La confiance dite la veille face a l'erreur mesuree : la confiance s'audite.
        await recordCalibration(place.id, entry, new Date(now));
      }
      // Les probabilites de pluie annoncees : les jours finis que ce releve tranche le sont
      // maintenant (au moins 1 mm mesure : pluvieux ; assez d'heures mesurees : sec).
      await settleRainFromStation(place.id, records, new Date(now));
      return {
        ok: true,
        value: {
          match,
          records,
          models: atStation.ok ? atStation.value : null,
          previousDay: ofYesterday.ok ? ofYesterday.value : null,
          snapshots,
        },
      };
    },
  });
}

/** Ce qu'une lecture de la reanalyse a tranche : le nombre de jours annonces dont l'issue est maintenant connue. */
export interface RainSettlement {
  readonly settled: number;
}

/**
 * Tranche, d'apres la reanalyse ERA5, les jours annonces que la station n'a pas
 * pu trancher (pas de station representative, ou trop peu d'heures mesurees) et
 * qui ont assez de recul pour qu'elle les publie. Une seule requete pour tous
 * les jours en attente du lieu, et aucune quand rien n'attend. Un jour que la
 * reanalyse ne couvre pas encore reste en attente, jamais compte sec.
 */
export function settleRainWithReanalysis(
  place: Place,
): Promise<HttpResult<DatasetResult<RainSettlement>>> {
  return enqueue(`rainReanalysis:${place.id}`, async () => {
    const now = new Date();
    const answered = (settled: number): HttpResult<DatasetResult<RainSettlement>> => ({
      ok: true,
      value: { value: { settled }, fetchedAt: now.getTime(), stale: false },
    });
    const window = await pendingRainWindow(place.id, now);
    if (window === null) {
      return answered(0);
    }
    const hourly = await fetchRainReanalysis({
      latitude: place.latitude,
      longitude: place.longitude,
      window,
    });
    if (!hourly.ok) {
      return hourly;
    }
    const known = (records: readonly { readonly outcome?: unknown }[]): number =>
      records.filter((record) => record.outcome !== undefined).length;
    const before = known(await loadRainRecords(place.id));
    const after = known(await settleRainFromReanalysis(place.id, hourly.value, now));
    return answered(after - before);
  });
}

/**
 * Carte de prevision autour du lieu, pour un modele. Chargee seulement a
 * l'ouverture de la carte : une requete couvre toute la grille, mais
 * Open-Meteo la compte comme autant d'appels que de points.
 */
export function getForecastGrid(
  place: Place,
  model: ModelId,
): Promise<HttpResult<DatasetResult<ForecastGrid>>> {
  const points = gridPoints(place, FORECAST_GRID.size, FORECAST_GRID.stepKm);
  return throughCache({
    kind: 'grid',
    placeId: `${place.id}|${model}`,
    ttlMs: CACHE_TTL_MS.forecast,
    fetcher: () => fetchForecastGrid({ points, model, stepKm: FORECAST_GRID.stepKm }),
  });
}

/**
 * Carte du desaccord : les grilles des modeles de SPREAD_GRID_MODELS, puis
 * l'ecart de chaque case. Un modele qui ne repond pas est ecarte ; sous deux
 * grilles, la carte n'existe pas et l'echec est rendu tel quel.
 */
export async function getSpreadGrid(place: Place): Promise<HttpResult<DatasetResult<SpreadGrid>>> {
  const results = await Promise.all(
    SPREAD_GRID_MODELS.map((model) => getForecastGrid(place, model)),
  );
  const loaded = results.flatMap((result) => (result.ok ? [result.value] : []));
  const spread = spreadGrid(loaded.map((result) => result.value));
  if (spread === null) {
    const failed = results.find((result) => !result.ok);
    return failed !== undefined && !failed.ok
      ? failed
      : {
          ok: false,
          failure: { kind: 'malformed', detail: 'desaccord : moins de deux grilles comparables' },
        };
  }
  return {
    ok: true,
    value: {
      value: spread,
      fetchedAt: Math.min(...loaded.map((result) => result.fetchedAt)),
      stale: loaded.some((result) => result.stale),
    },
  };
}

/**
 * Foudre observee autour du lieu (imageur d'eclairs du satellite MTG). Une
 * lecture sans cache : les images n'ont de sens que fraiches. Une lecture
 * interrompue par l'utilisateur n'est pas une panne et n'entre pas au journal.
 */
export async function getLightning(
  center: { readonly latitude: number; readonly longitude: number },
  signal?: AbortSignal,
): Promise<HttpResult<LightningFrames>> {
  const result = await fetchLightningFrames(center, signal);
  if (result.ok || result.failure.kind !== 'aborted') {
    recordDiagnostic('lightning', result, Date.now());
  }
  return result;
}

/**
 * Images satellite d'un produit autour du lieu (imageur FCI du satellite MTG, EUMETSAT). Meme regle
 * que la foudre : une lecture sans cache, car ces images n'ont de sens que fraiches, et une lecture
 * interrompue par l'utilisateur n'est pas une panne et n'entre pas au journal.
 */
export async function getSatellite(
  product: SatelliteProductId,
  center: { readonly latitude: number; readonly longitude: number },
  signal?: AbortSignal,
): Promise<HttpResult<SatelliteFrames>> {
  const result = await fetchSatelliteFrames(product, center, signal);
  if (result.ok || result.failure.kind !== 'aborted') {
    recordDiagnostic('satellite', result, Date.now());
  }
  return result;
}

let departmentsPromise: Promise<readonly Department[]> | null = null;

/**
 * Contours simplifies des departements, generes par
 * `scripts/generate-departments.py` et servis avec l'application. Liste
 * vide si le fichier manque : la vigilance est alors indisponible.
 */
export function loadDepartments(): Promise<readonly Department[]> {
  departmentsPromise ??= request<readonly Department[]>('/data/departements-fr.json', {
    retries: 0,
  }).then((result) => (result.ok && Array.isArray(result.value) ? result.value : []));
  return departmentsPromise;
}

/** Reinitialise les contours memorises. Utilise par les tests. */
export function resetDepartmentsForTests(): void {
  departmentsPromise = null;
}

/**
 * Bulletins METAR des aerodromes francais, un seul jeu national : le fichier du relais est le meme pour
 * tous les lieux, et le choix de l'aerodrome se fait sur l'appareil (domain/aerodromes.ts).
 */
export function getAerodromeReports(): Promise<
  HttpResult<DatasetResult<readonly AerodromeReport[]>>
> {
  return throughCache({
    kind: 'observations',
    placeId: 'france',
    ttlMs: CACHE_TTL_MS.observations,
    fetcher: fetchObservations,
  });
}

/**
 * La derniere APK publiee (domain/apkUpdate.ts), un seul jeu pour tout le monde. `force` relit
 * meme si la copie gardee est fraiche ; si GitHub ne repond pas, la copie gardee est rendue, dite
 * perimee.
 */
export function getApkRelease(
  options: { readonly force?: boolean } = {},
): Promise<HttpResult<DatasetResult<ApkRelease>>> {
  return throughCache({
    kind: 'apkRelease',
    placeId: 'apk-latest',
    ttlMs: CACHE_TTL_MS.apkRelease,
    fetcher: fetchApkRelease,
    force: options.force,
  });
}

/** Vigilance Meteo-France du departement du lieu. */
export interface VigilanceReport {
  /** null : lieu hors de France metropolitaine (ou contours indisponibles). */
  readonly department: { readonly code: string; readonly name: string } | null;
  readonly bulletin: VigilanceBulletin | null;
}

export async function getVigilance(
  place: Place,
): Promise<HttpResult<DatasetResult<VigilanceReport>>> {
  const found = departmentAt(place.latitude, place.longitude, await loadDepartments());
  if (found === null) {
    const report: VigilanceReport = { department: null, bulletin: null };
    return { ok: true, value: { value: report, fetchedAt: Date.now(), stale: false } };
  }
  const department = { code: found.code, name: found.name };
  return throughCache({
    kind: 'vigilance',
    placeId: department.code,
    ttlMs: CACHE_TTL_MS.vigilance,
    fetcher: async (): Promise<HttpResult<VigilanceReport>> => {
      const result = await fetchVigilance(department.code);
      return result.ok ? { ok: true, value: { department, bulletin: result.value } } : result;
    },
  });
}

/**
 * Le bulletin d'avalanche du massif, lu dans l'API de Meteo-France avec la cle de l'utilisateur. Garde par
 * numero de massif (un bulletin est public, la cle ne l'est pas : elle n'entre ni dans la cle de cache, ni
 * dans la copie gardee, ni dans le journal). Si le service ne repond pas, la copie gardee est rendue, dite
 * perimee ; si la cle est refusee (401 ou 403), le refus est rendu tel quel. Le lecteur XML n'est charge
 * qu'au moment ou un lieu en massif le demande.
 */
export function getAvalanche(
  massifId: number,
  apiKey: string,
  options: { readonly force?: boolean } = {},
): Promise<HttpResult<DatasetResult<AvalancheBulletin>>> {
  return throughCache({
    kind: 'avalanche',
    placeId: String(massifId),
    ttlMs: CACHE_TTL_MS.avalanche,
    force: options.force,
    serveStaleOn: (failure) => {
      const status = httpStatusOf(failure);
      return status !== 401 && status !== 403;
    },
    fetcher: async () => {
      const { fetchAvalanche } = await import('./clients/avalanche');
      return fetchAvalanche(massifId, apiKey);
    },
  });
}

/** Le massif lu pour essayer une cle : le Mont-Blanc, dont le bulletin parait toute la saison. */
export const KEY_TEST_MASSIF_ID = 3;

/**
 * Essaie une cle : lit le bulletin du massif d'essai avec elle, sans le garder ni noter la lecture au
 * journal (un essai n'est pas une lecture du lieu), et sans reessayer un refus. Le resultat est celui du
 * client : la cle n'y figure jamais.
 */
export async function testAvalancheKey(apiKey: string): Promise<HttpResult<AvalancheBulletin>> {
  const { fetchAvalanche } = await import('./clients/avalanche');
  return fetchAvalanche(KEY_TEST_MASSIF_ID, apiKey, { retries: 0 });
}
