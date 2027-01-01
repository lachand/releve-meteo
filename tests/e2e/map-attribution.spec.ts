import { stubApis } from './apiStub';
import { expect, openLyon, tabByLabel, test } from './fixtures';

/*
 * L'attribution des cartes (OpenStreetMap, RainViewer, EUMETSAT) est la provenance du fond : elle doit se
 * lire dans chaque theme. Leaflet la pose sur un blanc a 80 % avec des liens bleus : sur un fond de carte
 * sombre, ou pas encore charge, le contraste d'un lien tombait sous 4,5:1 (axe, compare-places.spec.ts,
 * theme sombre : deux echecs sur huit sous WebKit en local, un echec par execution en CI). Le contraste ne
 * peut etre garanti que sur un fond OPAQUE aux couleurs du theme, quoi qu'il y ait dessous : c'est ce que
 * l'essai lit, au lieu d'attendre que le hasard de l'ordre de chargement des tuiles le montre.
 */

test.use({ serviceWorkers: 'block' });

interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

function parse(css: string): Rgba {
  const match = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(css.trim());
  if (match === null) {
    throw new Error(`couleur illisible : ${css}`);
  }
  return {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3]),
    a: match[4] === undefined ? 1 : Number(match[4]),
  };
}

function luminance({ r, g, b }: Rgba): number {
  const channel = (value: number): number => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`l'attribution des cartes est sur un fond opaque et se lit, theme ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await stubApis(page);
    await openLyon(page);
    await tabByLabel(page, 'Cartes').click();
    await expect(page.locator('.leaflet-control-attribution').first()).toBeVisible({
      timeout: 20000,
    });

    const measured = await page.evaluate(() =>
      [...document.querySelectorAll('.leaflet-control-attribution')].map((control) => ({
        background: getComputedStyle(control).backgroundColor,
        text: getComputedStyle(control).color,
        links: [...control.querySelectorAll('a')].map((link) => getComputedStyle(link).color),
      })),
    );
    expect(measured.length).toBeGreaterThan(0);
    for (const control of measured) {
      const background = parse(control.background);
      expect(background.a, `fond de l'attribution : ${control.background}`).toBe(1);
      expect(contrast(parse(control.text), background)).toBeGreaterThanOrEqual(4.5);
      for (const link of control.links) {
        expect(
          contrast(parse(link), background),
          `lien ${link} sur ${control.background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}
