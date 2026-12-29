import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

/*
 * « Purger les donnees locales » (Reglages), dans un vrai navigateur : la page de confidentialite promet que
 * tout s'efface, ce que les essais unitaires ne peuvent pas montrer pour Cache Storage. On garde une tuile de
 * carte (le cache dit quelles zones on a regardees) et un faux cache de l'application, puis on purge :
 * les tuiles et les cles `meteo-fr:` disparaissent, le cache de l'application reste (sans lui la page ne
 * demarre plus hors ligne), et les cles d'une autre application ne sont pas touchees.
 */

// Sans service worker : il nettoierait de lui-meme les faux caches de l'essai, et on veut voir ce que fait la purge.
test.use({ serviceWorkers: 'block' });

test('la purge efface les cartes téléchargées et les clés de l’application, pas le cache de l’application', async ({
  page,
}) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Lyon' })).toBeVisible();

  await page.evaluate(async () => {
    const tiles = await caches.open('meteo-fr-tiles-v1');
    await tiles.put('/tuile-essai.png', new Response('x'));
    const radar = await caches.open('meteo-fr-radar-v1');
    await radar.put('/image-radar-essai.png', new Response('x'));
    const shell = await caches.open('meteo-fr-shell-essai');
    await shell.put('/fichier-essai.js', new Response('x'));
    localStorage.setItem('meteo-fr:une-cle-future', '{"lieu":"Lyon"}');
    localStorage.setItem('autre-application:cle', 'a garder');
  });

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Purger les données locales' }).click();
  await page.getByRole('button', { name: 'Confirmer la purge' }).click();
  await expect(page.getByText('Données locales effacées.')).toBeVisible();

  const left = await page.evaluate(async () => ({
    caches: await caches.keys(),
    own: Object.keys(localStorage).filter((key) => key.startsWith('meteo-fr:')),
    other: localStorage.getItem('autre-application:cle'),
  }));
  expect(left.caches).not.toContain('meteo-fr-tiles-v1');
  expect(left.caches).not.toContain('meteo-fr-radar-v1');
  expect(left.caches).toContain('meteo-fr-shell-essai');
  expect(left.own).toEqual(['meteo-fr:prefs']);
  expect(left.other).toBe('a garder');
});
