import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { test } from './fixtures';

/*
 * Lieux recents : les lieux ouverts ces derniers temps se proposent sous la recherche (quand elle a le
 * focus et qu'on n'a rien tape), sans les favoris (deja dans la barre) ni le lieu ouvert. Le stockage
 * est celui du navigateur : on ouvre deux lieux de suite par leur adresse, comme un lien partage.
 */

const LILLE_URL = '/?lat=50.6292&lon=3.0573&nom=Lille&alt=25&dep=Nord';

async function openLyonThenLille(page: Page): Promise<void> {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible({
    timeout: 20000,
  });
  await page.goto(LILLE_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lille' })).toBeVisible({
    timeout: 20000,
  });
}

test('les lieux déjà ouverts se proposent sous la recherche, et se rouvrent d’un geste', async ({
  page,
}) => {
  await openLyonThenLille(page);
  const search = page.getByLabel('Chercher une commune');
  const recents = page.getByRole('group', { name: 'Lieux récents' });

  // Rien ne s'affiche tant que la recherche n'a pas le focus.
  await expect(recents).toBeHidden();
  await search.click();
  // Lille est le lieu ouvert : il n'est pas propose. Lyon, ouvert avant, l'est.
  await expect(recents).toBeVisible();
  await expect(recents.getByRole('button')).toHaveText(['Lyon, Rhône', 'Effacer cette liste']);

  await recents.getByRole('button', { name: 'Lyon, Rhône' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible({
    timeout: 20000,
  });
  await expect(page).toHaveURL(/nom=Lyon/);

  // Le lieu ouvert change : c'est maintenant Lille qui se propose, et le choix a ferme la liste.
  await expect(recents).toBeHidden();
  await search.click();
  await expect(recents.getByRole('button', { name: 'Lille, Nord' })).toBeVisible();
});

test('la liste s’efface en un geste et reste vide au rechargement', async ({ page }) => {
  await openLyonThenLille(page);
  const recents = page.getByRole('group', { name: 'Lieux récents' });

  await page.getByLabel('Chercher une commune').click();
  await recents.getByRole('button', { name: 'Effacer cette liste' }).click();
  await expect(recents).toBeHidden();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Lille' })).toBeVisible({
    timeout: 20000,
  });
  await page.getByLabel('Chercher une commune').click();
  // Lyon n'est plus nulle part ; Lille, ouvert, ne se propose pas a lui-meme.
  await expect(recents).toBeHidden();
});

test('un favori ne se propose pas deux fois : il reste dans la barre des favoris', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole('button', { name: 'Ajouter aux favoris' }).click();
  await page.goto(LILLE_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lille' })).toBeVisible({
    timeout: 20000,
  });

  await page.getByLabel('Chercher une commune').click();
  await expect(page.getByRole('group', { name: 'Lieux récents' })).toBeHidden();
  await expect(
    page
      .getByRole('navigation', { name: 'Lieux favoris' })
      .getByRole('button', { name: 'Lyon', exact: true }),
  ).toBeVisible();
});

test('au clavier, Tab depuis la recherche mène aux lieux récents', async ({ page }) => {
  await openLyonThenLille(page);
  await page.getByLabel('Chercher une commune').focus();
  await page.keyboard.press('Tab'); // le bouton « Utiliser ma position »
  await page.keyboard.press('Tab'); // le premier lieu recent
  await expect(page.getByRole('button', { name: 'Lyon, Rhône' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible({
    timeout: 20000,
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`la liste ouverte respecte axe et les cibles de 44 px, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await openLyonThenLille(page);
    await page.getByLabel('Chercher une commune').click();
    const recents = page.getByRole('group', { name: 'Lieux récents' });
    await expect(recents).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('[role="group"][aria-labelledby]')
      .analyze();
    expect(
      results.violations.map(
        (v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(' ; ')}`,
      ),
    ).toEqual([]);

    for (const button of await recents.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    }
  });
}
