import { describe, it } from 'vitest';
import {
  MIN_STATIONS,
  UPSTREAM_URL,
  USER_AGENT,
  assertPublishable,
  buildRelay,
} from '../../scripts/observations-relay.mjs';
import { fetchObservations } from '../../src/data/clients/observations';
import { BROKEN, UNREACHABLE, check, expectOk, note } from './support';

/*
 * Deux contrats pour la mesure des aerodromes : celui de NOAA (la source, lue par le relais, jamais par
 * l'application) et celui du fichier que le relais publie (lu par l'application). Le premier dit si le
 * relais saura encore se nourrir ; le second, s'il tourne encore : GitHub arrete les taches planifiees
 * d'un depot sans activite depuis 60 jours, et le relais s'arreterait sans bruit.
 */

/** Un fichier publie plus vieux que cela n'est plus tenu a jour : le relais tourne toutes les demi-heures. */
const PUBLISHED_MAX_AGE_MINUTES = 4 * 60;

type Kind = 'number' | 'string';

/**
 * Les champs que le relais lit, avec les types que NOAA leur donne. null et l'absence sont toujours
 * toleres : `wgst` et `wxString` manquent sur presque tous les bulletins, une donnee absente n'est pas
 * une forme changee.
 */
const FIELDS: Readonly<Record<string, readonly Kind[]>> = {
  icaoId: ['string'],
  name: ['string'],
  lat: ['number'],
  lon: ['number'],
  elev: ['number'],
  obsTime: ['number'],
  metarType: ['string'],
  temp: ['number'],
  dewp: ['number'],
  wdir: ['number', 'string'],
  wspd: ['number'],
  wgst: ['number'],
  visib: ['number', 'string'],
  altim: ['number'],
  wxString: ['string'],
  cover: ['string'],
  rawOb: ['string'],
};

/** Les champs que presque tous les bulletins portent : plus un seul, et la cle a change de nom. */
const COMMON = [
  'icaoId',
  'name',
  'lat',
  'lon',
  'elev',
  'obsTime',
  'temp',
  'dewp',
  'wdir',
  'wspd',
  'altim',
  'visib',
  'cover',
  'rawOb',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** La reponse brute de NOAA, ou un echec etiquete (le code du relais, scripts/observations-relay.mjs, la lit pareil). */
async function liveMetars(): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(UPSTREAM_URL, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new Error(
      `${UNREACHABLE} METAR (NOAA) : ${error instanceof Error ? error.message : 'réseau'}`,
    );
  }
  // 204 : NOAA n'a rien a dire de la zone, ce qui n'arrive que lorsque son service est a l'arret.
  if (response.status === 204 || response.status === 429 || response.status >= 500) {
    throw new Error(`${UNREACHABLE} METAR (NOAA) : HTTP ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(`${BROKEN} METAR (NOAA) : HTTP ${response.status}`);
  }
  try {
    return JSON.parse(await response.text()) as unknown;
  } catch {
    throw new Error(`${BROKEN} METAR (NOAA) : JSON illisible`);
  }
}

function fieldProblems(reports: readonly Record<string, unknown>[]): string[] {
  const found: string[] = [];
  for (const [key, kinds] of Object.entries(FIELDS)) {
    const wrong = reports.find((report) => {
      const value = report[key];
      return (
        value !== undefined &&
        value !== null &&
        !(kinds as readonly string[]).includes(typeof value)
      );
    });
    if (wrong !== undefined) {
      found.push(
        `${key} : ${typeof wrong[key]} reçu (${String(wrong.icaoId)}), ${kinds.join(' ou ')} attendu`,
      );
    }
  }
  for (const key of COMMON) {
    if (!reports.some((report) => report[key] !== undefined && report[key] !== null)) {
      found.push(`${key} : absent de tous les bulletins`);
    }
  }
  return found;
}

describe('NOAA : bulletins METAR des aérodromes français (aviationweather.gov)', () => {
  it('donne des bulletins récents, avec les champs que le relais lit', async () => {
    const raw = await liveMetars();
    check('METAR (NOAA)', Array.isArray(raw), 'la réponse n’est pas un tableau');
    const french = (raw as unknown[])
      .filter(isRecord)
      .filter((report) => typeof report.icaoId === 'string' && report.icaoId.startsWith('LF'));
    check(
      'METAR (NOAA)',
      french.length >= MIN_STATIONS,
      `${french.length} bulletins français seulement`,
    );
    const problems = fieldProblems(french);
    check('METAR (NOAA)', problems.length === 0, problems.slice(0, 6).join(' ; '));

    // Le code du relais, sur la reponse du jour : assez de stations, un bulletin recent.
    const now = Math.floor(Date.now() / 1000);
    const relay = buildRelay(raw, now);
    try {
      assertPublishable(relay, now);
    } catch (error) {
      throw new Error(
        `${BROKEN} METAR (NOAA) : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    note(`METAR (NOAA) : ${french.length} bulletins français, ${relay.stations.length} stations.`);
  });
});

describe('Relais des observations : le fichier publié sur la branche de données du dépôt', () => {
  it('est publié, lisible par le client de l’application, et tenu à jour', async () => {
    const result = await fetchObservations();
    if (
      !result.ok &&
      result.failure.kind === 'malformed' &&
      result.failure.detail === 'HTTP 404' &&
      process.env.GITHUB_EVENT_NAME === 'pull_request'
    ) {
      // Avant la fusion, la branche de donnees n'existe pas : le premier passage du relais la cree.
      note('Relais des observations : pas encore publié (la branche de données naît à la fusion).');
      return;
    }
    const reports = expectOk('relais des observations', result);
    check(
      'relais des observations',
      reports.length >= MIN_STATIONS,
      `${reports.length} stations seulement`,
    );
    const newest = Math.max(...reports.map((report) => report.observedAtMs));
    const ageMinutes = Math.round((Date.now() - newest) / 60_000);
    check(
      'relais des observations',
      ageMinutes < PUBLISHED_MAX_AGE_MINUTES,
      `le bulletin le plus récent a ${ageMinutes} min : le relais ne publie plus`,
    );
    note(
      `Relais des observations : ${reports.length} stations, bulletin le plus récent de ${ageMinutes} min.`,
    );
  });
});
