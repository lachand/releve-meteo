import {
  RIVER,
  buildSeries,
  chooseStation,
  latestReadings,
  nearbyStations,
  neighbourStations,
  stationSearchBox,
} from '../../domain/river';
import type {
  GeoPoint,
  RiverData,
  RiverMethod,
  RiverProbeRow,
  RiverQuantity,
  RiverRow,
  RiverStation,
  RiverStatus,
} from '../../domain/river';
import { request } from './http';
import type { HttpResult } from './http';

/**
 * Cours d'eau : les stations hydrometriques et leurs mesures en temps reel, par Hub'Eau (Eaufrance, API
 * ouverte, sans cle). Trois lectures, de la plus legere a la plus lourde :
 *
 *  1. les stations en service dans une boite autour du lieu (referentiel/stations) ;
 *  2. les mesures des trois dernieres heures des six plus proches (observations_tr), pour savoir
 *     laquelle a transmis recemment : une station sur deux n'a aucune serie en temps reel ;
 *  3. les quarante-huit dernieres heures de celle qu'on lit.
 *
 * Ce que le service apprend du lieu : une boite autour du centre arrondi au dixieme de degre
 * (domain/river.ts, `stationSearchBox`), jamais la position exacte. Les distances se calculent ici.
 *
 * Unites : le service donne la hauteur H en millimetres et le debit Q en litres par seconde ; on les
 * convertit une fois, a la lecture, en metres et en metres cubes par seconde (le domaine ne connait que
 * le SI). Une valeur absente reste null, jamais zero.
 */

const BASE_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie';

/** Pas de pagination utile : une boite de 56 km compte quelques dizaines de stations au plus. */
const STATIONS_PAGE_SIZE = 500;
/** Six stations, trois heures, deux grandeurs, un point toutes les cinq minutes : 432 lignes au plus. */
const PROBE_PAGE_SIZE = 1000;
/** Quarante-huit heures, deux grandeurs, un point toutes les cinq minutes : 1 152 lignes au plus. */
const SERIES_PAGE_SIZE = 2000;

const STATION_FIELDS = [
  'code_station',
  'code_site',
  'libelle_station',
  'libelle_cours_eau',
  'libelle_commune',
  'latitude_station',
  'longitude_station',
  'en_service',
].join(',');
const PROBE_FIELDS = [
  'code_station',
  'grandeur_hydro',
  'date_obs',
  'resultat_obs',
  'code_methode_obs',
].join(',');
const SERIES_FIELDS = [
  'grandeur_hydro',
  'date_obs',
  'resultat_obs',
  'code_statut',
  'code_methode_obs',
].join(',');

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

/** Un code de station : lettres et chiffres, sans rien qui puisse s'ajouter a une adresse. */
const STATION_CODE = /^[A-Za-z0-9]{8,12}$/;

/**
 * La requete ecrite a la main : les virgules et les deux-points restent tels que le service les
 * documente. Chaque valeur est faite de chiffres, de lettres, de virgules, de points, de deux-points
 * et de tirets (verifie par les tests).
 */
function query(parameters: readonly (readonly [string, string])[]): string {
  return parameters.map(([key, value]) => `${key}=${value}`).join('&');
}

/** L'instant en UTC, a la minute, sans millisecondes : `2026-12-29T03:15:00Z`. */
function utcMinute(epochMs: number): string {
  const date = new Date(Math.floor(epochMs / MINUTE_MS) * MINUTE_MS);
  return `${date.toISOString().slice(0, 19)}Z`;
}

function coordinate(value: number): string {
  return String(value);
}

export function buildStationsUrl(point: GeoPoint): string {
  const box = stationSearchBox(point);
  return `${BASE_URL}/referentiel/stations?${query([
    ['bbox', [box.west, box.south, box.east, box.north].map(coordinate).join(',')],
    ['en_service', '1'],
    ['size', String(STATIONS_PAGE_SIZE)],
    ['fields', STATION_FIELDS],
  ])}`;
}

export function buildProbeUrl(codes: readonly string[], nowMs: number): string {
  return `${BASE_URL}/observations_tr?${query([
    ['code_entite', codes.join(',')],
    ['date_debut_obs', utcMinute(nowMs - RIVER.probeHours * HOUR_MS)],
    ['sort', 'desc'],
    ['size', String(PROBE_PAGE_SIZE)],
    ['fields', PROBE_FIELDS],
  ])}`;
}

/** `sort=desc` : si la page est trop courte, ce sont les mesures les plus anciennes qui manquent. */
export function buildSeriesUrl(code: string, nowMs: number): string {
  return `${BASE_URL}/observations_tr?${query([
    ['code_entite', code],
    ['date_debut_obs', utcMinute(nowMs - RIVER.windowHours * HOUR_MS)],
    ['sort', 'desc'],
    ['size', String(SERIES_PAGE_SIZE)],
    ['fields', SERIES_FIELDS],
  ])}`;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** La liste `data` d'une page du service, ou null quand la reponse n'a pas cette forme. */
function dataOf(raw: unknown): readonly unknown[] | null {
  return isRecord(raw) && Array.isArray(raw.data) ? (raw.data as readonly unknown[]) : null;
}

function station(entry: unknown): RiverStation | null {
  if (!isRecord(entry) || entry.en_service === false) {
    return null;
  }
  const code = text(entry.code_station);
  const latitude = finite(entry.latitude_station);
  const longitude = finite(entry.longitude_station);
  if (
    code === null ||
    !STATION_CODE.test(code) ||
    latitude === null ||
    longitude === null ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }
  return {
    code,
    siteCode: text(entry.code_site) ?? code.slice(0, 8),
    name: text(entry.libelle_station) ?? code,
    river: text(entry.libelle_cours_eau),
    commune: text(entry.libelle_commune),
    latitude,
    longitude,
  };
}

/** Les stations d'une page du referentiel. Une station sans code valable ni coordonnees est ignoree. */
export function mapStations(raw: unknown): HttpResult<RiverStation[]> {
  const data = dataOf(raw);
  if (data === null) {
    return { ok: false, failure: { kind: 'malformed', detail: 'stations sans liste' } };
  }
  const stations: RiverStation[] = [];
  for (const entry of data) {
    const found = station(entry);
    if (found !== null) {
      stations.push(found);
    }
  }
  return { ok: true, value: stations };
}

/** `H` en millimetres, `Q` en litres par seconde : l'unite du SI est le millieme. */
function quantityOf(value: unknown): RiverQuantity | null {
  if (value === 'H') {
    return 'height';
  }
  return value === 'Q' ? 'discharge' : null;
}

/** Le millieme : millimetres en metres, litres par seconde en metres cubes par seconde. */
function toSi(value: unknown): number | null {
  const raw = finite(value);
  return raw === null ? null : raw / 1000;
}

const STATUSES: Readonly<Record<number, RiverStatus>> = {
  0: 'none',
  4: 'raw',
  8: 'corrected',
  12: 'prevalidated',
  16: 'validated',
};

/**
 * Comment la valeur a ete obtenue. Le service documente 0, 4 et 12 ; la lecture du 29 decembre 2026 a
 * aussi trouve 8, « Calculee » (un debit tire de la hauteur). Un code inconnu reste inconnu.
 */
const METHODS: Readonly<Record<number, RiverMethod>> = {
  0: 'measured',
  4: 'reconstituted',
  8: 'computed',
  12: 'interpolated',
};

interface Observation {
  readonly code: string | null;
  readonly quantity: RiverQuantity;
  readonly timeMs: number;
  readonly value: number | null;
  readonly status: RiverStatus;
  readonly method: RiverMethod;
}

function observation(entry: unknown): Observation | null {
  if (!isRecord(entry)) {
    return null;
  }
  const quantity = quantityOf(entry.grandeur_hydro);
  const date = text(entry.date_obs);
  const timeMs = date === null ? Number.NaN : Date.parse(date);
  if (quantity === null || Number.isNaN(timeMs)) {
    return null;
  }
  const status = finite(entry.code_statut);
  const method = finite(entry.code_methode_obs);
  return {
    code: text(entry.code_station),
    quantity,
    timeMs,
    value: toSi(entry.resultat_obs),
    status: (status === null ? undefined : STATUSES[status]) ?? 'unknown',
    method: (method === null ? undefined : METHODS[method]) ?? 'unknown',
  };
}

function observations(raw: unknown): Observation[] | null {
  const data = dataOf(raw);
  if (data === null) {
    return null;
  }
  const found: Observation[] = [];
  for (const entry of data) {
    const item = observation(entry);
    if (item !== null) {
      found.push(item);
    }
  }
  return found;
}

/** Les mesures de plusieurs stations (la lecture rapide) et leur methode, sans l'etat de la donnee. */
export function mapProbe(raw: unknown): HttpResult<RiverProbeRow[]> {
  const found = observations(raw);
  if (found === null) {
    return { ok: false, failure: { kind: 'malformed', detail: 'mesures sans liste' } };
  }
  const rows: RiverProbeRow[] = [];
  for (const item of found) {
    if (item.code !== null) {
      rows.push({
        code: item.code,
        quantity: item.quantity,
        timeMs: item.timeMs,
        value: item.value,
        method: item.method,
      });
    }
  }
  return { ok: true, value: rows };
}

/** Les mesures d'une station : la valeur, son etat et sa methode. */
export function mapSeries(raw: unknown): HttpResult<RiverRow[]> {
  const found = observations(raw);
  if (found === null) {
    return { ok: false, failure: { kind: 'malformed', detail: 'mesures sans liste' } };
  }
  return {
    ok: true,
    value: found.map((item) => ({
      quantity: item.quantity,
      timeMs: item.timeMs,
      value: item.value,
      status: item.status,
      method: item.method,
    })),
  };
}

const NOTHING_NEAR: RiverData = { nearest: null, station: null, series: [], neighbours: [] };

/**
 * Ce que le feuillet affichera pour ce lieu. Un echec de l'une des trois lectures est un echec du jeu :
 * montrer une station sans sa courbe, ou une courbe sans savoir si la station est la bonne, serait
 * pire qu'un « indisponible » qui garde la copie precedente.
 */
export async function fetchRiver(
  latitude: number,
  longitude: number,
  nowMs: number,
  signal?: AbortSignal,
): Promise<HttpResult<RiverData>> {
  const origin: GeoPoint = { latitude, longitude };

  const listed = await request<unknown>(buildStationsUrl(origin), { signal });
  if (!listed.ok) {
    return listed;
  }
  const stations = mapStations(listed.value);
  if (!stations.ok) {
    return stations;
  }
  const candidates = nearbyStations(stations.value, origin);
  const nearest = candidates[0];
  if (nearest === undefined) {
    return { ok: true, value: NOTHING_NEAR };
  }

  const probed = await request<unknown>(
    buildProbeUrl(
      candidates.map((candidate) => candidate.code),
      nowMs,
    ),
    { signal },
  );
  if (!probed.ok) {
    return probed;
  }
  const probe = mapProbe(probed.value);
  if (!probe.ok) {
    return probe;
  }
  const now = new Date(nowMs);
  const latest = latestReadings(probe.value);
  const chosen = chooseStation(candidates, latest, now);
  const neighbours = neighbourStations(candidates, latest, chosen, now);
  if (chosen === null) {
    return { ok: true, value: { nearest, station: null, series: [], neighbours } };
  }

  const read = await request<unknown>(buildSeriesUrl(chosen.code, nowMs), { signal });
  if (!read.ok) {
    return read;
  }
  const rows = mapSeries(read.value);
  if (!rows.ok) {
    return rows;
  }
  return {
    ok: true,
    value: { nearest, station: chosen, series: buildSeries(rows.value), neighbours },
  };
}
