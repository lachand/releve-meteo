import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';
import { settle } from './visualSupport';

/*
 * Les images de la fiche Google Play (PLAY_STORE.md) : des captures de l'application au format d'un
 * telephone (360 x 720 points a trois pixels par point : 1080 x 2160, le rapport 2 pour 1 que la console
 * accepte au plus), et le graphique de presentation (1024 x 500). Contenu fixe (Lyon, API simulees,
 * horloge figee) : les memes images a chaque fois, sans donnee personnelle.
 *
 * Ce n'est pas un essai : sans STORE_SCREENS=1 il est ignore. `npm run store:screens` le lance et range
 * les images dans `store-screens/` (hors depot : le proprietaire du compte les regenere et les relit
 * avant de les envoyer a la console). Chaque image verifie sa propre taille : la console refuse les autres.
 */

const OUTPUT = join(process.cwd(), 'store-screens');
const ENABLED = process.env.STORE_SCREENS === '1';

/** Largeur et hauteur d'un PNG, lues dans son en-tete. */
function pngSize(path: string): { width: number; height: number } {
  const header = readFileSync(path).subarray(0, 24);
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

interface Screen {
  readonly file: string;
  readonly scheme: 'light' | 'dark';
  /** Valeur du parametre `vue`, ou null pour l'onglet Aujourd'hui. */
  readonly view: string | null;
  /** Titre a amener en haut de l'ecran : la partie de la vue qui montre le mieux l'application. */
  readonly scrollTo: string | null;
}

const SCREENS: readonly Screen[] = [
  { file: '01-aujourdhui', scheme: 'light', view: null, scrollTo: null },
  { file: '02-heure-par-heure', scheme: 'light', view: 'heures', scrollTo: null },
  { file: '03-modeles', scheme: 'light', view: 'modeles', scrollTo: null },
  { file: '04-fiabilite', scheme: 'light', view: 'fiabilite', scrollTo: null },
  // L'etat vide « La prévision a bougé » (aucune prevision gardee la veille) est evite : la capture
  // montre les dix jours, chacun avec son modele retenu.
  {
    file: '05-dix-jours',
    scheme: 'light',
    view: 'jours',
    scrollTo: '10 jours, modèle retenu chaque jour',
  },
  { file: '06-aujourdhui-sombre', scheme: 'dark', view: null, scrollTo: null },
] as const;

test.describe('captures de la fiche Google Play', () => {
  test.skip(!ENABLED, 'Images de la fiche : STORE_SCREENS=1 (npm run store:screens)');
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium seulement');
  test.use({
    viewport: { width: 360, height: 720 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  });

  test.beforeAll(() => mkdirSync(OUTPUT, { recursive: true }));

  for (const screen of SCREENS) {
    test(`capture ${screen.file}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: screen.scheme, reducedMotion: 'reduce' });
      await stubApis(page);
      await page.goto(screen.view === null ? LYON_URL : `${LYON_URL}&vue=${screen.view}`);
      await expect(page.getByRole('tabpanel').getByRole('heading').first()).toBeVisible({
        timeout: 15000,
      });
      await settle(page);
      if (screen.scrollTo !== null) {
        const heading = page.getByRole('heading', { name: screen.scrollTo });
        await expect(heading).toBeVisible();
        await heading.evaluate((element) => element.scrollIntoView({ block: 'start' }));
        await settle(page);
      }
      const path = join(OUTPUT, `${screen.file}.png`);
      await page.screenshot({ path });
      expect(pngSize(path)).toEqual({ width: 1080, height: 2160 });
    });
  }
});

test.describe('graphique de presentation de la fiche Google Play', () => {
  test.skip(!ENABLED, 'Images de la fiche : STORE_SCREENS=1 (npm run store:screens)');
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium seulement');
  // Un pixel par point : la console veut exactement 1024 x 500.
  test.use({
    viewport: { width: 1024, height: 500 },
    deviceScaleFactor: 1,
    hasTouch: false,
    isMobile: false,
  });

  test.beforeAll(() => mkdirSync(OUTPUT, { recursive: true }));

  test('1024 x 500', async ({ page }) => {
    await page.goto('/lire.html');
    await page.setContent(`<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <style>
      @font-face { font-family: 'EB Garamond'; src: url('/fonts/garamond-600-normal.woff2') format('woff2'); font-weight: 600; }
      @font-face { font-family: 'EB Garamond'; src: url('/fonts/garamond-400-italic.woff2') format('woff2'); font-weight: 400; font-style: italic; }
      @font-face { font-family: 'IBM Plex Sans'; src: url('/fonts/plex-sans-400.woff2') format('woff2'); font-weight: 400; }
      html, body { margin: 0; width: 1024px; height: 500px; overflow: hidden; }
      body {
        display: flex; align-items: center; gap: 64px; padding: 0 72px; box-sizing: border-box;
        background-color: #f2ede2; color: #1c2733;
        background-image:
          repeating-linear-gradient(0deg, rgba(214, 204, 184, 0.55) 0 1px, transparent 1px 40px),
          repeating-linear-gradient(90deg, rgba(214, 204, 184, 0.55) 0 1px, transparent 1px 40px);
      }
      img { width: 280px; height: 280px; flex: none; box-shadow: 0 0 0 1px #d6ccb8; }
      h1 { font-family: 'EB Garamond', Georgia, serif; font-weight: 600; font-size: 132px; line-height: 1; margin: 0; }
      p { font-family: 'EB Garamond', Georgia, serif; font-style: italic; font-size: 40px; line-height: 1.25; margin: 16px 0 0; }
      p.sources { font-family: 'IBM Plex Sans', system-ui, sans-serif; font-style: normal; font-size: 24px; color: #5b6570; margin-top: 28px; }
    </style>
  </head>
  <body>
    <img src="/icons/icon-512.png" alt="" />
    <div>
      <h1>Relevé</h1>
      <p>La météo de France, avec ses sources.</p>
      <p class="sources">Quel modèle dit quoi, et jusqu’où s’y fier.</p>
    </div>
  </body>
</html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const path = join(OUTPUT, '00-graphique-de-presentation.png');
    await page.screenshot({ path });
    expect(pngSize(path)).toEqual({ width: 1024, height: 500 });
  });
});
