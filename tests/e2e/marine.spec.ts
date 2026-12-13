import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { stubApis } from './apiStub';
import { test } from './fixtures';

/*
 * Mer et houle d'un lieu du littoral : les vagues, la houle et le clapot, la temperature de l'eau et le
 * niveau de la mer, d'apres les captures reelles d'Open-Meteo Marine (Marseille et Dunkerque, 13 decembre
 * 2026), dont l'axe du temps est decale sur le jour fige de l'horloge (apiStub.ts, tests/fixtures/marine.ts).
 * L'instant est le 28 septembre 2026, 15h27 a Paris : l'heure courante de la mer est donc la 16e heure
 * de la capture (15h), dont les valeurs sont relues dans le fichier. Les previsions de reference sont
 * celles de Lyon quelle que soit la position : seule la mer vient d'un autre bouchon.
 */

/** Dunkerque : mer du Nord, une maree de presque 5 m en deux jours. */
const DUNKERQUE_URL = '/?lat=51.0343&lon=2.3768&nom=Dunkerque&alt=2';
/** Marseille : Mediterranee, un niveau qui ne varie que de quelques decimetres. */
const MARSEILLE_URL = '/?lat=43.2965&lon=5.3698&nom=Marseille&alt=12';

const TABLE = 'Mer, toutes les trois heures';

/** Le feuillet « Mer et houle » : le titre est dans l'en-tete du feuillet, le contenu dans son corps. */
function sheet(page: Page): Locator {
  return page.getByRole('heading', { name: 'Mer et houle' }).locator('xpath=ancestor::section[1]');
}

async function openSea(page: Page, url: string): Promise<Locator> {
  await stubApis(page);
  await page.goto(url);
  const panel = sheet(page);
  await expect(panel.getByText(/^Mer (calme|ridée|belle|agitée|forte)/)).toBeVisible({
    timeout: 20000,
  });
  return panel;
}

test('Dunkerque : les vagues, la houle et le clapot, l’eau et la marée, chacun marqué prévision', async ({
  page,
}) => {
  const panel = await openSea(page, DUNKERQUE_URL);

  // 15h, relu dans la capture : 1,28 m, 4,85 s, 301 degres (NO) ; houle 0,58 m, 5,1 s, 353 degres (N) ;
  // clapot 1,08 m, 3,9 s, 293 degres (NO) ; eau 9,3 degres ; niveau 2,27 m puis 1,84 m a 16h.
  const waves = panel.getByText(/^Mer agitée : vagues de 1,3\sm, période 5\ss, venant du NO\.$/);
  await expect(waves).toHaveAttribute('data-provenance', 'forecast');
  const components = panel.getByText(
    /^Houle de 0,6\sm, période 5\ss, venant du N ; clapot de 1,1\sm, période 4\ss, venant du NO\.$/,
  );
  await expect(components).toHaveAttribute('data-provenance', 'forecast');
  const water = panel.getByText(/^Température de l’eau en surface : 9\s°C\.$/);
  await expect(water).toHaveAttribute('data-provenance', 'forecast');

  // La mer a atteint sa pleine mer a 15h et descend : la prochaine est une basse mer, vers 22h.
  const level = panel.getByText(/^La mer descend : niveau actuel \+2,3\sm\.$/);
  await expect(level).toHaveAttribute('data-provenance', 'forecast');
  const tides = panel.getByRole('list', { name: 'Prochaines pleines et basses mers' });
  await expect(tides).toHaveAttribute('data-provenance', 'forecast');
  const items = tides.getByRole('listitem');
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toHaveText(/^Basse mer lundi vers 22h : \u22122,0\sm$/);
  await expect(items.nth(1)).toHaveText(/^Pleine mer mardi vers \d{2}h : \+\d,\d\sm$/);
  await expect(items.nth(2)).toHaveText(/^Basse mer mardi vers \d{2}h : \u2212\d,\d\sm$/);
  await expect(items.nth(3)).toHaveText(/^Pleine mer mardi vers \d{2}h : \+\d,\d\sm$/);

  // Le tableau porte les colonnes de la houle, du clapot et du niveau, chaque valeur marquee prevision.
  const table = panel.getByRole('region', { name: TABLE });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Heure',
    'Vagues',
    'Période',
    'Du',
    'Houle',
    'Clapot',
    'Niveau',
  ]);
  const cells = table.locator('td[data-donnee]');
  expect(await cells.count()).toBeGreaterThan(30);
  await expect(table.locator('td[data-donnee]:not([data-provenance="forecast"])')).toHaveCount(0);

  // Les reserves sont dites : ce que sont la houle et le clapot, d'ou vient l'eau, ce qu'est le niveau.
  await expect(panel).toContainText('La houle vient de loin');
  await expect(panel).toContainText('grille d’environ 8 km');
  await expect(panel).toContainText('annuaire des marées du SHOM');
  await expect(panel).toContainText('à une heure près');
  // Rien ne manque : aucune ligne « Non fourni ».
  await expect(panel).not.toContainText('Non fourni par le service');
});

test('Marseille : un niveau qui ne varie que de quelques décimètres n’est pas présenté comme une marée', async ({
  page,
}) => {
  const panel = await openSea(page, MARSEILLE_URL);

  // 15h, relu dans la capture : 0,68 m, 3,7 s, 276 degres (O) ; houle 0,38 m, 4,15 s, 250 degres (O) ;
  // clapot 0,54 m, 2,85 s, 301 degres (NO) ; eau 15,9 degres.
  await expect(
    panel.getByText(/^Mer belle : vagues de 0,7\sm, période 4\ss, venant du O\.$/),
  ).toBeVisible();
  await expect(
    panel.getByText(
      /^Houle de 0,4\sm, période 4\ss, venant du O ; clapot de 0,5\sm, période 3\ss, venant du NO\.$/,
    ),
  ).toBeVisible();
  await expect(panel.getByText(/^Température de l’eau en surface : 16\s°C\.$/)).toBeVisible();

  // Le niveau varie de moins de 0,5 m sur 48 h : l'ecart est dit, aucune pleine ni basse mer n'est inventee.
  const level = panel.getByText(/^Le niveau de la mer ne varie que de 0,\d\d\sm\ssur\s48\sheures/);
  await expect(level).toContainText('pas de marée sensible ici');
  await expect(level).toHaveAttribute('data-provenance', 'forecast');
  await expect(panel.getByRole('list', { name: 'Prochaines pleines et basses mers' })).toHaveCount(
    0,
  );
  const table = panel.getByRole('region', { name: TABLE });
  await expect(table.getByRole('columnheader', { name: 'Niveau' })).toHaveCount(0);
  await expect(table.getByRole('columnheader', { name: 'Houle' })).toBeVisible();
  // La reserve du niveau reste dite, mais pas l'heure de marees qu'on ne donne pas.
  await expect(panel).toContainText('annuaire des marées du SHOM');
  await expect(panel).not.toContainText('à une heure près');
});

test('la table de la mer défile dans sa région, sans faire déborder la page', async ({ page }) => {
  const panel = await openSea(page, DUNKERQUE_URL);
  const table = panel.getByRole('region', { name: TABLE });
  await expect(table).toBeVisible();
  // La region se lit au clavier : elle prend le focus et peut defiler.
  await table.focus();
  await expect(table).toBeFocused();
  // Rien ne depasse de l'ecran : ni defilement horizontal de la page, ni colonne coupee.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : le feuillet Mer et houle, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    const panel = await openSea(page, DUNKERQUE_URL);
    await expect(
      panel.getByRole('list', { name: 'Prochaines pleines et basses mers' }),
    ).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('main')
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
