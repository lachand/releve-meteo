import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { stubApis } from './apiStub';
import { openLyon, test } from './fixtures';

/*
 * La mesure de l'aerodrome voisin sous « Maintenant » (relais des observations). L'horloge est figee au
 * 28 septembre 2026, 13h27 UTC (apiStub.ts) ; le fichier du relais est decale pour que son bulletin le
 * plus recent ait l'age demande. Lyon/St-Exupery (LFLL) est l'aerodrome le plus proche du lieu, a
 * 18,1 km et 61 m plus haut que lui.
 */

/** La phrase de mesure, marquee « observe ». */
function measure(page: Page): Locator {
  return page.locator('p[data-provenance="observed"]', { hasText: 'Mesuré à l’aérodrome de' });
}

/** Tout le bloc : la phrase, d'ou elle vient, le bulletin replie. */
function block(page: Page): Locator {
  return measure(page).locator('xpath=..');
}

test('dit la mesure de l’aérodrome voisin avec sa provenance, son âge et la distance', async ({
  page,
}) => {
  await stubApis(page, { relay: { ageMinutes: 20 } });
  await openLyon(page);

  const line = measure(page);
  await expect(line).toBeVisible({ timeout: 15000 });
  await expect(line).toContainText('Lyon/St-Exupéry');
  // Le bulletin est de 13h07 UTC : 15h07 a Paris en septembre.
  await expect(line).toContainText(/\(LFLL\) à 15h07 : 4\s°C/);
  await expect(line).toContainText('il y a 20 min');
  await expect(line).toContainText('Vent 9 km/h du SE');

  const all = block(page);
  await expect(all).toContainText('À 18,1 km du lieu, 61 m plus haut');
  await expect(all).toContainText('Bulletin METAR de l’aérodrome, relayé par NOAA');
  // Le relais est celui de NOAA : jamais dit au nom de Meteo-France.
  await expect(all).not.toContainText('Météo-France');
  // Ce bulletin a 20 minutes : aucune reserve d'anciennete.
  await expect(all).not.toContainText('Bulletin ancien');
  // La station de controle reste dite, a cote : l'aerodrome ne la remplace pas.
  await expect(page.locator('p', { hasText: 'Mesuré à Lyon / Bron à 12h' })).toBeVisible();
});

test('le bulletin se déplie : valeurs lues, temps présent et texte brut', async ({ page }) => {
  await stubApis(page, { relay: { ageMinutes: 20 } });
  await openLyon(page);
  await expect(measure(page)).toBeVisible({ timeout: 15000 });

  const all = block(page);
  const readings = all.locator('dl[data-provenance="observed"]');
  const raw = all.getByText('METAR LFLL 131130Z');
  await expect(readings).toBeHidden();
  await expect(raw).toBeHidden();

  const summary = all.getByText('Voir le bulletin', { exact: true });
  await summary.click();
  await expect(readings).toBeVisible();
  await expect(readings.getByText('Point de rosée', { exact: true })).toBeVisible();
  await expect(readings.getByText('Pression (QNH)', { exact: true })).toBeVisible();
  // Le temps present est dit en francais, le bulletin brut reste lisible tel que publie.
  await expect(readings).toContainText('bruine faible, pluie faible');
  await expect(readings).toContainText(/1\s?024\shPa/);
  await expect(raw).toBeVisible();

  await summary.click();
  await expect(readings).toBeHidden();
});

test('un bulletin de plus d’une heure et demie le dit', async ({ page }) => {
  await stubApis(page, { relay: { ageMinutes: 120 } });
  await openLyon(page);

  const all = block(page);
  await expect(measure(page)).toBeVisible({ timeout: 15000 });
  await expect(measure(page)).toContainText('il y a 2 h');
  await expect(all).toContainText(
    'Bulletin ancien : l’aérodrome n’en a pas publié de plus récent depuis plus d’une heure et demie.',
  );
});

test('un bulletin de plus de trois heures ne dit plus le temps de maintenant', async ({ page }) => {
  await stubApis(page, { relay: { ageMinutes: 240 } });
  await openLyon(page);

  await expect(
    page.getByText(
      'Le dernier bulletin de Lyon/St-Exupéry (LFLL) date de 4 h : trop ancien pour dire le temps de maintenant.',
    ),
  ).toBeVisible({ timeout: 15000 });
  // Sa temperature n'est pas montree : elle ne decrit plus l'heure presente.
  await expect(page.getByText('Mesuré à l’aérodrome de')).toHaveCount(0);
});

test('tant que le relais n’est pas publié, la page ne dit rien de l’aérodrome', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  // La station de controle, lue avec les autres sources, prouve que la page a fini de se poser.
  await expect(page.locator('p', { hasText: 'Mesuré à Lyon / Bron à 12h' })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText('Mesuré à l’aérodrome de')).toHaveCount(0);
  await expect(page.getByText('Le dernier bulletin de')).toHaveCount(0);
});

test('la commande « Voir le bulletin » a une cible d’au moins 44 px à 380 px', async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page, { relay: { ageMinutes: 20 } });
  await openLyon(page);
  await expect(measure(page)).toBeVisible({ timeout: 15000 });

  const box = await block(page).getByText('Voir le bulletin', { exact: true }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(43.5);
  // Rien ne depasse de l'ecran : ni defilement horizontal de la page, ni bulletin brut coupe.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : la mesure de l’aérodrome, bulletin ouvert, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page, { relay: { ageMinutes: 20 } });
    await openLyon(page);
    await expect(measure(page)).toBeVisible({ timeout: 15000 });
    await block(page).getByText('Voir le bulletin', { exact: true }).click();
    await expect(block(page).locator('dl[data-provenance="observed"]')).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes
            .slice(0, 4)
            .map((n) => n.target.join(' '))
            .join(' ; ')}`,
      ),
    ).toEqual([]);
  });
}
