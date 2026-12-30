import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import type { StubOptions } from './apiStub';
import AxeBuilder from './axe';
import { openSheetIn, test } from './fixtures';
import { NO_SENSORS, WINTER_SENSORS } from '../fixtures/stationObs';

/*
 * Sol et neige mesures a la station de Meteo-France la plus proche (K3b), dans le feuillet « Sol, neige et
 * eau » : lus seulement quand l'utilisateur ouvre le feuillet, et seulement avec sa cle personnelle. Le service
 * est bouche (tests/e2e/apiStub.ts) par des reponses a la forme de celles du service : les lignes de la liste et
 * l'enregistrement horaire sont des COPIES de reponses reelles lues le 29 decembre 2026 (tests/fixtures/
 * stationObs.ts : celle de Lyon-Bron, qui mesure le sol, et celle de Lyon Tete d'Or, qui ne le mesure pas), dont
 * seuls changent la station, les instants et les valeurs de sol et de neige. Ces essais disent ce que
 * l'application fait d'une reponse de cette forme. Depuis le centre de Lyon 6e, Bron (ligne reelle de la liste du service) est a 10 km, Saint-Exupery a
 * 19,4 km (calcule a part, rayon de 6371 km) ; l'instant fige est 15h27 a Paris.
 */

const SHEET = 'Sol, neige et eau';
const KEY = 'cle-de-test-meteofrance-123456';
const STATIONS_LABEL = 'Clé API Météo-France pour les mesures des stations';

function sheet(page: Page): Locator {
  return page.getByRole('heading', { name: SHEET }).locator('xpath=ancestor::section[1]');
}

interface Seen {
  readonly apikey: string | undefined;
  readonly url: string;
}

/** Les requetes parties vers Meteo-France (hors controle OPTIONS). */
function watchMeteoFrance(page: Page): Seen[] {
  const seen: Seen[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname === 'public-api.meteofrance.fr' && request.method() !== 'OPTIONS') {
      seen.push({ apikey: request.headers()['apikey'], url: request.url() });
    }
  });
  return seen;
}

/** Enregistre la cle comme le ferait une saisie anterieure. A reserver aux essais qui ne rechargent pas. */
async function seedKey(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({
        version: 1,
        favourites: [],
        units: { temperature: 'C', wind: 'kmh' },
        theme: 'auto',
        solar: { peakKwp: null },
        apiKeys: { meteofrance: key, infoclimat: null },
        alerts: [],
      }),
    );
  }, KEY);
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

/** Ouvre le feuillet d'un lieu dont le service est bouche comme demande, avec la cle enregistree. */
async function openKeyed(page: Page, stationObs?: StubOptions['stationObs']): Promise<Locator> {
  await seedKey(page);
  await stubApis(page, stationObs === undefined ? {} : { stationObs });
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  return panel;
}

test('sans cle, le bloc dit ce qu’une cle permet, ne demande rien a Meteo-France et mene aux reglages', async ({
  page,
}) => {
  await stubApis(page, { stationObs: {} });
  const seen = watchMeteoFrance(page);
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  await expect(
    panel.getByRole('heading', { name: 'Mesuré à une station de Météo-France' }),
  ).toBeVisible();
  await expect(panel.getByText(/Aucune demande n’est faite sans clé/)).toBeVisible();
  await panel.getByRole('button', { name: 'Régler la clé' }).click();
  await expect(page.getByLabel(STATIONS_LABEL)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(seen).toEqual([]);
});

test('avec une cle : replie, rien n’est lu ; ouvert, la station la plus proche est lue, nommee, et ses mesures marquees « observed »', async ({
  page,
}) => {
  await seedKey(page);
  await stubApis(page, { stationObs: {} });
  const seen = watchMeteoFrance(page);
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 20000 });
  await page.waitForLoadState('networkidle');
  // Replie d'office, et muet : Meteo-France n'a rien recu.
  await expect(panel.locator('details')).not.toHaveAttribute('open', '');
  await expect(panel.getByText(/Ce feuillet lit aussi la station de Météo-France/)).toHaveCount(1);
  expect(seen).toEqual([]);

  await openSheetIn(panel);
  await expect(
    panel.getByText(
      'LYON-BRON (station 69029001), à 10 km du lieu, à 202 m d’altitude (32 m plus haut que le lieu).',
    ),
  ).toBeVisible({ timeout: 15000 });
  await expect(panel.getByText('Mesure de 14h57, il y a 30 min.')).toBeVisible();

  const table = panel.getByRole('table', { name: 'Température du sol mesurée, par profondeur' });
  await expect(table.getByRole('rowheader')).toHaveText(['10 cm', '20 cm', '50 cm', '100 cm']);
  await expect(table.getByRole('cell')).toHaveText(['15,6 °C', '15,1 °C', '14,9 °C', '14,2 °C']);
  await expect(
    panel.getByText('État du sol : surface du sol humide (code 1 de Météo-France).'),
  ).toHaveAttribute('data-provenance', 'observed');
  await expect(panel.getByText('Neige au sol : aucune, la station publie 0 cm.')).toHaveAttribute(
    'data-provenance',
    'observed',
  );

  // Les valeurs mesurees sont dites mesurees, les previsions d'ICON restent des previsions.
  await expect(table.locator('td[data-donnee][data-provenance="observed"]')).toHaveCount(4);
  await expect(
    panel.locator(
      'td[data-donnee]:not([data-provenance="forecast"]):not([data-provenance="observed"])',
    ),
  ).toHaveCount(0);
  await expect(panel.locator('[data-donnee]:not([data-provenance])')).toHaveCount(0);
  await expect(
    panel.getByText(/Ce sont des mesures : elles ne sont pas mêlées à la prévision d’ICON/),
  ).toBeVisible();
  await expect(panel.getByText(/convertit en degrés Celsius/)).toBeVisible();
  await expect(panel.getByText(/licence ouverte Etalab 2\.0/)).toBeVisible();

  // Deux lectures : la liste des stations, puis la mesure de la plus proche. La cle part dans l'en-tete
  // `apikey` seulement, vers l'API de Meteo-France, sans position ni nom de lieu.
  expect(seen).toHaveLength(2);
  for (const request of seen) {
    expect(request.apikey).toBe(KEY);
    expect(request.url).not.toContain(KEY);
    expect(request.url.startsWith('https://public-api.meteofrance.fr/public/DPObs/v2/')).toBe(true);
    expect(request.url).not.toMatch(/45\.75|4\.83|Lyon/i);
  }
  expect(seen[1]?.url).toContain('id_station=69029001');
});

test('une station de montagne en hiver : sol gele, temperatures proches de zero, neige en centimetres', async ({
  page,
}) => {
  const panel = await openKeyed(page, { values: WINTER_SENSORS });
  await expect(panel.getByText('Neige au sol : 42 cm.')).toBeVisible({ timeout: 15000 });
  await expect(
    panel.getByText('État du sol : surface du sol gelée (code 4 de Météo-France).'),
  ).toBeVisible();
  const table = panel.getByRole('table', { name: 'Température du sol mesurée, par profondeur' });
  await expect(table.getByRole('cell')).toHaveText(['0,2 °C', '1,0 °C', '1,9 °C', '3,0 °C']);
});

test('une station qui ne mesure ni le sol ni la neige est passee ; la suivante est lue, et le bloc le dit', async ({
  page,
}) => {
  const seen = watchMeteoFrance(page);
  await seedKey(page);
  await stubApis(page, { stationObs: { silent: ['69029001'] } });
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  await expect(
    panel.getByText(/LYON-ST EXUPERY \(station 69299001\), à 19,4\skm du lieu/),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(
    panel.getByText(
      'Une station plus proche n’a pas de mesure récente du sol ni de la neige : celle-ci est la plus proche qui en donne.',
    ),
  ).toBeVisible();
  expect(
    seen
      .filter((request) => request.url.includes('horaire'))
      .map((request) => new URL(request.url).searchParams.get('id_station')),
  ).toEqual(['69029001', '69299001']);
});

test('aucune station ne mesure : le bloc le dit sans rien montrer comme nul', async ({ page }) => {
  const panel = await openKeyed(page, { values: NO_SENSORS });
  await expect(
    panel.getByText(
      'Les 2 stations du réseau de Météo-France à moins de 50 km n’ont pas de mesure récente du sol ni de la neige.',
    ),
  ).toBeVisible({ timeout: 15000 });
  await expect(panel.getByRole('table', { name: /Température du sol mesurée/ })).toHaveCount(0);
  await expect(panel.getByText(/Neige au sol/)).toHaveCount(0);
});

test('une mesure de plus de trois heures n’est pas montree', async ({ page }) => {
  const panel = await openKeyed(page, { ageMinutes: 5 * 60 });
  await expect(
    panel.getByText(
      'Les 2 stations du réseau de Météo-France à moins de 50 km n’ont pas de mesure récente du sol ni de la neige.',
    ),
  ).toBeVisible({ timeout: 15000 });
  await expect(panel.getByRole('table', { name: /Température du sol mesurée/ })).toHaveCount(0);
});

test('une mesure d’une heure et demie ou plus est dite ancienne, et encore montree', async ({
  page,
}) => {
  const panel = await openKeyed(page, { ageMinutes: 100 });
  await expect(
    panel.getByText(/Mesure ancienne : la station publie une mesure par heure/),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(panel.getByRole('table', { name: /Température du sol mesurée/ })).toBeVisible();
});

test('API non souscrite (403) : le bloc dit quoi souscrire, offre les reglages, et le reste du feuillet reste lisible', async ({
  page,
}) => {
  const panel = await openKeyed(page);
  await expect(panel.getByText(/Météo-France refuse l’accès \(réponse 403\)/)).toBeVisible({
    timeout: 15000,
  });
  await expect(panel.getByText(/« Données d’observation »/)).toBeVisible();
  // Les previsions d'ICON, plus haut dans le feuillet, restent lisibles.
  await expect(panel.getByText(/Source : ICON/)).toBeVisible();
  await panel.getByRole('button', { name: 'Régler la clé' }).click();
  await expect(page.getByLabel(STATIONS_LABEL)).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain(KEY);
});

test('cle refusee (401) : dite en une phrase, avec les reglages', async ({ page }) => {
  const panel = await openKeyed(page, { listStatus: 401 });
  await expect(panel.getByText(/Météo-France refuse la clé \(réponse 401\)/)).toBeVisible({
    timeout: 15000,
  });
  await expect(panel.getByRole('button', { name: 'Régler la clé' })).toBeVisible();
});

test('limite de demandes de la cle atteinte (429) : dite sans le mot quota, sans bouton des reglages', async ({
  page,
}) => {
  const panel = await openKeyed(page, { listStatus: 429 });
  await expect(
    panel.getByText(/Météo-France limite le nombre de demandes de cette clé/),
  ).toBeVisible({ timeout: 30000 });
  await expect(panel.getByRole('button', { name: 'Régler la clé' })).toHaveCount(0);
  await expect(page.getByText(/quota/i)).toHaveCount(0);
});

test('une cle saisie pendant que le feuillet est ouvert lance la lecture sans recharger', async ({
  page,
}) => {
  await stubApis(page, { stationObs: {} });
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  await panel.getByRole('button', { name: 'Régler la clé' }).click();
  await page.getByLabel(STATIONS_LABEL).fill(KEY);
  await page
    .getByRole('region', { name: /Mesures des stations/ })
    .getByRole('button', { name: 'Enregistrer' })
    .click();
  await expect(page.getByText('Clé enregistrée sur cet appareil.')).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).click();
  await expect(panel.getByText(/LYON-BRON \(station 69029001\)/)).toBeVisible({ timeout: 15000 });
  expect(await page.locator('body').innerText()).not.toContain(KEY);
});

test('la cle des stations s’essaie sur la liste des stations : une seule demande, rien d’enregistre', async ({
  page,
}) => {
  await stubApis(page, { stationObs: {} });
  const seen = watchMeteoFrance(page);
  await page.goto(LYON_URL);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const stations = page.getByRole('region', { name: /Mesures des stations/ });
  await stations.getByLabel(STATIONS_LABEL).fill(KEY);
  await stations.getByRole('button', { name: 'Tester la clé' }).click();
  await expect(stations.getByRole('status')).toContainText(
    /Clé acceptée par Météo-France : la liste de ses stations d’observation a été lue \(\d+ stations?\)\. Elle n’est pas encore enregistrée/,
    { timeout: 15000 },
  );
  // Une seule demande, la liste, avec la cle dans l'en-tete : aucune mesure de station, aucune position.
  expect(seen).toHaveLength(1);
  expect(seen[0]?.apikey).toBe(KEY);
  expect(seen[0]?.url).toContain('/DPObs/v2/liste-stations');
  expect(seen[0]?.url).not.toContain(KEY);
  // L'essai n'a rien enregistre, et la cle n'est pas ecrite dans la page.
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? '{}')),
  ).not.toMatchObject({ apiKeys: { meteofranceObservations: KEY } });
  expect(await page.locator('body').innerText()).not.toContain(KEY);
});

test('sans cle propre aux stations, celle du bulletin sert, et le reglage le dit', async ({
  page,
}) => {
  await seedKey(page);
  await stubApis(page, { stationObs: {} });
  await page.goto(LYON_URL);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const stations = page.getByRole('region', { name: /Mesures des stations/ });
  await expect(stations.getByRole('status')).toHaveText(
    'Pas de clé propre à cette API : la clé du bulletin d’avalanche est essayée.',
  );
});

// `emulateMedia` ne declenche pas `beforeprint`, que le navigateur envoie avant d'imprimer (voir print.spec.ts).
test('l’impression ouvre le feuillet sans lire la station, et le dit', async ({ page }) => {
  await seedKey(page);
  await stubApis(page, { stationObs: {} });
  const seen = watchMeteoFrance(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 20000 });
  const details = sheet(page).locator('details');
  await expect(details).not.toHaveAttribute('open', '');
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect(details).toHaveAttribute('open', '', { timeout: 1000 });
  }).toPass({ timeout: 10000 });
  await expect(
    sheet(page).getByText(/Ce feuillet lit aussi la station de Météo-France/),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(seen).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(details).not.toHaveAttribute('open', '');
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : feuillet « Sol, neige et eau » avec la station lue, thème ${theme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    const panel = await openKeyed(page, {});
    await expect(panel.getByText(/LYON-BRON \(station 69029001\)/)).toBeVisible({ timeout: 15000 });
    expect(await violations(page)).toEqual([]);
  });

  test(`axe : bloc sans cle et bloc en echec, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page, {});
    await page.goto(LYON_URL);
    const panel = sheet(page);
    await expect(panel).toBeVisible({ timeout: 20000 });
    await openSheetIn(panel);
    await expect(panel.getByText(/Aucune demande n’est faite sans clé/)).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

test('a 380 px, le bouton des reglages a une cible d’au moins 44 px et rien ne déborde', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await stubApis(page, {});
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  const button = panel.getByRole('button', { name: 'Régler la clé' });
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
