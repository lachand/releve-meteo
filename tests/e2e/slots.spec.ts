import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

/*
 * « Quand ? » avec les seuils de l'utilisateur (K7). Il ecrit ce qu'il supporte ; l'application liste les
 * creneaux des 72 heures qui viennent ou la prevision du modele retenu respecte ces limites, dit le
 * modele de chacun et la part des 51 membres de l'ensemble ECMWF qui respectent aussi les seuils.
 *
 * Les chiffres attendus viennent des fixtures de Lyon (a 15 h 27 le 28 septembre) et ont ete recalcules a
 * part, en Python, sans ce code, sur les memes fichiers, avec le modele que l'application retient pour ces
 * heures (ICON-D2) : avec 30 km/h de rafales au plus, les creneaux sont du 28 a 19 h au 29 a 13 h (18 heures,
 * 19 membres sur 51 d'accord), le 30 de 3 h a 7 h (4 heures, 34 membres) et le 30 de 11 h a 13 h (2
 * heures, 8 membres). Avec 10 a 26 degres de 9 h a 18 h : le 29 de 9 h a 14 h (17,6 a 25,9 degres) et le
 * 30 de 9 h a 18 h (ICON-D2 jusqu'a 15 h, puis ICON-EU : la bascule est dans le creneau, 38 membres sur
 * 51) et le jeudi 1er octobre de 9 h a 17 h (ECMWF IFS, 50 membres sur 51). Un premier calcul sur AROME
 * donnait d'autres creneaux : l'application ne retient pas AROME ici, et le creneau dit le modele qu'elle
 * retient. A 15 h 27, « maintenant » est la prochaine heure pleine (16 h) : la fenetre va de 17 h le 28 a
 * 16 h le 1er octobre.
 */

const TITLE = 'Les créneaux qui respectent mes seuils';
const GUST_FIELD = 'Rafales, au plus (km/h)';
const SEARCH = 'Chercher les créneaux';

/** Le feuillet, ouvert : un feuillet ouvert est retenu sur l'appareil, un clic de trop le refermerait. */
async function openSheet(page: Page): Promise<Locator> {
  const sheet = page.locator('#section-slots');
  await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
  const details = sheet.locator('details');
  if ((await details.getAttribute('open')) === null) {
    await sheet.locator('summary').click();
  }
  await expect(details).toHaveAttribute('open', '');
  return sheet;
}

/** Ecrit 30 km/h de rafales au plus et cherche. */
async function searchGusts(sheet: Locator): Promise<void> {
  await sheet.getByLabel(GUST_FIELD).fill('30');
  await sheet.getByRole('button', { name: SEARCH }).click();
}

function slotsOf(sheet: Locator): Locator {
  return sheet.getByRole('list', { name: 'Créneaux selon vos seuils' }).locator(':scope > li');
}

test('liste les créneaux qui respectent les seuils, modèle nommé, valeurs prévues et part de l’ensemble', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  // Sans seuil : une invitation, aucun creneau, aucun verdict.
  await expect(sheet.getByRole('status')).toContainText('Écrivez au moins un seuil');
  await expect(slotsOf(sheet)).toHaveCount(0);

  await searchGusts(sheet);
  await expect(sheet.getByText(/^Vos seuils/)).toHaveText(
    'Vos seuils : rafales d’au plus 30 km/h.',
  );
  await expect(sheet.getByRole('status')).toHaveText(
    /^Selon vos seuils, \d+ créneaux dans les 72\sprochaines heures\.$/,
  );

  const slots = slotsOf(sheet);
  expect(await slots.count()).toBeGreaterThanOrEqual(2);

  // Premier creneau : deux jours, le modele retenu, la valeur la plus forte, l'ensemble.
  const first = slots.nth(0);
  await expect(first.locator('p').nth(0)).toHaveText(
    /^Aujourd’hui 19h jusqu’à demain 13h \(18\sheures\)$/,
  );
  await expect(first).toContainText(/Modèle\s: ICON-D2\./);
  await expect(first).toContainText(/Rafales prévues\s: au plus 30\skm\/h/);
  await expect(first).toContainText(
    /Ensemble ECMWF\s: 19 membres sur 51 respectent aussi vos seuils sur tout le créneau\./,
  );

  // Deuxieme et troisieme creneaux : un seul jour chacun.
  const second = slots.nth(1);
  await expect(second.locator('p').nth(0)).toHaveText(/^Après-demain, de 03h à 07h \(4\sheures\)$/);
  await expect(second).toContainText(/Rafales prévues\s: au plus 26\skm\/h/);
  await expect(second).toContainText(/34 membres sur 51 respectent aussi vos seuils/);
  const third = slots.nth(2);
  await expect(third.locator('p').nth(0)).toHaveText(/^Après-demain, de 11h à 13h \(2\sheures\)$/);
  await expect(third).toContainText(/8 membres sur 51 respectent aussi vos seuils/);
});

test('porte la provenance « prévu » sur chaque créneau et chaque valeur, sans aucun verdict', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  await searchGusts(sheet);
  const slots = slotsOf(sheet);
  await expect(slots.first()).toBeVisible();

  await expect(sheet.locator('li[data-provenance]:not([data-provenance="forecast"])')).toHaveCount(
    0,
  );
  await expect(sheet.locator('[data-donnee]:not([data-provenance="forecast"])')).toHaveCount(0);
  expect(await sheet.locator('[data-donnee="creneau-gust"]').count()).toBe(await slots.count());

  const text = (await sheet.textContent()) ?? '';
  expect(text).not.toMatch(
    /idéal|parfait|conseill|recommand|meilleur|bon moment|c’est bien|fiable\b/i,
  );
  await expect(sheet.getByText(/Ce n’est pas un conseil/)).toBeVisible();
});

test('garde les seuils sur l’appareil : rechargés, relus dans le formulaire, créneaux relistés', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  await searchGusts(sheet);
  await expect(slotsOf(sheet).first()).toBeVisible();

  await page.reload();
  const again = await openSheet(page);
  await expect(again.getByLabel(GUST_FIELD)).toHaveValue('30', { timeout: 20000 });
  await expect(again.getByText(/^Vos seuils/)).toHaveText(
    'Vos seuils : rafales d’au plus 30 km/h.',
  );
  // Sans rechercher de nouveau : les creneaux sont deja la.
  await expect(slotsOf(again).first()).toContainText(/Aujourd’hui 19h jusqu’à demain 13h/);
});

test('efface les seuils : champs vides, plus de créneau, rien de gardé', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  await searchGusts(sheet);
  await expect(slotsOf(sheet).first()).toBeVisible();

  await sheet.getByRole('button', { name: 'Effacer mes seuils' }).click();
  await expect(sheet.getByLabel(GUST_FIELD)).toHaveValue('');
  await expect(slotsOf(sheet)).toHaveCount(0);
  await expect(sheet.getByRole('status')).toContainText('Écrivez au moins un seuil');

  await page.reload();
  const again = await openSheet(page);
  await expect(again.getByLabel(GUST_FIELD)).toHaveValue('');
  await expect(
    again.getByText('Aucun seuil de pluie, de rafales ou de température écrit.'),
  ).toBeVisible();
});

test('dit la faute près du champ, y met le focus et ne garde rien', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  const rain = sheet.getByLabel('Pluie, au plus (mm par heure)');
  await rain.fill('beaucoup');
  await sheet.getByRole('button', { name: SEARCH }).click();

  await expect(sheet.getByRole('alert')).toHaveText('Écrivez un nombre, par exemple 0,2.');
  await expect(rain).toBeFocused();
  await expect(rain).toHaveAttribute('aria-invalid', 'true');
  await expect(slotsOf(sheet)).toHaveCount(0);

  await page.reload();
  const again = await openSheet(page);
  await expect(again.getByLabel('Pluie, au plus (mm par heure)')).toHaveValue('');
});

test('une plage d’heures et une température restreignent la liste ; une bascule de modèle se lit dans le créneau', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  await sheet.getByLabel('Température, au moins (°C)').fill('10');
  await sheet.getByLabel('Température, au plus (°C)').fill('26');
  await sheet.getByLabel('De', { exact: true }).selectOption('9');
  await sheet.getByLabel('À', { exact: true }).selectOption('18');
  await sheet.getByRole('button', { name: SEARCH }).click();

  await expect(sheet.getByText(/^Vos seuils/)).toHaveText(
    'Vos seuils : température de 10 à 26 °C, de 9 h à 18 h.',
  );
  const slots = slotsOf(sheet);
  await expect(slots.first()).toBeVisible();
  // Chaque creneau reste dans la plage de 9 h a 18 h : il commence et finit dans la journee.
  for (const slot of await slots.all()) {
    const title = (await slot.locator('p').nth(0).textContent()) ?? '';
    const [, from, to] = /de (\d\d)h à (\d\d)h/.exec(title.replace(/\s/g, ' ')) ?? [];
    expect(Number(from)).toBeGreaterThanOrEqual(9);
    expect(Number(to)).toBeLessThanOrEqual(18);
  }
  // Le premier creneau reste sur ICON-D2.
  await expect(slots.nth(0).locator('p').nth(0)).toHaveText(/^Demain, de 09h à 14h \(5\sheures\)$/);
  await expect(slots.nth(0)).toContainText(/Modèle\s: ICON-D2\./);
  await expect(slots.nth(0)).toContainText(/Température prévue\s: de 17,6 à 25,9\s°C/);
  await expect(slots.nth(0)).toContainText(/36 membres sur 51 respectent aussi vos seuils/);
  // Le deuxieme passe d'ICON-D2 a ICON-EU : la bascule est dite, avec l'heure ou elle a lieu.
  await expect(slots.nth(1).locator('p').nth(0)).toHaveText(
    /^Après-demain, de 09h à 18h \(9\sheures\)$/,
  );
  await expect(slots.nth(1)).toContainText(
    /Modèles\s: ICON-D2 de 09h à 15h, puis ICON-EU de 15h à 18h\./,
  );
  await expect(slots.nth(1)).toContainText(/Température prévue\s: de 19,5 à 21\s°C/);
  await expect(slots.nth(1)).toContainText(/38 membres sur 51 respectent aussi vos seuils/);
  // Le troisieme est un seul jour, un seul modele : l'ensemble ECMWF lui-meme.
  await expect(slots.nth(2).locator('p').nth(0)).toHaveText(/^Jeudi, de 09h à 17h \(8\sheures\)$/);
  await expect(slots.nth(2)).toContainText(/Modèle\s: ECMWF IFS\./);
  await expect(slots.nth(2)).toContainText(/50 membres sur 51 respectent aussi vos seuils/);
});

test('sauvegarde : les seuils partent dans le fichier et reviennent avec lui', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  await searchGusts(sheet);
  await expect(slotsOf(sheet).first()).toBeVisible();

  await page.getByRole('button', { name: 'Réglages' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter mes données' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const saved = JSON.parse(await readFile(path, 'utf8')) as {
    preferences: { slots?: { gustMaxKmh: number | null; rainMaxMm: number | null } };
  };
  expect(saved.preferences.slots).toMatchObject({ gustMaxKmh: 30, rainMaxMm: null });

  // Vide les preferences, puis restaure depuis le fichier.
  await page.evaluate(() => localStorage.removeItem('meteo-fr:prefs'));
  await page.reload();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Restaurer une sauvegarde').setInputFiles(path);
  await page.getByRole('button', { name: 'Remplacer mes données' }).click();
  await page.waitForLoadState('load');

  const restored = await openSheet(page);
  await expect(restored.getByLabel(GUST_FIELD)).toHaveValue('30', { timeout: 20000 });
});

test('reste lisible à 380 px : pas de défilement de côté, cibles d’au moins 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 380, height: 780 });
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);
  await searchGusts(sheet);
  await expect(slotsOf(sheet).first()).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const small = await sheet.evaluate((container) => {
    const found: string[] = [];
    for (const element of container.querySelectorAll<HTMLElement>(
      'button, select, input:not([type="hidden"]), summary',
    )) {
      const box = element.getBoundingClientRect();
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
});

for (const theme of ['light', 'dark'] as const) {
  test(`le feuillet est accessible, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await page.goto(LYON_URL);
    const sheet = await openSheet(page);
    await searchGusts(sheet);
    await expect(slotsOf(sheet).first()).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('#section-slots')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes.map((n) => n.target.join(' ')).join(' ; ')}`,
      ),
    ).toEqual([]);
  });

  test(`les fautes de saisie restent accessibles, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    await page.goto(LYON_URL);
    const sheet = await openSheet(page);
    await sheet.getByLabel(GUST_FIELD).fill('1000');
    await sheet.getByLabel('De', { exact: true }).selectOption('9');
    await sheet.getByRole('button', { name: SEARCH }).click();
    await expect(sheet.getByRole('alert')).toHaveCount(2);
    const results = await new AxeBuilder({ page })
      .include('#section-slots')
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
