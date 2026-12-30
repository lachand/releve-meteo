import type { Locator, Page } from '@playwright/test';
import { formulaClimateBody } from '../fixtures/climateFormula';
import { LYON_URL, stubApis } from './apiStub';
import AxeBuilder from './axe';
import { expect, openSheetIn, test } from './fixtures';

/*
 * Rang et extremes du jour (K9) : a Lyon le 28 septembre 2026 a 15 h 27 (l'instant fige des fixtures), contre
 * une serie de 1991 a 2020 fabriquee par une formule (`tests/fixtures/climateFormula.ts`), dont un programme
 * Python independant de ce code recalcule le rang et les extremes a la main.
 *
 * Reference Python pour le 28 septembre (fenetre de 3 jours de part et d'autre, 29 fevrier ignore, 210 valeurs sur
 * 30 ans) : maximum le plus bas 5 °C le 27 septembre 2014, le plus haut 35 °C le 29 septembre 2019 ; minimum le
 * plus bas -3 °C le 1er octobre 1996, le plus haut 29 °C le 1er octobre 2002. Les valeurs prevues (maximum et
 * minimum du jour d'ICON-D2, le modele retenu a Lyon) sont lues a l'ecran, puis leur rang est recalcule en Python.
 */

const TITLE = 'Rang et extrêmes du jour, sur 30 ans';

/** Sert la serie fabriquee a la place de la serie constante des bouchons communs. */
async function serveFormulaClimate(page: Page): Promise<void> {
  await page.route('https://archive-api.open-meteo.com/**', (route) =>
    new URL(route.request().url()).searchParams.has('daily')
      ? route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(formulaClimateBody()),
        })
      : route.fallback(),
  );
}

async function openRecords(page: Page): Promise<Locator> {
  const sheet = page.locator('#section-records');
  await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
  await openSheetIn(sheet);
  // Le code du feuillet est charge a part : attendre sa premiere valeur.
  await expect(sheet.locator('[data-donnee="records-max-plus-bas"]')).toBeVisible({
    timeout: 20000,
  });
  return sheet;
}

const text = async (sheet: Locator, donnee: string): Promise<string> =>
  (await sheet.locator(`[data-donnee="${donnee}"]`).innerText()).replace(/\s+/g, ' ').trim();

test('situe le maximum et le minimum prévus parmi les jours comparables, contre un recalcul indépendant', async ({
  page,
}) => {
  await stubApis(page);
  await serveFormulaClimate(page);
  await page.goto(LYON_URL);
  const sheet = await openRecords(page);

  // ICON-D2 : maximum 27,9 °C (155 jours plus bas sur 210 : 73,8 %), minimum 18,3 °C (145 : 69,0 %). Python.
  expect(await text(sheet, 'records-max-prevu')).toBe(
    'ICON-D2 prévoit un maximum de 28 °C aujourd’hui',
  );
  expect(await text(sheet, 'records-max-rang')).toBe(
    'plus élevé que celui de 74 % des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation)',
  );
  expect(await text(sheet, 'records-min-prevu')).toBe(
    'ICON-D2 prévoit un minimum de 18 °C aujourd’hui',
  );
  expect(await text(sheet, 'records-min-rang')).toBe(
    'plus élevé que celui de 69 % des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation)',
  );
});

test('donne les extrêmes des jours comparables, avec le jour qui les a portés', async ({
  page,
}) => {
  await stubApis(page);
  await serveFormulaClimate(page);
  await page.goto(LYON_URL);
  const sheet = await openRecords(page);

  expect(await text(sheet, 'records-max-plus-bas')).toBe('5,0 °C le 27 septembre 2014');
  expect(await text(sheet, 'records-max-plus-haut')).toBe('35,0 °C le 29 septembre 2019');
  expect(await text(sheet, 'records-min-plus-bas')).toBe('\u22123,0 °C le 1er octobre 1996');
  expect(await text(sheet, 'records-min-plus-haut')).toBe('29,0 °C le 1er octobre 2002');
  for (const title of ['Maximum', 'Minimum']) {
    await expect(
      sheet.getByRole('table', {
        name: `${title} des jours comparables : 210 jours sur 30 ans, de 1991 à 2020 (réanalyse ERA5, estimation)`,
      }),
    ).toBeVisible();
  }
});

test('au-dessus de tous les jours comparables, le dit avec leur nombre, sans arrondir à 100 %', async ({
  page,
}) => {
  // Les bouchons communs servent une serie constante (18 °C et 8 °C chaque jour) : la prevision est au-dessus de tous.
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openRecords(page);

  expect(await text(sheet, 'records-max-rang')).toBe(
    'plus élevé que celui des 210 jours comparables, sans exception de 1991 à 2020 (réanalyse ERA5, estimation)',
  );
  expect(await text(sheet, 'records-min-rang')).toBe(
    'plus élevé que celui des 210 jours comparables, sans exception de 1991 à 2020 (réanalyse ERA5, estimation)',
  );
  // A egalite d'extreme, le jour le plus recent de la fenetre : le 1er octobre 2020.
  expect(await text(sheet, 'records-max-plus-bas')).toBe('18,0 °C le 1er octobre 2020');
  expect(await text(sheet, 'records-max-plus-haut')).toBe('18,0 °C le 1er octobre 2020');
  await expect(sheet).not.toContainText(/100\s%/);
});

test('porte « prévu » sur la prévision et « estimé » sur la réanalyse, jamais l’inverse', async ({
  page,
}) => {
  await stubApis(page);
  await serveFormulaClimate(page);
  await page.goto(LYON_URL);
  const sheet = await openRecords(page);

  expect(await sheet.locator('[data-donnee]').count()).toBe(8);
  await expect(sheet.locator('[data-donnee]:not([data-provenance])')).toHaveCount(0);
  await expect(
    sheet.locator('[data-donnee$="-prevu"]:not([data-provenance="forecast"])'),
  ).toHaveCount(0);
  await expect(
    sheet.locator('[data-donnee]:not([data-donnee$="-prevu"]):not([data-provenance="estimated"])'),
  ).toHaveCount(0);
  await expect(sheet.locator('[data-provenance]:not([data-donnee])')).toHaveCount(0);
});

test('n’écrit « record » que pour le nier, dans une phrase qui dit « réanalyse », et ne juge pas le jour', async ({
  page,
}) => {
  await stubApis(page);
  await serveFormulaClimate(page);
  await page.goto(LYON_URL);
  const sheet = await openRecords(page);

  const content = ((await sheet.textContent()) ?? '').replace(/\s+/g, ' ');
  expect(content).not.toMatch(/depuis 1991/i);
  expect(content).not.toMatch(/exceptionnel|anormal|inquiétant|canicule|vague de/i);
  const sentences = content.split(/(?<=[.!?])\s+/);
  const withRecord = sentences.filter((sentence) => /record/i.test(sentence));
  expect(withRecord).toHaveLength(1);
  expect(withRecord[0]).toMatch(/réanalyse/);
  expect(withRecord[0]).toMatch(/ne sont pas des records de station/);
  await expect(
    sheet.getByText(/Le rang compte pour moitié les jours de valeur égale/),
  ).toBeVisible();
});

test('sans la réanalyse, le feuillet n’apparaît pas : rien n’est inventé', async ({ page }) => {
  await stubApis(page);
  await page.route('https://archive-api.open-meteo.com/**', (route) =>
    new URL(route.request().url()).searchParams.has('daily')
      ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' } })
      : route.fallback(),
  );
  await page.goto(LYON_URL);
  // La page est entierement posee (le feuillet voisin est la), et celui-ci n'existe pas.
  await expect(page.locator('#section-soil').getByRole('heading')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#section-records')).toHaveCount(0);
});

// Sans service worker : un morceau de code servi par son cache ne passerait pas par `page.route`.
test.describe('morceau de code absent', () => {
  test.use({ serviceWorkers: 'block' });

  test('si le morceau de code du feuillet ne se charge pas, la page reste utilisable et le dit', async ({
    page,
  }) => {
    // Le reseau coupe entre le rendu et le telechargement du feuillet : sans garde, React demonte toute la page.
    await page.route('**/assets/RecordsPanel-*', (route) => route.abort());
    await stubApis(page);
    await page.goto(LYON_URL);
    const sheet = page.locator('#section-records');
    await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
    await openSheetIn(sheet);
    await expect(sheet.getByRole('status')).toHaveText(/Ce feuillet n’a pas pu se charger/);
    // Le reste de la page est la, et fonctionne.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible();
    await expect(
      page.locator('#section-astro').getByRole('heading', { name: 'Lune, crépuscules et nuit' }),
    ).toBeVisible();
  });
});

test('reste lisible à 380 px : pas de défilement de côté, cibles d’au moins 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 380, height: 780 });
  await stubApis(page);
  await serveFormulaClimate(page);
  await page.goto(LYON_URL);
  const sheet = await openRecords(page);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  // Le tableau tient dans sa colonne, sans defilement propre.
  const scrolls = await sheet.evaluate((container) =>
    [...container.querySelectorAll<HTMLElement>('div')].some(
      (element) => element.scrollWidth > element.clientWidth + 1,
    ),
  );
  expect(scrolls).toBe(false);
  const small = await sheet.evaluate((container) => {
    const found: string[] = [];
    for (const element of container.querySelectorAll<HTMLElement>(
      'button, select, input:not([type="hidden"]), summary',
    )) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) {
        continue;
      }
      if (box.width < 43.5 || box.height < 43.5) {
        found.push(
          `${element.tagName.toLowerCase()} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return found;
  });
  expect(small, `cibles trop petites : ${small.join(' ; ')}`).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`le feuillet est accessible, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await serveFormulaClimate(page);
    await page.goto(LYON_URL);
    const sheet = await openRecords(page);
    await expect(sheet.getByRole('table')).toHaveCount(2);
    const results = await new AxeBuilder({ page })
      .include('#section-records')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes.map((n) => n.target.join(' ')).join(' ; ')}`,
      ),
    ).toEqual([]);
  });
}
