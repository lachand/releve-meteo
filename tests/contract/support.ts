import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import type { HttpResult } from '../../src/data/clients/http';
import type { Station } from '../../src/domain/stations';
import type { Place } from '../../src/domain/types';
import { problemsAgainst, shapeOf } from './shape';

/*
 * Aides communes des controles de contrat : les services reels sont appeles par le code
 * reel de l'application (src/data/), pas par une copie. Un echec porte une etiquette qui
 * dit de quoi il s'agit, lue par le rapport du ticket :
 *   [injoignable]    le service ne repond pas ou refuse (reseau, delai, 5xx, 429) ;
 *   [contrat rompu]  il repond mais autrement (statut 4xx, JSON illisible, cle ou type change).
 */

export const UNREACHABLE = '[injoignable]';
export const BROKEN = '[contrat rompu]';

/** Lieu de reference : Lyon, ses sept modeles, sa station Lyon / Bron (07480). */
export const LYON: Place = {
  id: '45.7578:4.8320',
  name: 'Lyon',
  latitude: 45.7578,
  longitude: 4.832,
  elevation: 170,
  admin: 'Rhône',
  alias: null,
};

/** La station de reference de Lyon : Lyon / Bron (07480), telle que la liste des stations la donne. */
export const BRON: Station = {
  id: '07480',
  name: 'Lyon / Bron',
  latitude: 45.7167,
  longitude: 4.95,
  elevation: 200,
};

/** Point cotier, pour l'API marine (Lyon n'a pas de mer). */
export const MARSEILLE: Place = {
  id: '43.2965:5.3698',
  name: 'Marseille',
  latitude: 43.2965,
  longitude: 5.3698,
  elevation: 12,
  admin: 'Bouches-du-Rhône',
  alias: null,
};

/** Point cotier de la mer du Nord, ou la maree depasse quatre metres (Marseille n'en a presque pas). */
export const DUNKERQUE: Place = {
  id: '51.0343:2.3768',
  name: 'Dunkerque',
  latitude: 51.0343,
  longitude: 2.3768,
  elevation: 2,
  admin: 'Nord',
  alias: null,
};

const CAPTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'live');

/** Une capture figee de `tests/fixtures/live/`, lue telle quelle (JSON ou JSON compresse). */
export function capture(name: string): unknown {
  const file = readFileSync(join(CAPTURES, name));
  return JSON.parse((name.endsWith('.gz') ? gunzipSync(file) : file).toString('utf8')) as unknown;
}

/** Texte d'une capture non JSON (fichier CSV compresse). */
export function captureText(name: string): string {
  return gunzipSync(readFileSync(join(CAPTURES, name))).toString('utf8');
}

/** La valeur d'une reponse du client de l'application, ou un echec etiquete. */
export function expectOk<T>(source: string, result: HttpResult<T>): T {
  if (result.ok) {
    return result.value;
  }
  const { failure } = result;
  if (failure.kind === 'malformed') {
    throw new Error(`${BROKEN} ${source} : ${failure.detail}`);
  }
  const detail = failure.kind === 'server_error' ? `HTTP ${failure.status}` : failure.kind;
  throw new Error(`${UNREACHABLE} ${source} : ${detail}`);
}

/** Une condition de sens que le code de l'application suppose : sinon, contrat rompu. */
export function check(source: string, condition: boolean, detail: string): void {
  if (!condition) {
    throw new Error(`${BROKEN} ${source} : ${detail}`);
  }
}

/** La reponse du jour a la meme forme que la capture figee (cles et types, jamais les valeurs). */
export function expectSameShape(source: string, live: unknown, captureName: string): void {
  const problems = problemsAgainst(shapeOf(capture(captureName)), shapeOf(live));
  if (problems.length > 0) {
    const shown = problems.slice(0, 6).join(' ; ');
    const more = problems.length > 6 ? ` ; et ${problems.length - 6} autre(s)` : '';
    throw new Error(`${BROKEN} ${source} : forme changée depuis ${captureName} : ${shown}${more}`);
  }
}

/** Une ligne de constat : dans la console, et dans le resume du job quand il tourne en CI. */
export function note(line: string): void {
  console.log(line);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary !== undefined && summary !== '') {
    appendFileSync(summary, `${line}\n`);
  }
}

/** Au moins une valeur lue (jamais une serie entierement vide : une cle renommee la laisse vide, sans erreur). */
export function hasValue(values: readonly (number | null)[] | undefined): boolean {
  return values !== undefined && values.some((value) => value !== null);
}
