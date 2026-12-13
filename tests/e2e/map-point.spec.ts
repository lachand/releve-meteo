import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { test } from './fixtures';

/*
 * Lieu libre : un point de la carte (appui long ou clic droit, ou bouton « au centre de la carte »)
 * ouvre son releve, nomme par ses coordonnees. Le titre du lieu prend le focus : l'ancienne carte et
 * son bouton disparaissent avec l'ancien lieu. Hors de la France metropolitaine, rien ne s'ouvre et la
 * carte le dit. L'horloge est figee au 28 septembre 2026 (apiStub.ts) ; les reponses enregistrees sont
 * celles de Lyon quelles que soient les coordonnees demandees, avec une altitude de 161 m.
 */

// Au centre de la carte, a un pixel pres : l'arrondi au centieme de degre donne l'un des voisins.
const POINT_TITLE = /^Point 45,7[56]° N, 4,8[234]° E$/;

/*
 * La page charge ses sections une a une (foudre, prevision) et chacune grandit en arrivant : la carte
 * descend alors de plusieurs dizaines de pixels. Un clic vise le centre calcule avant ce decalage,
 * donc un autre point (58 px plus haut, soit 0,11 degre de latitude, observe). Ce n'est pas un defaut
 * du geste : Leaflet lit la position du pointeur au moment de l'evenement. On attend donc que le
 * reseau soit calme et que la carte ait cesse de bouger avant de la viser.
 */
async function settled(page: Page, target: Locator): Promise<void> {
  await page.waitForLoadState('networkidle');
  let previous = '';
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await target.boundingBox());
        const still = current === previous;
        previous = current;
        return still;
      },
      { intervals: [300], timeout: 15000 },
    )
    .toBe(true);
}

async function openCartes(page: Page, url: string = `${LYON_URL}&vue=carte`): Promise<Locator> {
  await stubApis(page);
  await page.goto(url);
  const radar = page.getByLabel(/^Carte radar autour de /);
  await expect(radar).toBeVisible({ timeout: 20000 });
  await settled(page, radar);
  return radar;
}

test('un clic droit sur la carte radar ouvre le relevé de ce point, nommé par ses coordonnées', async ({
  page,
}) => {
  const radar = await openCartes(page);
  // Le reticule ne capte rien : le clic au centre de la carte passe au travers (sinon Playwright attend).
  await radar.click({ button: 'right' });

  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText(POINT_TITLE, { timeout: 15000 });
  // L'ancienne carte et son bouton ont disparu : le titre prend le focus, le lecteur d'ecran le lit.
  await expect(title).toBeFocused();
  // L'adresse suit : le point se partage, se rouvre, et l'onglet reste celui des cartes.
  await expect(page).toHaveURL(/lat=45\.7[56]&lon=4\.8[234]/);
  await expect(page).toHaveURL(/vue=carte/);
  // La prevision de ce point arrive, les cartes se recentrent dessus, et l'altitude vient du modele.
  await expect(page.getByLabel(/^Carte radar autour de Point /)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/161 m/)).toBeVisible();
});

test('le bouton « au centre de la carte » ouvre le point sous le réticule, au clavier', async ({
  page,
}) => {
  await openCartes(page);
  const button = page.getByRole('button', {
    name: 'Ouvrir le point au centre de la carte radar',
  });
  await button.focus();
  await page.keyboard.press('Enter');

  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText(POINT_TITLE, { timeout: 15000 });
  await expect(title).toBeFocused();
});

test('la carte de prévision ouvre aussi un point, mais pas celle du désaccord entre modèles', async ({
  page,
}) => {
  await openCartes(page);
  // Le modele de la carte suit la cascade et change d'une heure a l'autre : on attend la carte, pas un titre.
  const forecast = page.getByLabel(/^Carte de prévision .* autour de /);
  await expect(forecast).toBeVisible({ timeout: 20000 });
  // Les commandes de la prevision (calque, lecture) n'arrivent qu'avec la grille : la carte est prete.
  await expect(
    page.locator('section').filter({ has: forecast }).getByRole('button', { name: 'Lecture' }),
  ).toBeVisible();
  await settled(page, forecast);
  // Un bouton par carte qui sait ouvrir un point : radar et prevision, pas le desaccord.
  await expect(
    page.getByRole('button', { name: /^Ouvrir le point au centre de la carte/ }),
  ).toHaveCount(2);

  await forecast.click({ button: 'right' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(POINT_TITLE, {
    timeout: 15000,
  });
});

test('un point hors de la France métropolitaine ne s’ouvre pas, et la carte le dit', async ({
  page,
}) => {
  // Un lieu d'Alsace, pres du Rhin : cent quarante pixels a droite du centre, a ce zoom, c'est l'Allemagne.
  const radar = await openCartes(page, '/?lat=47.7&lon=7.5&nom=Alsace&alt=240&vue=carte');
  const box = await radar.boundingBox();
  expect(box).not.toBeNull();
  await radar.click({
    button: 'right',
    position: { x: (box?.width ?? 0) / 2 + 140, y: (box?.height ?? 0) / 2 },
  });

  await expect(
    page.getByRole('status').filter({ hasText: 'hors de la France métropolitaine' }),
  ).toBeVisible();
  // Rien n'a change : meme lieu, meme adresse.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alsace');
  await expect(page).toHaveURL(/lat=47\.7&lon=7\.5/);
  // La phrase parle du point regarde : une fleche du clavier deplace la carte, elle tombe.
  await radar.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(
    page.getByRole('status').filter({ hasText: 'hors de la France métropolitaine' }),
  ).toHaveCount(0);
  // Le bouton, lui, refuse de meme un centre qui sortirait de France : ici le centre est en France.
  await page.getByRole('button', { name: 'Ouvrir le point au centre de la carte radar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^Point 47,7\d° N, 7,\d{2}° E$/,
    { timeout: 15000 },
  );
});
