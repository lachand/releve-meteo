import type { Locator, Page } from '@playwright/test';
import { stubApis } from './apiStub';
import { expect, openLyon, tabByLabel, test } from './fixtures';

/** Un nombre ecrit a la francaise dans une phrase : « 3,4 », « \u22121,2 ». */
function parse(text: string): number {
  return Number(text.replace('\u2212', '-').replace(',', '.'));
}

/**
 * Retient la réponse des modèles au point de la station (la seule requête qui lit des heures
 * passées) jusqu'à ce que `until` soit tenue : les relevés arrivent alors à l'instant que le test
 * choisit, et non après un délai qu'il faudrait deviner.
 */
async function holdStationModels(page: Page, until: Promise<void>): Promise<void> {
  await page.route('https://api.open-meteo.com/**', async (route) => {
    if (new URL(route.request().url()).searchParams.has('past_hours')) {
      await until;
    }
    await route.fallback();
  });
}

async function openDivergence(page: Page, stationHeldUntil?: Promise<void>): Promise<Locator> {
  await stubApis(page);
  if (stationHeldUntil !== undefined) {
    await holdStationModels(page, stationHeldUntil);
  }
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

test('Désaccord : le lien amène « Qui a vu juste » en haut de l’écran, sous la barre d’onglets', async ({
  page,
}) => {
  const section = await openDivergence(page);
  await section.getByRole('button', { name: 'Voir qui a vu juste ici, dans Fiabilité' }).click();
  const heading = page.getByRole('heading', { name: /^Qui a vu juste à / });
  // Le saut est instantané : le titre du feuillet se pose sous la marge et l'étiquette, et le focus
  // ne recentre pas la page.
  await expect
    .poll(async () => (await heading.boundingBox())?.y ?? Number.NaN, { timeout: 10000 })
    .toBeLessThan(160);

  // Dès 640 px, la barre d'onglets reste collée en haut de l'écran : le feuillet doit se poser
  // dessous (c'est la marge de défilement de `Section.module.css`), sans quoi son bord et son
  // titre passent sous elle. Plus étroit, la barre est en bas et rien ne couvre le haut.
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    const bar = await page.getByRole('tablist', { name: 'Sections du relevé' }).boundingBox();
    const sheet = await page.locator('#section-qui-a-vu-juste').boundingBox();
    expect(bar, 'la barre d’onglets est à l’écran').not.toBeNull();
    expect(sheet, 'le feuillet est à l’écran').not.toBeNull();
    expect(sheet?.y ?? Number.NaN).toBeGreaterThanOrEqual(
      (bar?.y ?? Number.NaN) + (bar?.height ?? Number.NaN) - 1,
    );
  }
  // Rien ne couvre le titre : Playwright refuse l'essai de clic si un autre élément le reçoit.
  await heading.click({ trial: true });
});

test('Désaccord : le saut tient quand les relevés de la station arrivent après lui', async ({
  page,
}) => {
  // Les relevés de la station se lisent en arrière-plan : quand ils arrivent, « Le dernier relevé
  // face aux modèles » s'allonge et « Mesure et modèles » s'insère, tous deux au-dessus de la
  // cible. On retient la réponse jusqu'à ce que le titre soit à l'écran, puis on la rend.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    const section = await openDivergence(page, held);
    await section.getByRole('button', { name: 'Voir qui a vu juste ici, dans Fiabilité' }).click();
    const heading = page.getByRole('heading', { name: /^Qui a vu juste à / });
    await expect(heading).toBeInViewport({ timeout: 10000 });
    release();
    // Le décalage a eu lieu : le feuillet inséré est là. Le titre doit encore être à l'écran.
    await expect(page.locator('#section-trace')).toHaveCount(1);
    await expect(heading).toBeInViewport({ timeout: 10000 });
    await expect
      .poll(async () => (await heading.boundingBox())?.y ?? Number.NaN, { timeout: 10000 })
      .toBeLessThan(160);
  } finally {
    release();
  }
});

test('Désaccord : aucune cause météorologique n’est avancée', async ({ page }) => {
  const section = await openDivergence(page);
  const text = (await section.textContent()) ?? '';
  expect(text).not.toMatch(/parce que|à cause|en raison/i);
});
