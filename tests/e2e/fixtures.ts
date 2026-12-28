import { test as base, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/*
 * Socle commun des specs e2e :
 *
 * 1. Un garde-fou reseau (fixture automatique) qui fait echouer tout test
 *    emettant une requete vers un hote distant non attendu. Les hotes
 *    externes reellement appeles par l'application sont tous couverts par
 *    `stubApis`/`stubTileRequests` (tests/e2e/apiStub.ts, tileStub.ts) : une
 *    requete vers un autre hote signale soit un oubli de bouchon, soit une
 *    fuite vers le reseau reel, les deux devant faire echouer la CI plutot
 *    que de silencieusement retenter contre Open-Meteo.
 * 2. `openLyon`, le parcours de recherche commun a la plupart des specs.
 */

const ALLOWED_LOCAL_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '::1']);

/** Hotes externes bouches par apiStub.ts / tileStub.ts (et par src/pwa/sw.ts). */
const ALLOWED_EXTERNAL_HOSTNAMES: ReadonlySet<string> = new Set([
  'api.open-meteo.com',
  'geocoding-api.open-meteo.com',
  'ensemble-api.open-meteo.com',
  'previous-runs-api.open-meteo.com',
  'archive-api.open-meteo.com',
  'air-quality-api.open-meteo.com',
  'marine-api.open-meteo.com',
  'data.meteostat.net',
  'meteofrance.s3.sbg.io.cloud.ovh.net',
  'raw.githubusercontent.com',
  'api.github.com',
  'tile.openstreetmap.org',
  'tilecache.rainviewer.com',
  'api.rainviewer.com',
  'view.eumetsat.int',
  'public-api.meteofrance.fr',
]);

function isAllowedRequestUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    // URL illisible (rare) : pas une requete reseau http(s) qui nous concerne.
    return true;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return true;
  }
  return ALLOWED_LOCAL_HOSTNAMES.has(url.hostname) || ALLOWED_EXTERNAL_HOSTNAMES.has(url.hostname);
}

export const test = base.extend<{ forbidUnexpectedNetworkRequests: void }>({
  // Fixture automatique : aucune spec n'a besoin de l'invoquer explicitement,
  // elle s'attache avant meme la premiere navigation du test.
  forbidUnexpectedNetworkRequests: [
    async ({ page }, use) => {
      const offenders: string[] = [];
      const onRequest = (request: { url(): string }): void => {
        const url = request.url();
        if (!isAllowedRequestUrl(url)) {
          offenders.push(url);
        }
      };
      page.on('request', onRequest);

      await use();

      page.off('request', onRequest);
      expect(
        offenders,
        `Requete(s) reseau vers un hote non bouche (CI ne doit jamais appeler Open-Meteo) :\n${offenders.join('\n')}`,
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Recherche « Lyon » (le geocodage bouche renvoie toujours cette seule
 * commune, cf. tests/e2e/apiStub.ts) et ouvre son releve. `stubApis` doit
 * avoir ete appele avant, pour que la navigation initiale soit deja bouchee.
 */
export async function openLyon(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Chercher une commune').fill('Lyon');
  await page.getByRole('button', { name: 'Lyon, Rhône', exact: true }).click();
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
}

/**
 * Localise un onglet par son libelle complet (celui de TABS dans App.tsx),
 * quelle que soit la largeur de la fenetre : sous 640 px, le libelle court
 * est affiche mais le nom accessible reste le libelle complet
 * (Tabs.module.css, regression couverte par viewport.spec.ts).
 */
export function tabByLabel(page: Page, fullLabel: string): Locator {
  return page.getByRole('tab', { name: fullLabel, exact: true });
}

/**
 * Ouvre, comme le ferait l'utilisateur, tous les feuillets repliables de la page (leurs titres sont
 * des `summary`). Un contenu replie n'est ni visible, ni lu par axe, ni atteignable : les essais qui
 * veulent tout voir commencent par la. On clique toujours le premier qui reste : chaque ouverture
 * change la liste (un indice fixe viserait dans le vide) et peut en reveler d'autres, imbriques.
 */
export async function openAllSheets(page: Page): Promise<void> {
  const closed = page.locator('details:not([open]) > summary:visible');
  for (let clicks = 0; clicks < 60 && (await closed.count()) > 0; clicks += 1) {
    await closed.first().click();
  }
  await expect(closed).toHaveCount(0);
}

/**
 * Ouvre un feuillet replie (`section#section-<id>` : un `details` et son `summary`) et attend qu'il le soit.
 * Un clic sur le resume peut etre avale quand la page se rend au meme instant : le feuillet reste ferme (vu
 * sous Firefox en CI, cause supposee et non prouvee). On relit donc l'etat et on recommence tant qu'il n'est
 * pas ouvert, sans jamais refermer un feuillet deja ouvert ; un feuillet qui ne s'ouvre jamais fait echouer
 * l'essai a l'echeance.
 */
export async function openSheetIn(sheet: Locator): Promise<void> {
  const details = sheet.locator('details').first();
  await expect(async () => {
    if ((await details.getAttribute('open')) === null) {
      await sheet.locator('summary').first().click();
    }
    await expect(details).toHaveAttribute('open', '', { timeout: 1000 });
  }).toPass({ timeout: 15000 });
}

/** Un lieu a enregistrer en favori avant que la page ne s'ouvre (voir `seedFavourites`). */
export interface SeededPlace {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
}

/**
 * Enregistre ces lieux en favoris avant le premier chargement de la page, comme le ferait un usage
 * anterieur. Le script rejoue a chaque navigation : a reserver aux essais qui ne rechargent pas la
 * page. L'identifiant est celui que fabrique l'application (coordonnees a quatre decimales).
 */
export async function seedFavourites(page: Page, places: readonly SeededPlace[]): Promise<void> {
  await page.addInitScript((seeded) => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({
        version: 1,
        favourites: seeded.map((place) => ({
          id: `${place.latitude.toFixed(4)}:${place.longitude.toFixed(4)}`,
          name: place.name,
          latitude: place.latitude,
          longitude: place.longitude,
          elevation: 170,
          admin: null,
          alias: null,
        })),
        units: { temperature: 'C', wind: 'kmh' },
        theme: 'auto',
        solar: { peakKwp: null },
        apiKeys: { meteofrance: null, infoclimat: null },
        alerts: [],
      }),
    );
  }, places);
}
