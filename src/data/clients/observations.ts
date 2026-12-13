import { SKY_COVERS } from '../../domain/aerodromes';
import type { AerodromeReport, SkyCover } from '../../domain/aerodromes';
import { request } from './http';
import type { HttpResult } from './http';

/*
 * Observations des aerodromes francais (bulletins METAR), lues dans le fichier du relais :
 * scripts/observations-relay.mjs, lance toutes les demi-heures par .github/workflows/observations.yml,
 * le publie sur la branche de donnees `observations`. Aucun service gratuit, sans cle et ouvert aux
 * navigateurs ne donne des mesures francaises recentes (voir BACKLOG.md, J0) : le relais lit NOAA et
 * republie un seul petit fichier, CORS ouvert.
 *
 * Le fichier est le meme pour tout le monde et la requete ne porte aucun parametre : la position du
 * lieu ouvert ne quitte jamais l'appareil, le choix de l'aerodrome se fait ici (domain/aerodromes.ts).
 */

export const OBSERVATIONS_URL =
  'https://raw.githubusercontent.com/lachand/releve-meteo/observations/latest.json';

const KMH_PER_KNOT = 1.852;
const WEATHER_GROUPS = /^[A-Z+\- ]{1,60}$/;
const BULLETIN = /^[\x20-\x7E]{1,400}$/;
const ICAO = /^[A-Z0-9]{4}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberIn(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function integerIn(value: unknown, min: number, max: number): number | null {
  const number = numberIn(value, min, max);
  return number !== null && Number.isInteger(number) ? number : null;
}

function isSkyCover(value: unknown): value is SkyCover {
  return (SKY_COVERS as readonly unknown[]).includes(value);
}

/** Un aerodrome du fichier, ou null s'il est illisible : jamais complete avec une valeur inventee. */
function readReport(entry: unknown): AerodromeReport | null {
  if (!isRecord(entry)) {
    return null;
  }
  const { id, name, obsTime } = entry;
  const latitude = numberIn(entry.lat, -90, 90);
  const longitude = numberIn(entry.lon, -180, 180);
  if (
    typeof id !== 'string' ||
    !ICAO.test(id) ||
    latitude === null ||
    longitude === null ||
    typeof obsTime !== 'number' ||
    !Number.isInteger(obsTime) ||
    obsTime <= 0
  ) {
    return null;
  }
  if (
    entry.elev !== null &&
    entry.elev !== undefined &&
    numberIn(entry.elev, -500, 9000) === null
  ) {
    return null;
  }
  const speedKt = integerIn(entry.wspd, 0, 250);
  const gustKt = integerIn(entry.wgst, 0, 250);
  const variable = entry.wdir === 'VRB';
  return {
    id,
    name: typeof name === 'string' && name.trim() !== '' ? name.trim() : id,
    latitude,
    longitude,
    elevation: numberIn(entry.elev, -500, 9000),
    observedAtMs: obsTime * 1000,
    temperature: numberIn(entry.temp, -60, 60),
    dewPoint: numberIn(entry.dewp, -80, 60),
    windDirection: variable ? null : integerIn(entry.wdir, 0, 360),
    windVariable: variable,
    windSpeed: speedKt === null ? null : speedKt * KMH_PER_KNOT,
    // Une rafale plus faible que le vent moyen est une erreur : elle ne s'affiche pas.
    windGust:
      speedKt !== null && gustKt !== null && gustKt >= speedKt ? gustKt * KMH_PER_KNOT : null,
    pressure: numberIn(entry.altim, 850, 1090),
    visibility: numberIn(entry.visibM, 0, 10000),
    weather: typeof entry.wx === 'string' && WEATHER_GROUPS.test(entry.wx) ? entry.wx : null,
    sky: isSkyCover(entry.cover) ? entry.cover : null,
    bulletin: typeof entry.raw === 'string' && BULLETIN.test(entry.raw) ? entry.raw : null,
  };
}

/**
 * Fichier du relais vers bulletins. Un aerodrome illisible est ecarte ; aucun lisible : echec, pour que
 * la copie gardee sur l'appareil prenne le relais plutot qu'une liste vide.
 */
export function mapObservations(raw: unknown): HttpResult<readonly AerodromeReport[]> {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.stations)) {
    return {
      ok: false,
      failure: { kind: 'malformed', detail: 'observations : fichier du relais illisible' },
    };
  }
  const reports: AerodromeReport[] = [];
  for (const entry of raw.stations as unknown[]) {
    const report = readReport(entry);
    if (report !== null) {
      reports.push(report);
    }
  }
  if (reports.length === 0) {
    return {
      ok: false,
      failure: { kind: 'malformed', detail: 'observations : aucun aerodrome lisible' },
    };
  }
  return { ok: true, value: reports };
}

export async function fetchObservations(): Promise<HttpResult<readonly AerodromeReport[]>> {
  const result = await request<unknown>(OBSERVATIONS_URL, { retries: 1 });
  return result.ok ? mapObservations(result.value) : result;
}
