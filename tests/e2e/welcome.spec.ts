import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import AxeBuilder from './axe';
import { openLyon, test } from './fixtures';

/*
 * Le premier lancement (K10) : trois cartes disent ce que garantit chaque etiquette de provenance (observe,
 * estime, prevu), avec le lien « Lire » de chacune. Elles sont dans le flux de la page, ne bloquent rien,
 * se ferment une a une ou d'un coup, et la fermeture est retenue sur l'appareil. Ici l'appareil est neuf :
 * `firstLaunch` desarme la fermeture que les autres essais posent d'avance (tests/e2e/fixtures.ts).
 */
test.use({ firstLaunch: true });

const TITLE = 'Ce que garantit chaque étiquette';

function region(page: Page): Locator {
  return page.getByRole('region', { name: TITLE });
}

function closeButton(page: Page, label: string): Locator {
  return page.getByRole('button', { name: `Fermer l’explication « ${label} »` });
}

test('montre les trois cartes sur l’accueil d’un appareil neuf, avec leur lien « Lire »', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto('/');
  await expect(region(page)).toBeVisible();
  await expect(region(page).getByRole('heading', { level: 3 })).toHaveText([
    'Observé',
    'Estimé',
    'Prévu',
  ]);
  for (const [label, anchor] of [
    ['Observé', 'observe'],
    ['Estimé', 'estime'],
    ['Prévu', 'prevu'],
  ] as const) {
    await expect(
      region(page).getByRole('link', { name: `Lire ce que garantit « ${label} »` }),
    ).toHaveAttribute('href', `/lire.html#${anchor}`);
  }
  await expect(
    region(page).getByRole('link', { name: 'Lire ce que veut dire « calculé »' }),
  ).toHaveAttribute('href', '/lire.html#calcule');
});

test('encode chaque etiquette comme le relevé : pastille pleine, creuse, aucune', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto('/');
  const marks = await region(page)
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) => {
        const mark = item.querySelector<HTMLElement>('h3 > span');
        const style = mark === null ? null : getComputedStyle(mark);
        return {
          label: item.querySelector('h3')?.textContent ?? '',
          filled: style !== null && style.backgroundColor !== 'rgba(0, 0, 0, 0)',
          ringed: style !== null && style.borderTopColor !== 'rgba(0, 0, 0, 0)',
        };
      }),
    );
  expect(marks).toEqual([
    { label: 'Observé', filled: true, ringed: true },
    { label: 'Estimé', filled: false, ringed: true },
    { label: 'Prévu', filled: false, ringed: false },
  ]);
});

test('ne bloque rien : on ouvre un lieu, les cartes restent sur Aujourd’hui, pas sur les autres onglets', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  await expect(region(page)).toBeVisible();
  // Au-dessus du relevé, dans le flux : la carte du modele retenu reste atteignable sous elles.
  const cardsBox = await region(page).boundingBox();
  const stampBox = await page.getByText('Modèle retenu', { exact: true }).boundingBox();
  expect(cardsBox).not.toBeNull();
  expect(stampBox).not.toBeNull();
  expect((cardsBox?.y ?? 0) + (cardsBox?.height ?? 0)).toBeLessThanOrEqual(stampBox?.y ?? 0);

  await page.getByRole('tab', { name: /Heure par heure/ }).click();
  await expect(region(page)).toHaveCount(0);
  await page.getByRole('tab', { name: /Aujourd’hui/ }).click();
  await expect(region(page)).toBeVisible();
});

test('retient chaque fermeture : après un rechargement, la carte fermée ne revient pas', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto('/');
  await closeButton(page, 'Estimé').click();
  await expect(region(page).getByRole('heading', { level: 3 })).toHaveText(['Observé', 'Prévu']);

  await page.reload();
  await expect(region(page).getByRole('heading', { level: 3 })).toHaveText(['Observé', 'Prévu']);

  await page.getByRole('button', { name: 'Tout fermer' }).click();
  await expect(region(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Aucun lieu au carnet.')).toBeVisible();
  await expect(region(page)).toHaveCount(0);
});

test('se ferme au clavier, et le focus ne se perd pas', async ({ page }) => {
  await stubApis(page);
  await page.goto('/');
  await closeButton(page, 'Observé').focus();
  await page.keyboard.press('Enter');
  await expect(region(page).getByRole('heading', { level: 3 })).toHaveText(['Estimé', 'Prévu']);
  // La carte qui prend la place de celle qu'on a fermee recoit le focus.
  await expect(closeButton(page, 'Estimé')).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(closeButton(page, 'Prévu')).toBeFocused();
  // La derniere : le focus va au contenu, pas sur la page entiere.
  await page.keyboard.press('Enter');
  await expect(region(page)).toHaveCount(0);
  await expect(page.locator('#contenu')).toBeFocused();
});

test('donne le focus au titre du lieu quand la dernière carte d’un lieu ouvert se ferme', async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  await page.getByRole('button', { name: 'Tout fermer' }).click();
  await expect(region(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeFocused();
});

test('le lien « Lire » ouvre la page de lecture à l’étiquette expliquée', async ({ page }) => {
  await stubApis(page);
  await page.goto('/');
  await region(page).getByRole('link', { name: 'Lire ce que garantit « Estimé »' }).click();
  await expect(page).toHaveURL(/\/lire\.html#estime$/);
  const item = page.locator('#estime');
  await expect(item).toBeInViewport();
  await expect(item).toContainText('Estimé');
  await expect(item).toContainText('réanalyse');
});

test('la purge des données locales remet les cartes, comme au premier lancement', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Tout fermer' }).click();
  await expect(region(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Purger les données locales' }).click();
  await page.getByRole('button', { name: 'Confirmer la purge' }).click();
  await expect(page.getByText('Données locales effacées.')).toBeVisible();
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(region(page)).toBeVisible();
});

test('ne s’imprime pas', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(region(page)).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(region(page)).toBeHidden();
});

test('à 380 px : rien ne déborde, et chaque commande mesure au moins 44 px', async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles et debordement : verifies sur le profil mobile seulement',
  );
  await stubApis(page);
  await page.goto('/');
  await expect(region(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const tooSmall = await region(page).evaluate((container) => {
    const found: string[] = [];
    for (const element of container.querySelectorAll<HTMLElement>('button')) {
      const box = element.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) {
        found.push(
          `${element.getAttribute('aria-label') ?? element.textContent ?? ''} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return found;
  });
  expect(tooSmall, `commandes trop petites : ${tooSmall.join(' ; ')}`).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  for (const where of ['accueil', 'lieu'] as const) {
    test(`axe : cartes du premier lancement, ${where}, thème ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await stubApis(page);
      if (where === 'accueil') {
        await page.goto('/');
      } else {
        await openLyon(page);
      }
      await expect(region(page)).toBeVisible();
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .include('#contenu')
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
}
