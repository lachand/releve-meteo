import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

/*
 * « Le modele fait-il mieux que « demain comme aujourd'hui » ? » (K6). Pour la prevision emise la veille,
 * l'erreur de chaque modele est mise a cote de deux regles sans modele, sur les memes jours. Les
 * fixtures donnent la temperature et le vent de la station de Bron, sans serie de pluie : trois
 * tableaux, pas de tableau de pluie. Ici : la structure, la provenance de chaque chiffre, le soulignement
 * de la plus basse, l'accessibilite et la mise en page etroite.
 */

const FIABILITE_URL = LYON_URL.replace('/?', '/?vue=fiabilite&');
const TITLE = /Le modèle fait-il mieux que\s«\sdemain comme aujourd’hui\s»\s\?/;
const MAX_REGION = 'Erreur du modèle et des règles simples, température maximale du jour';
const MIN_REGION = 'Erreur du modèle et des règles simples, température minimale du jour';
const WIND_REGION = 'Erreur du modèle et des règles simples, vent moyen du jour';

/** Le feuillet, ouvert : un feuillet ouvert est retenu sur l'appareil, un clic de trop le refermerait. */
async function openSheet(page: Page): Promise<Locator> {
  const sheet = page.locator('#section-regle-simple');
  await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
  const details = sheet.locator('details');
  if ((await details.getAttribute('open')) === null) {
    await sheet.locator('summary').click();
  }
  await expect(details).toHaveAttribute('open', '');
  return sheet;
}

/** Une erreur ecrite « 1,2 » : le nombre, ou null pour une case sans erreur (« en collecte », absente). */
function parse(text: string | null): number | null {
  const match = /^\s*(\d+),(\d)/.exec(text ?? '');
  return match === null ? null : Number(`${match[1]}.${match[2]}`);
}

test('met l’erreur de chaque modèle à côté de deux règles simples, sur les mêmes jours', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(FIABILITE_URL);
  const sheet = await openSheet(page);

  // Fermé d'office : la page ne s'allonge pas pour qui ne l'ouvre pas.
  await expect(sheet.getByRole('table')).toHaveCount(3, { timeout: 20000 });
  await expect(sheet.getByText(/elle se lit à côté de ce que donnerait une règle/)).toBeVisible();
  await expect(sheet.getByText(/Une erreur moyenne sur au plus 30 jours/)).toBeVisible();

  const tempMax = sheet.getByRole('region', { name: MAX_REGION });
  await expect(tempMax.getByRole('columnheader')).toHaveText([
    'Modèle',
    'Erreur du modèle',
    'Demain comme aujourd’hui',
    'Normale 1991-2020',
    'Jours',
  ]);
  // Le vent n'a pas de normale : la colonne manque, et la phrase dit pourquoi.
  const wind = sheet.getByRole('region', { name: WIND_REGION });
  await expect(wind.getByRole('columnheader')).toHaveText([
    'Modèle',
    'Erreur du modèle',
    'Demain comme aujourd’hui',
    'Jours',
  ]);
  await expect(sheet.getByText(/Pas de normale pour le vent/)).toBeVisible();
  await expect(sheet.getByRole('region', { name: MIN_REGION })).toBeVisible();

  // Pas de serie de pluie dans les fixtures : aucun tableau de pluie, et aucun jour compte a zero.
  await expect(sheet.getByRole('heading', { name: /Pluie\s: jours de pluie/ })).toHaveCount(0);

  // Chaque modele chiffre porte ses erreurs et le nombre de jours compares (au moins dix).
  const rows = tempMax.getByRole('row').filter({ has: page.getByRole('rowheader') });
  expect(await rows.count()).toBeGreaterThan(0);
  for (const row of await rows.all()) {
    const cells = row.getByRole('cell');
    const days = Number((await cells.last().textContent()) ?? '');
    expect(days).toBeGreaterThanOrEqual(10);
    expect(days).toBeLessThanOrEqual(30);
  }
});

test('porte la provenance de la référence sur chaque chiffre, et souligne la plus basse de la ligne', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(FIABILITE_URL);
  const sheet = await openSheet(page);
  await expect(sheet.getByRole('table')).toHaveCount(3, { timeout: 20000 });

  // La station de Bron mesure la temperature et le vent : tout chiffre est « observe ». Aucun chiffre
  // sans provenance.
  await expect(sheet.locator('[data-donnee]:not([data-provenance])')).toHaveCount(0);
  await expect(
    sheet.locator('[data-donnee][data-provenance]:not([data-provenance="observed"])'),
  ).toHaveCount(0);
  expect(await sheet.locator('[data-donnee][data-provenance="observed"]').count()).toBeGreaterThan(
    9,
  );
  // Et la reference, dite en toutes lettres, avec la meme provenance.
  await expect(sheet.locator('li[data-provenance="observed"]').first()).toContainText(
    /Référence\s: mesures de la station Lyon \/ Bron/,
  );

  // Le soulignement suit les chiffres affiches : la case la plus basse de la ligne (egalites comprises),
  // jamais une autre, jamais aucune.
  for (const name of [MAX_REGION, MIN_REGION, WIND_REGION]) {
    const region = sheet.getByRole('region', { name });
    const rows = region.getByRole('row').filter({ has: page.getByRole('rowheader') });
    for (const row of await rows.all()) {
      const cells = await row.getByRole('cell').all();
      const errors: { value: number; best: boolean }[] = [];
      for (const cell of cells.slice(0, -1)) {
        const value = parse(await cell.textContent());
        if (value !== null) {
          errors.push({ value, best: (await cell.getAttribute('data-best')) !== null });
        }
      }
      if (errors.length === 0) {
        continue;
      }
      const lowest = Math.min(...errors.map((error) => error.value));
      expect(errors.filter((error) => error.best).map((error) => error.value)).toEqual(
        errors.filter((error) => error.value === lowest).map((error) => error.value),
      );
    }
  }
});

test('ne dit aucun verdict : les chiffres, puis la limite de l’échantillon', async ({ page }) => {
  await stubApis(page);
  await page.goto(FIABILITE_URL);
  const sheet = await openSheet(page);
  await expect(sheet.getByRole('table')).toHaveCount(3, { timeout: 20000 });
  const text = (await sheet.textContent()) ?? '';
  expect(text).not.toMatch(
    /le meilleur modèle|ce modèle est (bon|mauvais)|à privilégier|fiable\b/i,
  );
  await expect(sheet.getByText(/quelques jours de plus ou de moins/)).toBeVisible();
});

test('reste lisible à 380 px : la page ne défile pas de côté, les tableaux défilent dans leur région', async ({
  page,
}) => {
  await page.setViewportSize({ width: 380, height: 780 });
  await stubApis(page);
  await page.goto(FIABILITE_URL);
  const sheet = await openSheet(page);
  await expect(sheet.getByRole('table')).toHaveCount(3, { timeout: 20000 });
  for (const region of await sheet.getByRole('region').all()) {
    await expect(region).toHaveAttribute('tabindex', '0');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

for (const theme of ['light', 'dark'] as const) {
  test(`le feuillet est accessible, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await page.goto(FIABILITE_URL);
    const sheet = await openSheet(page);
    await expect(sheet.getByRole('table')).toHaveCount(3, { timeout: 20000 });
    const results = await new AxeBuilder({ page })
      .include('#section-regle-simple')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes.map((n) => n.target.join(' ')).join(' ; ')}`,
      ),
    ).toEqual([]);
  });
}
