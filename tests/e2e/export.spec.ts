import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { expect, pressButton, test } from './fixtures';

/*
 * Export en tableau (CSV) : ce que l'ecran montre, un fichier, avec l'attribution d'Open-Meteo avant les
 * donnees et la provenance de chaque colonne. Un vrai telechargement, dans chaque navigateur ; le pont de
 * l'application Android est joue dans android-files.spec.ts. L'horloge est figee au 28 septembre 2026
 * (apiStub.ts), les reponses sont celles de Lyon.
 */

const HOURLY_BUTTON = 'Enregistrer en CSV : relevé horaire sur 72 heures';
const THREE_HOURS_BUTTON = 'Enregistrer en CSV : prévision de 3 à 10 jours, pas de 3 heures';

const BOM = [0xef, 0xbb, 0xbf];

interface Saved {
  readonly bytes: Buffer;
  readonly name: string;
  readonly comments: readonly string[];
  readonly header: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/**
 * Presse un bouton, attend le telechargement et lit le fichier comme le ferait un tableur. Sous Firefox en CI,
 * un clic tombe parfois a cote du bouton (un essai instable sur K11, aucun telechargement) : `pressButton`
 * s'assure qu'il l'atteint, et ne le repete jamais une fois recu (un seul fichier).
 */
async function saveFrom(page: Page, buttonName: string): Promise<Saved> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    pressButton(page.getByRole('button', { name: buttonName })),
  ]);
  const bytes = await readFile(await download.path());
  const lines = bytes
    .toString('utf8')
    .replace(/^\uFEFF/u, '')
    .split('\r\n');
  // Le fichier se termine par une fin de ligne : la derniere « ligne » est vide.
  expect(lines.at(-1)).toBe('');
  const content = lines.slice(0, -1);
  const comments = content.filter((line) => line.startsWith('#'));
  const [header = '', ...data] = content.filter((line) => !line.startsWith('#'));
  return {
    bytes,
    name: download.suggestedFilename(),
    comments,
    header: header.split(','),
    rows: data.map((line) => line.split(',')),
  };
}

async function openHours(page: Page): Promise<void> {
  await stubApis(page);
  await page.goto(`${LYON_URL}&vue=heures`);
  await expect(
    page.getByRole('region', { name: 'Prévision heure par heure sur 72 heures' }),
  ).toBeVisible({ timeout: 20000 });
}

test('le relevé horaire s’enregistre en CSV : mêmes lignes que l’écran, attribution, provenance', async ({
  page,
}) => {
  await openHours(page);
  const shown = await page
    .getByRole('region', { name: 'Prévision heure par heure sur 72 heures' })
    .locator('thead th[scope="col"]')
    .count();
  expect(shown).toBeGreaterThan(24);

  const saved = await saveFrom(page, HOURLY_BUTTON);
  expect(saved.name).toBe('releve-horaire-lyon-2026-09-28.csv');
  // UTF-8 avec BOM : sans lui, Excel lit les accents de travers.
  expect([...saved.bytes.subarray(0, 3)]).toEqual(BOM);

  // L'attribution vient avant les donnees (les commentaires sont en tete du fichier).
  const text = saved.comments.join('\n');
  expect(text).toContain('Open-Meteo.com (https://open-meteo.com/)');
  expect(text).toContain('CC BY 4.0');
  expect(saved.comments[0]).toBe('# Relevé : prévision heure par heure');
  expect(text).toContain('# Lieu : Lyon (');

  expect(saved.header.slice(0, 3)).toEqual(['heure', 'temps', 'code_wmo']);
  expect(saved.header).toContain('modele');
  expect(saved.header).toContain('provenance_temperature');
  // Autant de lignes que de colonnes du tableau a l'ecran.
  expect(saved.rows).toHaveLength(shown);
  const col = (name: string) => saved.header.indexOf(name);
  for (const row of saved.rows) {
    expect(row).toHaveLength(saved.header.length);
    // Chaque heure nomme son modele et dit que la temperature est une prevision.
    expect(row[col('modele')]).not.toBe('');
    expect(row[col('provenance_temperature')]).toBe('forecast');
    // Une valeur absente est vide, et n'a alors pas de provenance : jamais 0 a sa place.
    if (row[col('probabilite_pluie_pct')] === '') {
      expect(row[col('provenance_probabilite_pluie')]).toBe('');
    }
  }
  // Les heures se suivent, au pas d'une heure.
  const hours = saved.rows.map((row) => row[col('heure')] ?? '');
  expect([...hours].sort()).toEqual(hours);
  expect(new Set(hours).size).toBe(hours.length);
});

test('le tableau au pas de 3 heures s’enregistre à part, et dit que la pluie n’est pas un cumul', async ({
  page,
}) => {
  await openHours(page);
  const saved = await saveFrom(page, THREE_HOURS_BUTTON);
  expect(saved.name).toBe('releve-3-heures-lyon-2026-09-28.csv');
  expect(saved.comments).toContain('# Relevé : prévision toutes les 3 heures');
  expect(saved.comments).toContain(
    "# Pluie : celle de l'heure indiquée (pas un cumul sur 3 heures)",
  );
  const hours = saved.rows.map((row) => row[0] ?? '');
  // Une ligne toutes les trois heures : deux lignes consecutives ne sont pas a une heure d'ecart.
  expect(hours.length).toBeGreaterThan(20);
  expect(hours[1]?.slice(11, 13)).not.toBe(hours[0]?.slice(11, 13));
});

test('la liste des jours s’enregistre en CSV, avec l’ensemble et la provenance de chaque valeur', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(`${LYON_URL}&vue=jours`);
  const list = page.locator('section', { hasText: 'modèle retenu chaque jour' });
  await expect(list.getByRole('listitem').first()).toBeVisible({ timeout: 20000 });
  const shown = await list.getByRole('listitem').count();

  const saved = await saveFrom(
    page,
    `Enregistrer en CSV : prévision jour par jour sur ${shown} jours`,
  );
  expect(saved.name).toBe('releve-jours-lyon-2026-09-28.csv');
  expect([...saved.bytes.subarray(0, 3)]).toEqual(BOM);
  expect(saved.comments.join('\n')).toContain('Open-Meteo.com (https://open-meteo.com/)');
  expect(saved.header.slice(0, 2)).toEqual(['date', 'temps']);
  expect(saved.rows).toHaveLength(shown);
  const col = (name: string) => saved.header.indexOf(name);
  for (const [index, row] of saved.rows.entries()) {
    expect(row).toHaveLength(saved.header.length);
    expect(row[col('modele')]).not.toBe('');
    // Le fichier reprend la provenance que porte chaque valeur : le jour en cours, dont une partie est
    // deja passee, est une estimation ; les jours suivants sont des previsions.
    expect(row[col('provenance_temperature_max')]).toBe(index === 0 ? 'estimated' : 'forecast');
  }
  expect(saved.rows[0]?.[col('date')]).toBe('2026-09-28');
  // L'ensemble ECMWF couvre les premiers jours : leurs probabilites sont remplies, avec leur provenance.
  const covered = saved.rows.filter((row) => row[col('membres_ensemble')] !== '');
  expect(covered.length).toBeGreaterThan(0);
  for (const row of covered) {
    expect(row[col('provenance_ensemble')]).toBe('forecast');
  }
});

test('les boutons d’export ont chacun leur nom, et la page n’a pas de doublon', async ({
  page,
}) => {
  await openHours(page);
  await expect(page.getByRole('button', { name: HOURLY_BUTTON })).toHaveCount(1);
  await expect(page.getByRole('button', { name: THREE_HOURS_BUTTON })).toHaveCount(1);
  // Le texte que l'on voit est court ; le nom accessible le reprend en tete (WCAG 2.5.3).
  const visible = await page.getByRole('button', { name: HOURLY_BUTTON }).textContent();
  expect(visible?.trim()).toBe('Enregistrer en CSV');
});
