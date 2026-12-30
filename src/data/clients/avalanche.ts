import { SLOPE_ORIENTATIONS, isAvalancheIndex } from '../../domain/avalanche';
import type {
  AvalancheBand,
  AvalancheBulletin,
  AvalancheIndex,
  AvalancheScope,
  SlopeFlags,
} from '../../domain/avalanche';
import { utcMsFromParisWall } from '../../domain/time';
import { requestText } from './http';
import type { HttpResult, RequestOptions } from './http';

/*
 * Bulletin d'estimation du risque d'avalanche (BRA) de Meteo-France, lu dans son API officielle avec la cle
 * personnelle et gratuite que l'utilisateur a saisie dans les reglages (portail-api.meteofrance.fr). Le
 * bucket ouvert de Meteo-France n'a pas le bulletin en vigueur : c'est une archive deposee le lendemain
 * (mesure le 2026-12-28, voir « Ecarts constates » du BACKLOG).
 *
 * La cle ne part que dans l'en-tete `apikey` de cette requete, vers ce seul service : jamais dans
 * l'adresse (qu'un journal pourrait garder), jamais dans un echec renvoye, jamais dans une cle de cache.
 * L'API repond avec `Access-Control-Allow-Headers: apikey` : un navigateur peut l'appeler directement.
 *
 * Le document est le meme XML que l'archive ouverte (`BULLETINS_NEIGE_AVALANCHE`). Eprouve le 28 decembre
 * 2026 avec une vraie cle : les 35 massifs repondent, et leur forme est celle de l'archive (capture dans
 * tests/fixtures/live/avalanche-bra-api-mont-blanc.xml, voir tests/fixtures/README.md). Les dates y sont
 * des heures murales de Paris sans fuseau.
 *
 * Regle de lecture : un champ de risque illisible refuse tout le bulletin. On ne montre jamais un risque
 * a moitie lu, ni un indice ramene a un risque faible par defaut : l'utilisateur est alors renvoye au
 * site de Meteo-France, ce qui est sur.
 */

export const AVALANCHE_API_URL = 'https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA';

export function buildAvalancheUrl(massifId: number): string {
  const url = new URL(AVALANCHE_API_URL);
  url.searchParams.set('id-massif', String(massifId));
  url.searchParams.set('format', 'xml');
  return url.toString();
}

function malformed(detail: string): HttpResult<never> {
  return { ok: false, failure: { kind: 'malformed', detail } };
}

function childElement(parent: Element | null, tag: string): Element | null {
  if (parent === null) {
    return null;
  }
  for (const element of Array.from(parent.children)) {
    if (element.tagName === tag) {
      return element;
    }
  }
  return null;
}

/** Le texte d'un element tel que publie (CDATA comprise), sans ses blancs de bout ; vide : `null`. */
function textOf(parent: Element | null, tag: string): string | null {
  const value = childElement(parent, tag)?.textContent?.trim() ?? '';
  return value === '' ? null : value;
}

function attributeOf(element: Element | null, name: string): string {
  return element?.getAttribute(name)?.trim() ?? '';
}

/** Un indice de 1 a 5 ecrit en chiffre, ou `null` : « 2.5 », « fort » ou vide ne valent rien. */
function indexOf(value: string): AvalancheIndex | null {
  const number = /^[1-5]$/.test(value) ? Number(value) : Number.NaN;
  return isAvalancheIndex(number) ? number : null;
}

function altitudeFrom(loc: string, symbol: '<' | '>', altitude: string): number | null {
  const match = (symbol === '<' ? /^<(\d{3,4})$/ : /^>(\d{3,4})$/).exec(loc);
  const threshold = match?.[1];
  if (threshold === undefined) {
    return null;
  }
  // L'altitude de la localisation et son attribut doivent dire la meme chose : sinon on ne tranche pas.
  return altitude === '' || altitude === threshold ? Number(threshold) : null;
}

/** Ou s'applique la tranche basse (RISQUE1) : sous une altitude, a l'est ou au sud ; tout le massif si seule. */
function lowerScope(loc: string, altitude: string, split: boolean): AvalancheScope {
  if (!split) {
    return loc === '' ? { kind: 'massif' } : { kind: 'unknown', raw: loc };
  }
  const below = altitudeFrom(loc, '<', altitude);
  if (below !== null) {
    return { kind: 'below', altitudeM: below };
  }
  return loc === 'E' || loc === 'S'
    ? { kind: 'direction', side: loc }
    : { kind: 'unknown', raw: loc };
}

/** Ou s'applique la tranche haute (RISQUE2) : au-dessus d'une altitude, a l'ouest ou au nord. */
function upperScope(loc: string, altitude: string): AvalancheScope {
  const above = altitudeFrom(loc, '>', altitude);
  if (above !== null) {
    return { kind: 'above', altitudeM: above };
  }
  return loc === 'O' || loc === 'N'
    ? { kind: 'direction', side: loc }
    : { kind: 'unknown', raw: loc };
}

/** `AAAA-MM-JJTHH:MM:SS` tel que publie si c'est une heure murale lisible, sinon `null`. */
function readableWall(value: string): string | null {
  return utcMsFromParisWall(value) === null ? null : value;
}

function readBands(risk: Element | null): HttpResult<readonly AvalancheBand[]> {
  const first = indexOf(attributeOf(risk, 'RISQUE1'));
  if (first === null) {
    return malformed('indice de risque illisible');
  }
  const secondText = attributeOf(risk, 'RISQUE2');
  const second = indexOf(secondText);
  if (secondText !== '' && second === null) {
    return malformed('indice de risque illisible');
  }
  const firstEvolutionText = attributeOf(risk, 'EVOLURISQUE1');
  const firstEvolution = indexOf(firstEvolutionText);
  const secondEvolutionText = attributeOf(risk, 'EVOLURISQUE2');
  const secondEvolution = indexOf(secondEvolutionText);
  if (
    (firstEvolutionText !== '' && firstEvolution === null) ||
    (secondEvolutionText !== '' && secondEvolution === null)
  ) {
    return malformed('évolution du risque illisible');
  }
  const altitude = attributeOf(risk, 'ALTITUDE');
  const bands: AvalancheBand[] = [
    {
      scope: lowerScope(attributeOf(risk, 'LOC1'), altitude, second !== null),
      index: first,
      evolution: firstEvolution,
    },
  ];
  if (second !== null) {
    bands.push({
      scope: upperScope(attributeOf(risk, 'LOC2'), altitude),
      index: second,
      evolution: secondEvolution,
    });
  }
  return { ok: true, value: bands };
}

function readSlopes(slope: Element | null): AvalancheBulletin['slopes'] {
  const flags = Object.fromEntries(
    SLOPE_ORIENTATIONS.map((orientation) => [
      orientation,
      attributeOf(slope, orientation) === 'true',
    ]),
  ) as SlopeFlags;
  const comment = attributeOf(slope, 'COMMENTAIRE');
  return {
    orientations: SLOPE_ORIENTATIONS.filter((orientation) => flags[orientation]),
    comment: comment === '' ? null : comment,
  };
}

/** La situation avalancheuse : son titre, puis son texte (le texte entier d'abord, moins le titre qu'il reprend). */
function readStability(stability: Element | null): AvalancheBulletin['stability'] {
  const title = textOf(stability, 'TITRE');
  const body = textOf(stability, 'TEXTESANSTITRE');
  if (body !== null) {
    return { title, text: body };
  }
  const full = textOf(stability, 'TEXTE');
  if (full === null) {
    return { title, text: null };
  }
  if (title !== null && full.startsWith(title)) {
    const rest = full.slice(title.length).trim();
    return { title, text: rest === '' ? null : rest };
  }
  return { title, text: full };
}

/**
 * Lit un bulletin d'avalanche (XML) et verifie qu'il est bien celui du massif demande. Un document qui n'est
 * pas un bulletin (page de portail, JSON d'erreur), le bulletin d'un autre massif, un indice ou une date
 * illisibles : `malformed`, jamais un bulletin par defaut.
 */
export function mapAvalanche(xml: string, massifId: number): HttpResult<AvalancheBulletin> {
  let document: Document;
  try {
    document = new DOMParser().parseFromString(xml, 'application/xml');
  } catch {
    return malformed('réponse illisible (XML)');
  }
  if (document.getElementsByTagName('parsererror').length > 0) {
    return malformed('réponse illisible (XML)');
  }
  const root = document.documentElement;
  if (root.tagName !== 'BULLETINS_NEIGE_AVALANCHE' || root.getAttribute('TYPEBULLETIN') !== 'BRA') {
    return malformed('ce document n’est pas un bulletin d’estimation du risque d’avalanche');
  }
  if (Number(root.getAttribute('ID')) !== massifId) {
    return malformed('bulletin d’un autre massif');
  }

  const issuedWall = readableWall(attributeOf(root, 'DATEBULLETIN'));
  if (issuedWall === null) {
    return malformed('date du bulletin illisible');
  }
  const ends = [attributeOf(root, 'DATEECHEANCE'), attributeOf(root, 'DATEVALIDITE')]
    .map((wall) => ({ wall, utcMs: utcMsFromParisWall(wall) }))
    .filter((end): end is { wall: string; utcMs: number } => end.utcMs !== null)
    .sort((a, b) => a.utcMs - b.utcMs);
  const validUntil = ends[0];
  if (validUntil === undefined) {
    return malformed('échéance du bulletin absente ou illisible');
  }

  const header = childElement(root, 'CARTOUCHERISQUE');
  const risk = childElement(header, 'RISQUE');
  const bands = readBands(risk);
  if (!bands.ok) {
    return bands;
  }
  const riskComment = attributeOf(risk, 'COMMENTAIRE');
  const nextDayWall = readableWall(attributeOf(risk, 'DATE_RISQUE_J2'));

  return {
    ok: true,
    value: {
      massifId,
      issuedWall,
      // `issuedWall` est lisible : `utcMsFromParisWall` ne rend pas `null` ici.
      issuedUtcMs: utcMsFromParisWall(issuedWall) as number,
      validUntilWall: validUntil.wall,
      validUntilUtcMs: validUntil.utcMs,
      amended: attributeOf(root, 'AMENDEMENT') === 'true',
      bands: bands.value,
      maxIndex: indexOf(attributeOf(risk, 'RISQUEMAXI')),
      riskComment: riskComment === '' ? null : riskComment,
      slopes: readSlopes(childElement(header, 'PENTE')),
      spontaneous: textOf(header, 'NATUREL'),
      triggered: textOf(header, 'ACCIDENTEL'),
      summary: textOf(header, 'RESUME'),
      nextDay: {
        dateWall: nextDayWall,
        maxIndex: indexOf(attributeOf(risk, 'RISQUEMAXIJ2')),
        label: textOf(header, 'RisqueJ2'),
        comment: textOf(header, 'CommentaireRisqueJ2'),
      },
      stability: readStability(childElement(root, 'STABILITE')),
      snowQuality: textOf(childElement(root, 'QUALITE'), 'TEXTE'),
      notice: textOf(header, 'AVIS'),
    },
  };
}

/**
 * Le bulletin en vigueur d'un massif. `apiKey` est la cle de l'utilisateur : elle part dans l'en-tete
 * `apikey` et nulle part ailleurs. Un 401 ou 403 (cle refusee) se lit avec `httpStatusOf` ; un 404, c'est
 * qu'il n'y a pas de bulletin pour ce massif en ce moment.
 */
export async function fetchAvalanche(
  massifId: number,
  apiKey: string,
  options: Omit<RequestOptions, 'headers'> = {},
): Promise<HttpResult<AvalancheBulletin>> {
  const result = await requestText(buildAvalancheUrl(massifId), {
    ...options,
    headers: { apikey: apiKey },
  });
  if (!result.ok) {
    return result;
  }
  return mapAvalanche(result.value, massifId);
}
