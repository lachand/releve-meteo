import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import releaseRaw from '../../../tests/fixtures/live/github-release-apk-latest.json?raw';
import { server } from '../../../tests/msw';
import { APK_DOWNLOAD_URL, APK_RELEASE_URL, fetchApkRelease, mapApkRelease } from './apkRelease';

/** La reponse reelle de GitHub du 28 decembre 2026 (sous-ensemble des champs, voir tests/fixtures/README.md). */
const CAPTURE = JSON.parse(releaseRaw) as Record<string, unknown> & {
  assets: Record<string, unknown>[];
};

function release(
  overrides: Record<string, unknown> = {},
  asset: Record<string, unknown> = {},
): unknown {
  const [first] = CAPTURE.assets;
  return { ...CAPTURE, ...overrides, assets: [{ ...first, ...asset }] };
}

function readFailure(raw: unknown): string {
  const result = mapApkRelease(raw);
  if (result.ok) {
    throw new Error('lecture acceptee a tort');
  }
  return result.failure.kind === 'malformed' ? result.failure.detail : result.failure.kind;
}

describe('mapApkRelease, reponse reelle du 28 decembre 2026', () => {
  it('lit la piece : empreinte de GitHub, taille et heure de l envoi', () => {
    const result = mapApkRelease(CAPTURE);
    expect(result).toEqual({
      ok: true,
      value: {
        // Les notes de ce jour ne disent pas encore la version : rien ne sera propose.
        published: null,
        sha256: 'b599476795ffd930857b491ed196848f2a716a150d0acec11d9bd5622b823cec',
        sizeBytes: 6127612,
        uploadedAtUtcMs: Date.UTC(2026, 11, 28, 8, 6, 4),
      },
    });
  });

  it('lit la version des notes quand elles la disent', () => {
    const notes =
      'APK de debug de Relevé, non signé pour la publication. Branche : main. Commit : 920bf07. ' +
      'Version : 0.1.14 (code 14). Remplacé par chaque nouvel envoi.';
    const result = mapApkRelease(release({ body: notes }));
    expect(result.ok && result.value.published).toEqual({
      version: { code: 14, name: '0.1.14' },
      commit: '920bf07',
    });
  });

  it('le lien de telechargement est fixe, jamais lu dans la reponse', () => {
    expect(APK_DOWNLOAD_URL).toBe(CAPTURE.assets[0]?.browser_download_url);
    const hijacked = mapApkRelease(
      release({}, { browser_download_url: 'https://example.invalid/autre.apk' }),
    );
    expect(hijacked.ok).toBe(true);
    expect(JSON.stringify(hijacked)).not.toContain('example.invalid');
  });
});

describe('mapApkRelease, reponses a refuser', () => {
  it('refuse ce qui n est pas un objet', () => {
    for (const raw of [null, undefined, 'x', 12, [], [CAPTURE]]) {
      expect(readFailure(raw)).toContain('illisible');
    }
  });

  it('refuse une autre publication, un brouillon ou une pre-publication sans etat', () => {
    expect(readFailure(release({ tag_name: 'v1.0' }))).toContain('apk-latest');
    expect(readFailure(release({ tag_name: undefined }))).toContain('apk-latest');
    expect(readFailure(release({ draft: true }))).toContain('brouillon');
    expect(readFailure(release({ draft: undefined }))).toContain('brouillon');
  });

  it('refuse une publication sans l APK, ou dont l APK n est pas encore envoyee', () => {
    expect(readFailure({ ...CAPTURE, assets: undefined })).toContain('pas de piece');
    expect(readFailure({ ...CAPTURE, assets: [] })).toContain('pas de piece');
    expect(readFailure({ ...CAPTURE, assets: [null, 'x'] })).toContain('pas de piece');
    expect(readFailure(release({}, { state: 'starter' }))).toContain('pas de piece');
    expect(readFailure(release({}, { name: 'autre.apk' }))).toContain('pas de piece');
  });

  it('une taille, une heure ou une empreinte absentes ou illisibles restent null', () => {
    for (const asset of [
      { size: undefined, updated_at: undefined, digest: undefined },
      { size: 0, updated_at: 'hier', digest: 'md5:abc' },
      { size: -4, updated_at: 12, digest: null },
      { size: 'gros', updated_at: '', digest: 7 },
    ]) {
      const result = mapApkRelease(release({}, asset));
      expect(result).toEqual({
        ok: true,
        value: { published: null, sha256: null, sizeBytes: null, uploadedAtUtcMs: null },
      });
    }
  });
});

describe('fetchApkRelease', () => {
  it('lit la publication, sans parametre ni en-tete d identification', async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    server.use(
      http.get(APK_RELEASE_URL, ({ request }) => {
        seen.push({ url: request.url, headers: Object.fromEntries(request.headers.entries()) });
        return HttpResponse.json(CAPTURE);
      }),
    );
    const result = await fetchApkRelease();
    expect(result.ok && result.value.sizeBytes).toBe(6127612);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(
      'https://api.github.com/repos/lachand/releve-meteo/releases/tags/apk-latest',
    );
    const names = Object.keys(seen[0]?.headers ?? {});
    expect(names).not.toContain('authorization');
    expect(names).not.toContain('cookie');
  });

  it('rend l echec quand GitHub refuse (limite de requetes sans compte, publication absente)', async () => {
    server.use(http.get(APK_RELEASE_URL, () => new HttpResponse(null, { status: 403 })));
    expect((await fetchApkRelease()).ok).toBe(false);
    server.use(http.get(APK_RELEASE_URL, () => new HttpResponse(null, { status: 404 })));
    expect((await fetchApkRelease()).ok).toBe(false);
  });

  it('rend l echec quand la reponse est lisible mais n est pas une publication d APK', async () => {
    server.use(http.get(APK_RELEASE_URL, () => HttpResponse.json({ message: 'Not Found' })));
    const result = await fetchApkRelease();
    expect(result.ok).toBe(false);
    expect(!result.ok && result.failure.kind).toBe('malformed');
  });
});
