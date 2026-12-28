import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';
import { AVALANCHE_API_URL, buildAvalancheUrl } from '../../src/data/clients/avalanche';
import { BROKEN, UNREACHABLE, check, note } from './support';

/*
 * Bulletin d'avalanche de Meteo-France (K2) : ce que l'on peut verifier SANS cle, donc chaque semaine et
 * hors saison sans jamais passer au rouge a tort. Deux contrats :
 *
 * 1. La porte de l'API : un navigateur doit pouvoir y envoyer l'en-tete `apikey` (requete de controle
 *    OPTIONS acceptee, `apikey` permis) et lire un refus (l'en-tete CORS est present meme sur une
 *    erreur). Sans cela, l'application prendrait un refus de cle pour une panne de reseau, ou ne pourrait
 *    plus appeler le service du tout.
 * 2. Les contours des massifs livres avec l'application (public/data/massifs-bra.json) sont toujours ceux
 *    que Meteo-France publie : l'empreinte SHA-1 de l'original, gardee dans le fichier, est comparee a
 *    celle que data.gouv.fr publie aujourd'hui (rien n'est telecharge). Si elle change, on relance
 *    `scripts/generate-massifs.py` et on relit le diff.
 *
 * La lecture d'un vrai bulletin (qui demande une cle, et une saison) est dans avalancheKeyed.contract.ts.
 */

const SOURCE = 'bulletin d’avalanche (API de Météo-France)';
const OUTLINES_SOURCE = 'contours des massifs (data.gouv.fr)';
const DATASET_URL = 'https://www.data.gouv.fr/api/1/datasets/archive-des-bulletins-avalanches/';
const OUTLINES_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'public',
  'data',
  'massifs-bra.json',
);

/** Une reponse, ou un echec etiquete « injoignable » (reseau, delai) : rien n'a pu etre verifie. */
async function fetchLabelled(
  source: string,
  url: string,
  init: NonNullable<Parameters<typeof fetch>[1]> = {},
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    throw new Error(
      `${UNREACHABLE} ${source} : ${error instanceof Error ? error.message : 'réseau'}`,
    );
  }
}

function unreachableStatus(response: Response): boolean {
  return response.status === 429 || response.status >= 500;
}

describe('Météo-France : bulletin d’avalanche, la porte de l’API (sans clé)', () => {
  it('accepte la requête de contrôle d’un navigateur pour l’en-tête apikey, et laisse lire un refus', async () => {
    const url = buildAvalancheUrl(3);

    // La requete de controle qu'un navigateur envoie avant un GET portant un en-tete a lui.
    const preflight = await fetchLabelled(SOURCE, url, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://exemple.invalid',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'apikey',
      },
    });
    if (unreachableStatus(preflight)) {
      throw new Error(`${UNREACHABLE} ${SOURCE} : requête de contrôle, HTTP ${preflight.status}`);
    }
    check(
      SOURCE,
      preflight.status >= 200 && preflight.status < 300,
      `la requête de contrôle (OPTIONS) répond HTTP ${preflight.status}`,
    );
    const allowed = (preflight.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    check(
      SOURCE,
      allowed.split(',').some((name) => name.trim() === 'apikey'),
      `l'en-tête apikey n'est plus permis (Access-Control-Allow-Headers : « ${allowed} »)`,
    );
    const origin = preflight.headers.get('access-control-allow-origin');
    check(
      SOURCE,
      origin === '*' || origin === 'https://exemple.invalid',
      `l'origine n'est plus permise (Access-Control-Allow-Origin : « ${origin ?? 'absent'} »)`,
    );

    // Une demande sans cle : refusee en JSON, avec l'en-tete CORS qui permet a la page de lire le refus.
    const refused = await fetchLabelled(SOURCE, url, {
      headers: { Origin: 'https://exemple.invalid' },
    });
    if (unreachableStatus(refused)) {
      throw new Error(`${UNREACHABLE} ${SOURCE} : HTTP ${refused.status}`);
    }
    check(
      SOURCE,
      refused.headers.get('access-control-allow-origin') !== null,
      `la réponse HTTP ${refused.status} n'a plus l'en-tête CORS : la page ne pourrait pas lire un refus de clé`,
    );
    if (refused.status === 401) {
      const body = (await refused.text()).trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new Error(`${BROKEN} ${SOURCE} : le refus (401) n'est plus du JSON`);
      }
      check(
        SOURCE,
        typeof parsed === 'object' &&
          parsed !== null &&
          typeof (parsed as { message?: unknown }).message === 'string',
        'le refus (401) n’a plus de champ « message »',
      );
      note(`${SOURCE} : refuse une demande sans clé en 401 (JSON), l'en-tête apikey est permis.`);
      return;
    }
    // Une autre reponse sans cle n'est pas une rupture : l'application n'en depend pas. Mais ni une erreur
    // du client (403, 404 : l'adresse a change) ni un bulletin servi sans cle ne passent en silence.
    check(
      SOURCE,
      refused.status === 200,
      `une demande sans clé répond HTTP ${refused.status} (401 attendu : l'adresse du service a peut-être changé)`,
    );
    note(`${SOURCE} : répond sans clé (HTTP 200), l'accès n'exigerait plus de clé.`);
  });
});

describe('data.gouv.fr : contours officiels des massifs', () => {
  it('le fichier livré avec l’application porte l’empreinte que Météo-France publie encore', async () => {
    const shipped = JSON.parse(readFileSync(OUTLINES_FILE, 'utf8')) as {
      sourceUrl?: unknown;
      sourceSha1?: unknown;
      depositedAt?: unknown;
    };
    check(
      OUTLINES_SOURCE,
      typeof shipped.sourceSha1 === 'string' && /^[0-9a-f]{40}$/.test(shipped.sourceSha1),
      'le fichier livré ne porte pas l’empreinte SHA-1 de son original',
    );
    const resourceId = /\/r\/([0-9a-f-]{36})$/.exec(String(shipped.sourceUrl))?.[1];
    check(OUTLINES_SOURCE, resourceId !== undefined, 'le fichier livré ne dit pas sa ressource');

    const response = await fetchLabelled(OUTLINES_SOURCE, DATASET_URL);
    if (unreachableStatus(response)) {
      throw new Error(`${UNREACHABLE} ${OUTLINES_SOURCE} : HTTP ${response.status}`);
    }
    check(OUTLINES_SOURCE, response.ok, `la description du jeu répond HTTP ${response.status}`);
    const dataset = (await response.json()) as {
      resources?: { id?: string; checksum?: { type?: string; value?: string } | null }[];
    };
    const resource = dataset.resources?.find((candidate) => candidate.id === resourceId);
    check(
      OUTLINES_SOURCE,
      resource !== undefined,
      'la ressource des contours n’est plus dans le jeu « Archive des Bulletins Avalanches »',
    );
    const checksum = resource?.checksum;
    check(
      OUTLINES_SOURCE,
      checksum?.type === 'sha1' && typeof checksum.value === 'string',
      'data.gouv.fr ne publie plus l’empreinte SHA-1 de la ressource',
    );
    check(
      OUTLINES_SOURCE,
      checksum?.value === shipped.sourceSha1,
      `les contours publiés ont changé (empreinte ${String(checksum?.value)}, livrée ${String(shipped.sourceSha1)}) : relancer scripts/generate-massifs.py et relire le diff`,
    );
    note(
      `${OUTLINES_SOURCE} : empreinte ${String(shipped.sourceSha1).slice(0, 10)} identique à celle publiée (déposé le ${String(shipped.depositedAt)}) ; adresse du service : ${AVALANCHE_API_URL}.`,
    );
  });
});
