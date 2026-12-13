import type { Locator, Page } from '@playwright/test';
import { stubApis } from './apiStub';
import { expect, openLyon, tabByLabel, test } from './fixtures';

/** Un nombre ecrit a la francaise dans une phrase : « 3,4 », « \u22121,2 ». */
function parse(text: string): number {
  return Number(text.replace('\u2212', '-').replace(',', '.'));
}

async function openDivergence(page: Page): Promise<Locator> {
  await stubApis(page);
  await openLyon(page);
  await tabByLabel(page, 'Modèles').click();
  const section = page
    .getByRole('heading', { name: 'Où les modèles s’écartent le plus' })
    .locator('xpath=ancestor::section');
  await expect(section).toBeVisible();
  return section;
}

test('Désaccord : la température dit l’heure du plus grand écart, avec chaque modèle et sa valeur', async ({
  page,
}) => {
  const section = await openDivergence(page);
  const temperature = section.getByRole('region', { name: 'Température' });
  const headline = temperature.getByText(/^Plus grand écart /);
  await expect(headline).toBeVisible();

  const text = (await headline.textContent()) ?? '';
  const match =
    /^Plus grand écart (.+ \d{2}h)\s*: ([\d,]+)\s°C entre (.+) \((\u2212?[\d,]+)\s°C\) et (.+) \((\u2212?[\d,]+)\s°C\)\.$/.exec(
      text,
    );
  expect(match, `phrase inattendue : ${text}`).not.toBeNull();
  const [, , gap, , high, , low] = match ?? [];
  // Les chiffres affichés se soustraient exactement.
  expect(parse(gap ?? '')).toBeCloseTo(parse(high ?? '') - parse(low ?? ''), 5);
  expect(parse(gap ?? '')).toBeGreaterThan(0);
});

test('Désaccord : le tableau range les modèles du plus haut au plus bas, avec leur maille', async ({
  page,
}) => {
  const section = await openDivergence(page);
  const table = section.getByRole('table', { name: /^Température annoncée par chaque modèle/ });
  await expect(table).toBeVisible();

  const rows = table.locator('tbody tr');
  expect(await rows.count()).toBeGreaterThanOrEqual(2);
  const values = (await rows
    .locator('td')
    .evaluateAll((cells) => cells.map((cell) => cell.textContent ?? ''))) as string[];
  const meshes = values.filter((_, index) => index % 2 === 0);
  const temperatures = values.filter((_, index) => index % 2 === 1).map((v) => parse(v));
  for (const mesh of meshes) {
    expect(mesh).toMatch(/^[\d,]+ km$/);
  }
  expect([...temperatures].sort((a, b) => b - a)).toEqual(temperatures);
  await expect(rows.first()).toHaveAttribute('data-extreme', 'high');
  await expect(rows.last()).toHaveAttribute('data-extreme', 'low');
});

test('Désaccord : les chiffres de prévision sont marqués comme tels, l’erreur passée porte sa provenance', async ({
  page,
}) => {
  const section = await openDivergence(page);
  const temperature = section.getByRole('region', { name: 'Température' });
  expect(await temperature.locator('[data-provenance="forecast"]').count()).toBeGreaterThanOrEqual(
    3,
  );

  // La vérification locale se calcule un instant : on attend qu'elle ait rendu son verdict. Avec
  // les mesures enregistrées de Bron, les deux modèles de l'écart ont assez de jours.
  const record = temperature.locator('[data-record]');
  await expect(record).toHaveAttribute('data-record', 'known', { timeout: 15000 });
  await expect(record).toHaveAttribute('data-provenance', 'observed');
  await expect(record).toContainText('d’après les mesures de la station');
});

test('Désaccord : le lien mène à « Qui a vu juste » dans Fiabilité, ouvert et à l’écran', async ({
  page,
}) => {
  const section = await openDivergence(page);
  await section.getByRole('button', { name: 'Voir qui a vu juste ici, dans Fiabilité' }).click();
  const heading = page.getByRole('heading', { name: /^Qui a vu juste à / });
  await expect(heading).toBeInViewport({ timeout: 10000 });
  await expect(heading.locator('xpath=ancestor::details')).toHaveAttribute('open', '');
});

test('Désaccord : aucune cause météorologique n’est avancée', async ({ page }) => {
  const section = await openDivergence(page);
  const text = (await section.textContent()) ?? '';
  expect(text).not.toMatch(/parce que|à cause|en raison/i);
});
