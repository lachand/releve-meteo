import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { openAllSheets, test } from './fixtures';

/*
 * « Voir les valeurs » sous chaque graphique (déclaration d'accessibilité) : sur chaque onglet,
 * chaque graphique a son bouton (ou son tableau visible), tous les tableaux s'ouvrent et la page
 * ouverte n'enfreint aucune règle axe. Le tableau n'est rendu qu'ouvert : c'est ici qu'on le
 * voit en vrai, avec ses légendes, ses en-têtes de ligne et ses défilements au clavier.
 * Les tableaux sont du HTML simple, sans rendu propre à un moteur : Chromium (et le profil
 * étroit, qui est aussi du Chromium) suffit, et ne double pas le temps des analyses axe.
 */

/** Graphiques de chaque onglet, au moins : une régression qui en perdrait un (ou la garde elle-même) se verrait. */
const MINIMUM = { jour: 1, heures: 6, jours: 1, carte: 0, modeles: 1, fiabilite: 2 } as const;
const VIEWS = ['jour', 'heures', 'jours', 'carte', 'modeles', 'fiabilite'] as const;

for (const view of VIEWS) {
  test(`valeurs : chaque graphique de l'onglet ${view} a son tableau, ouvert sans violation axe`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Tableaux en HTML simple : Chromium suffit');
    test.slow();
    await page.emulateMedia({ colorScheme: 'light' });
    await stubApis(page);
    await page.goto(LYON_URL.replace('/?', `/?vue=${view}&`));
    await expect(page.getByRole('tabpanel')).toBeVisible({ timeout: 20000 });
    await page.waitForLoadState('networkidle');
    // Laisse les graphiques se poser (garde de repos : voir idle.spec.ts).
    await page.waitForTimeout(1200);

    // Chaque graphique dessiné (canvas) a, dans sa feuille, un « Voir les valeurs » ou un tableau visible.
    const withoutValues = await page.evaluate(() =>
      [...document.querySelectorAll('canvas')]
        .filter((canvas) => canvas.closest('[data-chart-values]') === null)
        .filter((canvas) => {
          const sheet = canvas.closest('section');
          return sheet === null || sheet.querySelector('[data-chart-values], table') === null;
        })
        .map((canvas) => canvas.getAttribute('aria-label') ?? 'graphique sans nom'),
    );
    expect(withoutValues, `graphiques sans valeurs : ${withoutValues.join(' ; ')}`).toEqual([]);

    // Les feuillets repliables d'office (Fiabilité, Aujourd'hui) cachent leurs graphiques : on les ouvre.
    await openAllSheets(page);
    // Ouvre tout. Le bouton d'un tableau ouvert se lit « Masquer » : le compte descend à zéro.
    const toggles = page.getByRole('button', { name: /^Voir les valeurs/ });
    let opened = 0;
    while ((await toggles.count()) > 0 && opened < 40) {
      await toggles.first().click();
      opened += 1;
    }
    test.info().annotations.push({ type: 'tableaux ouverts', description: String(opened) });
    expect(opened).toBeGreaterThanOrEqual(MINIMUM[view]);
    // Une feuille peut n'avoir aucun graphique (carte : des images, voir la déclaration).
    const regions = page.getByRole('region', { name: /^Valeurs du graphique/ });
    await expect(regions).toHaveCount(opened);
    for (const region of await regions.all()) {
      await expect(region.getByRole('table')).toBeVisible();
      await expect(region.getByRole('table').locator('caption')).not.toBeEmpty();
    }

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes
            .slice(0, 4)
            .map((n) => n.target.join(' '))
            .join(' ; ')}`,
      ),
    ).toEqual([]);
  });
}
