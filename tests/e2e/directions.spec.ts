import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { seedAppearance } from './appearance';
import { axeViolations } from './axe';
import { openAllSheets, test } from './fixtures';

/*
 * Les directions visuelles (DESIGN.md section 10) : le meme moteur, cinq jeux de jetons CSS. Ce fichier verifie
 * ce que l'utilisateur en voit : le choix dans les reglages, sa persistance, des apercus qui disent vrai, une
 * page qui s'ouvre deja dans le bon style, et l'accessibilite de chaque style, clair et sombre.
 *
 * La liste est ecrite ici, en toutes lettres, comme les etiquettes des ecrans : un style ajoute ou retire
 * sans toucher a ce fichier fait echouer le premier essai.
 */

const DIRECTIONS = [
  { id: 'carnet', name: 'Carnet' },
  { id: 'console', name: 'Console' },
  { id: 'gazette', name: 'Gazette' },
  { id: 'ciel', name: 'Ciel' },
  { id: 'lisible', name: 'Lisible' },
] as const;

/** Les styles qui posent un attribut : le carnet est l'aspect d'origine, sans rien sur <html>. */
const OTHER_DIRECTIONS = DIRECTIONS.filter((direction) => direction.id !== 'carnet');

// Le service worker relaie les tuiles de carte avec ses propres requetes, que `page.route` n'intercepte pas :
// il est bloque, comme dans theme.spec.ts (aucun essai d'ici n'en a besoin).
test.use({ serviceWorkers: 'block' });

function styleGroup(page: Page) {
  return page.getByRole('group', { name: 'Style' });
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(styleGroup(page)).toBeVisible();
}

async function choose(page: Page, name: string): Promise<void> {
  await styleGroup(page).getByRole('radio', { name, exact: true }).check();
}

function pagePaper(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

// Le papier et l'encre : deux styles peuvent partager l'un (Gazette et Lisible ont le meme blanc en clair),
// jamais les deux.
function pageLook(page: Page): Promise<string> {
  return page.evaluate(() => {
    const style = getComputedStyle(document.body);
    return `${style.backgroundColor} / ${style.color}`;
  });
}

function previewLook(page: Page, id: string): Promise<string> {
  return page.locator(`[data-preview-direction="${id}"]`).evaluate((preview) => {
    const style = getComputedStyle(preview);
    return `${style.backgroundColor} / ${style.color}`;
  });
}

test('les reglages proposent les cinq styles, le carnet (aspect d origine) coche au depart', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await openSettings(page);

  const radios = styleGroup(page).getByRole('radio');
  await expect(radios).toHaveCount(DIRECTIONS.length);
  const offered = await radios.evaluateAll((inputs) =>
    inputs.map((input) => input.getAttribute('value')),
  );
  expect(offered).toEqual(DIRECTIONS.map((direction) => direction.id));
  for (const direction of DIRECTIONS) {
    await expect(
      styleGroup(page).getByRole('radio', { name: direction.name, exact: true }),
    ).toBeVisible();
  }
  await expect(styleGroup(page).getByRole('radio', { name: 'Carnet', exact: true })).toBeChecked();
  await expect(page.locator('html')).not.toHaveAttribute('data-direction');
  // Le style ne touche ni aux donnees ni a leur provenance : les reglages le disent.
  await expect(
    page.getByText(/Le style ne change ni les données ni leur provenance/),
  ).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`l apercu de chaque style est le style lui-meme : meme papier et meme encre une fois choisi (theme ${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await stubApis(page);
    await page.goto(LYON_URL);
    await openSettings(page);

    const seen = new Set<string>();
    for (const direction of DIRECTIONS) {
      const preview = await previewLook(page, direction.id);
      await choose(page, direction.name);
      // Le carnet, aspect d'origine, ne pose aucun attribut ; les autres posent le leur.
      if (direction.id === 'carnet') {
        await expect(page.locator('html')).not.toHaveAttribute('data-direction');
      } else {
        await expect(page.locator('html')).toHaveAttribute('data-direction', direction.id);
      }
      expect(
        await pageLook(page),
        `${direction.id} : le papier et l'encre de la page sont ceux de l'apercu`,
      ).toBe(preview);
      seen.add(preview);
    }
    // Cinq styles, cinq aspects : un apercu qui ne reprendrait pas ses jetons les confondrait.
    expect(seen.size).toBe(DIRECTIONS.length);
  });
}

test('le style choisi est garde au rechargement, et le carnet le retire', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await openSettings(page);
  await choose(page, 'Ciel');
  await expect(page.locator('html')).toHaveAttribute('data-direction', 'ciel');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-direction', 'ciel');
  await openSettings(page);
  await expect(styleGroup(page).getByRole('radio', { name: 'Ciel', exact: true })).toBeChecked();

  await choose(page, 'Carnet');
  await expect(page.locator('html')).not.toHaveAttribute('data-direction');
  await page.reload();
  await expect(page.locator('html')).not.toHaveAttribute('data-direction');
  await openSettings(page);
  await expect(styleGroup(page).getByRole('radio', { name: 'Carnet', exact: true })).toBeChecked();
});

test('le style choisi est porte avant que l application ne demarre : aucun eclair au montage', async ({
  page,
}) => {
  await seedAppearance(page, { theme: 'dark', direction: 'ciel' });
  await stubApis(page);

  // Le code de l'application est retenu tant que l'essai n'a pas regarde la page : tout ce qu'elle porte alors
  // vient du script en ligne de index.html et de la feuille de style, qui, elle, est chargee. Un seul
  // chargement : vider ces fichiers puis recharger la page n'est pas fiable sous WebKit, qui garde les modules
  // vides (l'application ne se monte plus au rechargement).
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/assets/*.js', async (route) => {
    await held;
    await route.continue();
  });

  try {
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-direction', 'ciel');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // La feuille de style est arrivee quand le corps de la page a un papier (sinon : transparent).
    await expect.poll(() => pagePaper(page)).not.toBe('rgba(0, 0, 0, 0)');
    const beforeMount = await pagePaper(page);
    // Ce papier n'est pas celui du carnet clair, que la page aurait eu sans le script.
    expect(beforeMount).not.toBe('rgb(242, 237, 226)');

    // L'application se monte : le papier ne change pas.
    release();
    await expect(page.getByLabel('Chercher une commune')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-direction', 'ciel');
    expect(await pagePaper(page)).toBe(beforeMount);
  } finally {
    release();
  }
});

// Les couleurs sont calculees de la meme facon par les trois moteurs : les controles d'accessibilite et
// d'impression de chaque style ne tournent que sous Chromium (bureau et 380 px), pour ne pas tripler une
// duree deja longue sans rien apprendre de plus. Le choix, la persistance et l'eclair, eux, passent partout.
const AXE_VIEWS = ['jour', 'modeles', 'carte', 'fiabilite'] as const;

for (const direction of OTHER_DIRECTIONS) {
  for (const theme of ['light', 'dark'] as const) {
    for (const view of AXE_VIEWS) {
      test(`axe : style ${direction.id}, onglet ${view}, theme ${theme}`, async ({
        page,
        browserName,
      }) => {
        test.skip(browserName !== 'chromium', 'couleurs identiques sous chaque moteur');
        test.slow();
        await seedAppearance(page, { theme, direction: direction.id });
        await stubApis(page);
        await page.goto(LYON_URL.replace('/?', `/?vue=${view}&`));
        await expect(page.getByRole('tabpanel')).toBeVisible({ timeout: 20000 });
        await expect(page.locator('html')).toHaveAttribute('data-direction', direction.id);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(1200);
        await openAllSheets(page);
        expect(await axeViolations(page)).toEqual([]);
      });
    }

    test(`axe : style ${direction.id}, reglages (choix du style compris), theme ${theme}`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'couleurs identiques sous chaque moteur');
      await seedAppearance(page, { theme, direction: direction.id });
      await stubApis(page);
      await page.goto(LYON_URL);
      await openSettings(page);
      await expect(
        page.getByLabel('Clé API Météo-France pour le bulletin d’avalanche'),
      ).toBeVisible();
      await expect(
        page.getByLabel('Clé API Météo-France pour les mesures des stations'),
      ).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
}
