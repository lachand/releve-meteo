import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { openLyon, test } from './fixtures';

/*
 * « Quand ? » : le bulletin a l'heure de son choix, sous « Maintenant ». Des pastilles (ce soir,
 * demain, apres-demain...) et un curseur de 72 h choisissent l'heure ; la reponse est la phrase du
 * bulletin pour cette heure, avec le modele retenu a ce moment-la. L'horloge est figee au
 * 28 septembre 2026, 15 h 27 a Paris (apiStub.ts) : la premiere pastille est donc « Ce soir 20h ».
 */

function whenSheet(page: Page): Locator {
  return page
    .getByRole('heading', { name: 'Le bulletin à l’heure de votre choix' })
    .locator('xpath=ancestor::section');
}

/** Ce qu'un lecteur d'ecran lit dans la reponse : le bloc `status` de la feuille. */
function answerOf(sheet: Locator): Locator {
  return sheet.getByRole('status');
}

function slider(sheet: Locator): Locator {
  return sheet.getByRole('slider', { name: /^Une autre heure, jusqu’à \d+ h$/ });
}

test('« Quand ? » propose des heures et répond avec le bulletin du modèle retenu à cette heure', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  const sheet = whenSheet(page);
  await expect(sheet).toBeVisible();

  // Des pastilles dans l'ordre du temps, la premiere choisie d'office.
  const chips = sheet.getByRole('group', { name: 'Heures proposées' }).getByRole('button');
  await expect(chips.first()).toHaveText('Ce soir 20h');
  await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
  expect(await chips.count()).toBeGreaterThanOrEqual(4);
  await expect(sheet.locator('[aria-pressed="true"]')).toHaveCount(1);

  // La reponse est une phrase de bulletin : le modele y est nomme (provenance), jamais un chiffre nu.
  const answer = answerOf(sheet);
  await expect(answer).toContainText('Ce soir 20h');
  await expect(answer).toContainText(/AROME|ARPEGE|ECMWF|GFS|ICON/);
  await expect(answer).toContainText('°C');

  // Choisir « Demain 14h » change la reponse, et la pastille choisie, tout de suite. Le nom est exact :
  // « Après-demain 14h » contient « demain 14h ».
  const tomorrow = sheet.getByRole('button', { name: 'Demain 14h', exact: true });
  await tomorrow.click();
  await expect(tomorrow).toHaveAttribute('aria-pressed', 'true');
  await expect(chips.first()).toHaveAttribute('aria-pressed', 'false');
  await expect(answer).toContainText('Demain 14h');
  await expect(sheet.locator('[aria-pressed="true"]')).toHaveCount(1);
});

test('« Quand ? » : le curseur se manie au clavier, et la reponse suit une fois posé', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  const sheet = whenSheet(page);
  const range = slider(sheet);
  await expect(range).toBeVisible();
  const max = Number(await range.getAttribute('max'));
  expect(max).toBeGreaterThan(24);
  expect(max).toBeLessThanOrEqual(72);

  // Fin : l'heure la plus lointaine. Le curseur dit l'heure en mots tout de suite (aria-valuetext) ;
  // la reponse n'est lue qu'une fois le curseur laisse en paix.
  await range.focus();
  await range.press('End');
  await expect(range).toHaveValue(String(max));
  await expect(range).toHaveAttribute('aria-valuetext', new RegExp(`, dans ${max} h$`));
  const phrase = ((await range.getAttribute('aria-valuetext')) ?? '').replace(/, dans \d+ h$/, '');
  expect(phrase).not.toBe('');
  const lead = phrase.charAt(0).toUpperCase() + phrase.slice(1);
  await expect(answerOf(sheet)).toContainText(lead);

  // Debut : l'heure qui suit l'heure de « Maintenant », a une heure de celle-ci.
  await range.press('Home');
  await expect(range).toHaveValue('1');
  await expect(range).toHaveAttribute('aria-valuetext', /^aujourd’hui \d{2}h, dans 1 h$/);
  await expect(answerOf(sheet)).toContainText(/^Aujourd’hui \d{2}h /);
  // Une heure qui n'a pas de pastille : aucune pastille n'est marquee choisie.
  await expect(sheet.locator('[aria-pressed="true"]')).toHaveCount(0);
});

test('« Quand ? » dit la bascule de modèle avec sa raison, et jamais une valeur sans modèle', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  const sheet = whenSheet(page);
  const answer = answerOf(sheet);

  // Ce soir, c'est le modele d'aujourd'hui : aucune bascule a dire.
  await expect(answer).not.toContainText('n’est plus');

  // A la fin des 72 h, le modele a change depuis maintenant (AROME ne va pas si loin) : la phrase
  // le dit, avec ce qui l'a fait changer. Les raccords ne sont pas lisses (AGENTS.md, regle 6).
  const range = slider(sheet);
  await range.focus();
  await range.press('End');
  await expect(answer).toContainText('ce n’est plus', { timeout: 5000 });
  await expect(answer.getByRole('list').getByRole('listitem').first()).toBeVisible();
});

test('« Quand ? » : la reponse est un seul message de statut, annonce une fois', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  const sheet = whenSheet(page);
  // Un seul `status` dans la feuille : le curseur ne double pas la reponse dans une seconde region.
  await expect(sheet.getByRole('status')).toHaveCount(1);
  await expect(sheet.locator('output')).toHaveCount(0);
  await expect(sheet.locator('[aria-live]')).toHaveCount(0);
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
  test(`axe : « Quand ? » avec une bascule de modèle affichée, theme ${theme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await page.goto(LYON_URL);
    const sheet = whenSheet(page);
    await expect(sheet).toBeVisible({ timeout: 20000 });
    await page.waitForLoadState('networkidle');
    // L'etat le plus charge : une heure lointaine, avec sa bascule de modele et sa pluie.
    const range = slider(sheet);
    await range.focus();
    await range.press('End');
    await expect(answerOf(sheet)).toContainText('ce n’est plus', { timeout: 5000 });
    await page.waitForTimeout(600);
    expect(await violations(page)).toEqual([]);
  });
}
