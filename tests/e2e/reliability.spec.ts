import { readFileSync } from 'node:fs';
import { stubApis } from './apiStub';
import { expect, openLyon, tabByLabel, test } from './fixtures';

test('l onglet Fiabilite nomme la station de reference une fois la verification chargee', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);

  await tabByLabel(page, 'Fiabilité').click();
  // Temperature et vent sont verifies contre la station la plus proche ;
  // le calcul (decompression, appariement) prend un instant reel.
  await expect(page.getByText(/mesures de la station Lyon \/ Bron/).first()).toBeVisible({
    timeout: 15000,
  });
});

test('la Fiabilite se replie sur la maille et l echeance quand la verification echoue', async ({
  page,
}) => {
  await stubApis(page, { failVerification: true });
  await openLyon(page);

  await tabByLabel(page, 'Fiabilité').click();
  await expect(page.getByRole('alert')).toContainText('Vérification indisponible', {
    timeout: 15000,
  });
});

test('Mon relevé garde vos mesures apres un rechargement et les range a part des modeles', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);

  await tabByLabel(page, 'Fiabilité').click();
  // Le feuillet est replié d'office : on l'ouvre, comme l'utilisateur.
  await page.getByRole('heading', { name: 'Mon relevé : vos mesures face aux modèles' }).click();
  const form = page.getByRole('form', { name: 'Nouvelle mesure' });
  await form.getByLabel('Maximum (°C)').fill('20,5');
  await form.getByLabel('Minimum (°C)').fill('10');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Mesuré par vous').first()).toBeVisible({ timeout: 15000 });

  // Rechargement : la mesure est gardee sur l'appareil, sans compte ni serveur.
  await page.reload();
  await tabByLabel(page, 'Fiabilité').click();
  // Le feuillet ouvert est retenu sur l'appareil : il se rouvre tout seul.
  await expect(page.getByText('20,5 / 10 °C').first()).toBeVisible({ timeout: 15000 });
  await page
    .getByRole('button', { name: /Supprimer la mesure du/ })
    .first()
    .click();
  await expect(page.getByText(/Aucune mesure saisie pour/)).toBeVisible();
});

test('le coup d’œil résume la fiabilité en cinq lignes, et chaque détail mène à son feuillet', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Fiabilité').click();

  const glance = page.getByRole('heading', { name: 'La fiabilité en un coup d’œil' });
  await expect(glance).toBeVisible();
  const rows = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /^Voir le détail/ }) });
  await expect(rows).toHaveCount(5);
  // Un appareil neuf : la confiance et l'audit attendent, et le disent en mots.
  await expect(rows.nth(3)).toContainText('En collecte');
  // Le dernier relevé, lui, nomme la station et ce que le modèle retenu donnait au même endroit.
  await expect(rows.nth(0)).toContainText(/Mesuré à Lyon \/ Bron/, { timeout: 15000 });

  // « Voir le détail » ouvre le feuillet replié, y défile pour de vrai et lui donne le focus.
  await rows.nth(4).getByRole('button', { name: 'Voir le détail : Choix du modèle' }).click();
  const heading = page.getByRole('heading', { name: 'Le choix automatique était-il le bon ?' });
  await expect(heading).toBeInViewport({ timeout: 5000 });
  await expect(heading.locator('xpath=ancestor::details')).toHaveAttribute('open', '');
  await expect(page.locator('summary:focus')).toContainText(
    'Le choix automatique était-il le bon ?',
  );
});

test('le lien de l’onglet Modèles tombe sur l’audit du choix, ouvert et à l’écran', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Modèles').click();
  await page.getByRole('button', { name: 'Voir l’audit du choix, dans Fiabilité' }).click();
  const heading = page.getByRole('heading', { name: 'Le choix automatique était-il le bon ?' });
  await expect(heading).toBeInViewport({ timeout: 10000 });
  await expect(heading.locator('xpath=ancestor::details')).toHaveAttribute('open', '');
});

test('le sommaire mène à un feuillet replié, puis se referme', async ({ page }) => {
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Fiabilité').click();
  const nav = page.getByRole('navigation', { name: 'Sections de la fiabilité' });
  await nav.getByText('Aller à une section').click();
  await nav.getByRole('button', { name: 'Journal des prévisions' }).click();
  const heading = page.getByRole('heading', { name: 'Journal des prévisions' });
  await expect(heading).toBeInViewport({ timeout: 5000 });
  await expect(heading.locator('xpath=ancestor::details')).toHaveAttribute('open', '');
  await expect(nav.locator('details')).not.toHaveAttribute('open', '');
});

test('le bilan se copie en texte, avec l’adresse qui rouvre ce lieu sur Fiabilité', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Presse-papiers : autorisations accordées sous Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Fiabilité').click();
  // Le bouton n'apparait qu'avec au moins une ligne qui dit quelque chose.
  await expect(page.getByRole('listitem').first()).toContainText(/Mesuré à Lyon \/ Bron/, {
    timeout: 15000,
  });
  await page.getByRole('button', { name: 'Partager ce bilan' }).click();
  await expect(page.getByText('Bilan copié.')).toBeAttached();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^Fiabilité à Lyon, .+ \(Relevé\)\n/);
  expect(text).toContain('Dernier relevé : Mesuré à Lyon / Bron');
  // La dernière ligne est l'adresse : elle rouvre ce lieu sur l'onglet Fiabilité.
  const lastLine = text.trimEnd().split('\n').at(-1) ?? '';
  expect(lastLine).toMatch(/^http\S*\?lat=45\.\d+&lon=4\.\d+&nom=Lyon\S*&vue=fiabilite$/);
  // Aucune ligne en attente n'est partagée : elle ne dit rien.
  expect(text).not.toContain('En collecte');
  expect(text).not.toContain('Confiance annoncée');
});

test('le bilan s’enregistre en image PNG, à la largeur d’un partage', async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(browserName !== 'chromium', 'Image : le téléchargement est vérifié sous Chromium');
  // Pas de partage natif de fichier (c'est le cas de Chromium sous Linux) : le repli est un telechargement.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true });
    Object.defineProperty(Navigator.prototype, 'canShare', {
      value: undefined,
      configurable: true,
    });
  });
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Fiabilité').click();
  await expect(page.getByRole('listitem').first()).toContainText(/Mesuré à Lyon \/ Bron/, {
    timeout: 15000,
  });

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Enregistrer l’image' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^releve-fiabilite-lyon-\d{4}-\d{2}-\d{2}\.png$/);
  await expect(page.getByText('Image enregistrée.')).toBeAttached();

  const saved = testInfo.outputPath('bilan.png');
  await download.saveAs(saved);
  const bytes = readFileSync(saved);
  // La signature PNG, puis l'en-tete IHDR : largeur et hauteur sur quatre octets chacune.
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(bytes.readUInt32BE(16)).toBe(1080);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(500);
});
