import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { openSheetIn, test } from './fixtures';

/*
 * Sol, neige et eau (K3) : la temperature et l'humidite du sol, la hauteur de neige et le bilan
 * « pluie moins ET0 » de sept jours, d'apres ICON (DWD) lu par Open-Meteo. La reponse du bouchon est
 * CONSTRUITE A LA MAIN (tests/fixtures/soil.ts), pas une capture : le service avait epuise son quota
 * le jour ou K3 a ete ecrite. Les valeurs attendues ci-dessous sont celles de cette construction a
 * l'instant fige, le 28 septembre 2026 a 15h27 a Paris (apiStub.ts) : sol a 6 cm a 18,0 degres, pluie
 * de 6 mm le mercredi 30 et de 2,4 mm le vendredi 2 octobre, ET0 de 2,5 mm par jour.
 */

const SHEET = 'Sol, neige et eau';
const WATER = 'Précipitations et évapotranspiration, jour par jour';
const TEMPERATURE = 'Température du sol, maintenant et sur 48 heures';
const MOISTURE = 'Humidité du sol, maintenant et sur 48 heures';

/** Le feuillet « Sol, neige et eau » : le titre est dans l'en-tete du feuillet, le contenu dans son corps. */
function sheet(page: Page): Locator {
  return page.getByRole('heading', { name: SHEET }).locator('xpath=ancestor::section[1]');
}

/** Ouvre le feuillet (replie d'office) et attend que le sol d'ICON soit lu. */
async function openSoil(page: Page): Promise<Locator> {
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await openSheetIn(panel);
  return panel;
}

test('Lyon : le feuillet est replie, puis dit le sol et l’eau d’ICON, nommes et marques prevision', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const panel = sheet(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  // Replie d'office : le choix d'ouvrir est un confort, pas une donnee.
  await expect(panel.locator('details')).not.toHaveAttribute('open', '');
  await openSheetIn(panel);

  // 15h, relu dans la construction : 18,0 degres a 6 cm, 33 % d'humidite de 3 a 9 cm.
  const headline = panel.getByText(
    /^Sol à 6\scm : 18,0\s°C\. Humidité de 3 à 9\scm : 33\s% du volume\.$/,
  );
  await expect(headline).toBeVisible({ timeout: 15000 });
  await expect(headline).toHaveAttribute('data-provenance', 'forecast');

  // Pas de neige : une valeur nulle, dite, qui n'est pas l'absence de valeur.
  await expect(
    panel.getByText('Pas de neige au sol maintenant, ni annoncée sur les sept jours.'),
  ).toHaveAttribute('data-provenance', 'forecast');

  // Le bilan : 6,0 + 2,4 = 8,4 mm de pluie, 7 x 2,5 = 17,5 mm d'ET0, soit moins 9,1 mm.
  await expect(
    panel.getByText(
      /^Précipitations moins ET0 sur 7\sjours : \u22129,1\smm \(précipitations 8,4\smm, ET0 17,5\smm\)\.$/,
    ),
  ).toHaveAttribute('data-provenance', 'forecast');

  // Le modele est nomme, dit different du modele retenu, et la formule est ecrite.
  await expect(
    panel.getByText(/^Source : ICON, le modèle du service météorologique allemand/),
  ).toBeVisible();
  await expect(panel.getByText(/Ce n’est pas le modèle retenu plus haut/)).toBeVisible();
  await expect(panel.getByText(/Rien ici n’est un conseil d’arrosage/)).toBeVisible();
  await expect(
    panel.getByText(/Bilan du jour = précipitations du jour moins ET0 du jour, en millimètres/),
  ).toBeVisible();
  await expect(panel.getByText(/FAO-56 Penman-Monteith/)).toBeVisible();

  // L'eau, jour par jour : sept jours, la pluie du mercredi, le bilan signe.
  const water = panel.getByRole('region', { name: WATER });
  await expect(water).toHaveAttribute('tabindex', '0');
  await expect(water.getByRole('row')).toHaveCount(8);
  const wednesday = water.getByRole('row').nth(3);
  await expect(wednesday.getByRole('rowheader')).toHaveText('mer. 30');
  await expect(wednesday.getByRole('cell')).toHaveText([/^6,0\smm$/, /^2,5\smm$/, /^\+3,5\smm$/]);
  await expect(water.getByRole('row').nth(1).getByRole('cell').nth(2)).toHaveText(
    /^\u22122,5\smm$/,
  );

  // Le sol, par profondeur et par couche.
  const temperature = panel.getByRole('region', { name: TEMPERATURE });
  await expect(temperature.getByRole('row')).toHaveCount(5);
  await expect(temperature.getByRole('row').nth(2).getByRole('cell')).toHaveText([
    /^18,0\s°C$/,
    /^12,0 à 18,0\s°C$/,
  ]);
  const moisture = panel.getByRole('region', { name: MOISTURE });
  await expect(moisture.getByRole('row')).toHaveCount(6);
  await expect(moisture.getByRole('rowheader').nth(4)).toHaveText(/^27 à 81\scm$/);

  // Les trois regions defilantes se prennent au clavier, et la page ne deborde jamais : un tableau large
  // defile dans sa region (a 380 px, le projet mobile de ce fichier).
  for (const region of [water, temperature, moisture]) {
    await expect(region).toHaveAttribute('tabindex', '0');
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Chaque valeur des trois tableaux est une prevision : la provenance est lue dans la page.
  expect(await panel.locator('td[data-donnee]').count()).toBe(21 + 8 + 10);
  await expect(panel.locator('td[data-donnee]:not([data-provenance="forecast"])')).toHaveCount(0);
});

test('une semaine de neige : la hauteur au sol et le jour du maximum, marquees prevision', async ({
  page,
}) => {
  await stubApis(page, { soil: { snow: true } });
  const panel = await openSoil(page);
  // La hauteur monte de 2 mm par heure depuis minuit : 3 cm a 15h, 18 cm le jeudi a 16h.
  await expect(
    panel.getByText(/^Neige au sol : 3\scm maintenant, jusqu’à 18\scm jeudi 16h\.$/),
  ).toHaveAttribute('data-provenance', 'forecast');
  await expect(panel.getByText(/^Pas de neige au sol/)).toHaveCount(0);
});

test('la demande ne porte que le point et les variables : un seul appel, a ICON, sans cle ni nom', async ({
  page,
}) => {
  await stubApis(page);
  const asked: { readonly url: URL; readonly headers: Readonly<Record<string, string>> }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      url.hostname === 'api.open-meteo.com' &&
      url.searchParams.get('hourly')?.includes('soil_temperature') === true
    ) {
      asked.push({ url, headers: request.headers() });
    }
  });
  const panel = await openSoil(page);
  await expect(panel.getByText(/^Sol à 6\scm : /)).toBeVisible({ timeout: 15000 });

  expect(asked).toHaveLength(1);
  const [only] = asked;
  const { url, headers } = only as (typeof asked)[number];
  expect(url.searchParams.get('models')).toBe('icon_seamless');
  expect(url.searchParams.get('timezone')).toBe('Europe/Paris');
  expect(url.searchParams.get('forecast_days')).toBe('7');
  expect(Number(url.searchParams.get('latitude'))).toBeCloseTo(45.7578, 3);
  expect(Number(url.searchParams.get('longitude'))).toBeCloseTo(4.832, 3);
  // Rien d'autre que le point, les variables, le modele et le fuseau.
  expect([...url.searchParams.keys()].sort()).toEqual(
    ['forecast_days', 'hourly', 'latitude', 'longitude', 'models', 'timezone'].sort(),
  );
  expect(headers['apikey']).toBeUndefined();
  expect(headers['authorization']).toBeUndefined();
});

test('service du sol indisponible : le feuillet le dit sans le mot quota, le reste de la page reste lisible', async ({
  page,
}) => {
  await stubApis(page, { soil: { status: 429 } });
  const panel = await openSoil(page);
  await expect(panel.getByText('Sol et neige indisponibles pour l’instant.')).toBeVisible({
    timeout: 15000,
  });
  await expect(panel.getByRole('table')).toHaveCount(0);
  await expect(page.getByText(/quota/i)).toHaveCount(0);
  // Les autres feuillets ne dependent pas de celui-ci.
  await expect(page.getByRole('heading', { name: 'Qualité de l’air et pollens' })).toBeVisible();
});
