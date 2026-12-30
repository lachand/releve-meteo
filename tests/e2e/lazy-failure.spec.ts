import { expect } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { tabByLabel, test } from './fixtures';

/*
 * Un panneau charge a la demande dont le morceau de code n'arrive pas (le reseau a coupe entre le rendu et le
 * telechargement) ne doit jamais blanchir la page : seul ce panneau dit sa panne, le reste continue.
 *
 * Sans service worker : un morceau de code servi par son cache ne passerait pas par `page.route`.
 * Le cas du feuillet « Rang et extremes du jour » est dans records.spec.ts.
 */
test.use({ serviceWorkers: 'block' });

test('un onglet dont le code n’arrive pas dit sa panne, et les autres onglets restent ouverts', async ({
  page,
}) => {
  await page.route('**/assets/HoursView-*', (route) => route.abort());
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });

  await tabByLabel(page, 'Heure par heure').click();
  await expect(page.getByRole('tabpanel').getByRole('status')).toHaveText(
    'Cet onglet n’a pas pu se charger, le réseau a peut-être coupé. Rechargez la page pour le revoir.',
  );
  // La page tient : le titre du lieu et la liste d'onglets sont la.
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Sections du relevé' })).toBeVisible();

  // Un autre onglet s'ouvre, et il ne porte pas la phrase de la panne.
  const daysTab = tabByLabel(page, '15 jours');
  await daysTab.click();
  await expect(daysTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel').getByText(/n’a pas pu se charger/)).toHaveCount(0);
  await expect(page.getByRole('tabpanel').locator('section').first()).toBeVisible();
});

test('le réglage de la clé dont le code n’arrive pas dit sa panne, et les autres réglages restent', async ({
  page,
}) => {
  await page.route('**/assets/AvalancheKeyPanel-*', (route) => route.abort());
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });

  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Ce réglage n’a pas pu se charger' }),
  ).toBeVisible();
  // Les autres réglages sont la, et la fermeture fonctionne.
  await expect(page.getByRole('region', { name: 'Actualisation automatique' })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
});
