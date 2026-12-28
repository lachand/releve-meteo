import { expect } from '@playwright/test';
import { test } from './fixtures';
import { LYON_URL, stubApis } from './apiStub';

test('la vigilance verte du departement est dite sous les phenomenes, sans bandeau', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByText(/Vigilance Météo-France : verte pour Rhône \(69\)/)).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByRole('region', { name: /^Vigilance/ })).toHaveCount(0);
});

test('une vigilance orange ouvre le releve, avec sa source et sa periode', async ({ page }) => {
  await stubApis(page, { vigilance: { storms: 3 } });
  await page.goto(LYON_URL);
  const banner = page.getByRole('region', { name: 'Vigilance orange · Rhône (69)' });
  await expect(banner).toBeVisible({ timeout: 15000 });
  await expect(banner).toContainText('Orange orages : aujourd’hui, de 16h à minuit');
  await expect(banner).toContainText('Bulletin de 16h');
  // Le bandeau precede le panneau « Maintenant » (son surtitre : d'autres feuillets, comme celui du sol,
  // ont une colonne du meme nom).
  const bannerBox = await banner.boundingBox();
  const nowBox = await page.locator('p.eyebrow', { hasText: /^Maintenant$/ }).boundingBox();
  expect(bannerBox?.y ?? Infinity).toBeLessThan(nowBox?.y ?? 0);
});

test('une vigilance dont le bulletin a onze jours n est pas dite verte', async ({ page }) => {
  // Le bulletin du 17 septembre, l'horloge au 28 : ce que servait le jeu d'Opendatasoft quand il
  // ne se mettait plus a jour. Aucune vigilance en cours n'y figure : sans date, la ligne dirait « verte ».
  await stubApis(page, {
    vigilance: {
      issued: '2026-09-17T14:00:00Z',
      middle: '2026-09-17T22:00:00Z',
      end: '2026-09-18T22:00:00Z',
    },
  });
  await page.goto(LYON_URL);
  await expect(
    page.getByText(
      'Vigilance Météo-France : le dernier bulletin lu pour Rhône (69) date du 17 septembre à 16h, trop ancien pour dire où en est la vigilance.',
    ),
  ).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/verte pour Rhône/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: /^Vigilance/ })).toHaveCount(0);
});
