import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { seedFavourites, test } from './fixtures';
import type { SeededPlace } from './fixtures';

/*
 * Comparer mes lieux (Cartes) : les favoris et le lieu ouvert, s'il n'en est pas un, dans un seul
 * tableau ; le modele de chaque ligne est nomme et chaque valeur est une prevision. Les previsions
 * des lieux se chargent quatre a la fois au plus, et un lieu dont la prevision a echoue se redemande
 * seul. Les reponses enregistrees sont celles de Lyon quelles que soient les coordonnees demandees.
 */

const VILLEURBANNE: SeededPlace = { name: 'Villeurbanne', latitude: 45.7719, longitude: 4.8902 };
const VENISSIEUX: SeededPlace = { name: 'Vénissieux', latitude: 45.6976, longitude: 4.8869 };
const MARKS_PER_ROW = 5;
const TABLE = { name: /Comparaison de mes lieux/ };

function comparisonTable(page: Page) {
  return page.getByRole('table', TABLE);
}

test('le lieu ouvert rejoint la comparaison, marqué hors favoris ; chaque ligne nomme son modèle', async ({
  page,
}) => {
  // Sans mesure locale, le choix tient a la maille seule : AROME, pour les trois lieux.
  await stubApis(page, { failVerification: true });
  await seedFavourites(page, [VILLEURBANNE, VENISSIEUX]);
  await page.goto(`${LYON_URL}&vue=carte`);

  const table = comparisonTable(page);
  await expect(table).toBeVisible({ timeout: 20000 });
  // L'en-tete, puis le lieu ouvert (Lyon, qui n'est pas un favori) et les deux favoris.
  const rows = table.getByRole('row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText('Lyon');
  await expect(rows.nth(1)).toContainText('hors favoris');
  await expect(rows.nth(2)).toContainText('Villeurbanne');
  await expect(rows.nth(2)).not.toContainText('hors favoris');
  await expect(rows.nth(3)).toContainText('Vénissieux');

  // Chaque ligne nomme le modele que la page du lieu retiendrait, et rien n'est classe d'office.
  for (const index of [1, 2, 3]) {
    await expect(rows.nth(index).getByRole('cell').last()).toHaveText('AROME', {
      timeout: 20000,
    });
  }
  // Toute valeur est une prevision, et le dit pour les lecteurs et les tests : quatre cellules et
  // le mot du temps, sous le nom du lieu (une colonne de plus ferait defiler le tableau a 380 px).
  await expect(table.locator('[data-provenance="forecast"]')).toHaveCount(3 * MARKS_PER_ROW);
  await expect(rows.nth(1).getByRole('cell').first().locator('[data-provenance]')).toHaveText(
    'Couvert',
  );

  // La carte « Mes lieux, en ce moment » ne compte que les favoris : le lieu ouvert n'y est pas.
  await expect(
    page.getByRole('list', { name: 'Mes lieux, valeurs du moment' }).getByRole('listitem'),
  ).toHaveCount(2);
  // La phrase qui precede le tableau dit que les modeles peuvent differer d'une ligne a l'autre.
  await expect(page.getByText(/deux lieux peuvent suivre deux modèles différents/)).toBeVisible();
});

test('au plus quatre lieux se chargent à la fois, et tous finissent par s’afficher', async ({
  page,
}) => {
  await stubApis(page, { failVerification: true });
  const places: SeededPlace[] = ['A', 'B', 'C', 'D', 'E', 'F'].map((letter, index) => ({
    name: `Lieu ${letter}`,
    latitude: 45.5 + index * 0.05,
    longitude: 4.7 + index * 0.05,
  }));
  await seedFavourites(page, places);

  // Les requetes de prevision des six lieux, comptees tant qu'elles sont en vol (chacune tient 400 ms).
  const watched = new Set(places.map((place) => String(place.latitude)));
  let inFlight = 0;
  let peak = 0;
  await page.route('https://api.open-meteo.com/v1/forecast**', async (route) => {
    const url = new URL(route.request().url());
    const latitude = url.searchParams.get('latitude') ?? '';
    if (!watched.has(latitude) || url.searchParams.has('minutely_15')) {
      await route.fallback();
      return;
    }
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 400));
    inFlight -= 1;
    await route.fallback();
  });
  await page.goto(`${LYON_URL}&vue=carte`);

  const table = comparisonTable(page);
  // Sept lignes : le lieu ouvert et les six favoris, toutes chargees.
  await expect(table.locator('[data-provenance="forecast"]')).toHaveCount(7 * MARKS_PER_ROW, {
    timeout: 30000,
  });
  // Garde du garde-fou : des chargements ont bien eu lieu en parallele, sans jamais depasser le plafond.
  expect(peak).toBeGreaterThanOrEqual(2);
  expect(peak).toBeLessThanOrEqual(4);
});

test('un lieu dont la prévision échoue se redemande seul, sans recharger les autres', async ({
  page,
}) => {
  await stubApis(page, { failVerification: true });
  await seedFavourites(page, [VILLEURBANNE, VENISSIEUX]);

  // Open-Meteo refuse Vénissieux (429) tant que `broken` ; chaque lieu compte ses requetes.
  let broken = true;
  const requests = new Map<string, number>();
  await page.route('https://api.open-meteo.com/v1/forecast**', async (route) => {
    const url = new URL(route.request().url());
    const latitude = url.searchParams.get('latitude') ?? '';
    requests.set(latitude, (requests.get(latitude) ?? 0) + 1);
    if (broken && latitude === String(VENISSIEUX.latitude)) {
      await route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' } });
      return;
    }
    await route.fallback();
  });
  await page.goto(`${LYON_URL}&vue=carte`);

  const table = comparisonTable(page);
  const failed = table.getByRole('row').filter({ hasText: 'Vénissieux' });
  await expect(failed).toContainText('prévision indisponible', { timeout: 20000 });
  // Les autres lignes sont bien arrivees : l'echec d'un lieu ne bloque pas les autres.
  await expect(
    table.getByRole('row').filter({ hasText: 'Villeurbanne' }).getByRole('cell').last(),
  ).toHaveText('AROME', { timeout: 20000 });

  broken = false;
  const retry = page.getByRole('button', { name: 'Réessayer les lieux indisponibles' });
  await retry.click();
  await expect(failed.getByRole('cell').last()).toHaveText('AROME', { timeout: 20000 });
  // Le bouton disparait avec l'echec, et le focus reste dans le tableau au lieu de tomber sur la page.
  await expect(retry).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Comparaison de mes lieux' })).toBeFocused();
  // Seul le lieu en echec a ete redemande : Villeurbanne n'a eu qu'une requete.
  expect(requests.get(String(VILLEURBANNE.latitude))).toBe(1);
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : comparer mes lieux, un lieu indisponible, thème ${theme}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page, { failVerification: true });
    await seedFavourites(page, [VILLEURBANNE, VENISSIEUX]);
    await page.route('https://api.open-meteo.com/v1/forecast**', async (route) => {
      const latitude = new URL(route.request().url()).searchParams.get('latitude');
      if (latitude === String(VENISSIEUX.latitude)) {
        await route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' } });
        return;
      }
      await route.fallback();
    });
    await page.goto(`${LYON_URL}&vue=carte`);
    await expect(
      page.getByRole('button', { name: 'Réessayer les lieux indisponibles' }),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      comparisonTable(page)
        .getByRole('row')
        .filter({ hasText: 'Villeurbanne' })
        .getByRole('cell')
        .last(),
    ).toHaveText('AROME', { timeout: 20000 });
    // Laisse les cartes se poser, comme a11y.spec.ts.
    await page.waitForLoadState('networkidle');

    const results = await new AxeBuilder({ page })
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
