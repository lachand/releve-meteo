import type { Page } from '@playwright/test';

/*
 * Ce que partagent les essais de regression visuelle (TESTING.md 6.3) : `visual.spec.ts` et la capture de
 * `quick.spec.ts`. Ils portent l'etiquette `VISUAL_TAG`, que le workflow « Visual references » et
 * `npm run e2e:visual` selectionnent.
 *
 * Les captures de reference (tests/e2e/*.spec.ts-snapshots) sont produites sur l'executeur de la CI,
 * jamais sur un poste : les polices et le lissage du texte different d'une machine a l'autre. Pour
 * accepter un changement voulu : `npm run visual:accept`.
 *
 * Tolerance. En CI : 0,2 % de pixels differents (TESTING.md 6.3) et l'ecart de couleur par pixel par
 * defaut de Playwright (0,2) : la meme image, sur le meme executeur, se reproduit a l'identique, donc tout
 * bloc deplace, absent ou recolore echoue. Sur un poste, les memes references sont lues avec une tolerance
 * large (8 % de pixels, ecart de couleur de 0,3) : un autre systeme ou d'autres polices systeme lissent le
 * texte autrement, et il ne reste de cette comparaison que l'attrape-grosses-erreurs (un bloc deplace ou
 * absent), la verite etant celle de la CI. `CI=1 npm run e2e:visual` applique sur un poste la tolerance de
 * la CI.
 */
export const VISUAL_TAG = '@visual';

const STRICT = Boolean(process.env.CI);

export const TOLERANCE = STRICT
  ? ({ threshold: 0.2, maxDiffPixelRatio: 0.002 } as const)
  : ({ threshold: 0.3, maxDiffPixelRatio: 0.08 } as const);

export const SCHEMES = ['light', 'dark'] as const;

/**
 * A 380 px la barre d'onglets est fixee en bas de l'ecran et recouvrirait un feuillet photographie seul :
 * on la rend invisible (sans changer la mise en page) pour ne photographier que le feuillet.
 */
export async function hideTabBar(page: Page): Promise<void> {
  await page.addStyleTag({
    content: 'nav:has([role="tablist"]) { visibility: hidden !important; }',
  });
}

/** Polices chargees, graphiques dessines et reseau au repos avant la prise de vue. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}
