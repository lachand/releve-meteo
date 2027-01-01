import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import AxeBuilder from './axe';
import { expect, tabByLabel, test } from './fixtures';
import { TOLERANCE, VISUAL_TAG, settle } from './visualSupport';

/*
 * Lecture rapide : l'accueil ne garde que le bulletin du moment, la pluie au
 * quart d'heure et le creneau sec, en grand. Les vigilances et les alertes
 * restent, et les autres vues sont a un onglet.
 */

function preferences(quick: boolean): string {
  return JSON.stringify({
    version: 1,
    favourites: [],
    units: { temperature: 'C', wind: 'kmh' },
    theme: 'auto',
    display: { quick },
    solar: { peakKwp: null },
    apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
    alerts: [],
  });
}

async function enableQuickReading(page: Page): Promise<void> {
  await page.addInitScript((value) => {
    localStorage.setItem('meteo-fr:prefs', value);
  }, preferences(true));
}

test('lecture rapide : l essentiel seulement, et les autres vues restent a un onglet', async ({
  page,
}) => {
  await stubApis(page);
  await enableQuickReading(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('html')).toHaveAttribute('data-lecture', 'rapide');
  await expect(page.getByRole('heading', { name: 'Pluie au quart d’heure' })).toBeVisible();
  await expect(page.getByText(/Lecture rapide : les heures, les jours/)).toBeVisible();
  // Ce qui est retire de l'accueil.
  await expect(page.getByRole('heading', { name: 'Les 24 prochaines heures' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Phénomènes à surveiller' })).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Le bulletin à l’heure de votre choix' }),
  ).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Qu’y a-t-il dehors ?' })).toHaveCount(0);
  // Les onglets restent.
  await page.getByRole('tab', { name: 'Modèles' }).click();
  await expect(page.getByRole('tabpanel')).toBeVisible();
});

// Mesures du 1er janvier : l'echelle de texte agrandie etait posee sur toute la page. A 380 px « Modeles »
// passait de 7 691 a 9 610 px de haut, les libelles de la barre d'onglets (20 px) debordaient de leur onglet
// a toutes les largeurs de telephone, et a 320 px le bouton de localisation sortait de l'ecran de 32 px.
// Elle ne vaut maintenant que pour l'accueil (l'onglet Aujourd'hui, ou l'accueil de recherche sans lieu).
test('lecture rapide : le texte n est agrandi que sur l accueil, pas sur les autres vues', async ({
  page,
}) => {
  await stubApis(page);
  await enableQuickReading(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  const main = page.locator('main');
  const size = (): Promise<string> =>
    main.evaluate((element) => getComputedStyle(element).fontSize);
  await expect(main).toHaveAttribute('data-vue', 'jour');
  expect(await size()).toBe('20px');
  const tabs = page.getByRole('tab');
  const count = await tabs.count();
  expect(count).toBeGreaterThanOrEqual(5);
  for (let index = 1; index < count; index += 1) {
    await tabs.nth(index).click();
    await expect(page.getByRole('tabpanel')).toBeVisible();
    expect(await size(), `onglet ${index}`).toBe('16px');
  }
  // Et un vrai texte, pas seulement le corps : sur « Cartes », le bouton qui ouvre le point au centre de la
  // carte garde ses 13 px de la lecture complete (il en avait 17 avant la correction).
  await tabByLabel(page, 'Cartes').click();
  const button = page
    .getByRole('tabpanel')
    .getByRole('button', { name: /Ouvrir le point au centre de la carte radar/ });
  await expect(button).toBeVisible();
  expect(await button.evaluate((element) => getComputedStyle(element).fontSize)).toBe('13px');
  // On revient a l'accueil : l'echelle revient avec lui.
  await tabByLabel(page, 'Aujourd’hui').click();
  await expect(main).toHaveAttribute('data-vue', 'jour');
  expect(await size()).toBe('20px');
});

test('lecture rapide : l accueil de recherche, sans lieu, est agrandi aussi', async ({ page }) => {
  await stubApis(page);
  await enableQuickReading(page);
  await page.goto('/');
  const main = page.locator('main');
  await expect(main).toHaveAttribute('data-vue', 'accueil');
  await expect(page.getByText('Aucun lieu au carnet.')).toBeVisible();
  expect(await main.evaluate((element) => getComputedStyle(element).fontSize)).toBe('20px');
});

/** Ce que l'utilisateur garde sous les yeux d'une vue a l'autre : l'en-tete et la barre d'onglets. */
async function chromeSizes(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const size = (selector: string): string => {
      const element = document.querySelector(selector);
      return element === null ? 'absent' : getComputedStyle(element).fontSize;
    };
    return {
      tab: size('[role="tab"]'),
      tabLabel: size('[role="tab"] span:last-child'),
      search: size('input[type="search"], input[role="combobox"], header input'),
      title: size('h1'),
    };
  });
}

test('lecture rapide : l en-tete et la barre d onglets gardent leur taille de la lecture complete', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  const full = await chromeSizes(page);
  expect(full['search'], 'le champ de recherche est trouve').not.toBe('absent');
  expect(full['tab'], 'la barre d onglets est trouvee').not.toBe('absent');

  await page.evaluate((value) => localStorage.setItem('meteo-fr:prefs', value), preferences(true));
  await page.reload();
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('html')).toHaveAttribute('data-lecture', 'rapide');
  expect(await chromeSizes(page)).toEqual(full);
});

test('lecture rapide : a 320 px, aucune vue ne deborde plus qu en lecture complete', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  const overflows = async (): Promise<number[]> => {
    const result: number[] = [];
    const tabs = page.getByRole('tab');
    const count = await tabs.count();
    for (let index = 0; index < count; index += 1) {
      await tabs.nth(index).click();
      await expect(page.getByRole('tabpanel')).toBeVisible();
      await page.waitForTimeout(400);
      result.push(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      );
    }
    return result;
  };
  const full = await overflows();

  await page.evaluate((value) => localStorage.setItem('meteo-fr:prefs', value), preferences(true));
  await page.reload();
  // L'onglet ouvert est dans l'URL : on rouvre la derniere vue, pas l'accueil.
  await expect(page.getByRole('tabpanel')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('html')).toHaveAttribute('data-lecture', 'rapide');
  const quick = await overflows();

  expect(quick).toHaveLength(full.length);
  quick.forEach((width, index) => {
    expect(width, `onglet ${index}`).toBeLessThanOrEqual(full[index] ?? 0);
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : lecture rapide, theme ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await enableQuickReading(page);
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(' ; ')}`,
      ),
    ).toEqual([]);
  });
}

test('capture : lecture rapide', { tag: VISUAL_TAG }, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await stubApis(page);
  await enableQuickReading(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  await settle(page);
  await expect(page).toHaveScreenshot('lecture-rapide-light.png', {
    animations: 'disabled',
    ...TOLERANCE,
  });
});
