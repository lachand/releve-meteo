import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { stubApis } from './apiStub';
import AxeBuilder from './axe';
import { openAllSheets, openLyon, pressButton, tabByLabel, test } from './fixtures';

/*
 * Observation rapide : un geste (« Il pleut », « Sec », « Brouillard », « Neige ») sous « Maintenant »,
 * qui fige ce que chaque modele prevoyait pour l'heure et le dit tout de suite ; puis, dans Fiabilite,
 * « Vos observations rapides face aux modeles », qui ne conclut rien avant 8 observations.
 * L'horloge est figee au 28 septembre 2026, 15 h 27 a Paris (apiStub.ts) : l'heure figee est 16h.
 */

function bar(page: Page): Locator {
  return page
    .getByRole('heading', { name: 'Qu’y a-t-il dehors ?' })
    .locator('xpath=ancestor::section');
}

async function noteRain(page: Page): Promise<void> {
  const section = bar(page);
  await expect(section).toBeVisible();
  // Sous Firefox en CI, ce clic tombe parfois a cote du bouton (trois essais instables sur K10, le statut
  // reste vide) : on s'assure qu'il l'atteint, sans jamais le repeter une fois recu (une seule observation).
  await pressButton(section.getByRole('button', { name: 'Il pleut', exact: true }));
  await expect(section.getByRole('status')).toContainText('Noté');
}

test('un geste fige ce que chaque modèle prévoyait pour l’heure, le dit, et se laisse annuler', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  const section = bar(page);
  const group = section.getByRole('group', { name: 'Ce que vous voyez dehors' });
  await expect(group.getByRole('button')).toHaveText(['Il pleut', 'Sec', 'Brouillard', 'Neige']);
  // Au départ, rien n'est dit ni annulable.
  await expect(section.getByRole('status')).toHaveText('');
  await expect(section.getByRole('button', { name: 'Annuler' })).toHaveCount(0);

  await noteRain(page);
  const status = section.getByRole('status');
  // La confirmation nomme l'heure figee et chaque modele, avec ce qu'il prevoyait (ou « non noté »).
  await expect(status).toContainText('Ce que les modèles prévoyaient pour 16h');
  await expect(status).toContainText(/ICON-D2\s: (de la pluie|pas de pluie|non noté)/);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('meteo-fr:quick-observations') ?? '[]').length,
    ),
  ).toBe(1);

  // Un second geste dans la meme heure remplace le premier ; « Annuler » retire le geste.
  await section.getByRole('button', { name: 'Brouillard', exact: true }).click();
  await expect(status).toContainText('Noté : brouillard');
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('meteo-fr:quick-observations') ?? '[]').length,
    ),
  ).toBe(1);
  await section.getByRole('button', { name: 'Annuler' }).click();
  await expect(status).toHaveText('');
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('meteo-fr:quick-observations') ?? '[]').length,
    ),
  ).toBe(0);
});

test('dans Fiabilité, les observations disent « n sur 8 » et ne concluent rien avant', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  await noteRain(page);

  await tabByLabel(page, 'Fiabilité').click();
  // Le titre existe aussi dans le sommaire (un bouton) : on vise l'intitule de section.
  const title = page.getByRole('heading', { name: 'Vos observations rapides face aux modèles' });
  await expect(title).toBeVisible({ timeout: 15000 });
  // Replié d'office : on l'ouvre, comme le ferait l'utilisateur.
  await title.click();
  const panel = title.locator('xpath=ancestor::details');
  await expect(panel).toHaveAttribute('open', '');
  await expect(panel).toContainText('1 observation sur 8 avant de comparer les modèles');
  await expect(panel).toContainText('rien n’est conclu d’ici là');
  // Le tableau dit, par modele, ce qui est compte ; la liste, ce que vous avez vu.
  await expect(panel.getByRole('table')).toBeVisible();
  await expect(panel.getByRole('rowheader', { name: 'ICON-D2' })).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Vos dernières observations' })).toContainText(
    'il pleut',
  );
  await expect(panel).not.toContainText('a le plus souvent vu juste');

  // Supprimer l'observation vide la liste et le tableau.
  await panel.getByRole('button', { name: /^Supprimer l’observation du/ }).click();
  await expect(panel.getByRole('table')).toHaveCount(0);
  await expect(panel).toContainText('Aucune observation pour ce lieu');
});

async function violations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations.map(
    (v) =>
      `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes
        .slice(0, 4)
        .map((n) => n.target.join(' '))
        .join(' ; ')}`,
  );
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe : observation notée, sous Maintenant puis dans Fiabilité, theme ${theme}`, async ({
    page,
  }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await openLyon(page);
    await noteRain(page);
    await page.waitForLoadState('networkidle');
    // Sous « Maintenant » : la confirmation et « Annuler » affiches.
    expect(await violations(page)).toEqual([]);

    // Dans Fiabilité : le tableau et la liste affiches.
    await tabByLabel(page, 'Fiabilité').click();
    // Les feuillets arrivent avec les donnees : ouvrir avant leur arrivee n'ouvrirait rien.
    await expect(
      page.getByRole('heading', { name: 'Vos observations rapides face aux modèles' }),
    ).toBeVisible({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);
    await openAllSheets(page);
    await expect(page.getByRole('list', { name: 'Vos dernières observations' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
