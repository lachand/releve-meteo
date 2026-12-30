import { VIGILANCE_PHENOMENA } from '../../domain/vigilance';
import type { VigilanceBulletin, VigilanceLevel, VigilancePeriod } from '../../domain/vigilance';
import { request, requestText } from './http';
import type { HttpResult } from './http';

/*
 * Vigilance meteorologique de Meteo-France, niveau departemental, lue dans le bucket public ou
 * Meteo-France depose ses bulletins officiels (stockage S3 d'OVH, sans cle, CORS ouvert ; verifie le
 * 2026-12-28 : bulletins de 06 h et 16 h a l'heure de Paris, plus des bulletins hors horaire quand la
 * situation change). L'API directe de Meteo-France exige une cle personnelle, et le jeu qu'Opendatasoft
 * republiait n'etait plus mis a jour depuis le 17 decembre 2026 : sa vigilance, presentee comme celle
 * du jour, avait onze jours.
 *
 * Le bucket range un dossier par bulletin : `data/vigilance/metropole/AAAA/MM/JJ/HHMMSS/` (jour et heure
 * UTC de generation), avec dans chaque dossier complet `CDP_CARTE_EXTERNE.json`, la carte de vigilance
 * de toute la France (environ 200 ko). Certains dossiers (vus les 8 et 9 decembre 2026) ne portent que
 * `CDP_TEXTES_VIGILANCE.json` : le dernier dossier n'est donc pas toujours celui de la carte. On liste le
 * jour sans delimiteur (requete S3 ListObjectsV2 : de 2 a 11 ko selon le nombre de bulletins du jour),
 * on prend le plus recent des dossiers dont la carte figure dans la liste (un fichier n'y figure qu'une
 * fois televerse en entier), puis on lit ce fichier. Un dossier est un instantane : son fichier ne
 * change plus, ce qui permet de le partager (voir `fetchBulletinDocument`).
 *
 * Un departement a deux domaines : son code INSEE, et son littoral (code suivi de « 10 ») pour
 * les vagues-submersion. Chaque phenomene porte des tranches de temps, chacune avec son niveau :
 * l'heure ou une vigilance commence est donc connue, pas seulement son niveau pour la journee.
 */

export const VIGILANCE_BUCKET_URL = 'https://meteofrance.s3.sbg.io.cloud.ovh.net';

const BULLETINS_ROOT = 'data/vigilance/metropole/';
const BULLETIN_FILE = 'CDP_CARTE_EXTERNE.json';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Un fichier de bulletin deja lu n'est pas relu avant ce delai, meme si son dossier est encore le dernier. */
export const VIGILANCE_DOWNLOAD_SHARE_MS = 60 * 60 * 1000;

/** « data/vigilance/metropole/2026/12/28/ » : le dossier d'un jour, en jour UTC comme le bucket. */
export function dayPrefix(utcMs: number): string {
  return `${BULLETINS_ROOT}${new Date(utcMs).toISOString().slice(0, 10).replace(/-/g, '/')}/`;
}

/** Les fichiers d'un jour du bucket : requete S3 (ListObjectsV2), sans delimiteur (un jour tient en une page). */
export function buildListUrl(utcMs: number): string {
  const url = new URL(`${VIGILANCE_BUCKET_URL}/`);
  url.searchParams.set('list-type', '2');
  url.searchParams.set('prefix', dayPrefix(utcMs));
  return url.toString();
}

/** Adresse du fichier de bulletin d'un dossier (`folder` : ce que rend `latestBulletinFolder`). */
export function buildBulletinUrl(folder: string): string {
  return `${VIGILANCE_BUCKET_URL}/${folder}${BULLETIN_FILE}`;
}

/**
 * Le plus recent des dossiers d'une liste de jour **dont la carte figure** (HHMMSS : l'ordre du texte est
 * l'ordre du temps), ou `null` pour un jour sans carte. Un dossier qui ne porte que les textes n'est pas
 * un bulletin lisible ici ; un fichier n'apparait dans la liste qu'une fois televerse en entier, ce qui
 * evite aussi de lire un dossier dont la carte arrive. Une page qui n'est pas une liste du bucket (portail
 * captif, page d'erreur servie en 200) et une liste tronquee (le dernier dossier pourrait manquer) sont
 * des echecs, pas des jours vides. Le service worker n'a pas de DOMParser : lecture par expression
 * reguliere.
 */
export function latestBulletinFolder(xml: string): HttpResult<string | null> {
  if (!xml.includes('<ListBucketResult')) {
    return { ok: false, failure: { kind: 'malformed', detail: 'liste de bulletins illisible' } };
  }
  if (/<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml)) {
    return { ok: false, failure: { kind: 'malformed', detail: 'liste de bulletins tronquee' } };
  }
  const mapKey = new RegExp(
    `<Key>([^<]*/(\\d{6})/)${BULLETIN_FILE.replace(/\./g, '\\.')}</Key>`,
    'g',
  );
  let latest: { readonly name: string; readonly folder: string } | null = null;
  for (const match of xml.matchAll(mapKey)) {
    const folder = match[1] ?? '';
    const name = match[2] ?? '';
    if (!folder.startsWith(BULLETINS_ROOT)) {
      continue;
    }
    if (latest === null || name > latest.name) {
      latest = { name, folder };
    }
  }
  return { ok: true, value: latest === null ? null : latest.folder };
}

function record(value: unknown): Readonly<Record<string, unknown>> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}

function isLevel(value: unknown): value is VigilanceLevel {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function parseTime(value: unknown): number | null {
  if (typeof value !== 'string') {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** Les identifiants de phenomene du bulletin sont du texte (« 3 »), contrairement a l'ancien jeu. */
function phenomenonOf(value: unknown): VigilancePeriod['phenomenon'] | undefined {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? VIGILANCE_PHENOMENA[Number(value)]
    : undefined;
}

/**
 * Bulletin national vers bulletin d'un departement. Une tranche illisible est ecartee, jamais
 * completee ; un bulletin sans heure d'emission ou sans aucune tranche lisible pour le departement
 * est un echec (jamais un departement vert par defaut).
 */
export function mapVigilance(raw: unknown, department: string): HttpResult<VigilanceBulletin> {
  const echeances = record(record(raw)?.product)?.periods;
  if (!Array.isArray(echeances)) {
    return { ok: false, failure: { kind: 'malformed', detail: 'vigilance sans bulletin lisible' } };
  }
  const issuedUtcMs = parseTime(record(record(raw)?.meta)?.product_datetime);
  if (issuedUtcMs === null) {
    return { ok: false, failure: { kind: 'malformed', detail: "vigilance sans heure d'emission" } };
  }
  const periods: VigilancePeriod[] = [];
  for (const echeance of echeances as readonly unknown[]) {
    for (const domainRaw of list(record(record(echeance)?.timelaps)?.domain_ids)) {
      const domain = record(domainRaw);
      const id = domain?.domain_id;
      if (id !== department && id !== `${department}10`) {
        continue;
      }
      for (const phenomenonRaw of list(domain?.phenomenon_items)) {
        const item = record(phenomenonRaw);
        const phenomenon = phenomenonOf(item?.phenomenon_id);
        if (phenomenon === undefined) {
          continue;
        }
        for (const sliceRaw of list(item?.timelaps_items)) {
          const slice = record(sliceRaw);
          const level = slice?.color_id;
          const beginUtcMs = parseTime(slice?.begin_time);
          const endUtcMs = parseTime(slice?.end_time);
          if (!isLevel(level) || beginUtcMs === null || endUtcMs === null) {
            continue;
          }
          periods.push({ phenomenon, level, beginUtcMs, endUtcMs, coastal: id !== department });
        }
      }
    }
  }
  if (periods.length === 0) {
    return {
      ok: false,
      failure: { kind: 'malformed', detail: `vigilance sans periode lisible pour ${department}` },
    };
  }
  return { ok: true, value: { department, issuedUtcMs, periods } };
}

let shared: {
  readonly url: string;
  readonly at: number;
  readonly result: Promise<HttpResult<unknown>>;
} | null = null;

/**
 * Le fichier national du bulletin. Plusieurs departements (veille, widget, plusieurs lieux) lisent le
 * meme : un seul telechargement les sert tous, y compris pendant qu'il est en cours, tant que le dossier
 * est le meme et pendant VIGILANCE_DOWNLOAD_SHARE_MS au plus. Un echec n'est jamais partage.
 */
function fetchBulletinDocument(url: string, nowMs: number): Promise<HttpResult<unknown>> {
  if (shared !== null && shared.url === url && nowMs - shared.at < VIGILANCE_DOWNLOAD_SHARE_MS) {
    return shared.result;
  }
  const result: Promise<HttpResult<unknown>> = request<unknown>(url, { timeoutMs: 20000 }).then(
    (response) => {
      if (!response.ok && shared?.result === result) {
        shared = null;
      }
      return response;
    },
  );
  shared = { url, at: nowMs, result };
  return result;
}

/** Oublie le bulletin partage. Utilise par les tests. */
export function resetVigilanceDocumentForTests(): void {
  shared = null;
}

/**
 * Dossier du dernier bulletin a carte : celui d'aujourd'hui (jour UTC), sinon d'hier (juste apres minuit
 * UTC, avant le premier bulletin du jour). Rien des deux : echec, jamais un bulletin plus ancien presente
 * comme celui du jour.
 */
async function locateLatestFolder(nowMs: number): Promise<HttpResult<string>> {
  for (const day of [nowMs, nowMs - DAY_MS]) {
    const listing = await requestText(buildListUrl(day));
    if (!listing.ok) {
      return listing;
    }
    const folder = latestBulletinFolder(listing.value);
    if (!folder.ok) {
      return folder;
    }
    if (folder.value !== null) {
      return { ok: true, value: folder.value };
    }
  }
  return {
    ok: false,
    failure: {
      kind: 'malformed',
      detail: "aucun bulletin de vigilance publie aujourd'hui ni hier",
    },
  };
}

export async function fetchVigilance(
  department: string,
  nowMs: number = Date.now(),
): Promise<HttpResult<VigilanceBulletin>> {
  const folder = await locateLatestFolder(nowMs);
  if (!folder.ok) {
    return folder;
  }
  const document = await fetchBulletinDocument(buildBulletinUrl(folder.value), nowMs);
  return document.ok ? mapVigilance(document.value, department) : document;
}
