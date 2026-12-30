import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import AxeBuilder from './axe';
import { expect, tabByLabel, test } from './fixtures';

/*
 * Pluie, neige ou melange. La prevision de Lyon est la capture reelle, avec de la neige le 28 septembre de
 * 15 h a 20 h (1 mm d'eau et 0,7 cm de neige par heure) et un melange le 29 de 6 h a 10 h (2 mm d'eau et
 * 0,7 cm de neige par heure, sous un code de pluie) : tests/fixtures/snowForecast.ts, ecrite A LA MAIN,
 * aucune capture versionnee ne porte de neige. Ce que l'on verifie : les millimetres sont dits « d'eau »,
 * la neige est dite en centimetres, le mot « pluie » n'est plus ecrit sous une neige, et le melange, que
 * seules les quantites disent, porte son propre symbole.
 */

const NOTE = /Les millimètres sont des millimètres d’eau/;

/** Un releve de l'etat « Maintenant » : le libelle, et la cellule de donnee qui l'accompagne. */
function reading(page: Page, label: string): Locator {
  return page.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=..//dd');
}

test.beforeEach(async ({ page }) => {
  await stubApis(page, { forecastSnow: true });
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
});

test('Maintenant : il neige, le releve dit des millimetres d’eau et la neige en centimetres', async ({
  page,
}) => {
  // 15 h 27 : l'heure de 15 h est de la neige.
  await expect(reading(page, 'Précipitations')).toHaveText(/^1mm\/h d’eau$/);
  await expect(reading(page, 'Neige')).toHaveText(/^0,7cm\/h$/);
  await expect(page.locator('dt', { hasText: /^Pluie$/ })).toHaveCount(0);
  await expect(page.getByText('Neige', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(NOTE).first()).toBeVisible();
});

test('Heure par heure : la ligne s’appelle Précip., la neige a sa ligne en cm, le melange son symbole', async ({
  page,
}) => {
  await tabByLabel(page, 'Heure par heure').click();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('rowheader', { name: 'Précip.' }).first()).toBeVisible();
  await expect(panel.getByRole('rowheader', { name: 'Pluie' })).toHaveCount(0);
  const snowRow = panel.getByRole('rowheader', { name: 'Neige' }).first().locator('xpath=..');
  await expect(snowRow.getByRole('cell').first()).toContainText('0,7');
  await expect(panel.getByText(/La ligne «\sNeige\s» est en centimètres/).first()).toBeVisible();
  // Le melange du 29 de 6 h a 10 h : cinq colonnes du releve horaire de 72 heures, un symbole chacune.
  const strip = panel.getByRole('region', { name: 'Prévision heure par heure sur 72 heures' });
  await expect(strip.locator('svg[data-phase="mixed"]')).toHaveCount(5);
  await expect(panel.getByRole('img', { name: 'Pluie et neige mêlées' }).first()).toBeVisible();
});

test('15 jours : un jour de neige, puis un jour de pluie et de neige, sans « de pluie » sous la neige', async ({
  page,
}) => {
  await tabByLabel(page, '15 jours').click();
  const rows = page.getByRole('tabpanel').getByRole('listitem');
  const snowDay = rows.filter({ hasText: 'Aujourd’hui' }).first();
  await expect(snowDay).toContainText('6 h de neige');
  await expect(snowDay).toContainText('4,2 cm de neige');
  await expect(snowDay).toContainText('6mm d’eau');
  await expect(snowDay).not.toContainText('de pluie');
  const mixedDay = rows.nth(1);
  await expect(mixedDay).toContainText('5 h de pluie et de neige');
  await expect(mixedDay).toContainText('3,5 cm de neige');
  await expect(mixedDay.locator('svg[data-phase="mixed"]')).toHaveCount(1);
  await expect(page.getByRole('tabpanel').getByText(NOTE)).toBeVisible();
});

test('la page de la neige reste lisible : axe, sans violation', async ({ page }) => {
  await tabByLabel(page, 'Heure par heure').click();
  await expect(page.getByRole('tabpanel').getByText(NOTE).first()).toBeVisible();
  // Les memes regles que a11y.spec.ts : WCAG 2.0 et 2.1, A et AA.
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
});
