import { stubApis } from './apiStub';
import { contrast, parse } from './colour';
import { expect, openLyon, test } from './fixtures';

// Feuille de registre : a l'impression, les commandes disparaissent mais la
// provenance reste (mention de la feuille, sources et licences en pied).
test("l'impression garde la provenance et retire les commandes", async ({ page }) => {
  await stubApis(page);
  await openLyon(page);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });

  const sheet = page.getByText(/Feuille de registre, imprimée le/);
  const print = page.getByRole('button', { name: 'Imprimer le relevé' });
  const footer = page.getByRole('contentinfo');

  await expect(print).toBeVisible();
  await expect(sheet).toBeHidden();

  await page.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('jamais des mesures');
  await expect(print).toBeHidden();
  await expect(page.getByRole('tablist', { name: 'Sections du relevé' })).toBeHidden();
  await expect(footer).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();
});

// Mesure du 1er janvier : imprimee en theme sombre (automatique ou choisi), la feuille sortait en encre
// claire (#e8e1d2) sur le papier blanc de l'imprimante, soit 1,3:1 : illisible. Les jetons sombres ne valent
// qu'a l'ecran ; a l'impression, c'est le papier clair du theme, que le navigateur imprime sans fond.
for (const mode of ['automatique', 'choisi'] as const) {
  test(`l'impression d'un theme sombre ${mode} reste lisible : encre foncee sur papier clair`, async ({
    page,
  }) => {
    if (mode === 'automatique') {
      await page.emulateMedia({ colorScheme: 'dark' });
    } else {
      await page.addInitScript(() => {
        localStorage.setItem(
          'meteo-fr:prefs',
          JSON.stringify({
            version: 1,
            favourites: [],
            units: { temperature: 'C', wind: 'kmh' },
            theme: 'dark',
            solar: { peakKwp: null },
            apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
            alerts: [],
          }),
        );
      });
    }
    await stubApis(page);
    await openLyon(page);
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');

    await page.emulateMedia({ media: 'print' });
    const painted = await page.evaluate(() => ({
      ink: getComputedStyle(document.body).color,
      paper: getComputedStyle(document.body).backgroundColor,
      faintInk: getComputedStyle(document.documentElement)
        .getPropertyValue('--encre-faible')
        .trim(),
    }));
    expect(contrast(parse(painted.ink), parse(painted.paper))).toBeGreaterThanOrEqual(7);
    // Le meme jeton d'encre affaiblie (annotations, unites) se lit aussi sur le blanc.
    expect(painted.faintInk).toMatch(/^#[0-9a-f]{6}$/i);
    const faint = {
      r: Number.parseInt(painted.faintInk.slice(1, 3), 16),
      g: Number.parseInt(painted.faintInk.slice(3, 5), 16),
      b: Number.parseInt(painted.faintInk.slice(5, 7), 16),
      a: 1,
    };
    expect(contrast(faint, parse(painted.paper))).toBeGreaterThanOrEqual(4.5);
  });
}

// « Quand ? » est une commande (pastilles et curseur), pas une mesure : la feuille de registre ne
// garde que le bulletin du moment.
test("l'impression retire « Quand ? », qui est une commande", async ({ page }) => {
  await stubApis(page);
  await openLyon(page);
  const title = page.getByRole('heading', { name: 'Le bulletin à l’heure de votre choix' });
  await expect(title).toBeVisible({ timeout: 15000 });

  await page.emulateMedia({ media: 'print' });
  await expect(title).toBeHidden();
  await expect(page.getByRole('slider', { name: /^Une autre heure/ })).toBeHidden();
  // Les gestes d'observation sont des commandes aussi : ils ne s'impriment pas.
  await expect(page.getByRole('heading', { name: 'Qu’y a-t-il dehors ?' })).toBeHidden();
  // Le bulletin du moment reste : sans lui la feuille ne dirait rien du modele.
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible();
});

// Les feuillets repliables (air, repères du jour, alertes...) s'ouvrent a
// l'impression : la feuille de registre ne cache rien. `emulateMedia` ne
// declenche pas `beforeprint`, que le navigateur envoie avant d'imprimer.
test("l'impression ouvre les feuillets replies, puis les referme", async ({ page }) => {
  await stubApis(page);
  await openLyon(page);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });

  const airHeading = page.getByRole('heading', { name: 'Qualité de l’air et pollens' });
  // Le feuillet doit exister avant tout : `not.toHaveAttribute` reussit aussi sur un element absent.
  await expect(airHeading).toBeVisible();
  const airDetails = airHeading.locator('xpath=ancestor::details');
  await expect(airDetails).not.toHaveAttribute('open', '');

  // `beforeprint` n'est envoye qu'une fois : un ecouteur pas encore pose, ou un feuillet remonte juste apres,
  // l'ecarterait pour de bon (vu une fois sur 764 en CI, sous WebKit, passe au second essai ; non reproduit en
  // local). Le renvoyer est sans effet de bord, l'etat « impression » n'etant qu'un booleen.
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect(airDetails).toHaveAttribute('open', '', { timeout: 1000 });
  }).toPass({ timeout: 10000 });

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(airDetails).not.toHaveAttribute('open', '');
});

// Onglet Cartes : la carte, sa legende, son image radar horodatee et leurs
// attributions s'impriment ; ni les commandes de zoom ni de lecture.
test("l'impression des cartes garde la legende et l'attribution, sans les commandes", async ({
  page,
}) => {
  await stubApis(page);
  await openLyon(page);
  await page.getByRole('tab', { name: 'Cartes' }).click();
  const radar = page.getByRole('heading', { name: 'Pluie observée, deux dernières heures' });
  await expect(radar).toBeVisible({ timeout: 15000 });
  const zoom = page.locator('.leaflet-control-zoom').first();
  const attribution = page.locator('.leaflet-control-attribution').first();
  await expect(zoom).toBeVisible();
  await expect(attribution).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  await expect(zoom).toBeHidden();
  await expect(page.locator('.leaflet-control-zoom:visible')).toHaveCount(0);
  await expect(attribution).toBeVisible();
  await expect(radar).toBeVisible();
  // La carte garde une hauteur fixe de feuille, sans deborder de la page.
  const box = await page.locator('.leaflet-container').first().boundingBox();
  expect(box?.height ?? 0).toBeGreaterThan(200);
});
