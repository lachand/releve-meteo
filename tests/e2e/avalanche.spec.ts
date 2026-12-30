import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { stubApis } from './apiStub';
import AxeBuilder from './axe';
import { openSheetIn, test } from './fixtures';

/*
 * Bulletin d'avalanche de Meteo-France (K2) : un lieu en massif (Chamonix, Mont-Blanc) montre le
 * bulletin cite tel que publie, avec la cle personnelle saisie dans les reglages ; sans cle, rien n'est
 * demande a Meteo-France ; hors massif, pas de feuillet. Le service est bouche (tests/e2e/apiStub.ts) par
 * la capture reelle de sa reponse.
 */

const CHAMONIX_URL = '/?lat=45.9237&lon=6.8694&nom=Chamonix&alt=1035&dep=Haute-Savoie';
// Annecy est dans la boite des Alpes mais dans aucun massif : le contour est lu, et ne contient pas le lieu.
const ANNECY_URL = '/?lat=45.8992&lon=6.1294&nom=Annecy&alt=448&dep=Haute-Savoie';
const LYON_URL = '/?lat=45.7578&lon=4.832&nom=Lyon&alt=170&dep=Rh%C3%B4ne';
const KEY = 'cle-de-test-meteofrance-123456';
const STATIONS_KEY = 'cle-des-stations-de-test-654321';
const BULLETIN_LABEL = 'Clé API Météo-France pour le bulletin d’avalanche';
const STATIONS_LABEL = 'Clé API Météo-France pour les mesures des stations';
const NBSP = '\u00a0';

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

/**
 * Enregistre la cle du bulletin (et, si on la donne, celle des stations) comme le ferait une saisie anterieure.
 * A reserver aux essais qui ne rechargent pas.
 */
async function seedKey(page: Page, stationsKey: string | null = null): Promise<void> {
  await page.addInitScript(
    ({ key, stations }) => {
      localStorage.setItem(
        'meteo-fr:prefs',
        JSON.stringify({
          version: 1,
          favourites: [],
          units: { temperature: 'C', wind: 'kmh' },
          theme: 'auto',
          solar: { peakKwp: null },
          apiKeys: { meteofrance: key, meteofranceObservations: stations, infoclimat: null },
          alerts: [],
        }),
      );
    },
    { key: KEY, stations: stationsKey },
  );
}

interface Seen {
  readonly apikey: string | undefined;
  readonly url: string;
}

/** Les requetes parties vers Meteo-France (hors controle OPTIONS), et vers le fichier des contours. */
function watchRequests(page: Page): { meteoFrance: Seen[]; outlines: string[] } {
  const watched = { meteoFrance: [] as Seen[], outlines: [] as string[] };
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname === 'public-api.meteofrance.fr' && request.method() !== 'OPTIONS') {
      watched.meteoFrance.push({ apikey: request.headers()['apikey'], url: request.url() });
    }
    if (url.pathname === '/data/massifs-bra.json') {
      watched.outlines.push(request.url());
    }
  });
  return watched;
}

test('sans cle, le feuillet dit le massif, ne demande rien a Meteo-France et mene aux reglages', async ({
  page,
}) => {
  await stubApis(page);
  const watched = watchRequests(page);
  await page.goto(CHAMONIX_URL);
  await expect(page.getByRole('heading', { name: 'Bulletin d’avalanche' })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText('Mont-Blanc · Alpes du Nord')).toBeVisible();
  await expect(page.getByText(/aucune demande n’est faite sans elle/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Bulletin officiel de Météo-France/ }).first(),
  ).toHaveAttribute(
    'href',
    'https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche',
  );

  await page.getByRole('button', { name: 'Régler la clé' }).click();
  await expect(page.getByLabel(BULLETIN_LABEL)).toBeVisible();
  expect(watched.outlines.length).toBeGreaterThan(0);
  expect(watched.meteoFrance).toEqual([]);
});

test('la cle se saisit dans les reglages, s’essaie, s’enregistre, puis le bulletin est lu avec elle', async ({
  page,
}) => {
  await stubApis(page, { avalanche: {} });
  const watched = watchRequests(page);
  await page.goto(CHAMONIX_URL);
  await page.getByRole('button', { name: 'Régler la clé' }).click();

  // Deux panneaux de cle cohabitent : chaque commande se prend dans le sien.
  const bulletinPanel = page.getByRole('region', { name: /Montagne : bulletin d’avalanche/ });
  const input = page.getByLabel(BULLETIN_LABEL);
  await input.fill(KEY);
  // La cle ne s'ecrit pas a l'ecran tant qu'on ne le demande pas.
  await expect(input).toHaveAttribute('type', 'password');

  await bulletinPanel.getByRole('button', { name: 'Tester la clé' }).click();
  await expect(
    page.getByText(/Clé acceptée par Météo-France : le bulletin du Mont-Blanc a été lu\./),
  ).toBeVisible();
  // L'essai ne l'a pas enregistree.
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('meteo-fr:prefs') ?? '{}')),
  ).not.toMatchObject({ apiKeys: { meteofrance: KEY } });

  await bulletinPanel.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Clé enregistrée sur cet appareil.')).toBeVisible();
  // Ni l'essai ni l'enregistrement ne reaffichent la cle dans la page.
  expect(await page.locator('body').innerText()).not.toContain(KEY);

  await page.getByRole('button', { name: 'Fermer' }).click();
  const bands = page.getByRole('list', { name: 'Indice de risque par tranche d’altitude' });
  await expect(bands).toBeVisible({ timeout: 15000 });
  await expect(bands.getByRole('listitem')).toHaveText([
    `Sous 2000${NBSP}m : 1 (faible)`,
    `Au-dessus de 2000${NBSP}m : 2 (limité)`,
  ]);

  // La cle part dans l'en-tete, jamais dans l'adresse ; seul le numero du massif part, pas la position.
  expect(watched.meteoFrance.length).toBeGreaterThanOrEqual(2);
  for (const request of watched.meteoFrance) {
    expect(request.apikey).toBe(KEY);
    expect(request.url).not.toContain(KEY);
    expect(request.url).not.toContain('45.92');
    expect(new URL(request.url).searchParams.get('id-massif')).toBe('3');
  }
});

test('le bulletin est cite avec son heure, ses tranches, l’altitude du lieu et sa provenance', async ({
  page,
}) => {
  await seedKey(page);
  await stubApis(page, { avalanche: {} });
  await page.goto(CHAMONIX_URL);
  const bands = page.getByRole('list', { name: 'Indice de risque par tranche d’altitude' });
  await expect(bands).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Mont-Blanc · Alpes du Nord')).toBeVisible();
  await expect(
    page.getByText('Bulletin de hier 16h, valable jusqu’à aujourd’hui 18h (heure de Paris).'),
  ).toBeVisible();
  await expect(
    page.getByText('« Au-dessus de 2000m indice de risque limité, plus bas indice faible. »'),
  ).toBeVisible();
  // L'altitude du lieu est a cote des tranches, sans verdict : le bulletin ne dit pas laquelle s'applique.
  await expect(
    page.getByText(`Altitude du lieu : 1035${NBSP}m (lue dans la prévision).`),
  ).toBeVisible();
  await expect(page.getByText(/Relevé ne dit pas laquelle s’applique à votre lieu/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tendance pour le 29 décembre' })).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: /^Tendance pour le 2\d septembre$/ }),
  ).toBeVisible();
  // Chaque texte du bulletin est une prevision de Meteo-France, jamais autre chose. Le balayage est celui du
  // feuillet : la page porte d'autres feuillets, dont celui de l'astronomie (provenance « calcule », K8).
  const provenances = await page
    .locator('#section-avalanche [data-provenance]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-provenance')));
  expect(provenances.length).toBeGreaterThanOrEqual(5);
  expect(new Set(provenances)).toEqual(new Set(['forecast']));
  // Aucune couleur de danger, aucun resume, aucun verdict : le feuillet n'a ni style en ligne ni niveau colore.
  await expect(page.locator('[style*="color"], [data-level]')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: /Bulletin officiel de Météo-France/ }),
  ).toHaveAttribute(
    'href',
    'https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche',
  );
});

test('un bulletin dont l’échéance est passée se dit périmé et n’est pas montré', async ({
  page,
}) => {
  await seedKey(page);
  await stubApis(page, { avalanche: { expired: true } });
  await page.goto(CHAMONIX_URL);
  await expect(page.getByText(/n’est plus en vigueur/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/a pris fin le 18 septembre à 18h \(heure de Paris\)/)).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Indice de risque par tranche d’altitude' }),
  ).toHaveCount(0);
  await expect(page.getByText(/\(faible\)|\(limité\)/)).toHaveCount(0);
});

test('une cle refusee se dit, avec le moyen de la corriger', async ({ page }) => {
  await seedKey(page);
  await stubApis(page, { avalanche: { status: 401 } });
  await page.goto(CHAMONIX_URL);
  await expect(page.getByText(/Météo-France refuse la clé \(réponse 401\)/)).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByRole('button', { name: 'Régler la clé' })).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain(KEY);
});

test('hors saison, l’absence de bulletin est dite, sans accuser la clé', async ({ page }) => {
  await seedKey(page);
  await stubApis(page);
  await page.goto(CHAMONIX_URL);
  await expect(page.getByText(/ne publie pas de bulletin pour ce massif en ce moment/)).toBeVisible(
    {
      timeout: 20000,
    },
  );
  await expect(page.getByRole('button', { name: 'Régler la clé' })).toHaveCount(0);
});

test('un lieu hors massif n’a pas de feuillet et ne demande rien a Meteo-France', async ({
  page,
}) => {
  await seedKey(page);
  await stubApis(page, { avalanche: {} });
  const watched = watchRequests(page);
  await page.goto(ANNECY_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 20000 });
  await page.waitForLoadState('networkidle');
  // Annecy est dans la boite des Alpes : le contour a ete lu, et ne contient pas le lieu.
  expect(watched.outlines.length).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Bulletin d’avalanche' })).toHaveCount(0);
  expect(watched.meteoFrance).toEqual([]);
});

test('un lieu loin des massifs ne lit meme pas les contours', async ({ page }) => {
  await seedKey(page);
  await stubApis(page, { avalanche: {} });
  const watched = watchRequests(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: 'Bulletin d’avalanche' })).toHaveCount(0);
  expect(watched.outlines).toEqual([]);
  expect(watched.meteoFrance).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : bulletin d’avalanche et réglage de la clé, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await seedKey(page);
    await stubApis(page, { avalanche: {} });
    await page.goto(CHAMONIX_URL);
    await expect(
      page.getByRole('list', { name: 'Indice de risque par tranche d’altitude' }),
    ).toBeVisible({ timeout: 20000 });
    // Les deux details du bulletin, ouverts comme le ferait le lecteur.
    for (const title of ['Situation avalancheuse', 'Neige et conditions']) {
      await page.getByText(title, { exact: true }).click();
    }
    expect(await violations(page)).toEqual([]);

    await page.getByRole('button', { name: 'Réglages' }).click();
    await expect(page.getByLabel(BULLETIN_LABEL)).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

test('a 380 px, les commandes du feuillet et du réglage de la clé ont une cible d’au moins 44 px', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Cibles tactiles : verifiees sur le profil mobile seulement',
  );
  await seedKey(page);
  await stubApis(page, { avalanche: {} });
  await page.goto(CHAMONIX_URL);
  await expect(
    page.getByRole('list', { name: 'Indice de risque par tranche d’altitude' }),
  ).toBeVisible({ timeout: 20000 });
  const small = async (root: ReturnType<Page['locator']>): Promise<string[]> =>
    root.evaluate((container) => {
      const found: string[] = [];
      for (const element of container.querySelectorAll<HTMLElement>(
        'button, summary, input:not([type="hidden"])',
      )) {
        // Une case a cocher se touche par sa rangee (son libelle), pas par ses 20 px.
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
            `${element.tagName.toLowerCase()} « ${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30)} » ${Math.round(box.width)}x${Math.round(box.height)}`,
          );
        }
      }
      return found;
    });
  const panel = page
    .getByRole('heading', { name: 'Bulletin d’avalanche' })
    .locator('xpath=ancestor::section[1]');
  expect(await small(panel)).toEqual([]);
  await page.getByRole('button', { name: 'Réglages' }).click();
  const key = page.getByRole('region', { name: /Montagne : bulletin d’avalanche/ });
  await expect(key).toBeVisible();
  expect(await small(key)).toEqual([]);
  // Le second panneau de cle (mesures des stations) a les memes commandes, aux memes dimensions.
  const stationsKey = page.getByRole('region', { name: /Mesures des stations/ });
  await expect(stationsKey).toBeVisible();
  await expect(page.getByLabel(STATIONS_LABEL)).toBeVisible();
  expect(await small(stationsKey)).toEqual([]);
});

test('deux cles distinctes : le bulletin part avec celle du bulletin, la mesure de station avec celle des stations', async ({
  page,
}) => {
  await seedKey(page, STATIONS_KEY);
  await stubApis(page, { avalanche: {}, stationObs: {} });
  const watched = watchRequests(page);
  await page.goto(CHAMONIX_URL);
  await expect(
    page.getByRole('list', { name: 'Indice de risque par tranche d’altitude' }),
  ).toBeVisible({ timeout: 20000 });
  const soil = page
    .getByRole('heading', { name: 'Sol, neige et eau' })
    .locator('xpath=ancestor::section[1]');
  await expect(soil).toBeVisible();
  await openSheetIn(soil);
  const isStation = (seen: Seen): boolean => seen.url.includes('/DPObs/');
  await expect
    .poll(() => watched.meteoFrance.filter(isStation).length, { timeout: 15000 })
    .toBeGreaterThan(0);
  const bulletin = watched.meteoFrance.filter((seen) => !isStation(seen));
  const stations = watched.meteoFrance.filter(isStation);
  expect(bulletin.length).toBeGreaterThan(0);
  expect(bulletin.map((seen) => seen.apikey)).toEqual(bulletin.map(() => KEY));
  expect(stations.map((seen) => seen.apikey)).toEqual(stations.map(() => STATIONS_KEY));
  // Aucune des deux cles ne s'ecrit dans la page ni dans une adresse.
  const text = await page.locator('body').innerText();
  expect(text).not.toContain(KEY);
  expect(text).not.toContain(STATIONS_KEY);
  expect(
    watched.meteoFrance.some((seen) => seen.url.includes(KEY) || seen.url.includes(STATIONS_KEY)),
  ).toBe(false);
});
