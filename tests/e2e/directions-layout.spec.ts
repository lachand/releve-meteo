import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { seedAppearance } from './appearance';
import { test } from './fixtures';
import { auditLayout, describeIssues, layoutMilliseconds } from './layoutAudit';
import { settle } from './visualSupport';

/*
 * Mise en page de chaque direction visuelle (TESTING.md 6.8) : aucun texte ne sort de son cadre, aucun texte
 * n'en recouvre un autre, la page ne defile pas de cote. Les directions changent les polices, les marges, la
 * navigation et la place de chaque bloc : c'est ici que se voit un mot qui ne tient plus dans sa carte.
 *
 * Les cinq largeurs sont celles ou la mise en page change : 320 px (le plus petit telephone), 390 px (un
 * telephone courant), 768 px (une tablette droite : la colonne de feuillets est large, pas encore en deux
 * colonnes), 900 px (deux colonnes de feuillets, navigation de bureau) et 1280 px (colonnes d'un journal,
 * navigation laterale). Chaque vue est relue : jour, heures, 15 jours, modeles, fiabilite et cartes,
 * puis les reglages et la recherche.
 *
 * Geometrie seulement, donc Chromium seul : les couleurs n'y changent rien, et les autres moteurs ne
 * trouveraient rien de plus pour un temps triple. Le theme sombre change pourtant des blocs entiers (fonds de
 * carte, filets, accents) : il est relu, en plus du clair, aux deux largeurs de reference des telephones et du bureau.
 */

const DIRECTIONS = ['carnet', 'console', 'gazette', 'ciel', 'lisible'] as const;

const SIZES = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 900, height: 800 },
  { width: 1280, height: 900 },
] as const;

type Scheme = 'light' | 'dark';

const SCHEMES: readonly Scheme[] = ['light', 'dark'];

/** Le sombre n'est releve qu'ici : 390 px (telephone) et 1280 px (bureau, colonnes d'un journal). */
const DARK_WIDTHS: ReadonlySet<number> = new Set([390, 1280]);

interface ViewCase {
  readonly name: string;
  /** Adresse relative : la vue choisie par `vue=`, le lieu par le lien de partage de Lyon. */
  readonly url: string;
  /** Ce qui dit que la vue est affichee, donnees comprises. */
  readonly ready: (page: Page) => Locator;
}

const VIEW_URL = (view: string): string => LYON_URL.replace('/?', `/?vue=${view}&`);

const VIEWS: readonly ViewCase[] = [
  // La vue Fiabilite vient en premier, sur une page neuve : c'est la que les colonnes d'un journal etaient
  // 8 s plus lentes (un feuillet ouvert de 2 700 px dans une pile de 3 800 px). Plus tard dans l'essai, les
  // donnees gardees la rendent rapide et le defaut se cacherait.
  {
    name: 'fiabilite',
    url: VIEW_URL('fiabilite'),
    ready: (page) => page.getByRole('table', { name: /Erreur absolue moyenne.*Température/ }),
  },
  {
    name: 'jour',
    url: LYON_URL,
    ready: (page) => page.getByText('Modèle retenu', { exact: true }),
  },
  {
    name: 'heures',
    url: VIEW_URL('heures'),
    ready: (page) => page.getByRole('img', { name: /Probabilité de pluie heure par heure/ }),
  },
  {
    name: '15 jours',
    url: VIEW_URL('jours'),
    ready: (page) => page.getByRole('heading', { name: /jours, modèle retenu chaque jour/ }),
  },
  {
    name: 'modeles',
    url: VIEW_URL('modeles'),
    ready: (page) => page.getByText('Modèle retenu', { exact: true }),
  },
  {
    name: 'cartes',
    url: VIEW_URL('carte'),
    ready: (page) => page.getByRole('heading', { name: /Pluie observée, deux dernières heures/ }),
  },
];

// Le service worker relaie les tuiles de carte avec ses propres requetes, que `page.route` n'intercepte pas.
test.use({ serviceWorkers: 'block' });

async function prepare(
  page: Page,
  direction: string,
  size: { width: number; height: number },
  scheme: Scheme,
) {
  await page.setViewportSize(size);
  // Pas de fondu ni d'animation : la geometrie mesuree est la geometrie finale.
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await seedAppearance(page, { theme: scheme, direction });
  await stubApis(page);
}

/** Attend la page posee, ouvre tout (le contenu replie est dans le document) puis releve la mise en page. */
async function expectClean(page: Page, label: string): Promise<void> {
  await page.evaluate(() => {
    for (const details of document.querySelectorAll('details')) {
      details.open = true;
    }
  });
  await page.waitForTimeout(400);
  const issues = await auditLayout(page);
  expect.soft(describeIssues(issues), label).toEqual([]);
}

for (const direction of DIRECTIONS) {
  for (const size of SIZES) {
    for (const scheme of SCHEMES) {
      if (scheme === 'dark' && !DARK_WIDTHS.has(size.width)) {
        continue;
      }
      const suffix = scheme === 'dark' ? ', sombre' : '';
      test(`mise en page : ${direction}, ${size.width} px${suffix}`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chromium', 'geometrie identique sous chaque moteur');
        test.setTimeout(150000);
        await prepare(page, direction, size, scheme);
        const where = `${direction} ${size.width} px${suffix}`;

        for (const view of VIEWS) {
          await test.step(`vue ${view.name}`, async () => {
            await page.goto(view.url);
            await expect(view.ready(page).first()).toBeVisible({ timeout: 20000 });
            await settle(page);
            // Les colonnes equilibrees d'un journal ne doivent pas rendre la page lente (voir layoutMilliseconds).
            // Mesure AVANT d'ouvrir les feuillets : c'est l'etat d'arrivee, ou un seul feuillet est tres haut.
            expect(
              await layoutMilliseconds(page),
              `mise en page de la vue ${view.name}`,
            ).toBeLessThan(2000);
            await expectClean(page, `${where}, vue ${view.name}`);
          });
        }

        await test.step('reglages', async () => {
          await page.goto(LYON_URL);
          await expect(page.getByText('Modèle retenu', { exact: true }).first()).toBeVisible({
            timeout: 20000,
          });
          await page.getByRole('button', { name: 'Réglages' }).click();
          await expect(page.getByRole('group', { name: 'Style' })).toBeVisible();
          await settle(page);
          await expectClean(page, `${where}, reglages`);
        });

        await test.step('recherche de commune', async () => {
          await page.goto('/');
          const search = page.getByLabel('Chercher une commune');
          await expect(search).toBeVisible({ timeout: 20000 });
          await search.fill('Lyon');
          await expect(page.getByRole('button', { name: 'Lyon, Rhône', exact: true })).toBeVisible({
            timeout: 15000,
          });
          await settle(page);
          await expectClean(page, `${where}, recherche`);
        });
      });
    }
  }
}

test.describe('premier lancement', () => {
  // Les trois cartes du premier lancement (observe, estime, prevu) : elles sont fermees par defaut dans
  // les essais, ici on les voit comme sur un appareil neuf.
  test.use({ firstLaunch: true });

  for (const direction of DIRECTIONS) {
    for (const size of SIZES) {
      test(`mise en page : ${direction}, ${size.width} px, cartes du premier lancement`, async ({
        page,
      }, testInfo) => {
        test.skip(testInfo.project.name !== 'chromium', 'geometrie identique sous chaque moteur');
        await prepare(page, direction, size, 'light');
        await page.goto('/');
        await expect(page.getByLabel('Chercher une commune')).toBeVisible({ timeout: 20000 });
        await settle(page);
        await expectClean(page, `${direction} ${size.width} px, premier lancement`);
      });
    }
  }
});
