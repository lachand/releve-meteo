import { STATION_OBS, isUsable, nearbyStations, readingFrom } from '../../domain/stationObs';
import type { ObsStation, StationObsData, StationReading } from '../../domain/stationObs';
import { httpStatusOf, requestText } from './http';
import type { HttpFailure, HttpResult, RequestOptions } from './http';

/*
 * Observations des stations de Meteo-France (K3b) : le sol et la neige MESURES a la station la plus proche,
 * lus dans l'API « Donnees d'observation » (`public-api.meteofrance.fr/public/DPObs/v2`) avec la cle
 * personnelle et gratuite que l'utilisateur a saisie dans les reglages. C'est la meme passerelle et le meme
 * en-tete que le bulletin d'avalanche (K2), et l'API autorise le navigateur : a l'adresse SANS version, son
 * controle prealable repondait 200 avec `Access-Control-Allow-Headers: apikey`, et un refus (403) portait lui
 * aussi `Access-Control-Allow-Origin: *`, donc la page lit le code du refus (mesure le 29 decembre 2026). Les
 * reponses 200 de `/v2` portent les memes en-tetes ; le controle OPTIONS de `/v2` n'a pas ete lu.
 *
 * LA VERSION FAIT PARTIE DE L'ADRESSE. Le swagger de l'API (fourni par l'utilisateur le 29 decembre 2026) donne
 * le serveur `.../public/DPObs/v2` ; les lectures qui visaient `.../public/DPObs`, sans version, ont toutes
 * recu 403 (code 900908), dont deux apres l'abonnement de l'utilisateur, et la meme cle a repondu 200 a `/v2` :
 * la passerelle ne reconnait pas l'adresse sans version pour l'abonnement. Le bulletin d'avalanche porte de
 * meme sa version (`DPBRA/v1`). Un essai garde l'adresse (stationObs.test.ts).
 *
 * Les routes et parametres viennent du swagger : `GET /liste-stations` (CSV, sans parametre), `GET /station/
 * horaire` avec `id_station` (8 chiffres, DDCCCNNN : numero INSEE de la commune puis numero de la station),
 * `date` (facultative, ISO 8601 UTC, par defaut maintenant : la mesure la plus proche de cette date) et
 * `format` (json, csv ou geojson). Reponses : 200 (« si une liste vide est renvoyee : station absente ou
 * inexistante »), 400 (parametres), 404 (jeu de donnees inexistant).
 *
 * ATTENTION : le swagger ne decrit PAS le contenu des reponses (aucun schema). Les quatre lectures ont ete
 * VERIFIEES sur de vraies reponses, le 29 decembre 2026, a l'adresse /v2 ci-dessous, avec l'accord du
 * proprietaire de la cle (une lecture chacune) :
 * - LA LISTE DES STATIONS (10 h 37 UTC) : HTTP 200, un fichier texte en piece jointe (`Content-Type: text/
 *   plain; charset=ISO-8859-1`, nom `liste-stations-obs-metropole-om.csv`, 139 551 octets, `Last-Modified` a
 *   00 h 10 UTC le jour de la lecture), des points-virgules, un point decimal, des fins de ligne `\n`, sans
 *   BOM, l'en-tete `Id_station;Id_omm;Nom_usuel;Latitude;Longitude;Altitude;Date_ouverture;Pack`, 2 146
 *   stations (metropole et outre-mer), tous les noms en ASCII pur (le charset annonce n'a donc aucun effet).
 *   La colonne `Pack` (ETENDU ou RADOME) n'est pas lue : on ne sait pas si elle dit quels capteurs une station
 *   porte. Capture tronquee : tests/fixtures/live/meteofrance-obs-liste-stations.csv.
 * - LA MESURE HORAIRE d'une station QUI MESURE LE SOL, 69029001 LYON-BRON (11 h 05 UTC) : HTTP 200, 471 octets en ASCII,
 *   `Content-Type: application/json; charset=UTF-8`, une piece jointe `obs-horaire_<station>_<instant de la
 *   demande>.json`, `Cache-Control: private`. Le corps est une LISTE D'UN ENREGISTREMENT (la forme que ce
 *   client lit en premier), de 32 champs dont `validity_time` (ISO 8601 UTC avec Z : 10 h 00, l'heure pleine ;
 *   `reference_time` 10 h 10 min 7 s, `insert_time` 10 h 02 min 12 s), `geo_id_insee` (le numero de la
 *   station), les temperatures du sol `t_10`, `t_20`, `t_50`, `t_100` en KELVINS (281,25 a 283,05 : 8,1 a 9,9
 *   degres), `etat_sol` (2.0 : sol mouille) et `sss` (0 : pas de neige). Ce client la lit sans changement.
 *   Capture : tests/fixtures/live/meteofrance-obs-horaire-lyon-bron.json.
 * - LA MESURE HORAIRE d'une station SANS CAPTEUR DE SOL, 69123002 LYON TETE D'OR (12 h 56 UTC, pack ETENDU, la
 *   plus proche de Lyon) : HTTP 200 en une demi-seconde, 476 octets en ASCII, les memes en-tetes, une liste d'un
 *   enregistrement des MEMES 32 champs dans le meme ordre, la mesure de 12 h 00 UTC. La station ne publie que
 *   l'air (`t` 283,35 K, `tx`, `tn`) et la pluie de l'heure (`rr1` 0.0) : les 22 autres champs, le sol
 *   (`t_10` a `t_100`), `etat_sol` et `sss` compris, sont des `null` EXPLICITES, pas des champs absents. Ce
 *   client la lit comme une absence, jamais comme un zero, et passe a la station suivante.
 *   Capture : tests/fixtures/live/meteofrance-obs-horaire-lyon-tete-d-or.json.
 * - LA MESURE HORAIRE d'une station DE NEIGE, 74056405 AIGUILLES ROUGES-NIVOSE (13 h 28 UTC, pack ETENDU, 2 365 m) :
 *   HTTP 200 en une demi-seconde, 469 octets en ASCII, les memes en-tetes, une liste d'un enregistrement des MEMES
 *   32 champs dans le meme ordre, la mesure de 13 h 00 UTC (`reference_time` 13 h 10 min 6 s). Quatorze champs
 *   renseignes : l'air (`t` 275,45 K, `td`), l'humidite (`u`), le vent (`dd`, `ff`, `ddraf`, `raf`) et la NEIGE,
 *   `sss` 0.47, la premiere hauteur NON NULLE vue. Les 18 autres, le sol (`t_10` a `t_100`) et `etat_sol` compris,
 *   sont des `null` EXPLICITES (`rr1` aussi : pas de pluie de l'heure). Ce client la lit sans changement : 0.47 est
 *   gardee comme 0,47 m. Aucune reponse du service ne dit l'unite, mais le proprietaire de l'application a
 *   confirme le jour meme que l'enneigement de Nivose etait de 47 cm : `sss` est en METRES, comme le dit le
 *   descriptif technique (en centimetres ce serait 4,7 mm de neige sur une station de neige). C'est un seul
 *   point (une station, un jour) : si le service publiait des centimetres, 47 depasserait `snowMetresMax`
 *   (20 m) et serait ecarte, jamais affiche en « 4 700 cm ».
 *   Capture : tests/fixtures/live/meteofrance-obs-horaire-aiguilles-rouges-nivose.json.
 *   PAS VU : l'unite de la neige dans une reponse du service (aucune des trois lectures ne la donne : elle repose
 *   sur le descriptif technique et sur les 47 cm confirmes pour Nivose), un etat du sol autre que 2, ce que publient les autres stations (Saint-Genis-Laval, pack ETENDU aussi, Chamonix et
 *   l'Aiguille du Midi n'ont pas ete lues), le controle OPTIONS de `/v2`, les quotas, le sens de `Pack` (trois
 *   stations lues : une RADOME qui mesure le sol, deux ETENDU dont l'une ne mesure que l'air et l'autre l'air et
 *   la neige : ce n'est pas une regle). Les formes GeoJSON et objet seul, que ce client lit aussi, n'ont jamais
 *   ete rendues par le service : ce sont des tolerances.
 * Voir « Ecarts constates » du BACKLOG (2026-12-29) et tests/fixtures/README.md.
 *
 * La cle ne part que dans l'en-tete `apikey` de ces requetes, vers ce seul service : jamais dans l'adresse,
 * jamais dans un echec renvoye, jamais dans une cle de cache. Aucune requete ne porte la position du lieu :
 * la liste des stations est nationale, la station proche se cherche sur l'appareil, et la mesure se demande
 * par le numero de la station.
 */

export const OBS_API_URL = 'https://public-api.meteofrance.fr/public/DPObs/v2';

export function buildStationListUrl(): string {
  return `${OBS_API_URL}/liste-stations`;
}

export function buildHourlyUrl(stationId: string): string {
  const url = new URL(`${OBS_API_URL}/station/horaire`);
  url.searchParams.set('id_station', stationId);
  url.searchParams.set('format', 'json');
  return url.toString();
}

function malformed(detail: string): HttpResult<never> {
  return { ok: false, failure: { kind: 'malformed', detail } };
}

/**
 * Debut du detail d'un echec de la LISTE des stations (verifiee sur une vraie reponse nationale), par opposition
 * a celui de la mesure horaire (verifiee sur la reponse d'UNE station seulement) : la phrase montree a
 * l'utilisateur ne dit pas la meme chose.
 */
export const STATION_LIST_DETAIL = 'liste de stations';

// ---------------------------------------------------------------------------------------------------------
// La liste des stations (CSV)
// ---------------------------------------------------------------------------------------------------------

const STATION_ID = /^\d{8}$/;
const ALTITUDE_RANGE = { min: -500, max: 9000 } as const;

/** Les noms de colonne reconnus, par ordre de preference, une fois ecrits en minuscules sans accent ni signe. */
const ID_COLUMNS = ['idstation', 'numposte', 'idposte', 'station', 'id'];
const NAME_COLUMNS = ['nomusuel', 'nomstation', 'nom', 'name', 'lieu'];
const LATITUDE_COLUMNS = ['latitude', 'lat'];
const LONGITUDE_COLUMNS = ['longitude', 'lon', 'lng', 'long'];
const ALTITUDE_COLUMNS = ['altitude', 'alt', 'elevation'];

function normalizeHeader(cell: string): string {
  return cell
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Le separateur le plus frequent de la premiere ligne : point-virgule, virgule ou tabulation (point-virgule a egalite). */
function delimiterOf(text: string): string {
  const firstLine = text.split('\n', 1)[0] ?? '';
  let best = ';';
  let bestCount = 0;
  for (const candidate of [';', ',', '\t']) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

/** Un CSV en lignes de champs : guillemets doubles, separateur au choix, fin de ligne `\n` ou `\r\n`. */
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text.charAt(index + 1) === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = false;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((fields) => fields.length > 1 || (fields[0] ?? '').trim() !== '');
}

function columnOf(header: readonly string[], aliases: readonly string[]): number {
  for (const alias of aliases) {
    const index = header.indexOf(alias);
    if (index >= 0) {
      return index;
    }
  }
  return -1;
}

function decimalOf(cell: string | undefined): number | null {
  const text = (cell ?? '').trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

/**
 * Lit la liste des stations (CSV). Les colonnes se reconnaissent a leur nom (numero de station a 8 chiffres,
 * latitude, longitude ; nom et altitude facultatifs) : un fichier sans ces colonnes, ou sans une seule ligne
 * lisible, est `malformed` avec les en-tetes vus, et jamais une liste vide qui dirait « aucune station ».
 */
export function mapStationList(csv: string): HttpResult<readonly ObsStation[]> {
  const text = csv.replace(/^\uFEFF/, '');
  const rows = parseDelimited(text, delimiterOf(text));
  const headerCells = rows[0] ?? [];
  const header = headerCells.map(normalizeHeader);
  const idColumn = columnOf(header, ID_COLUMNS);
  const latitudeColumn = columnOf(header, LATITUDE_COLUMNS);
  const longitudeColumn = columnOf(header, LONGITUDE_COLUMNS);
  if (idColumn < 0 || latitudeColumn < 0 || longitudeColumn < 0) {
    const seen = headerCells
      .map((cell) => cell.trim())
      .join(' | ')
      .slice(0, 160);
    return malformed(`${STATION_LIST_DETAIL} : colonnes inconnues (${seen})`);
  }
  const nameColumn = columnOf(header, NAME_COLUMNS);
  const altitudeColumn = columnOf(header, ALTITUDE_COLUMNS);

  const stations: ObsStation[] = [];
  const known = new Set<string>();
  for (const fields of rows.slice(1)) {
    const id = (fields[idColumn] ?? '').trim();
    const latitude = decimalOf(fields[latitudeColumn]);
    const longitude = decimalOf(fields[longitudeColumn]);
    if (
      !STATION_ID.test(id) ||
      known.has(id) ||
      latitude === null ||
      longitude === null ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      continue;
    }
    known.add(id);
    const altitude = altitudeColumn < 0 ? null : decimalOf(fields[altitudeColumn]);
    stations.push({
      id,
      name: nameColumn < 0 ? '' : (fields[nameColumn] ?? '').trim(),
      latitude,
      longitude,
      altitude:
        altitude !== null && altitude >= ALTITUDE_RANGE.min && altitude <= ALTITUDE_RANGE.max
          ? altitude
          : null,
    });
  }
  if (stations.length === 0) {
    return malformed(`${STATION_LIST_DETAIL} : aucune ligne lisible`);
  }
  return { ok: true, value: stations };
}

// ---------------------------------------------------------------------------------------------------------
// La mesure horaire d'une station (JSON)
// ---------------------------------------------------------------------------------------------------------

type JsonRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Les champs d'une mesure : ceux d'un objet GeoJSON (`properties`), ou l'objet lui-meme. */
function fieldsOf(entry: unknown): JsonRecord | null {
  if (!isRecord(entry)) {
    return null;
  }
  return isRecord(entry.properties) ? entry.properties : entry;
}

const LIST_KEYS = ['features', 'data', 'results', 'observations', 'values'];

/** Les mesures d'une reponse : une liste, un GeoJSON (`features`), une liste sous une cle usuelle, ou une seule mesure. */
function recordsOf(parsed: unknown): JsonRecord[] | null {
  const collect = (list: readonly unknown[]): JsonRecord[] =>
    list.map(fieldsOf).filter((fields): fields is JsonRecord => fields !== null);
  if (Array.isArray(parsed)) {
    return collect(parsed);
  }
  if (!isRecord(parsed)) {
    return null;
  }
  for (const key of LIST_KEYS) {
    const inner = parsed[key];
    if (Array.isArray(inner)) {
      return collect(inner);
    }
  }
  const single = fieldsOf(parsed);
  return single !== null && 'validity_time' in single ? [single] : null;
}

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/** L'instant d'une mesure (`validity_time`, ISO 8601 en UTC avec Z), ou `null` : sans fuseau, on ne devine pas. */
function instantOf(value: unknown): number | null {
  if (typeof value !== 'string' || !ISO_UTC.test(value)) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** Un nombre lu tel que le service le donne (nombre ou texte decimal) ; absent, vide ou illisible : `null`, jamais zero. */
function numberOf(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    return Number(value.trim());
  }
  return null;
}

/**
 * Lit la reponse horaire d'une station et en garde la mesure la plus recente. La forme (liste, GeoJSON,
 * objet seul) se reconnait ; une reponse sans mesure datee est `malformed`. Les valeurs sont rangees par
 * le domaine (kelvins en degres, neige en metres, etat du sol en code, valeur implausible ecartee).
 *
 * `null` : la liste vide que le swagger documente (200, « station absente ou inexistante »). C'est une
 * reponse du service, pas une reponse illisible : il dit n'avoir rien pour cette station.
 */
export function mapHourly(text: string): HttpResult<StationReading | null> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return malformed('réponse illisible (JSON)');
  }
  if (Array.isArray(parsed) && parsed.length === 0) {
    return { ok: true, value: null };
  }
  const records = recordsOf(parsed);
  if (records === null) {
    return malformed('réponse inattendue : ni liste de mesures, ni GeoJSON');
  }
  let latest: { readonly fields: JsonRecord; readonly ms: number } | null = null;
  for (const fields of records) {
    const ms = instantOf(fields.validity_time);
    if (ms !== null && (latest === null || ms > latest.ms)) {
      latest = { fields, ms };
    }
  }
  if (latest === null) {
    return malformed('réponse sans mesure datée');
  }
  const { fields, ms } = latest;
  return {
    ok: true,
    value: readingFrom({
      validityMs: ms,
      t10: numberOf(fields.t_10),
      t20: numberOf(fields.t_20),
      t50: numberOf(fields.t_50),
      t100: numberOf(fields.t_100),
      groundState: numberOf(fields.etat_sol),
      snowDepth: numberOf(fields.sss),
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Les lectures
// ---------------------------------------------------------------------------------------------------------

type KeyedOptions = Omit<RequestOptions, 'headers'>;

/** La liste nationale des stations. `apiKey` part dans l'en-tete `apikey` et nulle part ailleurs. */
export async function fetchStationList(
  apiKey: string,
  options: KeyedOptions = {},
): Promise<HttpResult<readonly ObsStation[]>> {
  const result = await requestText(buildStationListUrl(), {
    ...options,
    headers: { apikey: apiKey },
  });
  return result.ok ? mapStationList(result.value) : result;
}

/**
 * La derniere mesure horaire d'une station, par son numero. Un 404 : la station n'a rien publie ; `null` : la
 * liste vide documentee (station absente ou inexistante).
 */
export async function fetchHourlyReading(
  stationId: string,
  apiKey: string,
  options: KeyedOptions = {},
): Promise<HttpResult<StationReading | null>> {
  const result = await requestText(buildHourlyUrl(stationId), {
    ...options,
    headers: { apikey: apiKey },
  });
  return result.ok ? mapHourly(result.value) : result;
}

/** Un echec qui n'arrete pas la recherche : la station n'a rien publie (404) ou sa reponse est illisible. */
function isStationLocal(failure: HttpFailure): boolean {
  const status = httpStatusOf(failure);
  return status === 404 || (failure.kind === 'malformed' && status === null);
}

/**
 * La station la plus proche du lieu qui donne une mesure utilisable du sol ou de la neige. On lit, de la plus
 * proche, au plus `STATION_OBS.probeCount` stations dans le rayon, et on garde la premiere dont la mesure a
 * moins de trois heures et dit quelque chose du sol ou de la neige. Une cle refusee, un quota, un service en
 * panne ou un reseau coupe arretent tout (les stations suivantes recevraient la meme reponse) ; une station
 * qui n'a rien publie (404) ou dont la reponse est illisible laisse passer a la suivante, mais si AUCUNE
 * reponse n'a ete lue, l'echec est rendu : on ne dit pas « aucune mesure » quand on n'a rien pu lire. Une
 * liste vide (la reponse documentee pour une station absente) est une reponse lue.
 */
export async function fetchStationObs(
  stations: readonly ObsStation[],
  latitude: number,
  longitude: number,
  apiKey: string,
  now: Date,
  options: KeyedOptions = {},
): Promise<HttpResult<StationObsData>> {
  const nearby = nearbyStations(stations, latitude, longitude);
  let passedOver = 0;
  let answered = 0;
  let unreadable: HttpFailure | null = null;
  for (const candidate of nearby.slice(0, STATION_OBS.probeCount)) {
    const result = await fetchHourlyReading(candidate.id, apiKey, options);
    if (!result.ok) {
      if (!isStationLocal(result.failure)) {
        return result;
      }
      unreadable = result.failure;
      passedOver += 1;
      continue;
    }
    answered += 1;
    // La liste vide documentee : le service a repondu qu'il n'a rien pour cette station, on passe a la suivante.
    if (result.value === null) {
      passedOver += 1;
      continue;
    }
    if (isUsable(result.value, now)) {
      return {
        ok: true,
        value: {
          radiusKm: STATION_OBS.radiusKm,
          nearby: nearby.length,
          passedOver,
          found: { station: candidate, reading: result.value },
        },
      };
    }
    passedOver += 1;
  }
  if (answered === 0 && unreadable !== null) {
    return { ok: false, failure: unreadable };
  }
  return {
    ok: true,
    value: { radiusKm: STATION_OBS.radiusKm, nearby: nearby.length, passedOver, found: null },
  };
}
