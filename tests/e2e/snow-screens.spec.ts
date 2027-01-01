import { LYON_URL, stubApis } from './apiStub';
import { expect, openSheetsHolding, seedFavourites, tabByLabel, test } from './fixtures';

/*
 * K18 : les ecrans qui comptaient « la pluie » disent ce qui tombe. Meme prevision que snow.spec.ts (la
 * capture de Lyon, avec de la neige ecrite a la main le 28 septembre de 15 h a 20 h et un melange le 29) :
 * une prevision de neige ne s'appelle plus « pluie » nulle part ou la donnee dit ce qui tombe, les mm sont
 * dits d'eau, et la note qui explique les millimetres n'est pas redite deux fois a cote de la liste des
 * jours. Les cas « pluie seule » restent ceux des autres specs et des 46 captures visuelles.
 */

const NOTE = /Les millimètres sont des millimètres d’eau/;

test.describe('prevision avec de la neige', () => {
  test.beforeEach(async ({ page }) => {
    await stubApis(page, { forecastSnow: true });
  });

  test('Aujourd’hui : le quart d’heure, le créneau sec et l’ensemble disent ce qui tombe', async ({
    page,
  }) => {
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    const panel = page.getByRole('tabpanel');
    // Le quart d'heure : le mot vient de la prevision horaire, le quart d'heure ne dit que l'eau.
    await expect(panel.getByText('Neige au quart d’heure', { exact: true })).toBeVisible();
    await expect(panel.getByText(/^Pas de neige attendue d’ici/)).toBeVisible();
    await expect(
      panel.getByText(/Le quart d’heure ne donne que l’eau tombée, neige comprise/),
    ).toBeVisible();
    await expect(panel.getByText('Pluie au quart d’heure', { exact: true })).toHaveCount(0);
    // Le creneau sec compte les precipitations, et le dit.
    await expect(panel.getByText('Sortir sans précipitations', { exact: true })).toBeVisible();
    await expect(panel.getByText(/précipitations ou rafales\./)).toBeVisible();
    await expect(panel.getByText('Sortir sans pluie', { exact: true })).toHaveCount(0);
    // La ligne d'ensemble de « Quand ? » est dans un feuillet replie : on ouvre celui-la, pas toute la
    // page (soixante clics, trop pour WebKit sous charge).
    await openSheetsHolding(page, /scénarios de l’ensemble/);
    // La ligne d'ensemble de « Quand ? » : les membres ne disent pas ce qui tombe.
    await expect(
      panel.getByText(/aucun des \d+\sscénarios de l’ensemble n’annonce de précipitations/),
    ).toBeVisible();
  });

  test('15 jours : la phrase d’ouverture et l’éventail disent l’eau, et la note n’est écrite qu’une fois', async ({
    page,
  }) => {
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await tabByLabel(page, '15 jours').click();
    const panel = page.getByRole('tabpanel');
    await expect(
      panel.getByText(
        /Cumul de pluie et de neige prévu, aujourd’hui compris\s:\s.*\smm\sd’eau, pluie et neige mêlées \(dont .*\scm de neige\) sur 7\sjours/,
      ),
    ).toBeVisible();
    await expect(panel.getByText(/probabilité de précipitations ≥\s1\smm\sd’eau/)).toBeVisible();
    await expect(panel.getByText(/probabilité de pluie/)).toHaveCount(0);
    // La liste des jours explique les millimetres : l'eventail d'ensemble ne le redit pas.
    await expect(panel.getByText(NOTE)).toHaveCount(1);
  });

  test('Modèles : le désaccord compte des précipitations en millimètres d’eau', async ({
    page,
  }) => {
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await tabByLabel(page, 'Modèles').click();
    await openSheetsHolding(
      page,
      /Plus grand écart|annonce des précipitations|colonne « Pluie ou sec J\+1 »/,
    );
    const panel = page.getByRole('tabpanel');
    await expect(panel.getByText(/Plus grand écart .*\smm\sd’eau\sentre/)).toBeVisible();
    await expect(
      panel.getByText(/annonce des précipitations \(.*\smm\sd’eau\sou\splus\)/),
    ).toBeVisible();
    // Le renvoi vers la colonne de verification garde le mot de la verification.
    await expect(panel.getByText(/colonne « Pluie ou sec J\+1 » de la fiabilité/)).toBeVisible();
  });

  test('Cartes : le tableau des lieux suivis dit « Précip. » en mm d’eau et la neige sous le cumul', async ({
    page,
  }) => {
    await seedFavourites(page, [
      { name: 'Villeurbanne', latitude: 45.7719, longitude: 4.8902 },
      { name: 'Vénissieux', latitude: 45.6976, longitude: 4.8869 },
    ]);
    await page.goto(`${LYON_URL}&vue=carte`);
    const table = page.getByRole('table', { name: /Comparaison de mes lieux/ });
    await expect(table).toBeVisible({ timeout: 20000 });
    await expect(table.getByRole('columnheader', { name: /Précip\./ })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /mm d’eau/ })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /^Pluie/ })).toHaveCount(0);
    // Trois lieux, la meme prevision de Lyon : la hauteur de neige se lit sous chaque cumul.
    await expect(table.getByText('7 cm de neige')).toHaveCount(3);
    // Chaque section de la page explique ses millimetres : le tableau, puis la comparaison.
    await expect(page.getByText(NOTE).first()).toBeVisible();
    await expect(page.getByText(/Précipitations par heure, Lyon et/).first()).toBeAttached();
  });
});
