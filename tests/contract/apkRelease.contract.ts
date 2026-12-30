import { describe, it } from 'vitest';
import {
  APK_DOWNLOAD_URL,
  APK_RELEASE_URL,
  mapApkRelease,
} from '../../src/data/clients/apkRelease';
import { BROKEN, UNREACHABLE, check, expectOk, expectSameShape, note } from './support';

/*
 * La publication de l'APK (GitHub), que l'application Android lit pour proposer ses mises a jour.
 * Deux choses peuvent casser sans qu'aucun autre test ne le voie : GitHub change la forme de sa reponse
 * (l'empreinte `digest` en particulier est recente), ou le lien fixe de telechargement ne sert plus un
 * fichier (publication repassee en brouillon : il repond 404 sans que l'API ne le dise).
 */

const SOURCE = 'publication de l’APK (GitHub)';

/** Un APK de debug de Releve pese environ 6 Mo (le script de publication refuse moins de 1 Mo). */
const MIN_BYTES = 1_000_000;

/**
 * La reponse brute, par la meme requete que l'application (un GET sans parametre). Sans compte, GitHub
 * limite a 60 requetes par heure et par adresse, et les machines de la CI en partagent : quand la CI
 * fournit son jeton, il ne sert qu'a sortir de ce quota (la reponse d'une publication publique ne change
 * pas) ; sans lui, un quota epuise est dit injoignable, pas contrat rompu.
 */
async function liveRelease(): Promise<unknown> {
  const token = process.env.GITHUB_TOKEN;
  const headers: Record<string, string> =
    token !== undefined && token !== '' ? { Authorization: `Bearer ${token}` } : {};
  let response: Response;
  try {
    response = await fetch(APK_RELEASE_URL, { headers, signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    throw new Error(
      `${UNREACHABLE} ${SOURCE} : ${error instanceof Error ? error.message : 'réseau'}`,
    );
  }
  const quotaSpent =
    (response.status === 403 || response.status === 429) &&
    response.headers.get('x-ratelimit-remaining') === '0';
  if (quotaSpent || response.status === 429 || response.status >= 500) {
    throw new Error(
      `${UNREACHABLE} ${SOURCE} : HTTP ${response.status}${quotaSpent ? ' (quota sans compte épuisé)' : ''}`,
    );
  }
  if (!response.ok) {
    throw new Error(`${BROKEN} ${SOURCE} : HTTP ${response.status}`);
  }
  try {
    return JSON.parse(await response.text()) as unknown;
  } catch {
    throw new Error(`${BROKEN} ${SOURCE} : JSON illisible`);
  }
}

/** Les premiers octets que sert le lien fixe, ou un echec etiquete. Un intervalle : aucune APK entiere n'est telechargee. */
async function firstBytesOfDownload(): Promise<{ status: number; bytes: Uint8Array }> {
  let response: Response;
  try {
    response = await fetch(APK_DOWNLOAD_URL, {
      headers: { Range: 'bytes=0-1023' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new Error(
      `${UNREACHABLE} ${SOURCE}, lien de téléchargement : ${error instanceof Error ? error.message : 'réseau'}`,
    );
  }
  if (response.status === 429 || response.status >= 500) {
    throw new Error(`${UNREACHABLE} ${SOURCE}, lien de téléchargement : HTTP ${response.status}`);
  }
  if (response.status !== 200 && response.status !== 206) {
    throw new Error(`${BROKEN} ${SOURCE}, lien de téléchargement : HTTP ${response.status}`);
  }
  const reader = response.body?.getReader();
  check(SOURCE, reader !== undefined, 'le lien de téléchargement ne sert aucun contenu');
  const first = await reader?.read();
  // Un serveur qui ignore l'intervalle repond 200 avec tout le fichier : on s'arrete au premier morceau.
  await reader?.cancel();
  return { status: response.status, bytes: first?.value ?? new Uint8Array() };
}

describe('GitHub : publication de l’APK (mises à jour de l’application Android)', () => {
  it('donne la dernière APK, avec son empreinte, et son lien fixe sert un fichier', async () => {
    const raw = await liveRelease();
    expectSameShape(SOURCE, raw, 'github-release-apk-latest.json');
    const release = expectOk(`${SOURCE} (lecture)`, mapApkRelease(raw));

    // L'empreinte vient de GitHub (`digest`) : sans elle, l'application ne montre aucune empreinte, et le dit.
    check(SOURCE, release.sha256 !== null, 'GitHub ne donne plus l’empreinte (digest) de la pièce');
    check(
      SOURCE,
      release.sizeBytes !== null && release.sizeBytes > MIN_BYTES,
      `pièce de ${String(release.sizeBytes)} octets : vide ou tronquée`,
    );
    check(SOURCE, release.uploadedAtUtcMs !== null, 'la date d’envoi de la pièce est illisible');

    // Le lien fixe de l'application sert un fichier ZIP (une APK en est un), pas une page d'erreur.
    const { status, bytes } = await firstBytesOfDownload();
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;
    check(SOURCE, isZip, `le lien de téléchargement (HTTP ${status}) ne sert pas un fichier ZIP`);

    // Les notes disent la version depuis la mise a jour de scripts/publish-apk.sh ; une publication faite
    // avant elle ne la dit pas, et l'application ne propose alors rien. On le constate, sans l'exiger :
    // l'exiger ici ferait echouer ce controle tant qu'aucune APK n'a ete publiee avec les nouvelles notes.
    note(
      release.published === null
        ? `${SOURCE} : les notes ne disent pas encore la version (publication antérieure aux mises à jour dans l’application).`
        : `${SOURCE} : version ${release.published.version.name} (n° ${release.published.version.code}), commit ${release.published.commit ?? 'non dit'}, ${String(release.sizeBytes)} octets.`,
    );
  });
});
