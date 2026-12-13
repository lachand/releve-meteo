// @vitest-environment node
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MIN_STATIONS,
  USER_AGENT,
  assertPublishable,
  buildRelay,
  cleanStationName,
} from '../scripts/observations-relay.mjs';

/*
 * Le relais des observations (scripts/observations-relay.mjs) : les bulletins METAR des aerodromes
 * francais, lus chez NOAA, deviennent un petit fichier statique que l'application lit sans cle ni
 * serveur. Les tests partent d'une vraie reponse du service (13 decembre 2026, 11 h 40 UTC), et
 * verifient surtout ce que le relais refuse d'inventer : une valeur absente reste `null`, jamais 0.
 */

const SCRIPT = join(process.cwd(), 'scripts', 'observations-relay.mjs');
const LIVE = join(process.cwd(), 'tests', 'fixtures', 'live');
const CAPTURE_FILE = join(LIVE, 'metar-france.json');
const CAPTURE: unknown = JSON.parse(readFileSync(CAPTURE_FILE, 'utf8'));
/** 2026-12-13T11:40:00Z : dix minutes apres le dernier bulletin francais de la capture. */
const NOW = 1797162000;

function stationOf(id: string) {
  const found = buildRelay(CAPTURE, NOW).stations.find((station) => station.id === id);
  if (found === undefined) {
    throw new Error(`aerodrome ${id} absent de la capture`);
  }
  return found;
}

/** Un bulletin amont plausible ; chaque test n'en change que ce qu'il examine. */
function report(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    icaoId: 'LFXX',
    obsTime: NOW - 600,
    temp: 11,
    dewp: 8,
    wdir: 250,
    wspd: 12,
    wgst: null,
    visib: '6+',
    altim: 1015,
    metarType: 'METAR',
    rawOb: 'METAR LFXX 131130Z 25012KT 9999 FEW040 11/08 Q1015',
    lat: 47.1,
    lon: 2.2,
    elev: 120,
    name: 'Essai/Exemple Arpt, CV, FR',
    cover: 'FEW',
    ...overrides,
  };
}

function only(entry: Record<string, unknown>) {
  const stations = buildRelay([entry], NOW).stations;
  return stations[0];
}

describe('buildRelay, capture reelle du 13 decembre 2026', () => {
  it('ne garde que les aerodromes francais, un seul bulletin chacun, le plus recent', () => {
    const relay = buildRelay(CAPTURE, NOW);
    const ids = relay.stations.map((station) => station.id);
    expect(ids).toHaveLength(63);
    expect(new Set(ids).size).toBe(63);
    expect(ids.every((id) => id.startsWith('LF'))).toBe(true);
    expect([...ids].sort()).toEqual(ids);
    // La capture contient deux bulletins de Tours (11 h 00 et 11 h 30) : c'est le dernier qui reste.
    expect(stationOf('LFOT').obsTime).toBe(1797161400);
  });

  it('date le fichier et dit d ou viennent les bulletins', () => {
    const relay = buildRelay(CAPTURE, NOW);
    expect(relay.version).toBe(1);
    expect(relay.generatedAt).toBe(NOW);
    expect(relay.source).toContain('aviationweather.gov');
  });

  it('lit un bulletin courant sans rien inventer', () => {
    expect(stationOf('LFOT')).toEqual({
      id: 'LFOT',
      name: 'Tours/Val de Loire',
      lat: 47.444,
      lon: 0.728,
      elev: 107,
      obsTime: 1797161400,
      temp: 12,
      dewp: 11,
      wdir: 270,
      wspd: 10,
      wgst: null,
      altim: 1022,
      visibM: 10000,
      wx: null,
      cover: 'OVC',
      raw: 'METAR LFOT 131130Z AUTO 27010KT 9999 OVC012 12/11 Q1022 TEMPO BKN015',
    });
  });

  it('garde les rafales, le vent variable, les phenomenes et la visibilite du bulletin', () => {
    const gusty = stationOf('LFMT');
    expect([gusty.wdir, gusty.wspd, gusty.wgst]).toEqual([290, 18, 29]);
    expect(gusty.cover).toBe('CAVOK');
    expect(stationOf('LFTH').wdir).toBe('VRB');
    expect(stationOf('LFTH').dewp).toBe(-2);
    const rainy = stationOf('LFLW');
    expect([rainy.wx, rainy.visibM]).toEqual(['-RA BR', 3200]);
    // 3,73 mille terrestre, rendu par NOAA : le bulletin disait 6000 m.
    expect(stationOf('LFLL').visibM).toBe(6000);
    expect(stationOf('LFSD').visibM).toBe(4300);
  });

  it('ne laisse passer aucun aerodrome etranger', () => {
    const foreign = (CAPTURE as { icaoId: string }[]).filter((r) => !r.icaoId.startsWith('LF'));
    expect(foreign.length).toBeGreaterThan(0);
    const ids = new Set(buildRelay(CAPTURE, NOW).stations.map((station) => station.id));
    for (const entry of foreign) {
      expect(ids.has(entry.icaoId)).toBe(false);
    }
  });

  it('nettoie les noms et n ecrit ni tiret long ni valeur illisible', () => {
    const relay = buildRelay(CAPTURE, NOW);
    expect(stationOf('LFLL').name).toBe('Lyon/St-Exupéry');
    for (const station of relay.stations) {
      expect(station.name).not.toMatch(/, [A-Z]{2}$|Arpt/);
    }
    const text = JSON.stringify(relay);
    const dashes = [0x2013, 0x2014].map((code) => String.fromCharCode(code));
    for (const dash of dashes) {
      expect(text).not.toContain(dash);
    }
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe('buildRelay, ce que le relais refuse d inventer', () => {
  it('garde une mesure absente a null, jamais a 0', () => {
    const station = only(report({ temp: null, dewp: undefined, altim: null, visib: null }));
    expect(station).toMatchObject({ temp: null, dewp: null, altim: null, visibM: null });
  });

  it('garde un vent calme : 0 nd est une mesure, pas une absence', () => {
    const station = only(report({ wdir: 0, wspd: 0, wgst: null }));
    expect(station).toMatchObject({ wdir: 0, wspd: 0, wgst: null });
    expect(only(report({ wdir: null, wspd: null }))).toMatchObject({ wdir: null, wspd: null });
  });

  it('rejette ce qui n est pas physiquement plausible, champ par champ', () => {
    const station = only(
      report({ temp: 99, dewp: -120, wdir: 400, wspd: -5, wgst: 12, visib: -1, altim: 1015 }),
    );
    expect(station).toMatchObject({
      temp: null,
      dewp: null,
      wdir: null,
      wspd: null,
      visibM: null,
      altim: 1015,
    });
    expect(only(report({ altim: 200 }))?.altim).toBeNull();
    // Un bulletin dont aucune mesure n'est plausible n'est pas un bulletin : il est ecarte.
    expect(
      buildRelay([report({ temp: 99, dewp: 99, wdir: 400, wspd: -5, altim: 200, visib: -1 })], NOW)
        .stations,
    ).toEqual([]);
    // Une rafale inferieure au vent moyen est une erreur de saisie : elle ne s'affiche pas.
    expect(only(report({ wspd: 20, wgst: 12 }))?.wgst).toBeNull();
    expect(only(report({ wspd: 20, wgst: 31 }))?.wgst).toBe(31);
    expect(only(report({ wdir: 'VRB' }))?.wdir).toBe('VRB');
    expect(only(report({ wdir: 'ABC' }))?.wdir).toBeNull();
  });

  it('ecarte un bulletin inutilisable plutot que de le completer', () => {
    const unusable: Record<string, unknown>[] = [
      report({ icaoId: 'KJFK' }),
      report({ icaoId: 'LFXXX' }),
      report({ icaoId: 12 }),
      report({ obsTime: undefined }),
      report({ obsTime: 1797161400.5 }),
      report({ obsTime: NOW + 3600 }),
      report({ obsTime: NOW - 13 * 3600 }),
      report({ lat: 60, lon: 2 }),
      report({ lat: 'x', lon: 2 }),
      report({ temp: null, dewp: null, wdir: null, wspd: null, altim: null, visib: null }),
    ];
    for (const entry of unusable) {
      expect(buildRelay([entry], NOW).stations).toEqual([]);
    }
    expect(buildRelay([null, 3, 'x', []], NOW).stations).toEqual([]);
  });

  it('accepte un bulletin special (SPECI) comme un METAR', () => {
    expect(only(report({ metarType: 'SPECI' }))?.id).toBe('LFXX');
  });

  it('garde le plus recent de deux bulletins du meme aerodrome, quel que soit l ordre', () => {
    const older = report({ obsTime: NOW - 1800, temp: 9 });
    const newer = report({ obsTime: NOW - 600, temp: 10 });
    expect(only(older)?.temp).toBe(9);
    expect(buildRelay([older, newer], NOW).stations).toHaveLength(1);
    expect(buildRelay([older, newer], NOW).stations[0]?.temp).toBe(10);
    expect(buildRelay([newer, older], NOW).stations[0]?.temp).toBe(10);
  });

  it('refuse une reponse qui n est pas une liste', () => {
    expect(() => buildRelay({ error: 'x' }, NOW)).toThrow(/list/);
    expect(() => buildRelay(null, NOW)).toThrow(/list/);
  });

  it('ne laisse passer ni ciel inconnu ni phenomene illisible ni bulletin brut douteux', () => {
    expect(only(report({ cover: 'XYZ' }))?.cover).toBeNull();
    expect(only(report({ cover: 'OVX' }))?.cover).toBe('OVX');
    expect(only(report({ wxString: '  -RA   BR ' }))?.wx).toBe('-RA BR');
    expect(only(report({ wxString: '<script>' }))?.wx).toBeNull();
    expect(only(report({ wxString: '' }))?.wx).toBeNull();
    expect(only(report({ rawOb: 'METAR \u0007 x' }))?.raw).toBeNull();
    expect(only(report({ rawOb: 'METAR café' }))?.raw).toBeNull();
    expect(only(report({ rawOb: 'M'.repeat(401) }))?.raw).toBeNull();
    expect(only(report({ rawOb: undefined }))?.raw).toBeNull();
  });

  it('rend la visibilite en metres, comme le bulletin la donne', () => {
    const visibilityOf = (visib: unknown) => only(report({ visib }))?.visibM;
    expect(visibilityOf('6+')).toBe(10000);
    expect(visibilityOf(6.3)).toBe(10000);
    expect(visibilityOf(0.5)).toBe(800);
    expect(visibilityOf(0.25)).toBe(400);
    expect(visibilityOf(0.1)).toBe(150);
    expect(visibilityOf(1.43)).toBe(2300);
    expect(visibilityOf('1.43')).toBe(2300);
    expect(visibilityOf('abc')).toBeNull();
    expect(visibilityOf(undefined)).toBeNull();
  });
});

describe('cleanStationName', () => {
  it('retire la region, le pays et le mot aeroport, et unifie les tirets', () => {
    expect(cleanStationName('Tours/Val de Loire Arpt, CV, FR')).toBe('Tours/Val de Loire');
    expect(cleanStationName('Avord, CV, FR')).toBe('Avord');
    expect(cleanStationName('Basel/Euro Arpt, GE, FR')).toBe('Basel/Euro');
    // Region absente, telle que le service la rend pour Orleans.
    expect(cleanStationName('Orléans/St-Denis Arpt, , FR')).toBe('Orléans/St-Denis');
    const dash = String.fromCharCode(0x2013);
    expect(cleanStationName(`La Rochelle${dash}Ile de Re, NA, FR`)).toBe('La Rochelle-Ile de Re');
    expect(cleanStationName('  Calais   Arpt , HD, FR ')).toBe('Calais');
    expect(cleanStationName('Sans region')).toBe('Sans region');
  });
});

describe('assertPublishable', () => {
  it('laisse passer la capture complete', () => {
    expect(() => assertPublishable(buildRelay(CAPTURE, NOW), NOW)).not.toThrow();
  });

  it('refuse un fichier presque vide : une panne ne doit pas ecraser de bonnes donnees', () => {
    const relay = buildRelay((CAPTURE as unknown[]).slice(0, 12), NOW);
    expect(relay.stations.length).toBeLessThan(MIN_STATIONS);
    expect(() => assertPublishable(relay, NOW)).toThrow(/too few/);
  });

  it('refuse des bulletins vieux de plus d une heure et demie', () => {
    const relay = buildRelay(CAPTURE, NOW);
    expect(() => assertPublishable(relay, NOW + 80 * 60)).not.toThrow();
    expect(() => assertPublishable(relay, NOW + 3 * 3600)).toThrow(/stale/);
  });
});

let dir: string;
let server: Server | null = null;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'relay-'));
});
afterEach(async () => {
  rmSync(dir, { recursive: true, force: true });
  if (server !== null) {
    const closing = server;
    server = null;
    await new Promise((resolve) => closing.close(resolve));
  }
});

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function run(args: readonly string[]): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env: { ...process.env, RELAY_RETRY_DELAY_MS: '5' },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

function upstream(
  answer: (headers: IncomingHttpHeaders, call: number) => { status: number; body: string },
): Promise<{ url: string; calls: IncomingHttpHeaders[] }> {
  const calls: IncomingHttpHeaders[] = [];
  return new Promise((resolve) => {
    server = createServer((request, response) => {
      calls.push(request.headers);
      const { status, body } = answer(request.headers, calls.length);
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(body);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = (server as Server).address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}/metar`, calls });
    });
  });
}

describe('observations-relay.mjs, en ligne de commande', () => {
  it('ecrit latest.json depuis une capture locale et dit combien d aerodromes', async () => {
    const result = await run(['--from', CAPTURE_FILE, '--out', dir, '--now', String(NOW)]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('63 stations');
    const text = readFileSync(join(dir, 'latest.json'), 'utf8');
    expect(JSON.parse(text)).toEqual(buildRelay(CAPTURE, NOW));
    // Le fichier de reference des autres tests (client, e2e) est exactement ce que le script ecrit.
    expect(text).toBe(readFileSync(join(LIVE, 'relay-france.json'), 'utf8'));
  });

  it('echoue sans rien ecrire quand la capture ne contient presque rien', async () => {
    const small = join(dir, 'small.json');
    writeFileSync(small, JSON.stringify((CAPTURE as unknown[]).slice(0, 12)));
    const result = await run(['--from', small, '--out', join(dir, 'out'), '--now', String(NOW)]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('too few');
    expect(existsSync(join(dir, 'out', 'latest.json'))).toBe(false);
  });

  it('echoue sur un fichier illisible ou qui n est pas du JSON', async () => {
    const broken = join(dir, 'broken.json');
    writeFileSync(broken, 'pas du json');
    expect((await run(['--from', broken, '--out', dir, '--now', String(NOW)])).status).toBe(1);
    expect((await run(['--from', join(dir, 'absent.json'), '--out', dir])).status).toBe(1);
    expect(existsSync(join(dir, 'latest.json'))).toBe(false);
  });

  it('lit le service en ligne, sans dire qui l interroge', async () => {
    const { url, calls } = await upstream(() => ({ status: 200, body: JSON.stringify(CAPTURE) }));
    const result = await run(['--url', url, '--out', dir, '--now', String(NOW)]);
    expect(result.status).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.['user-agent']).toBe(USER_AGENT);
    // Le client n'envoie ni nom de projet, ni depot, ni adresse : un identifiant generique.
    expect(String(calls[0]?.['user-agent'])).toMatch(/^[a-z-]+\/\d+$/);
    expect(JSON.stringify(calls[0])).not.toMatch(/releve|lachand|github/i);
    expect(existsSync(join(dir, 'latest.json'))).toBe(true);
  });

  it('reessaie une fois, puis laisse les donnees precedentes en place quand le service est en panne', async () => {
    const { url, calls } = await upstream(() => ({ status: 503, body: '' }));
    const result = await run(['--url', url, '--out', dir, '--now', String(NOW)]);
    // Une panne du service amont n'est pas un echec du code : avertissement, sortie 0, rien d'ecrit.
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::');
    expect(calls).toHaveLength(2);
    expect(existsSync(join(dir, 'latest.json'))).toBe(false);
  });

  it('se rattrape quand le service repond a la deuxieme demande', async () => {
    const { url, calls } = await upstream((_headers, call) =>
      call === 1 ? { status: 502, body: '' } : { status: 200, body: JSON.stringify(CAPTURE) },
    );
    const result = await run(['--url', url, '--out', dir, '--now', String(NOW)]);
    expect(result.status).toBe(0);
    expect(calls).toHaveLength(2);
    expect(existsSync(join(dir, 'latest.json'))).toBe(true);
  });

  it('traite des bulletins trop anciens comme une panne du service, sans rien ecraser', async () => {
    const { url } = await upstream(() => ({ status: 200, body: JSON.stringify(CAPTURE) }));
    const result = await run(['--url', url, '--out', dir, '--now', String(NOW + 4 * 3600)]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::');
    expect(existsSync(join(dir, 'latest.json'))).toBe(false);
  });

  it('echoue quand le service change de forme : un contrat rompu doit se voir', async () => {
    const { url } = await upstream(() => ({ status: 200, body: JSON.stringify({ moved: true }) }));
    const result = await run(['--url', url, '--out', dir, '--now', String(NOW)]);
    expect(result.status).toBe(1);
    expect(existsSync(join(dir, 'latest.json'))).toBe(false);
  });

  it('echoue sur une reponse qui n est pas du JSON', async () => {
    const { url } = await upstream(() => ({ status: 200, body: '<html>maintenance</html>' }));
    const result = await run(['--url', url, '--out', dir, '--now', String(NOW)]);
    expect(result.status).toBe(1);
  });
});
