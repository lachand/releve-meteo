import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import AxeBuilder from './axe';
import { openSheetIn, test } from './fixtures';

/*
 * Alertes personnelles, plage d'heures et pause : une regle ne compte que les heures de prevision
 * qu'on lui donne, et se tait le temps d'une pause sans disparaitre. L'horloge de la page est figee
 * (lundi 28 septembre 2026, 15 h 27 a Paris) : les dates dites sont donc celles-ci.
 */

async function openLyonAlerts(page: Page): Promise<void> {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  await openEditor(page);
}

async function openEditor(page: Page): Promise<void> {
  const form = page.getByRole('form', { name: 'Nouvelle alerte' });
  await openSheetIn(page.locator('#section-alerts'));
  await expect(form).toBeVisible();
}

/** Regle « Température au-dessus de moins 50 °C » : vraie a toute heure, donc la premiere heure dite est celle de la plage. */
async function addAlwaysTrueRule(page: Page, hours: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Nouvelle alerte' });
  await form.getByLabel('Sens').selectOption('gt');
  await form.getByLabel('Seuil (°C)').fill('-50');
  await form.getByLabel('Heures concernées').selectOption(hours);
  await form.getByRole('button', { name: 'Ajouter' }).click();
}

const banner = (page: Page) => page.getByRole('region', { name: 'Votre alerte est franchie' });
const ruleList = (page: Page) => page.getByRole('list', { name: 'Alertes pour Lyon' });

test('une plage d’heures décale la première heure dite, et la pause fait taire la règle puis la rend', async ({
  page,
}) => {
  // Mesure du 2026-12-29 sous WebKit, trois processus en parallele : 29 s pour un delai de 30 s. Le delai est
  // triple ; aucune assertion n'est retiree.
  test.slow();
  await openLyonAlerts(page);

  // Sans plage, la regle franchit des la premiere heure evaluee : l'heure qui suit l'heure en cours.
  await addAlwaysTrueRule(page, 'all');
  await expect(banner(page)).toContainText('Température au-dessus de \u221250 °C : dès lundi 16h');

  // Avec la plage de nuit, seules les heures de 22 h a 7 h comptent : la premiere est ce soir a 22 h.
  await ruleList(page)
    .getByRole('button', { name: /^Supprimer l’alerte/ })
    .click();
  await addAlwaysTrueRule(page, 'night');
  await expect(banner(page)).toContainText(
    'Température au-dessus de \u221250 °C, de 22 h à 7 h : dès lundi 22h',
  );
  await expect(ruleList(page).getByRole('checkbox', { name: /de 22\sh à 7\sh$/ })).toBeChecked();

  // La pause fait taire la regle, qui reste listee avec sa plage.
  await ruleList(page).getByText('Mettre en pause').click();
  await ruleList(page).getByRole('button', { name: 'Une semaine' }).click();
  await expect(banner(page)).toBeHidden();
  await expect(ruleList(page).getByText('En pause jusqu’à lundi 15h')).toBeVisible();
  await expect(ruleList(page).getByRole('button', { name: /^Reprendre l’alerte/ })).toBeFocused();

  // Elle survit au rechargement : la pause est gardee sur l'appareil.
  await page.reload();
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  await openEditor(page);
  await expect(ruleList(page).getByText('En pause jusqu’à lundi 15h')).toBeVisible();
  await expect(banner(page)).toBeHidden();

  // Reprendre : la regle repart, et le focus revient au menu de pause.
  await ruleList(page)
    .getByRole('button', { name: /^Reprendre l’alerte/ })
    .click();
  await expect(banner(page)).toContainText('dès lundi 22h');
  await expect(ruleList(page).getByText('Mettre en pause')).toBeFocused();
  await expect(ruleList(page).getByText(/En pause jusqu’à/)).toHaveCount(0);
});

test('« Autres heures » refuse deux heures identiques, et accepte minuit comme fin', async ({
  page,
}) => {
  await openLyonAlerts(page);
  const form = page.getByRole('form', { name: 'Nouvelle alerte' });
  await form.getByLabel('Heures concernées').selectOption('custom');
  await form.getByLabel('Heure de début').selectOption('18');
  await form.getByLabel('Heure de fin').selectOption('18');
  await expect(form.getByText('Choisissez deux heures différentes.')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Ajouter' })).toBeDisabled();

  await form.getByLabel('Heure de fin').selectOption('0');
  await expect(form.getByRole('button', { name: 'Ajouter' })).toBeEnabled();
  await form.getByLabel('Sens').selectOption('gt');
  await form.getByLabel('Seuil (°C)').fill('-50');
  await form.getByRole('button', { name: 'Ajouter' }).click();
  await expect(ruleList(page).getByRole('checkbox', { name: /de 18\sh à minuit$/ })).toBeChecked();
  // Dix-huit heures est la premiere heure de la plage a venir (il est 15 h 27) : « dès lundi 18h ».
  await expect(banner(page)).toContainText('de 18 h à minuit : dès lundi 18h');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`l’éditeur d’alertes, plage et pause, passe axe et garde des cibles de 44 px, thème ${scheme}`, async ({
    page,
  }) => {
    // Mesure du 2026-12-29 sous WebKit, trois processus en parallele : 27 s pour un delai de 30 s. Le delai est
    // triple ; aucune assertion n'est retiree.
    test.slow();
    await page.emulateMedia({ colorScheme: scheme });
    await openLyonAlerts(page);
    await addAlwaysTrueRule(page, 'custom');
    await ruleList(page).getByText('Mettre en pause').click();
    // Menu de pause ouvert, puis une pause en cours : les deux etats sont lus.
    const results = async () =>
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations;
    expect((await results()).map((violation) => violation.id)).toEqual([]);
    await ruleList(page).getByRole('button', { name: '24 heures' }).click();
    await expect(ruleList(page).getByText(/En pause jusqu’à/)).toBeVisible();
    expect((await results()).map((violation) => violation.id)).toEqual([]);

    if ((page.viewportSize()?.width ?? 0) <= 500) {
      const small = await page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Me signaler, pour ce lieu' }) })
        .evaluate((section) => {
          const found: string[] = [];
          for (const element of section.querySelectorAll<HTMLElement>(
            'button, summary, select, input:not([type="hidden"])',
          )) {
            // Une case a cocher se touche par son etiquette, qui l'enveloppe sur 44 px.
            const target =
              element instanceof HTMLInputElement && element.type === 'checkbox'
                ? (element.closest('label') ?? element)
                : element;
            const box = target.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) {
              continue;
            }
            if (box.width < 43.5 || box.height < 43.5) {
              found.push(
                `${element.tagName.toLowerCase()} ${Math.round(box.width)}x${Math.round(box.height)}`,
              );
            }
          }
          return found;
        });
      expect(small, `cibles trop petites : ${small.join(' ; ')}`).toEqual([]);
    }
  });
}
