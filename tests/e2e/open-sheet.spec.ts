import { expect } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import { openSheetIn, test } from './fixtures';

/*
 * `openSheetIn` (fixtures.ts) est ce que les essais emploient pour ouvrir un feuillet : un clic sur son
 * resume est parfois sans effet sous Firefox en CI. L'assistant doit donc recommencer tant que le feuillet est
 * ferme, et ne jamais refermer un feuillet deja ouvert. Ici le premier clic est avale a la main, avant que
 * l'application ne le voie, pour prouver les deux comportements sur n'importe quel moteur.
 */

const TITLE = 'Lune, crépuscules et nuit';

test('rouvre un feuillet dont le premier clic est perdu, et ne referme jamais un feuillet ouvert', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let swallowed = false;
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target;
        if (!swallowed && target instanceof Element && target.closest('#section-astro summary')) {
          swallowed = true;
          // En capture sur le document : l'application ne voit jamais ce clic.
          event.stopImmediatePropagation();
          event.preventDefault();
        }
      },
      true,
    );
  });
  await stubApis(page);
  await page.goto(LYON_URL);
  const sheet = page.locator('#section-astro');
  await expect(sheet.getByRole('heading', { name: TITLE })).toBeVisible({ timeout: 20000 });
  const details = sheet.locator('details');
  await expect(details).not.toHaveAttribute('open', '');

  // Le journal de diagnostic part du processus de l'essai : on l'intercepte pour le lire.
  const lines: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]): void => {
    lines.push(args.map(String).join(' '));
  };
  try {
    // Premier clic avale, second clic pris : le feuillet s'ouvre.
    await openSheetIn(sheet);
  } finally {
    console.warn = original;
  }
  await expect(details).toHaveAttribute('open', '');
  // Le clic perdu laisse une ligne qui dit le moteur, le feuillet et ce que le document a vu.
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(
    /^\[clic perdu\] \w+, section-astro, clic 1 : rien n'est arrive au document$/,
  );

  // Deja ouvert : aucun clic de plus, donc il reste ouvert, et rien n'est dit.
  console.warn = (...args: unknown[]): void => {
    lines.push(args.map(String).join(' '));
  };
  try {
    await openSheetIn(sheet);
  } finally {
    console.warn = original;
  }
  await expect(details).toHaveAttribute('open', '');
  expect(lines).toHaveLength(1);
});
