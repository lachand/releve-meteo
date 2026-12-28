import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LYON_URL, stubApis } from './apiStub';
import AxeBuilder from './axe';
import { expect, test } from './fixtures';

/*
 * Astronomie (K8) : la lune, les crepuscules et la nebulosite de la nuit, a Lyon le 28 septembre 2026 a
 * 15 h 27 (l'instant fige des fixtures).
 *
 * Les valeurs « calculees » (lune, crepuscules) viennent de PyEphem 4.2.1, une bibliotheque d'ephemerides
 * independante de ce code : eclairement 95,62 %, lune levee a 19 h 53 et couchee a 9 h 41 (jour de Paris),
 * pleine lune le lundi 26 octobre a 5 h 12, nouvelle lune le samedi 10 octobre a 17 h 50 ; crepuscule civil
 * 7 h 05 et 19 h 56, nautique 6 h 31 et 20 h 31, astronomique 5 h 55 et 21 h 06. L'application les rend a
 * une minute pres, d'ou les tolerances ci-dessous.
 *
 * La nebulosite est « prevue » : recalculee a part, en Python, sur la fixture de Lyon. Le modele retenu
 * pour la nuit est ICON-D2 (c'est lui que l'application annonce pour Lyon), qui donne 100 % toute la nuit.
 * Une seconde nuit, variee, est fabriquee en reecrivant la reponse de la prevision pour les 12 heures de
 * 20 h a 7 h : ICON-D2 donne 5, 10, 15, 20, 30, 40, puis rien a 2 h et 3 h (le modele le plus fin qui a la
 * valeur, AROME France, la complete : 100 %), puis 80, 90, 95 et 100.
 */

const TITLE = 'Lune, crépuscules et nuit';
const LIVE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'live');

/** Le feuillet, ouvert : un feuillet ouvert est retenu sur l'appareil, un clic de trop le refermerait. */
async function openSheet(page: Page): Promise<Locator> {
  const sheet = page.locator('#section-astro');
  await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
  const details = sheet.locator('details');
  if ((await details.getAttribute('open')) === null) {
    await sheet.locator('summary').click();
  }
  await expect(details).toHaveAttribute('open', '');
  // Le code du feuillet est charge a part : attendre sa premiere valeur calculee.
  await expect(sheet.locator('[data-donnee="astro-lune-phase"]')).toBeVisible({ timeout: 20000 });
  return sheet;
}

/** « 19h53 » ou « 07h » -> minutes depuis minuit. */
function minutes(text: string): number {
  const match = /^(\d{2})h(\d{2})?$/.exec(text.trim());
  if (match === null) {
    throw new Error(`heure illisible : ${text}`);
  }
  return Number(match[1]) * 60 + Number(match[2] ?? '0');
}

async function valueOf(sheet: Locator, donnee: string): Promise<string> {
  return (await sheet.locator(`[data-donnee="${donnee}"]`).innerText()).replace(/\s+/g, ' ').trim();
}

async function expectMinutes(
  sheet: Locator,
  donnee: string,
  expected: number,
  tolerance = 1,
): Promise<void> {
  const found = minutes(await valueOf(sheet, donnee));
  expect(
    Math.abs(found - expected),
    `${donnee} : ${found} min, attendu ${expected}`,
  ).toBeLessThanOrEqual(tolerance);
}

/** Reecrit la nebulosite d'ICON-D2 pour la nuit du 28 au 29 septembre (voir l'en-tete du fichier). */
async function variedNight(page: Page): Promise<void> {
  const base = JSON.parse(await readFile(join(LIVE, 'forecast-lyon.json'), 'utf8')) as {
    hourly: Record<string, (number | string | null)[]>;
  };
  const times = base.hourly.time as string[];
  const key = 'cloud_cover_icon_d2';
  const series = base.hourly[key] as (number | null)[];
  const night = [5, 10, 15, 20, 30, 40, null, null, 80, 90, 95, 100];
  night.forEach((value, offset) => {
    const at = times.indexOf(`2026-09-28T${String(20 + offset).padStart(2, '0')}:00`);
    const label =
      at === -1 ? times.indexOf(`2026-09-29T${String(offset - 4).padStart(2, '0')}:00`) : at;
    series[label] = value;
  });
  const body = JSON.stringify(base);
  await page.route('https://api.open-meteo.com/v1/forecast**', (route) => {
    const url = new URL(route.request().url());
    const isMainForecast =
      !url.searchParams.has('minutely_15') &&
      !url.searchParams.has('past_hours') &&
      url.searchParams.get('latitude')?.includes(',') !== true &&
      url.searchParams.get('hourly')?.includes('soil_temperature') !== true;
    return isMainForecast
      ? route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body,
        })
      : route.fallback();
  });
}

test('calcule la lune du jour : phase, éclairement, lever, coucher et prochaines phases', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  await expect(sheet.locator('[data-donnee="astro-lune-phase"]')).toHaveText(
    /^Gibbeuse décroissante, 9[56]\s% du disque éclairé\.$/,
  );
  await expectMinutes(sheet, 'astro-lune-lever', 19 * 60 + 53);
  await expectMinutes(sheet, 'astro-lune-coucher', 9 * 60 + 41);
  await expect(sheet.locator('[data-donnee="astro-pleine-lune"]')).toHaveText(
    /^lundi 26 octobre, 05h(0\d|1\d|2[0-5])$/,
  );
  await expect(sheet.locator('[data-donnee="astro-nouvelle-lune"]')).toHaveText(
    /^samedi 10 octobre, 17h(4\d|5\d)$/,
  );
  await expect(sheet.getByRole('table', { name: /^La lune aujourd’hui/ })).toBeVisible();
});

test('donne les trois crépuscules, matin et soir, à une minute de PyEphem', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  const expected: readonly (readonly [string, number])[] = [
    ['civil-matin', 7 * 60 + 5],
    ['civil-soir', 19 * 60 + 56],
    ['nautical-matin', 6 * 60 + 31],
    ['nautical-soir', 20 * 60 + 31],
    ['astronomical-matin', 5 * 60 + 55],
    ['astronomical-soir', 21 * 60 + 6],
  ];
  for (const [key, at] of expected) {
    await expectMinutes(sheet, `astro-crepuscule-${key}`, at);
  }
  const table = sheet.getByRole('table', { name: /^Les crépuscules aujourd’hui/ });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Crépuscule',
    'Début, le matin',
    'Fin, le soir',
  ]);
  await expect(table.getByRole('rowheader')).toHaveText([
    /^Civil\s*soleil à 6° sous l’horizon$/,
    /^Nautique\s*soleil à 12° sous l’horizon$/,
    /^Astronomique\s*soleil à 18° sous l’horizon$/,
  ]);
});

test('dit la nébulosité prévue de la nuit, le modèle retenu et d’où elle vient', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  const headline = await valueOf(sheet, 'astro-nuit-moyenne');
  const match =
    /^Cette nuit, de (\d{2}h\d{2}) à (\d{2}h\d{2}) : nébulosité moyenne prévue de 100 %\.$/.exec(
      headline,
    );
  expect(match, headline).not.toBeNull();
  // Nuit civile (PyEphem) : de 19 h 56 a 7 h 07.
  expect(Math.abs(minutes(match?.[1] ?? '') - (19 * 60 + 56))).toBeLessThanOrEqual(1);
  expect(Math.abs(minutes(match?.[2] ?? '') - (7 * 60 + 7))).toBeLessThanOrEqual(1);

  const runs = sheet.getByRole('list', { name: 'Nébulosité prévue de la nuit' }).locator('li');
  await expect(runs).toHaveText(['De 20h à 08h : ciel couvert, nébulosité de 100 %.']);
  // ICON-D2 a la nebulosite pour toutes ces heures : aucune phrase de complement.
  await expect(sheet.getByText(/^Modèle : ICON-D2\./)).toBeVisible();
  await expect(sheet.getByText(/n’a pas la nébulosité/)).toHaveCount(0);
});

test('une nuit variée : tranches, moyenne, et la bascule de modèle avec son heure', async ({
  page,
}) => {
  await stubApis(page);
  await variedNight(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  // Moyenne des 12 heures : (5 + 10 + 15 + 20 + 30 + 40 + 100 + 100 + 80 + 90 + 95 + 100) / 12 = 57,1.
  await expect(sheet.locator('[data-donnee="astro-nuit-moyenne"]')).toHaveText(
    /nébulosité moyenne prévue de 57\s%\.$/,
  );
  const runs = sheet.getByRole('list', { name: 'Nébulosité prévue de la nuit' }).locator('li');
  await expect(runs).toHaveText([
    'De 20h à 00h : ciel dégagé, nébulosité de 5 à 20 %.',
    'De 00h à 02h : ciel variable, nébulosité de 30 à 40 %.',
    'De 02h à 08h : ciel couvert, nébulosité de 80 à 100 %.',
  ]);
  await expect(runs.first()).toHaveAttribute('data-niveau', 'clear');
  await expect(runs.nth(1)).toHaveAttribute('data-niveau', 'variable');
  await expect(runs.nth(2)).toHaveAttribute('data-niveau', 'overcast');

  // Deux heures sans valeur chez ICON-D2 : AROME France les donne, et la bascule est dite avec son heure.
  const models = sheet.getByText(/^Modèles : /);
  await expect(models).toContainText(
    'Modèles : ICON-D2 de 20h à 02h, puis AROME France de 02h à 04h, puis ICON-D2 de 04h à 08h.',
  );
  await expect(models).toContainText(
    'ICON-D2 n’a pas la nébulosité pour ces heures : elle vient d’AROME France.',
  );
});

test('porte « calculé » sur la lune et les crépuscules, « prévu » sur les nuages, jamais l’inverse', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  const values = sheet.locator('[data-donnee]');
  expect(await values.count()).toBeGreaterThanOrEqual(13);
  await expect(sheet.locator('[data-donnee]:not([data-provenance])')).toHaveCount(0);
  await expect(
    sheet.locator('[data-donnee^="astro-nuit"]:not([data-provenance="forecast"])'),
  ).toHaveCount(0);
  await expect(
    sheet.locator(
      '[data-donnee]:not([data-donnee^="astro-nuit"]):not([data-provenance="computed"])',
    ),
  ).toHaveCount(0);
  // Les tableaux disent aussi, en toutes lettres, que ces heures sont calculées.
  await expect(sheet.getByRole('table', { name: /\(calculé, heure de Paris\)$/ })).toHaveCount(2);
  await expect(
    sheet.getByText(/^« Calculé » : la lune et les crépuscules viennent de la date/),
  ).toBeVisible();
});

test('ne juge jamais la nuit : des heures et des pourcentages, aucun avis', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

  const text = (await sheet.textContent()) ?? '';
  expect(text).not.toMatch(
    /bonne nuit|belle nuit|idéal|parfait|conseill|recommand|meilleur|à ne pas manquer/i,
  );
  await expect(sheet.getByText(/Aucun avis sur la qualité de la nuit/)).toBeVisible();
  await expect(sheet.getByText(/ne distingue pas un voile haut d’un plafond bas/)).toBeVisible();
});

test('reste lisible à 380 px : pas de défilement de côté, cibles d’au moins 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 380, height: 780 });
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = await openSheet(page);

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
    await variedNight(page);
    await page.goto(LYON_URL);
    const sheet = await openSheet(page);
    await expect(sheet.getByRole('list', { name: 'Nébulosité prévue de la nuit' })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('#section-astro')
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
