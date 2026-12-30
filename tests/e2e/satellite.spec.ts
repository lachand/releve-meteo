import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

/*
 * Satellite observe (J6) : images de Meteosat par le service WMS d'EUMETSAT, ici des reponses
 * enregistrees (tileStub.ts). L'horloge est figee a 15 h 27 a Paris, 13 h 27 UTC ; la derniere
 * image publiee est de 13 h 20 UTC, soit 15 h 20 a Paris, sept minutes plus tot.
 */

const HEADING = 'Nuages observés par satellite, deux dernières heures';

test('satellite : l’infrarouge dit sa source, son âge et sa provenance, et la boucle se commande', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(`${LYON_URL}&vue=carte`);
  await expect(page.getByRole('heading', { name: HEADING })).toBeVisible({ timeout: 20000 });
  const section = page.getByRole('heading', { name: HEADING }).locator('xpath=ancestor::section');

  // Treize images à dix minutes : la boucle ne démarre qu'une fois toutes arrivées, puis le
  // curseur propose la plus récente.
  const slider = page.getByRole('slider', { name: 'Image du satellite' });
  await expect(slider).toBeVisible({ timeout: 20000 });
  await expect(slider).toHaveAttribute('max', '12');
  // La page porte deux boucles (foudre et satellite) : on ne touche que celle du satellite.
  await section.getByRole('button', { name: 'Pause' }).click();
  await slider.fill('12');
  await expect(slider).toHaveAttribute('aria-valuetext', '15:20, observé');
  await expect(section.getByText(/dernière image de 15:20, il y a 7 min/)).toBeVisible();
  await expect(section.locator('[data-provenance="observed"]')).toContainText('observé');

  // Source, produit et limites, dits en toutes lettres.
  await expect(
    section.getByText(/Meteosat \(MTG, imageur FCI\), EUMETSAT, sur 800 km de côté/),
  ).toBeVisible();
  await expect(section.getByText(/blanc, très froid/)).toBeVisible();
  await expect(section.getByText(/pas ce qu’il y a dessous/)).toBeVisible();

  // Deux heures en arrière : 13 h 20 à Paris.
  await slider.fill('0');
  await expect(slider).toHaveAttribute('aria-valuetext', '13:20, observé');
  await expect(section.getByRole('button', { name: 'Lecture' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('satellite : le type de nuage porte la légende des couleurs du guide d’EUMETSAT', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(`${LYON_URL}&vue=carte`);
  await expect(page.getByRole('slider', { name: 'Image du satellite' })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole('button', { name: 'Type de nuage' }).click();
  await expect(page.getByRole('button', { name: 'Type de nuage' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const legend = page.getByRole('list', { name: 'Légende des couleurs du type de nuage' });
  await expect(legend).toBeVisible({ timeout: 20000 });
  await expect(legend.getByRole('listitem')).toHaveCount(8);
  await expect(legend).toContainText('Cirrus fins');
  await expect(legend).toContainText('Neige et glace au sol');
  await expect(page.getByText(/guide EUMETRAIN d’EUMETSAT/)).toBeVisible();
  // En plein jour toutes les images sont montrées : le curseur est de retour.
  await expect(page.getByRole('slider', { name: 'Image du satellite' })).toHaveAttribute(
    'max',
    '12',
  );
});

test('satellite : la nuit, le type de nuage dit pourquoi il ne montre rien, et l’infrarouge reste', async ({
  page,
}) => {
  // L'horloge reste à midi ; le service dit que sa dernière image est de 3 h UTC, de nuit.
  await stubApis(page, { satelliteLatest: '2026-09-28T03:00:00Z' });
  await page.goto(`${LYON_URL}&vue=carte`);
  const slider = page.getByRole('slider', { name: 'Image du satellite' });
  await expect(slider).toBeVisible({ timeout: 20000 });

  await page.getByRole('button', { name: 'Type de nuage' }).click();
  const notice = page.getByRole('status').filter({ hasText: 'le soleil est sous l’horizon' });
  await expect(notice).toBeVisible({ timeout: 20000 });
  await expect(notice).toContainText('Choisissez « Infrarouge »');
  await expect(slider).toBeHidden();
  await expect(page.getByText('Satellite observé indisponible pour l’instant.')).toBeHidden();

  await page.getByRole('button', { name: 'Infrarouge' }).click();
  await expect(slider).toBeVisible({ timeout: 20000 });
  await expect(notice).toBeHidden();
});

test('satellite : un service en panne est dit, sans bloquer le reste de l’onglet', async ({
  page,
}) => {
  await stubApis(page);
  await page.route(/view\.eumetsat\.int\/.*ir105_hrfi/, (route) =>
    route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.goto(`${LYON_URL}&vue=carte`);
  await expect(page.getByText('Satellite observé indisponible pour l’instant.')).toBeVisible({
    timeout: 20000,
  });
  // Le radar et la foudre, eux, répondent.
  await expect(page.getByRole('slider', { name: 'Image des éclairs' })).toBeVisible({
    timeout: 20000,
  });
});
