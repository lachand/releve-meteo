import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, openLyon, tabByLabel, test } from './fixtures';

/*
 * L'application Android est une WebView : elle ne telecharge pas un lien `download` et n'a pas de
 * partage de fichier, mais elle expose `ReleveAndroid.shareFile` (feuille de partage d'Android). Ici
 * le pont est simule par la page : on verifie, dans un vrai navigateur et avec de vrais fichiers
 * (l'image dessinee sur un canevas, la sauvegarde), que la page remet le bon contenu au pont, ne
 * telecharge rien, et ne dit pas « enregistree » ce qui n'a fait qu'ouvrir une feuille de partage.
 * Ce qui se passe ensuite (la feuille, l'application choisie) ne se joue que sur un appareil.
 */

interface Shared {
  readonly name: string;
  readonly type: string;
  readonly base64: string;
  readonly title: string;
}

type Shell = { __shared?: Shared[] };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const shell = window as unknown as Shell;
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: {
        shareFile(name: string, type: string, base64: string, title: string): boolean {
          shell.__shared = [...(shell.__shared ?? []), { name, type, base64, title }];
          return true;
        },
      },
    });
  });
  await stubApis(page);
});

function trackDownloads(page: Page): { readonly count: () => number } {
  let downloads = 0;
  page.on('download', () => {
    downloads += 1;
  });
  return { count: () => downloads };
}

async function sharedFiles(page: Page): Promise<readonly Shared[]> {
  return page.evaluate(() => (window as unknown as Shell).__shared ?? []);
}

test('dans l’application Android, l’image du bilan est remise au pont, sans téléchargement', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Image : le dessin est vérifié sous Chromium');
  const downloads = trackDownloads(page);
  await openLyon(page);
  await tabByLabel(page, 'Fiabilité').click();
  await expect(page.getByRole('listitem').first()).toContainText(/Mesuré à Lyon \/ Bron/, {
    timeout: 15000,
  });

  await page.getByRole('button', { name: 'Enregistrer l’image' }).click();
  await expect(page.getByText('Choisissez où envoyer l’image.')).toBeAttached();
  // La page ignore ce que l'utilisateur fera dans la feuille : elle ne dit ni enregistrée ni partagée.
  await expect(page.getByText('Image enregistrée.')).toHaveCount(0);
  await expect(page.getByText('Image partagée.')).toHaveCount(0);

  const files = await sharedFiles(page);
  expect(files).toHaveLength(1);
  const [file] = files as readonly [Shared];
  expect(file.name).toMatch(/^releve-fiabilite-lyon-\d{4}-\d{2}-\d{2}\.png$/);
  expect(file.type).toBe('image/png');
  expect(file.title).toBe('Lyon');
  // Le contenu est bien l'image : signature PNG, puis largeur et hauteur de l'en-tete IHDR.
  const bytes = Buffer.from(file.base64, 'base64');
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(bytes.readUInt32BE(16)).toBe(1080);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(500);
  expect(downloads.count()).toBe(0);
});

test('dans l’application Android, le tableau CSV est remis au pont, sans téléchargement', async ({
  page,
}) => {
  const downloads = trackDownloads(page);
  await stubApis(page);
  await page.goto(`${LYON_URL}&vue=heures`);
  await expect(
    page.getByRole('region', { name: 'Prévision heure par heure sur 72 heures' }),
  ).toBeVisible({ timeout: 20000 });

  await page
    .getByRole('button', { name: 'Enregistrer en CSV : relevé horaire sur 72 heures' })
    .click();
  await expect(page.getByText('Choisissez où envoyer le tableau.')).toBeAttached();
  // La page ignore ce que l'utilisateur fera dans la feuille : elle ne dit ni enregistré ni partagé.
  await expect(page.getByText('Tableau enregistré.')).toHaveCount(0);
  await expect(page.getByText('Tableau partagé.')).toHaveCount(0);

  const files = await sharedFiles(page);
  expect(files).toHaveLength(1);
  const [file] = files as readonly [Shared];
  expect(file.name).toBe('releve-horaire-lyon-2026-09-28.csv');
  // « text/csv » seul : le pont d'Android reconnait ce type exact et ne le rend pas neutre.
  expect(file.type).toBe('text/csv');
  expect(file.title).toBe('Lyon');
  // Le contenu est bien le tableau : le BOM d'UTF-8, puis l'attribution avant les donnees.
  const bytes = Buffer.from(file.base64, 'base64');
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = bytes.toString('utf8');
  expect(text.indexOf('Open-Meteo.com (https://open-meteo.com/)')).toBeGreaterThan(0);
  expect(text.indexOf('Open-Meteo.com')).toBeLessThan(text.indexOf('heure,temps,code_wmo,'));
  expect(downloads.count()).toBe(0);
});

test('dans l’application Android, la sauvegarde est remise au pont, sans téléchargement', async ({
  page,
}) => {
  const downloads = trackDownloads(page);
  await openLyon(page);
  await page.getByRole('button', { name: 'Ajouter aux favoris' }).click();
  await expect(page.getByRole('button', { name: 'Retirer des favoris' })).toBeVisible();

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Exporter mes données' }).click();
  await expect(page.getByText('Choisissez où garder la sauvegarde.')).toBeVisible();
  await expect(page.getByText('Sauvegarde exportée.')).toHaveCount(0);

  const files = await sharedFiles(page);
  expect(files).toHaveLength(1);
  const [file] = files as readonly [Shared];
  expect(file.name).toMatch(/^releve-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
  expect(file.type).toBe('application/json');
  const saved = JSON.parse(Buffer.from(file.base64, 'base64').toString('utf8')) as {
    app: string;
    preferences: { favourites: { name: string }[]; apiKeys?: unknown };
  };
  expect(saved.app).toBe('releve-meteo');
  expect(saved.preferences.favourites.map((favourite) => favourite.name)).toContain('Lyon');
  // Les cles d'API ne sortent jamais, par le pont non plus.
  expect(saved.preferences.apiKeys).toBeUndefined();
  expect(downloads.count()).toBe(0);
});
