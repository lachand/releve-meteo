import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import type { StubOptions } from './apiStub';
import AxeBuilder from './axe';
import { openSheetIn, test } from './fixtures';

/*
 * Cours d'eau (K1) : les stations de mesure de Hub'Eau (Eaufrance), hauteur et debit, lues seulement
 * quand l'utilisateur ouvre le feuillet. Le service est bouche (tests/e2e/apiStub.ts) par les vraies
 * captures de Lyon du 29 decembre 2026, dates decalees sur le jour fige (28 septembre 2026, 15h27 a
 * Paris) : la mesure la plus recente est de 15h, a 27 minutes de l'instant fige. Depuis le centre de
 * Lyon 6e, la Saone est a 0,9 km, le Rhone a Perrache (debit seul) a 1,1 km, le pont Morand a 1,3 km, et
 * l'Yzeron (dont le debit est calcule par le producteur) a 5,2 km.
 */

const SHEET = 'Cours d’eau';
const NBSP = '\u00a0';
const SAONE = 'La Saône à Lyon [Pont La Feuillée]';

/** Le feuillet « Cours d'eau » : le titre est dans l'en-tete du feuillet, le contenu dans son corps. */
function sheet(page: Page): Locator {
  return page.getByRole('heading', { name: SHEET }).locator('xpath=ancestor::section[1]');
}

/** Les adresses de Hub'Eau demandees par la page, avec les en-tetes de chaque requete. */
function watchHubeau(
  page: Page,
): { readonly url: URL; readonly headers: Record<string, string> }[] {
  const asked: { readonly url: URL; readonly headers: Record<string, string> }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname === 'hubeau.eaufrance.fr') {
      asked.push({ url, headers: request.headers() });
    }
  });
  return asked;
}

/** Ouvre le feuillet (replie d'office) d'un lieu dont le service est bouche comme demande. */
async function openRiver(page: Page, river?: StubOptions['river']): Promise<Locator> {
  await stubApis(page, river === undefined ? {} : { river });
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  return panel;
}

/** Les infractions axe (WCAG 2.0 et 2.1, A et AA) de la page telle qu'elle est a l'ecran. */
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

test('Lyon : replie, aucune requete ne part vers Hub’Eau ; ouvert, la station la plus proche est lue et nommee', async ({
  page,
}) => {
  await stubApis(page, { river: {} });
  const asked = watchHubeau(page);
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 20000 });
  await page.waitForLoadState('networkidle');
  // Replie d'office, et muet : le service n'a rien recu. La phrase d'attente est dans le corps du
  // feuillet, que le navigateur cache tant que le feuillet est ferme.
  await expect(panel.locator('details')).not.toHaveAttribute('open', '');
  await expect(panel.getByText(/Ce feuillet lit les stations de mesure/)).toHaveCount(1);
  expect(asked).toEqual([]);

  await openSheetIn(panel);
  await expect(panel.getByText(`${SAONE}, à 0,9 km du lieu (station U472002001).`)).toBeVisible({
    timeout: 15000,
  });

  // 2 237 mm le 29 decembre a 06:00 UTC, decales : une hauteur de 2,24 m, mesuree a 15h.
  const value = panel.locator('strong[data-donnee]').first();
  await expect(value).toHaveText(new RegExp(`^2,24\\sm$`));
  await expect(value).toHaveAttribute('data-provenance', 'observed');
  await expect(panel.getByText('Mesure de 15h, il y a 27 min.')).toBeVisible();
  // 2 228 mm trois heures plus tot : 9 mm de plus, soit 1 cm.
  await expect(panel.getByText(/^En hausse de 1\scm depuis 3\sh\.$/)).toBeVisible();
  await expect(panel.getByText(/^Sur 48\sh : de 2,13 à 2,33\sm\.$/)).toBeVisible();
  await expect(
    panel.getByText('Donnée brute, pas encore validée. Valeur mesurée par la station.'),
  ).toBeVisible();

  // Le graphique, et son tableau : une ligne par heure pleine, la donnee brute dite sur chaque ligne.
  await expect(
    panel.getByRole('img', {
      name: new RegExp(`^Hauteur d’eau à ${SAONE.replace(/[[\]]/g, '\\$&')}, du `),
    }),
  ).toBeVisible();
  await panel.getByRole('button', { name: /Voir les valeurs/ }).click();
  const table = panel.getByRole('table', { name: /Hauteur d’eau heure par heure/ });
  await expect(table.getByRole('row')).toHaveCount(49);
  await expect(table.getByRole('row').last().getByRole('cell')).toHaveText([
    new RegExp(`^2,24${NBSP}m$`),
    'brute',
  ]);

  // Trois stations voisines, de la plus proche a la plus lointaine ; le debit de l'Yzeron est calcule.
  const neighbours = panel
    .getByRole('list', { name: 'Autres stations proches' })
    .getByRole('listitem');
  await expect(neighbours).toHaveCount(3);
  await expect(neighbours.nth(0)).toContainText('Perrache-CNR, à 1,1 km');
  await expect(neighbours.nth(2)).toContainText('Yzeron à Francheville - Pont, à 5,2 km');
  const calculated = neighbours.nth(2).locator('[data-provenance="estimated"]');
  await expect(calculated).toHaveText(
    /^débit 399\sl\/s, calculé par le producteur \(il y a 27\smin\)$/,
  );
  await expect(neighbours.nth(2).locator('[data-provenance="observed"]')).toHaveText(
    /^hauteur d’eau 0,30\sm \(il y a 27\smin\)$/,
  );

  // Aucun seuil, un renvoi vers la vigilance officielle.
  await expect(
    panel.getByText(
      /Ce service ne donne aucun seuil : rien ici ne dit qu’un niveau est haut, bas ou dangereux\./,
    ),
  ).toBeVisible();
  const link = panel.getByRole('link', { name: /Vigicrues/ });
  await expect(link).toHaveAttribute('href', 'https://www.vigicrues.gouv.fr/');
  await expect(link).toHaveAttribute('rel', 'noreferrer');
  await expect(panel.locator('[data-donnee]:not([data-provenance])')).toHaveCount(0);
  await expect(panel.locator('[data-provenance="forecast"]')).toHaveCount(0);

  // La page ne deborde jamais (le tableau defile dans sa zone).
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Trois lectures, sans cle ni cookie, et sans la position exacte du lieu (45,7578 ; 4,832).
  expect(asked.map(({ url }) => url.pathname)).toEqual([
    '/api/v2/hydrometrie/referentiel/stations',
    '/api/v2/hydrometrie/observations_tr',
    '/api/v2/hydrometrie/observations_tr',
  ]);
  for (const { url, headers } of asked) {
    expect(url.href).not.toContain('45.7578');
    expect(url.href).not.toContain('4.832');
    expect(headers['apikey']).toBeUndefined();
    expect(headers['authorization']).toBeUndefined();
    expect(headers['cookie']).toBeUndefined();
  }
  expect(asked[0]?.url.searchParams.get('bbox')).toBe('4.4388,45.5481,5.1612,46.0519');
});

// `emulateMedia` ne declenche pas `beforeprint`, que le navigateur envoie avant d'imprimer (voir print.spec.ts).
test('l’impression ouvre le feuillet sans lire les stations, et le dit', async ({ page }) => {
  await stubApis(page, { river: {} });
  const asked = watchHubeau(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 20000 });
  const details = sheet(page).locator('details');
  await expect(details).not.toHaveAttribute('open', '');
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect(details).toHaveAttribute('open', '', { timeout: 1000 });
  }).toPass({ timeout: 10000 });
  // La feuille de registre montre le feuillet, avec la phrase qui dit pourquoi il est vide : imprimer ne
  // lit rien.
  await expect(sheet(page).getByText(/Ce feuillet lit les stations de mesure/)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(details).not.toHaveAttribute('open', '');
});

test('la plus proche se tait : la suivante est lue, et le feuillet le dit', async ({ page }) => {
  const panel = await openRiver(page, { silent: ['U472002001'] });
  await expect(
    panel.getByText(
      `La station la plus proche, ${SAONE} (à 0,9 km), n’a rien transmis depuis plus de 3 h : celle-ci est la plus proche qui l’a fait.`,
    ),
  ).toBeVisible({ timeout: 15000 });
  // Perrache ne mesure que le debit du Rhone, une fois par heure : 448 m3/s.
  await expect(
    panel.getByText(/Perrache-CNR, à 1,1\skm du lieu \(station V300002002\)\./),
  ).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Débit' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Hauteur d’eau' })).toHaveCount(0);
  await expect(panel.locator('strong[data-donnee]').first()).toHaveText(/^448\sm³\/s$/);
  // Sans hauteur, rien a dire de l'echelle de la station.
  await expect(panel.getByText(/lue à l’échelle de la station/)).toHaveCount(0);
});

test('un debit calcule par le producteur est dit estime et expliqué, avec deux graphiques', async ({
  page,
}) => {
  const panel = await openRiver(page, { silent: ['U472002001', 'V300002002', 'V300002001'] });
  await expect(panel.getByText(/Yzeron à Francheville - Pont, à 5,2\skm du lieu/)).toBeVisible({
    timeout: 15000,
  });
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText(['Hauteur d’eau', 'Débit']);
  const discharge = panel
    .locator('div', { has: page.getByRole('heading', { name: 'Débit' }) })
    .last();
  await expect(discharge.locator('strong[data-donnee]')).toHaveAttribute(
    'data-provenance',
    'estimated',
  );
  await expect(
    panel.getByText(
      'Donnée brute, pas encore validée. Valeur calculée par le producteur à partir d’autres mesures (la hauteur, par exemple), pas mesurée directement.',
    ),
  ).toBeVisible();
  await expect(panel.getByRole('img')).toHaveCount(2);
  // Chaque tableau dit sa provenance sur chaque ligne : la hauteur observee, le debit estime.
  await panel.getByRole('button', { name: /Voir les valeurs du graphique « Débit/ }).click();
  const table = panel.getByRole('table', { name: /Débit heure par heure/ });
  await expect(table).toHaveAccessibleName(/estimée/);
  await expect(table.locator('td[data-donnee]:not([data-provenance="estimated"])')).toHaveCount(0);
});

test('une station muette depuis plus de deux heures : mesure ancienne, dite, et encore lue', async ({
  page,
}) => {
  const panel = await openRiver(page, { ageMinutes: 150 });
  await expect(
    panel.getByText('Mesure ancienne : la station n’a rien transmis depuis plus de 2 h.'),
  ).toBeVisible({ timeout: 15000 });
  await expect(panel.getByText(/^Mesure de \d+h(\d+)?, il y a 2\sh\s30\.$/)).toBeVisible();
});

test('aucune station ne transmet depuis trois heures : le feuillet le dit, sans courbe', async ({
  page,
}) => {
  const panel = await openRiver(page, { ageMinutes: 240 });
  await expect(
    panel.getByText(
      /^Les stations proches n’ont rien transmis depuis plus de 3\sh\. La plus proche : /,
    ),
  ).toBeVisible({ timeout: 15000 });
  await expect(panel.getByRole('img')).toHaveCount(0);
  await expect(panel.getByRole('link', { name: /Vigicrues/ })).toBeVisible();
});

test('aucune station en service autour du lieu : le feuillet le dit en une phrase', async ({
  page,
}) => {
  const panel = await openRiver(page);
  await expect(
    panel.getByText(
      'Aucune station de mesure de cours d’eau n’est en service à moins de 20 km de ce lieu.',
    ),
  ).toBeVisible({ timeout: 15000 });
  await expect(panel.getByRole('img')).toHaveCount(0);
  await expect(panel.getByRole('link')).toHaveCount(0);
});

test('service indisponible : le feuillet le dit sans le mot quota, le reste de la page reste lisible', async ({
  page,
}) => {
  const panel = await openRiver(page, { status: 429 });
  await expect(panel.getByText('Stations de mesure indisponibles pour l’instant.')).toBeVisible({
    timeout: 15000,
  });
  await expect(panel.getByRole('img')).toHaveCount(0);
  await expect(page.getByText(/quota/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Qualité de l’air et pollens' })).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : feuillet des cours d’eau, graphiques et tableaux ouverts, thème ${theme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    const panel = await openRiver(page, {});
    await expect(panel.getByText(`${SAONE}, à 0,9 km du lieu`)).toBeVisible({ timeout: 15000 });
    await panel.getByRole('button', { name: /Voir les valeurs/ }).click();
    await expect(panel.getByRole('table', { name: /Hauteur d’eau heure par heure/ })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

test('a 380 px, « Voir les valeurs » a une cible d’au moins 44 px et rien ne déborde', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  const panel = await openRiver(page, {});
  await expect(panel.getByText(`${SAONE}, à 0,9 km du lieu`)).toBeVisible({ timeout: 15000 });
  const small = await panel.evaluate((container) => {
    const found: string[] = [];
    for (const element of container.querySelectorAll<HTMLElement>('button, summary, a')) {
      const box = element.getBoundingClientRect();
      if (box.height > 0 && (box.height < 43.5 || box.width < 43.5) && element.tagName !== 'A') {
        found.push(
          `${element.tagName} ${element.textContent?.trim().slice(0, 40)} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return found;
  });
  expect(small).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
