import type { Locator } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, openLyon, seedFavourites, tabByLabel, test } from './fixtures';

// Cibles tactiles : chaque bouton, onglet et sommaire visible de l'accueil
// mesure au moins 44 px dans les deux sens (DESIGN.md, accessibilite). Les
// liens integres a une phrase sont exemptes : leur cible est la ligne.
const MIN_PX = 44;

/** Les commandes de `root` plus petites que `MIN_PX` dans un sens, avec leur taille. */
async function tooSmallIn(root: Locator): Promise<string[]> {
  return root.evaluate((container, min) => {
    const selector = 'button, [role="tab"], summary, select, input:not([type="hidden"])';
    const found: string[] = [];
    for (const element of container.querySelectorAll<HTMLElement>(selector)) {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') {
        continue;
      }
      if (box.width < min - 0.5 || box.height < min - 0.5) {
        const name =
          element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 30) ?? '';
        found.push(
          `${element.tagName.toLowerCase()} « ${name} » ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return found;
  }, MIN_PX);
}

test('a 380 px, les commandes de l’accueil ont une cible d’au moins 44 px', async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await openLyon(page);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });

  const tooSmall = await tooSmallIn(page.locator('body'));
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
});

test('a 380 px, le coup d’œil et le sommaire de Fiabilité ont des cibles d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Fiabilité').click();
  const glance = page
    .getByRole('heading', { name: 'La fiabilité en un coup d’œil' })
    .locator('xpath=ancestor::section');
  // Le bouton de partage n'apparait qu'avec une ligne qui dit quelque chose : on l'attend, pour le mesurer.
  await expect(page.getByRole('button', { name: 'Partager ce bilan' })).toBeVisible({
    timeout: 15000,
  });
  const nav = page.getByRole('navigation', { name: 'Sections de la fiabilité' });
  // Le sommaire ouvert montre ses treize boutons ; fermé, il n'a que son titre.
  await nav.getByText('Aller à une section').click();
  await expect(nav.getByRole('button')).toHaveCount(13);

  const tooSmall = [...(await tooSmallIn(glance)), ...(await tooSmallIn(nav))];
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
  // Et les titres des feuillets repliables, qui sont aussi des commandes.
  const summaries = await tooSmallIn(page.getByRole('tabpanel'));
  expect(summaries, `cibles trop petites : ${summaries.join(' ; ')}`).toEqual([]);
});

test('a 380 px, les pastilles et le curseur de « Quand ? » ont des cibles d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await openLyon(page);
  const sheet = page
    .getByRole('heading', { name: 'Le bulletin à l’heure de votre choix' })
    .locator('xpath=ancestor::section');
  await expect(sheet).toBeVisible();
  // Garde du garde-fou : on mesure bien les commandes de la feuille (des pastilles et le curseur).
  const chips = sheet.getByRole('group', { name: 'Heures proposées' }).getByRole('button');
  expect(await chips.count()).toBeGreaterThanOrEqual(4);
  await expect(sheet.getByRole('slider')).toHaveCount(1);

  const tooSmall = await tooSmallIn(sheet);
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
});

test('a 380 px, les gestes d’observation rapide et « Annuler » ont des cibles d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await openLyon(page);
  const sheet = page
    .getByRole('heading', { name: 'Qu’y a-t-il dehors ?' })
    .locator('xpath=ancestor::section');
  await expect(sheet).toBeVisible();
  // Garde du garde-fou : les quatre gestes sont bien mesures, puis « Annuler » une fois un geste fait.
  await expect(
    sheet.getByRole('group', { name: 'Ce que vous voyez dehors' }).getByRole('button'),
  ).toHaveCount(4);
  await sheet.getByRole('button', { name: 'Il pleut', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Annuler' })).toBeVisible();

  const tooSmall = await tooSmallIn(sheet);
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
});

test('a 380 px, le bouton « au centre de la carte » des cartes a une cible d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await page.goto('/?lat=45.7578&lon=4.832&nom=Lyon&alt=170&dep=Rh%C3%B4ne&vue=carte');
  const button = page.getByRole('button', { name: 'Ouvrir le point au centre de la carte radar' });
  await expect(button).toBeVisible({ timeout: 20000 });

  const tooSmall = await tooSmallIn(button.locator('xpath=ancestor::div[1]'));
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
  // Garde du garde-fou : le bouton est bien dans ce qui est mesure.
  expect(await button.boundingBox().then((box) => box?.height ?? 0)).toBeGreaterThanOrEqual(43.5);
});

test('a 380 px, le choix du produit et la boucle du satellite ont des cibles d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await page.goto('/?lat=45.7578&lon=4.832&nom=Lyon&alt=170&dep=Rh%C3%B4ne&vue=carte');
  const sheet = page
    .getByRole('heading', { name: 'Nuages observés par satellite, deux dernières heures' })
    .locator('xpath=ancestor::section');
  // Garde du garde-fou : les deux produits, le bouton de lecture et le curseur sont bien mesurés.
  await expect(
    sheet.getByRole('group', { name: 'Produit satellite' }).getByRole('button'),
  ).toHaveCount(2);
  await expect(sheet.getByRole('slider', { name: 'Image du satellite' })).toBeVisible({
    timeout: 20000,
  });
  await expect(sheet.getByRole('button', { name: /Pause|Lecture/ })).toBeVisible();

  const tooSmall = await tooSmallIn(sheet);
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
});

test('a 380 px, le feuillet Désaccord de l’onglet Modèles a une cible d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Modèles').click();
  const section = page
    .getByRole('heading', { name: 'Où les modèles s’écartent le plus' })
    .locator('xpath=ancestor::section');
  await expect(section).toBeVisible();

  const tooSmall = await tooSmallIn(section);
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
});

test('a 380 px, le tableau « Comparer mes lieux » a des cibles d’au moins 44 px et tient dans la page', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page, { failVerification: true });
  const broken = { name: 'Vénissieux', latitude: 45.6976, longitude: 4.8869 };
  await seedFavourites(page, [
    { name: 'Villeurbanne', latitude: 45.7719, longitude: 4.8902 },
    broken,
  ]);
  // Un lieu indisponible : le bouton pour le redemander est mesure avec le reste.
  await page.route('https://api.open-meteo.com/v1/forecast**', async (route) => {
    const latitude = new URL(route.request().url()).searchParams.get('latitude');
    if (latitude === String(broken.latitude)) {
      await route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' } });
      return;
    }
    await route.fallback();
  });
  await page.goto(`${LYON_URL}&vue=carte`);
  const retry = page.getByRole('button', { name: 'Réessayer les lieux indisponibles' });
  await expect(retry).toBeVisible({ timeout: 20000 });
  const section = page
    .getByRole('heading', { name: 'Comparer mes lieux, 24 heures' })
    .locator('xpath=ancestor::section');
  // Garde du garde-fou : les en-tetes triables (cinq), les noms des lieux (trois) et le bouton sont mesures.
  await expect(section.getByRole('columnheader').getByRole('button')).toHaveCount(5);
  await expect(section.getByRole('row').getByRole('button')).toHaveCount(5 + 3);

  const tooSmall = await tooSmallIn(section);
  expect(tooSmall, `cibles trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
  // Six colonnes a 380 px : le tableau defile dans sa region, pas la page entiere.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a 380 px, les boutons d’export en CSV des heures et des jours ont une cible d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page);
  for (const view of ['heures', 'jours']) {
    await page.goto(`${LYON_URL}&vue=${view}`);
    const exports = page.getByRole('button', { name: /^Enregistrer en CSV/ });
    await expect(exports.first()).toBeVisible({ timeout: 20000 });
    for (const button of await exports.all()) {
      const box = await button.boundingBox();
      expect(box, `bouton d'export de la vue ${view}`).not.toBeNull();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_PX - 0.5);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_PX - 0.5);
    }
  }
});
