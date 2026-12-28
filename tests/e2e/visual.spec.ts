import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';
import { SCHEMES, TOLERANCE, VISUAL_TAG, hideTabBar, settle } from './visualSupport';

// Regression visuelle (TESTING.md 6.3) : onze ecrans, en clair et en sombre, au profil large (chromium,
// 1280 px) et a 380 px (mobile-380). Horloge figee et API simulees par `stubApis` : seul un changement de
// rendu fait echouer. Les references, la tolerance et la procedure pour accepter un changement voulu sont
// dans `visualSupport.ts`. Firefox et WebKit rendent le texte autrement et n'ont pas de reference.
//
// Les onglets : `ready` nomme ce qui n'existe qu'une fois les donnees de l'onglet chargees (un titre
// present des le premier rendu ne dit pas que la prevision est arrivee).
interface View {
  readonly key: string;
  readonly name: string;
  readonly ready: (page: Page) => Locator;
}

const VIEWS: readonly View[] = [
  {
    key: 'jour',
    name: 'aujourdhui',
    ready: (page) => page.getByText('Modèle retenu', { exact: true }),
  },
  {
    key: 'heures',
    name: 'detail-horaire',
    ready: (page) => page.getByRole('img', { name: /Probabilité de pluie heure par heure/ }),
  },
  {
    key: 'jours',
    name: 'quinze-jours',
    ready: (page) => page.getByRole('heading', { name: /jours, modèle retenu chaque jour/ }),
  },
  {
    key: 'modeles',
    name: 'modeles',
    ready: (page) => page.getByText('Modèle retenu', { exact: true }),
  },
  {
    key: 'fiabilite',
    name: 'fiabilite',
    ready: (page) => page.getByRole('table', { name: /Erreur absolue moyenne.*Température/ }),
  },
];

for (const colorScheme of SCHEMES) {
  for (const view of VIEWS) {
    test(
      `capture : ${view.name}, theme ${colorScheme}`,
      { tag: VISUAL_TAG },
      async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await stubApis(page);
        await page.goto(view.key === 'jour' ? LYON_URL : `${LYON_URL}&vue=${view.key}`);
        await expect(view.ready(page).first()).toBeVisible({ timeout: 15000 });
        await settle(page);

        await expect(page).toHaveScreenshot(`${view.name}-${colorScheme}.png`, {
          animations: 'disabled',
          ...TOLERANCE,
        });
      },
    );
  }
}

// Le premier lancement (K10) : les trois cartes seules. Les autres captures partent d'un appareil qui les a
// deja fermees (tests/e2e/fixtures.ts) : une capture de la fenetre montrerait sinon les cartes a la place du
// releve. Ici l'appareil est neuf, sur l'accueil de recherche, et on photographie les cartes elles-memes.
test.describe('premier lancement', () => {
  test.use({ firstLaunch: true });

  for (const colorScheme of SCHEMES) {
    test(
      `capture : premier lancement, theme ${colorScheme}`,
      { tag: VISUAL_TAG },
      async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await stubApis(page);
        await page.goto('/');
        const cards = page.getByRole('region', { name: 'Ce que garantit chaque étiquette' });
        await expect(cards).toBeVisible();
        await settle(page);

        await expect(cards).toHaveScreenshot(`premier-lancement-${colorScheme}.png`, {
          animations: 'disabled',
          ...TOLERANCE,
        });
      },
    );
  }
});

// « Quand ? » est sous la ligne de flottaison de la capture de l'accueil : on photographie la feuille
// elle-meme, dans son etat le plus charge (une heure lointaine, avec la bascule de modele et la pluie).
for (const colorScheme of SCHEMES) {
  test(
    `capture : quand, theme ${colorScheme}`,
    { tag: VISUAL_TAG },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await stubApis(page);
      await page.goto(LYON_URL);
      const sheet = page
        .getByRole('heading', { name: 'Le bulletin à l’heure de votre choix' })
        .locator('xpath=ancestor::section');
      await expect(sheet).toBeVisible({ timeout: 15000 });
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);
      // La pastille repond tout de suite ; l'attente laisse le modele retenu se poser (la verification arrive).
      await sheet.getByRole('button', { name: 'Jeudi 14h', exact: true }).click();
      await hideTabBar(page);
      await page.waitForTimeout(800);

      await expect(sheet).toHaveScreenshot(`quand-${colorScheme}.png`, {
        animations: 'disabled',
        ...TOLERANCE,
      });
    },
  );
}

// La comparaison des modeles est en bas de l'onglet Modeles, sous la ligne de flottaison : on photographie
// son feuillet (le graphique des modeles superposes et ses reglages).
for (const colorScheme of SCHEMES) {
  test(
    `capture : comparaison, theme ${colorScheme}`,
    { tag: VISUAL_TAG },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await stubApis(page);
      await page.goto(`${LYON_URL}&vue=modeles`);
      const sheet = page
        .getByRole('heading', { name: 'Tous les modèles superposés' })
        .locator('xpath=ancestor::section');
      await expect(sheet).toBeVisible({ timeout: 15000 });
      await expect(sheet.getByRole('img').first()).toBeVisible();
      await hideTabBar(page);
      await settle(page);

      await expect(sheet).toHaveScreenshot(`comparaison-${colorScheme}.png`, {
        animations: 'disabled',
        ...TOLERANCE,
      });
    },
  );
}

// Les etats que TESTING.md 6.3 demande en plus : l'erreur (la prevision echoue, rien n'est en cache), la
// vigilance orange (le bandeau qui ouvre le releve) et la page servie hors ligne.
for (const colorScheme of SCHEMES) {
  test(
    `capture : erreur, theme ${colorScheme}`,
    { tag: VISUAL_TAG },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await stubApis(page, { failForecast: true });
      await page.goto(LYON_URL);
      await expect(page.getByText('Prévision indisponible.')).toBeVisible({ timeout: 15000 });
      await settle(page);

      await expect(page).toHaveScreenshot(`erreur-${colorScheme}.png`, {
        animations: 'disabled',
        ...TOLERANCE,
      });
    },
  );

  test(
    `capture : vigilance orange, theme ${colorScheme}`,
    { tag: VISUAL_TAG },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await stubApis(page, { vigilance: { storms: 3 } });
      await page.goto(LYON_URL);
      const banner = page.getByRole('region', { name: 'Vigilance orange · Rhône (69)' });
      await expect(banner).toBeVisible({ timeout: 15000 });
      await settle(page);

      await expect(banner).toHaveScreenshot(`vigilance-${colorScheme}.png`, {
        animations: 'disabled',
        ...TOLERANCE,
      });
    },
  );

  test(
    `capture : hors ligne, theme ${colorScheme}`,
    { tag: VISUAL_TAG },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'References de rendu : Chromium seulement');
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('/offline.html');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
      await settle(page);

      await expect(page).toHaveScreenshot(`hors-ligne-${colorScheme}.png`, {
        animations: 'disabled',
        ...TOLERANCE,
      });
    },
  );
}
