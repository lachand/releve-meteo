#!/usr/bin/env node
// Relais des observations : les bulletins METAR des aerodromes francais, lus chez NOAA (Aviation
// Weather Center), deviennent un petit fichier JSON statique que l'application lit sans cle et sans
// serveur. Aucun service gratuit, sans cle et ouvert aux navigateurs (CORS) ne donne des mesures
// francaises recentes : les fichiers ouverts de Meteo-France sont mis a jour une fois par jour, son
// API temps reel exige une cle personnelle. Voir BACKLOG.md (J0 et J5).
//
// Usage : node scripts/observations-relay.mjs [--out DIR] [--from FICHIER | --url URL] [--now SECONDES]
//   --out   dossier de sortie, `latest.json` y est ecrit (defaut : observations-out)
//   --from  lit une capture locale au lieu d'interroger le service (essais hors ligne)
//   --url   interroge une autre adresse (essais)
//   --now   heure courante en secondes depuis 1970 (essais)
//
// Sortie 0 : fichier ecrit, ou service amont en panne (avertissement, rien n'est ecrit : les donnees
// precedentes restent en place). Sortie 1 : le contrat est rompu (forme inattendue, presque aucun
// aerodrome), ce qui doit se voir.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const UPSTREAM_URL =
  'https://aviationweather.gov/api/data/metar?bbox=41,-5.5,51.5,10&format=json&hours=3';
// Identifiant generique : ni nom de projet, ni depot, ni adresse ne sortent vers le service.
export const USER_AGENT = 'observations-relay/1';
export const SOURCE = 'NOAA Aviation Weather Center (aviationweather.gov), METAR';
// Une soixantaine d'aerodromes francais publient d'ordinaire : en dessous, le service est en panne
// partielle ou a change de forme, et le fichier n'est pas publie.
export const MIN_STATIONS = 20;
// Un METAR sort au moins toutes les heures : plus vieux, la source n'est plus a jour.
export const MAX_NEWEST_AGE_SECONDS = 90 * 60;

const MAX_FUTURE_SECONDS = 15 * 60;
const MAX_REPORT_AGE_SECONDS = 12 * 3600;
const FETCH_TIMEOUT_MS = 30_000;
// France metropolitaine, Corse comprise.
const BOUNDS = { latMin: 41, latMax: 51.5, lonMin: -5.5, lonMax: 10 };
const COVERS = new Set(['FEW', 'SCT', 'BKN', 'OVC', 'OVX', 'CLR', 'SKC', 'NSC', 'NCD', 'CAVOK']);
const METRES_PER_MILE = 1609.344;
const LONG_DASHES = new RegExp(
  `[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`,
  'g',
);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function integerInRange(value, min, max) {
  const number = numberInRange(value, min, max);
  return number !== null && Number.isInteger(number) ? number : null;
}

/**
 * « Tours/Val de Loire Arpt, CV, FR » devient « Tours/Val de Loire » ; tirets longs unifies. La
 * region peut manquer (« Orleans/St-Denis Arpt, , FR » dans la reponse reelle).
 */
export function cleanStationName(name) {
  return name
    .replace(/\s+/g, ' ')
    .replace(LONG_DASHES, '-')
    .trim()
    .replace(/\s*,\s*[A-Z]{0,3}\s*,\s*FR$/, '')
    .replace(/\s+Arpt$/, '')
    .trim();
}

/**
 * Visibilite en metres, comme le bulletin la donne. NOAA la rend en milles terrestres : « 6+ » pour
 * 9999 m ou CAVOK, sinon une valeur decimale. Les pas du METAR (50 m sous 800 m, 100 m jusqu'a
 * 5 km, 1 km au-dela) retrouvent la valeur du bulletin.
 */
function visibilityMetres(value) {
  if (value === '6+') {
    return 10000;
  }
  let miles = null;
  if (typeof value === 'number') {
    miles = value;
  } else if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)) {
    miles = Number(value);
  }
  if (miles === null || !Number.isFinite(miles) || miles < 0) {
    return null;
  }
  const metres = miles * METRES_PER_MILE;
  if (metres >= 9500) {
    return 10000;
  }
  const step = metres < 800 ? 50 : metres < 5000 ? 100 : 1000;
  return Math.round(metres / step) * step;
}

function windDirection(value) {
  return value === 'VRB' ? 'VRB' : integerInRange(value, 0, 360);
}

function weatherString(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim().replace(/\s+/g, ' ');
  return /^[A-Z+\- ]{1,60}$/.test(text) ? text : null;
}

function rawBulletin(value) {
  return typeof value === 'string' && /^[\x20-\x7E]{1,400}$/.test(value) ? value : null;
}

function readStation(entry, nowSeconds) {
  if (!isRecord(entry)) {
    return null;
  }
  const { icaoId, obsTime, metarType } = entry;
  if (typeof icaoId !== 'string' || !/^LF[A-Z0-9]{2}$/.test(icaoId)) {
    return null;
  }
  if (metarType !== undefined && metarType !== 'METAR' && metarType !== 'SPECI') {
    return null;
  }
  if (
    !Number.isInteger(obsTime) ||
    obsTime > nowSeconds + MAX_FUTURE_SECONDS ||
    obsTime < nowSeconds - MAX_REPORT_AGE_SECONDS
  ) {
    return null;
  }
  const lat = numberInRange(entry.lat, BOUNDS.latMin, BOUNDS.latMax);
  const lon = numberInRange(entry.lon, BOUNDS.lonMin, BOUNDS.lonMax);
  if (lat === null || lon === null) {
    return null;
  }
  const wspd = integerInRange(entry.wspd, 0, 250);
  const gust = integerInRange(entry.wgst, 0, 250);
  const station = {
    id: icaoId,
    name: cleanStationName(typeof entry.name === 'string' ? entry.name : '') || icaoId,
    lat,
    lon,
    elev: numberInRange(entry.elev, -100, 4900),
    obsTime,
    temp: numberInRange(entry.temp, -60, 60),
    dewp: numberInRange(entry.dewp, -80, 60),
    wdir: windDirection(entry.wdir),
    wspd,
    // Une rafale plus faible que le vent moyen est une erreur : elle ne s'affiche pas.
    wgst: wspd !== null && gust !== null && gust >= wspd ? gust : null,
    altim: numberInRange(entry.altim, 850, 1090),
    visibM: visibilityMetres(entry.visib),
    wx: weatherString(entry.wxString),
    cover: COVERS.has(entry.cover) ? entry.cover : null,
    raw: rawBulletin(entry.rawOb),
  };
  const measures = [station.temp, station.dewp, station.wdir, station.wspd, station.altim];
  return measures.every((measure) => measure === null) && station.visibM === null ? null : station;
}

/**
 * Reponse brute du service vers le fichier du relais : les seuls aerodromes francais (LFxx), le
 * bulletin le plus recent de chacun, des valeurs plausibles. Une mesure absente ou invraisemblable
 * reste `null` : jamais 0.
 */
export function buildRelay(upstream, nowSeconds) {
  if (!Array.isArray(upstream)) {
    throw new Error('upstream answer is not a list of reports');
  }
  const latest = new Map();
  for (const entry of upstream) {
    const station = readStation(entry, nowSeconds);
    if (station === null) {
      continue;
    }
    const kept = latest.get(station.id);
    if (kept === undefined || station.obsTime > kept.obsTime) {
      latest.set(station.id, station);
    }
  }
  const stations = [...latest.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { version: 1, generatedAt: nowSeconds, source: SOURCE, stations };
}

/** Une panne du service amont (soft) laisse les donnees precedentes ; un contrat rompu echoue. */
function softError(message) {
  return Object.assign(new Error(message), { soft: true });
}

/** Refuse de publier un fichier qui ecraserait de bonnes donnees par une panne. */
export function assertPublishable(relay, nowSeconds) {
  if (relay.stations.length < MIN_STATIONS) {
    throw new Error(`too few stations: ${relay.stations.length} (minimum ${MIN_STATIONS})`);
  }
  const newest = Math.max(...relay.stations.map((station) => station.obsTime));
  const ageMinutes = Math.round((nowSeconds - newest) / 60);
  if (nowSeconds - newest > MAX_NEWEST_AGE_SECONDS) {
    throw softError(`stale reports: the newest is ${ageMinutes} min old`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchUpstream(url, retryDelayMs) {
  let problem = 'no answer';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await sleep(retryDelayMs);
    }
    let response;
    try {
      response = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (error) {
      problem = `network error: ${error instanceof Error ? error.message : 'unknown'}`;
      continue;
    }
    if (response.status === 429 || response.status === 204 || response.status >= 500) {
      problem = `HTTP ${response.status}`;
      continue;
    }
    if (response.status !== 200) {
      throw new Error(`unexpected HTTP ${response.status} from the upstream service`);
    }
    try {
      return JSON.parse(await response.text());
    } catch {
      throw new Error('upstream answer is not JSON');
    }
  }
  throw softError(`upstream unavailable (${problem})`);
}

function parseArguments(argv) {
  const options = { out: 'observations-out', from: null, url: UPSTREAM_URL, now: null };
  const names = new Map([
    ['--out', 'out'],
    ['--from', 'from'],
    ['--url', 'url'],
    ['--now', 'now'],
  ]);
  for (let index = 0; index < argv.length; index += 2) {
    const key = names.get(argv[index]);
    const value = argv[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(`unknown or incomplete option: ${argv[index]}`);
    }
    options[key] = value;
  }
  return options;
}

export async function main(argv, env = process.env) {
  try {
    const options = parseArguments(argv);
    const nowSeconds = options.now === null ? Math.floor(Date.now() / 1000) : Number(options.now);
    const upstream =
      options.from === null
        ? await fetchUpstream(options.url, Number(env.RELAY_RETRY_DELAY_MS ?? 5000))
        : JSON.parse(await readFile(options.from, 'utf8'));
    const relay = buildRelay(upstream, nowSeconds);
    assertPublishable(relay, nowSeconds);
    await mkdir(options.out, { recursive: true });
    await writeFile(join(options.out, 'latest.json'), `${JSON.stringify(relay)}\n`);
    const newest = Math.max(...relay.stations.map((station) => station.obsTime));
    console.log(
      `${relay.stations.length} stations, newest report ${Math.round((nowSeconds - newest) / 60)} min old`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof Error && 'soft' in error && error.soft === true) {
      console.log(`::warning::${message}: the previous file stays in place`);
      return 0;
    }
    console.error(`error: ${message}`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
