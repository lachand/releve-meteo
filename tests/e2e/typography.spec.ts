import { LYON_URL, stubApis } from './apiStub';
import { expect, test } from './fixtures';

// Le titre du lieu est le plus grand texte de l'ecran, compose en police de titre. Il porte `tabindex="-1"` :
// il prend le focus quand un lieu s'ouvre (App.tsx). Une regle globale sur `[tabindex]` (base.css) lui
// retirait alors sa taille et sa police, et aucun essai ne le voyait : la comparaison visuelle d'alors,
// large (8 % de pixels), laissait passer un titre rendu comme du texte courant.
test('le titre du lieu garde sa taille et sa police de titre', async ({ page }) => {
  await stubApis(page);
  await page.goto(LYON_URL);
  const title = page.getByRole('heading', { level: 1, name: 'Lyon' });
  await expect(title).toBeVisible({ timeout: 15000 });
  // La condition du defaut : le titre est une cible de focus programmatique.
  await expect(title).toHaveAttribute('tabindex', '-1');

  const style = await title.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      sizePx: Number.parseFloat(computed.fontSize),
      family: computed.fontFamily,
      weight: Number(computed.fontWeight),
    };
  });
  // clamp(2.1rem, 7vw, 3.4rem) : jamais moins de 33,6 px, a toute largeur d'ecran.
  expect(style.sizePx).toBeGreaterThanOrEqual(33);
  expect(style.family).toContain('EB Garamond');
  expect(style.weight).toBe(600);
});
