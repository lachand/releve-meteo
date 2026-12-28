import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

/*
 * Mises a jour de l'application Android. Le pont natif est simule par la page (`ReleveAndroid.appVersion`,
 * comme android-files.spec.ts simule `shareFile`) et la publication de l'APK par une capture reelle de
 * GitHub dont seules les notes changent. On verifie, dans un vrai navigateur : le bandeau, « Plus tard »
 * (qui tient apres un rechargement), le feuillet des reglages, et surtout ce qui ne doit PAS arriver :
 * aucune requete vers GitHub hors de l'application, aucune proposition quand les notes ne disent pas la
 * version. Le telechargement, l'ouverture dans le navigateur et l'installation ne se jouent que sur un
 * appareil.
 */

const APK_URL =
  'https://github.com/lachand/releve-meteo/releases/download/apk-latest/releve-debug.apk';
const BANNER = 'Une nouvelle version de l’application est disponible';

/** `channel` est ce que dit la variante construite : « direct » (l'APK de GitHub) ou « play » (Google Play). */
async function installApp(page: Page, versionCode: number, channel = 'direct'): Promise<void> {
  await page.addInitScript(
    ({ code, installChannel }) => {
      Object.defineProperty(window, 'ReleveAndroid', {
        configurable: true,
        value: {
          appVersion: () =>
            JSON.stringify({
              versionCode: code,
              versionName: `0.1.${code}`,
              channel: installChannel,
            }),
        },
      });
    },
    { code: versionCode, installChannel: channel },
  );
}

function githubRequests(page: Page): { readonly count: () => number } {
  let count = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === 'api.github.com') {
      count += 1;
    }
  });
  return { count: () => count };
}

async function violations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations.map(
    (v) =>
      `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes
        .slice(0, 4)
        .map((n) => n.target.join(' '))
        .join(' ; ')}`,
  );
}

test('dans l’application, propose la version plus récente ; « Plus tard » la masque, même après un rechargement', async ({
  page,
}) => {
  await installApp(page, 12);
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);

  const banner = page.getByRole('status').filter({ hasText: BANNER });
  await expect(banner).toContainText('0.1.14 (vous avez la 0.1.12)');
  await expect(banner.getByRole('link', { name: 'Télécharger' })).toHaveAttribute('href', APK_URL);

  await banner.getByRole('button', { name: 'Plus tard' }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeFocused();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: BANNER })).toHaveCount(0);

  // « Plus tard » ne cache pas la mise a jour elle-meme : les reglages la disent toujours.
  await page.getByRole('button', { name: 'Réglages' }).click();
  const panel = page.getByRole('region', { name: 'Application Android' });
  await expect(panel).toContainText('Version installée : 0.1.12');
  await expect(panel).toContainText('Version plus récente publiée : 0.1.14');
  await expect(panel).toContainText('commit 920bf07');
  await expect(panel.getByRole('link', { name: 'Télécharger l’APK' })).toHaveAttribute(
    'href',
    APK_URL,
  );
  // L'empreinte est celle que GitHub calcule sur la piece, jamais reconstituee ici.
  await panel.getByText('Empreinte SHA-256 de l’APK').click();
  await expect(panel.locator('code')).toHaveText(
    'b599476795ffd930857b491ed196848f2a716a150d0acec11d9bd5622b823cec',
  );
});

test('une seule requête à GitHub tant que la copie gardée a moins de six heures', async ({
  page,
}) => {
  const requests = githubRequests(page);
  await installApp(page, 12);
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  await expect(page.getByRole('status').filter({ hasText: BANNER })).toBeVisible();
  expect(requests.count()).toBe(1);

  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: BANNER })).toBeVisible();
  expect(requests.count()).toBe(1);
});

test('ne demande rien à GitHub et ne propose rien hors de l’application Android', async ({
  page,
}) => {
  const requests = githubRequests(page);
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByRole('region', { name: 'Veille en arrière-plan' })).toBeVisible();
  expect(requests.count()).toBe(0);
  await expect(page.getByText(BANNER)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Application Android' })).toHaveCount(0);
});

test('dans la version de Google Play : aucune requête à GitHub, aucune offre, aucun lien vers un fichier', async ({
  page,
}) => {
  const requests = githubRequests(page);
  await installApp(page, 12, 'play');
  // Une publication plus recente existe : la version de Google Play ne doit ni la lire ni la proposer.
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(BANNER)).toHaveCount(0);

  await page.getByRole('button', { name: 'Réglages' }).click();
  const panel = page.getByRole('region', { name: 'Application Android' });
  await expect(panel).toContainText('Version installée : 0.1.12');
  await expect(panel).toContainText('Google Play');
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(panel.getByRole('button')).toHaveCount(0);
  await expect(panel).not.toContainText(/GitHub|APK|SHA-256/);
  await expect(page.locator('a[href*="releve-debug.apk"]')).toHaveCount(0);
  expect(requests.count()).toBe(0);
  expect(await violations(page)).toEqual([]);
});

test('sans canal dit par l’application : rien n’est lu ni proposé', async ({ page }) => {
  const requests = githubRequests(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { appVersion: () => JSON.stringify({ versionCode: 12, versionName: '0.1.12' }) },
    });
  });
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByRole('region', { name: 'Veille en arrière-plan' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Application Android' })).toHaveCount(0);
  await expect(page.getByText(BANNER)).toHaveCount(0);
  expect(requests.count()).toBe(0);
});

test('ne propose rien quand la version installée est la dernière', async ({ page }) => {
  await installApp(page, 14);
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const panel = page.getByRole('region', { name: 'Application Android' });
  await expect(panel).toContainText('Aucune version plus récente n’est publiée.');
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(page.getByText(BANNER)).toHaveCount(0);
});

test('ne dit pas « à jour » quand les notes de la publication ne disent pas la version', async ({
  page,
}) => {
  await installApp(page, 12);
  await stubApis(page, { apkRelease: { versionCode: null } });
  await page.goto(LYON_URL);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const panel = page.getByRole('region', { name: 'Application Android' });
  await expect(panel).toContainText('La publication ne dit pas sa version : rien n’est proposé.');
  await expect(panel).not.toContainText(/à jour/i);
  await expect(page.getByText(BANNER)).toHaveCount(0);
});

test('dit l’échec quand GitHub ne répond pas, sans rien proposer', async ({ page }) => {
  await installApp(page, 12);
  // Sans l'option, la publication repond 404 : ni copie gardee, ni version lisible.
  await stubApis(page);
  await page.goto(LYON_URL);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const panel = page.getByRole('region', { name: 'Application Android' });
  await expect(panel).toContainText('Vérification impossible');
  await expect(page.getByText(BANNER)).toHaveCount(0);
});

test('« Vérifier maintenant » relit la publication sans attendre', async ({ page }) => {
  const requests = githubRequests(page);
  await installApp(page, 12);
  await stubApis(page, { apkRelease: { versionCode: 12 } });
  await page.goto(LYON_URL);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const panel = page.getByRole('region', { name: 'Application Android' });
  await expect(panel).toContainText('Aucune version plus récente n’est publiée.');
  expect(requests.count()).toBe(1);

  await panel.getByRole('button', { name: 'Vérifier maintenant' }).click();
  await expect.poll(() => requests.count()).toBe(2);
});

test('les commandes du bandeau ont une cible d’au moins 44 px', async ({ page }) => {
  await installApp(page, 12);
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  const banner = page.getByRole('status').filter({ hasText: BANNER });
  await expect(banner).toBeVisible();
  for (const control of [
    banner.getByRole('button', { name: 'Plus tard' }),
    banner.getByRole('link', { name: 'Télécharger' }),
  ]) {
    const box = await control.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(43.5);
  }
});

test('le bandeau ne décale rien : il est posé au-dessus du contenu', async ({ page }) => {
  await installApp(page, 12);
  await stubApis(page, { apkRelease: { versionCode: 14 } });
  await page.goto(LYON_URL);
  const title = page.getByRole('heading', { level: 1, name: 'Lyon' });
  await expect(title).toBeVisible();
  const before = await title.boundingBox();
  await expect(page.getByRole('status').filter({ hasText: BANNER })).toBeVisible();
  const after = await title.boundingBox();
  expect(after?.y).toBe(before?.y);
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : bandeau et feuillet de mise à jour, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await installApp(page, 12);
    await stubApis(page, { apkRelease: { versionCode: 14 } });
    await page.goto(LYON_URL);
    await expect(page.getByRole('status').filter({ hasText: BANNER })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await violations(page)).toEqual([]);

    await page.getByRole('button', { name: 'Réglages' }).click();
    const panel = page.getByRole('region', { name: 'Application Android' });
    await expect(panel).toContainText('Version plus récente publiée');
    await panel.getByText('Empreinte SHA-256 de l’APK').click();
    expect(await violations(page)).toEqual([]);
  });
}
