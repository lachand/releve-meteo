import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

/*
 * « Les probabilites de pluie annoncees sont-elles justes ? » (J8). Chaque lecture de l'ensemble garde,
 * sur l'appareil, la probabilite que Relevé annonce pour demain ; plus tard la station ou la reanalyse
 * tranche le jour (pluvieux ou sec). Ici : la page garde bien l'annonce d'un appareil neuf, et dit la
 * verite sur un bilan deja rempli (provenance, jours en collecte, accessibilite).
 */

// L'identifiant du lieu que LYON_URL ouvre : `${latitude.toFixed(4)}:${longitude.toFixed(4)}`.
const LYON_ID = '45.7578:4.8320';
const FIABILITE_URL = LYON_URL.replace('/?', '/?vue=fiabilite&');
const TITLE = 'Les probabilités de pluie annoncées sont-elles justes ?';

interface SeededDay {
  readonly date: string;
  readonly probability: number;
  readonly issuedAt: number;
  readonly outcome: { readonly wet: boolean; readonly mm: number; readonly source: string };
}

/** `count` jours annonces a `probability`, dont les `wet` premiers pluvieux, a partir du jour `start`. */
function days(
  start: number,
  count: number,
  probability: number,
  wet: number,
  source: 'station' | 'reanalysis' = 'station',
): SeededDay[] {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(2026, 7, 1 + start + index, 12)).toISOString().slice(0, 10);
    const isWet = index < wet;
    return {
      date,
      probability,
      issuedAt: Date.parse(`${date}T12:00:00Z`) - 24 * 60 * 60 * 1000,
      outcome: { wet: isWet, mm: isWet ? 4.2 : 0, source },
    };
  });
}

/**
 * 36 jours verifies : chaque tranche dit autre chose (collecte, coherent, plus de pluie, moins de pluie,
 * aucun jour), et le total colle pourtant a ce qui etait annonce : les ecarts des tranches se compensent.
 */
function seededDays(): SeededDay[] {
  return [
    ...days(0, 6, 0.05, 0),
    ...days(6, 8, 0.2, 2),
    ...days(14, 8, 0.4, 8),
    ...days(22, 9, 0.8, 1),
    ...days(31, 5, 0.95, 5, 'reanalysis'),
  ];
}

/** Ecrit les jours dans le cache de l'appareil, comme la page le ferait, la base etant deja creee. */
async function seed(page: Page, records: readonly SeededDay[]): Promise<void> {
  await page.evaluate(
    async ({ placeId, list }) => {
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('meteo-fr');
        open.onerror = () => reject(open.error ?? new Error('ouverture'));
        open.onsuccess = () => {
          const tx = open.result.transaction('datasets', 'readwrite');
          tx.objectStore('datasets').put({
            key: `rainCalibration.v1|${placeId}`,
            value: list,
            storedAt: Date.now(),
            expiresAt: Number.MAX_SAFE_INTEGER,
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('ecriture'));
        };
      });
    },
    { placeId: LYON_ID, list: records },
  );
}

/**
 * Remplit le bilan d'un appareil qui a deja lu l'ensemble : on attend que l'annonce de demain soit
 * gardee avant d'ecraser le document, sinon l'ecriture de la page, partie avant, effacerait les jours.
 */
async function fillBilan(page: Page): Promise<Locator> {
  await page.goto(FIABILITE_URL);
  const first = await openSheet(page);
  await expect(first.getByText(/1\sjour annoncé attend encore sa vérification/)).toBeVisible({
    timeout: 20000,
  });
  await seed(page, seededDays());
  await page.reload();
  return openSheet(page);
}

/** Le feuillet, ouvert : un feuillet ouvert est retenu sur l'appareil, un clic de trop le refermerait. */
async function openSheet(page: Page): Promise<Locator> {
  const sheet = page.locator('#section-probabilites');
  await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
  const details = sheet.locator('details');
  if ((await details.getAttribute('open')) === null) {
    await sheet.locator('summary').click();
  }
  await expect(details).toHaveAttribute('open', '');
  return sheet;
}

test('garde la probabilité annoncée pour demain sur l’appareil, et la dit en attente de vérification', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(FIABILITE_URL);
  const sheet = await openSheet(page);
  // Un appareil neuf : le bilan n'a rien a conclure, et ne montre pas de tableau vide.
  await expect(
    sheet.getByText('Aucun jour annoncé n’est encore vérifié sur cet appareil.'),
  ).toBeVisible({ timeout: 20000 });
  await expect(sheet.getByText(/1\sjour annoncé attend encore sa vérification/)).toBeVisible();
  await expect(sheet.getByRole('table')).toHaveCount(0);

  // Gardee sur l'appareil : un rechargement la retrouve, sans en ajouter une seconde.
  await page.reload();
  const again = await openSheet(page);
  await expect(again.getByText(/1\sjour annoncé attend encore sa vérification/)).toBeVisible({
    timeout: 20000,
  });
});

test('montre un bilan déjà rempli : tranches, provenance, collecte, et un total qui colle', async ({
  page,
}) => {
  await stubApis(page);
  const sheet = await fillBilan(page);

  const table = sheet.getByRole('table', {
    name: 'Probabilité de pluie annoncée la veille, face aux jours pluvieux',
  });
  await expect(table).toBeVisible({ timeout: 20000 });
  // En-tete et six tranches, vides comprises.
  await expect(table.getByRole('row')).toHaveCount(7);
  const row = (label: string): Locator =>
    table
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: label, exact: true }) });
  await expect(row('Moins de 10 %')).toContainText('en collecte : 6 jours sur 8');
  await expect(row('10 à 30 %')).toContainText('cohérent avec ce qui était annoncé');
  await expect(row('30 à 50 %')).toContainText('il a plu plus souvent qu’annoncé');
  await expect(row('50 à 70 %')).toContainText('aucun jour');
  await expect(row('70 à 90 %')).toContainText('il a plu moins souvent qu’annoncé');
  await expect(row('90 % et plus')).toContainText('en collecte : 5 jours sur 8');

  // Chaque chiffre porte sa provenance : l'annonce est une prevision, la pluie observee vient de la
  // station, et estimee des qu'un jour vient de la reanalyse. Une valeur absente n'en porte aucune.
  await expect(table.locator('td[data-donnee]:not([data-provenance])')).toHaveCount(0);
  await expect(row('30 à 50 %').locator('td[data-provenance="forecast"]')).toHaveCount(1);
  await expect(row('30 à 50 %').locator('td[data-provenance="observed"]')).toHaveCount(1);
  await expect(row('90 % et plus').locator('td[data-provenance="estimated"]')).toHaveCount(1);
  await expect(row('50 à 70 %').locator('td[data-provenance]')).toHaveCount(0);

  // Le total : les ecarts des tranches se compensent, la conclusion le dit sans les cacher.
  const verdict = sheet.getByText(/ont été pluvieux, pour \d+,\d attendus/);
  await expect(verdict).toContainText('Sur 36 jours, 16 ont été pluvieux');
  await expect(verdict).toContainText('le total colle à ce qui était annoncé');
  await expect(verdict).toHaveAttribute('data-provenance', 'estimated');
  await expect(
    sheet.getByText(/31\sjours tranchés d’après la station, 5 d’après la réanalyse ERA5/),
  ).toBeVisible();

  // La page ne defile pas de cote : c'est le tableau qui defile, dans sa region atteignable au clavier.
  const region = sheet.getByRole('region', {
    name: 'Probabilité de pluie annoncée la veille, face aux jours pluvieux',
  });
  await expect(region).toHaveAttribute('tabindex', '0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

for (const theme of ['light', 'dark'] as const) {
  test(`le bilan rempli est accessible, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubApis(page);
    const sheet = await fillBilan(page);
    await expect(sheet.getByRole('table')).toBeVisible({ timeout: 20000 });
    const results = await new AxeBuilder({ page })
      .include('#section-probabilites')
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
