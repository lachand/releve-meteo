import { parseApkNotes, parseAssetDigest } from '../../domain/apkUpdate';
import type { PublishedApk } from '../../domain/apkUpdate';
import { request } from './http';
import type { HttpResult } from './http';

/*
 * La derniere APK publiee, lue dans la pre-publication « apk-latest » du depot : l'API publique de
 * GitHub (sans compte, CORS ouvert), une seule requete GET sans parametre ni en-tete d'identification.
 * Rien de ce qui est propre a l'utilisateur n'y figure : ni lieu, ni identifiant, ni version installee
 * (la comparaison se fait ici, sur l'appareil). Sans compte, GitHub limite a 60 requetes par heure et
 * par adresse : la couche donnees garde la reponse six heures (CACHE_TTL_MS.apkRelease).
 */

export const APK_RELEASE_URL =
  'https://api.github.com/repos/lachand/releve-meteo/releases/tags/apk-latest';

/**
 * Le lien direct de l'APK, fixe : la page ne suit jamais une adresse lue dans une reponse. L'application
 * l'ouvre dans le navigateur du telephone (la WebView ne telecharge rien), qui la telecharge.
 */
export const APK_DOWNLOAD_URL =
  'https://github.com/lachand/releve-meteo/releases/download/apk-latest/releve-debug.apk';

const TAG = 'apk-latest';
const ASSET = 'releve-debug.apk';

/** Ce que la publication dit de la derniere APK. */
export interface ApkRelease {
  /** La version et le commit dits par les notes, ou null quand elles ne disent pas la version. */
  readonly published: PublishedApk | null;
  /** Empreinte SHA-256 calculee par GitHub sur la piece, ou null. */
  readonly sha256: string | null;
  readonly sizeBytes: number | null;
  /** Heure de l'envoi de la piece, epoch ms, ou null. */
  readonly uploadedAtUtcMs: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function malformed(detail: string): HttpResult<never> {
  return { ok: false, failure: { kind: 'malformed', detail: `apkRelease : ${detail}` } };
}

/**
 * Reponse de GitHub vers ce que l'application en retient. Une reponse qui n'est pas la publication
 * d'APK attendue (autre tag, brouillon, piece absente ou pas encore envoyee) est un echec : la copie
 * gardee sur l'appareil prend le relais. Des notes sans version ne sont pas un echec : la publication
 * existe, simplement elle ne propose rien (`published` est null).
 */
export function mapApkRelease(raw: unknown): HttpResult<ApkRelease> {
  if (!isRecord(raw)) {
    return malformed('reponse illisible');
  }
  if (raw.tag_name !== TAG) {
    return malformed(`la publication n'est pas ${TAG}`);
  }
  if (raw.draft !== false) {
    return malformed('la publication est un brouillon');
  }
  const assets: unknown[] = Array.isArray(raw.assets) ? raw.assets : [];
  const asset = assets.find(
    (entry): entry is Record<string, unknown> =>
      isRecord(entry) && entry.name === ASSET && entry.state === 'uploaded',
  );
  if (asset === undefined) {
    return malformed(`pas de piece ${ASSET} envoyee`);
  }
  const uploadedAt = typeof asset.updated_at === 'string' ? Date.parse(asset.updated_at) : NaN;
  return {
    ok: true,
    value: {
      published: parseApkNotes(raw.body),
      sha256: parseAssetDigest(asset.digest),
      sizeBytes:
        typeof asset.size === 'number' && Number.isFinite(asset.size) && asset.size > 0
          ? asset.size
          : null,
      uploadedAtUtcMs: Number.isFinite(uploadedAt) ? uploadedAt : null,
    },
  };
}

export async function fetchApkRelease(): Promise<HttpResult<ApkRelease>> {
  const result = await request<unknown>(APK_RELEASE_URL, { retries: 1 });
  return result.ok ? mapApkRelease(result.value) : result;
}
