import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { pressButton, test } from './fixtures';

/*
 * `pressButton` (fixtures.ts) est ce que les essais emploient pour un bouton dont le clic est parfois perdu
 * sous Firefox en CI (observe.spec.ts, export.spec.ts). Il doit recommencer un clic que le document n'a pas
 * recu sur le bouton, et ne jamais repeter un clic que le bouton a recu. Ici une page minimale, sans
 * l'application : le premier clic est avale, ou detourne, a la main, avant que le bouton ne le voie, pour
 * prouver chaque comportement sur n'importe quel moteur.
 */

type FirstClick = 'passes' | 'swallowed' | 'redirected';

/** Un bouton qui compte ses clics dans une sortie, et un ecouteur de capture qui traite le premier a sa facon. */
function pageWith(firstClick: FirstClick): string {
  return `<button type="button" id="go">Aller</button>
<output id="count">0</output>
<script>
  window.reached = 0;
  let first = true;
  document.addEventListener('click', (event) => {
    window.reached += 1;
    if (!first) {
      return;
    }
    first = false;
    const mode = ${JSON.stringify(firstClick)};
    if (mode === 'passes') {
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    if (mode === 'redirected') {
      // Le clic tombe a cote : sur le corps de la page, comme si la mise en page avait bouge sous le pointeur.
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 3, clientY: 4 }));
    }
  }, true);
  document.getElementById('go').addEventListener('click', () => {
    const out = document.getElementById('count');
    out.textContent = String(Number(out.textContent) + 1);
  });
</script>`;
}

/** Ce que l'assistant ecrit dans le journal du processus de l'essai : on l'intercepte pour le lire. */
async function warningsDuring(action: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]): void => {
    lines.push(args.map(String).join(' '));
  };
  try {
    await action();
  } finally {
    console.warn = original;
  }
  return lines;
}

async function reached(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { reached: number }).reached);
}

test('un clic avale avant le document est recommence une fois, et le bouton ne reagit qu une fois', async ({
  page,
}) => {
  await page.setContent(pageWith('swallowed'));
  const lines = await warningsDuring(() =>
    pressButton(page.getByRole('button', { name: 'Aller' })),
  );

  await expect(page.locator('#count')).toHaveText('1');
  // Un clic perdu laisse une ligne qui dit le moteur, le bouton et ce que le document a vu.
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/^\[clic perdu\] \w+, Aller, appui 1 : rien n'est arrive au document$/);
  // Deux clics ont parti : le perdu, puis le bon.
  expect(await reached(page)).toBe(2);
});

test('un clic tombe a cote est recommence une fois, et la ligne dit ou il est tombe', async ({
  page,
}) => {
  await page.setContent(pageWith('redirected'));
  const lines = await warningsDuring(() =>
    pressButton(page.getByRole('button', { name: 'Aller' })),
  );

  await expect(page.locator('#count')).toHaveText('1');
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(
    /^\[clic perdu\] \w+, Aller, appui 1 : ailleurs, sur body en \(3,4\) alors que le bouton tient en \(\d+,\d+, \d+x\d+\)$/,
  );
});

test('un clic que le bouton a recu n est jamais repete, et rien n est dit', async ({ page }) => {
  await page.setContent(pageWith('passes'));
  const lines = await warningsDuring(() =>
    pressButton(page.getByRole('button', { name: 'Aller' })),
  );

  await expect(page.locator('#count')).toHaveText('1');
  expect(lines).toEqual([]);
  expect(await reached(page)).toBe(1);
});

test('un bouton qui ne recoit jamais le clic fait echouer l essai apres trois appuis', async ({
  page,
}) => {
  // Chaque clic est avale : le bouton ne voit rien, quel que soit le nombre d'appuis.
  await page.setContent(`<button type="button" id="go">Aller</button>
<script>
  window.reached = 0;
  document.addEventListener('click', (event) => {
    window.reached += 1;
    event.stopImmediatePropagation();
  }, true);
</script>`);
  let failure: unknown = null;
  const lines = await warningsDuring(async () => {
    try {
      await pressButton(page.getByRole('button', { name: 'Aller' }));
    } catch (error) {
      failure = error;
    }
  });

  expect(String(failure)).toContain("n'a pas recu le clic en 3 appuis");
  expect(lines).toHaveLength(3);
  expect(await reached(page)).toBe(3);
});
