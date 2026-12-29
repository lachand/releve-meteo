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

/** La cle du stockage local ou l'application retient les cartes du premier lancement fermees. */
const WELCOME_KEY = 'meteo-fr:welcome-closed';

export const test = base.extend<{
  forbidUnexpectedNetworkRequests: void;
  firstLaunch: boolean;
  welcomeClosed: void;
}>({
  // Option : `test.use({ firstLaunch: true })` joue l'essai sur un appareil neuf, avec les cartes du
  // premier lancement. Par defaut elles sont deja fermees : chaque essai porte sur son sujet, et les
  // captures de reference (qui ne montrent qu'une fenetre) montrent le releve, pas des cartes.
  firstLaunch: [false, { option: true }],
  // Auto : ferme les cartes avant la premiere navigation, dans tout le contexte (une page ouverte plus
  // tard y est aussi).
  welcomeClosed: [
    async ({ context, firstLaunch }, use) => {
      if (!firstLaunch) {
        await context.addInitScript((key) => {
          try {
            window.localStorage.setItem(key, JSON.stringify(['observe', 'estime', 'prevu']));
          } catch {
            // Stockage ferme (document sans origine) : rien a retenir.
          }
        }, WELCOME_KEY);
      }
      await use();
    },
    { auto: true },
  ],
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
 * Pose, juste avant un clic sur le resume d'un feuillet, de quoi dire ce qu'il est devenu : le clic est-il
 * arrive au document (en capture, avant l'application), l'application l'a-t-elle traite (en remontee, apres
 * elle : `defaultPrevented`), et l'attribut `open` a-t-il change, puis change encore. Rien n'est garde ailleurs
 * que dans la page, et rien n'est ecrit tant que le clic a fonctionne.
 */
async function watchSheetClick(summary: Locator): Promise<void> {
  await summary.evaluate((element) => {
    const win = window as unknown as { __sheetClick?: { log: string[]; stop: () => void } };
    win.__sheetClick?.stop();
    const log: string[] = [];
    const start = performance.now();
    const stamp = (): string => `${Math.round(performance.now() - start)} ms`;
    const named = (target: EventTarget | null): string =>
      target instanceof Element ? target.tagName.toLowerCase() : '?';
    const onCapture = (event: Event): void => {
      log.push(`${stamp()} clic recu sur ${named(event.target)}`);
    };
    const onBubble = (event: Event): void => {
      log.push(`${stamp()} clic traite, defaultPrevented=${String(event.defaultPrevented)}`);
    };
    document.addEventListener('click', onCapture, { capture: true, once: true });
    document.addEventListener('click', onBubble, { once: true });
    const details = element.closest('details');
    const observer = new MutationObserver(() => {
      log.push(`${stamp()} open=${String(details?.hasAttribute('open'))}`);
    });
    if (details !== null) {
      observer.observe(details, { attributes: true, attributeFilter: ['open'] });
    }
    win.__sheetClick = {
      log,
      stop: () => {
        document.removeEventListener('click', onCapture, { capture: true });
        document.removeEventListener('click', onBubble);
        observer.disconnect();
      },
    };
  });
}

/** Une ligne de journal pour un clic sans effet : c'est ce qui permettra de dire pourquoi, au lieu de le supposer. */
async function reportLostClick(sheet: Locator, clicks: number): Promise<void> {
  try {
    const page = sheet.page();
    const log = await page.evaluate(
      () => (window as unknown as { __sheetClick?: { log: string[] } }).__sheetClick?.log ?? [],
    );
    const engine = page.context().browser()?.browserType().name() ?? '?';
    const id = (await sheet.getAttribute('id', { timeout: 500 })) ?? '?';
    const seen = log.length === 0 ? "rien n'est arrive au document" : log.join(' ; ');
    console.warn(`[clic perdu] ${engine}, ${id}, clic ${String(clicks)} : ${seen}`);
  } catch {
    // Le diagnostic ne doit jamais masquer l'echec qu'il accompagne.
  }
}

/**
 * Ouvre un feuillet replie (`section#section-<id>` : un `details` et son `summary`) et attend qu'il le soit.
 * Un clic sur le resume est parfois sans effet sous Firefox en CI (cinq essais instables dans une meme
 * execution, tous a cet endroit) : le feuillet reste ferme. La cause n'est pas prouvee : Chromium, meme
 * ralenti trente fois, ne la reproduit pas. On relit donc l'etat et on recommence tant qu'il n'est pas ouvert,
 * sans jamais refermer un feuillet deja ouvert ; chaque clic sans effet laisse une ligne de diagnostic
 * (`[clic perdu]`, voir `watchSheetClick`) pour que la cause se lise dans les journaux de la CI. Un feuillet
 * qui ne s'ouvre jamais fait echouer l'essai a l'echeance.
 */
export async function openSheetIn(sheet: Locator): Promise<void> {
  const details = sheet.locator('details').first();
  const summary = sheet.locator('summary').first();
  let clicks = 0;
  await expect(async () => {
    if ((await details.getAttribute('open')) === null) {
      clicks += 1;
      await watchSheetClick(summary);
      await summary.click();
    }
    try {
      await expect(details).toHaveAttribute('open', '', { timeout: 1000 });
    } catch (error) {
      await reportLostClick(sheet, clicks);
      throw error;
    }
  }).toPass({ timeout: 15000 });
}

/**
 * Arme, dans la page, un journal des clics que le document recoit (en capture, avant toute logique de
 * l'application) : chacun est range selon qu'il tombe sur le bouton vise ou ailleurs, avec de quoi dire
 * pourquoi (ou il est tombe, et ou le bouton se tenait a cet instant). Rend le nom du bouton, pour le journal.
 */
async function armPressLog(button: Locator): Promise<string> {
  return button.evaluate((element) => {
    const win = window as unknown as { __pressLog?: { lines: string[]; stop: () => void } };
    win.__pressLog?.stop();
    const label = element.getAttribute('aria-label') ?? element.textContent ?? '?';
    const lines: string[] = [];
    const describe = (target: EventTarget | null): string => {
      if (!(target instanceof Element)) {
        return '?';
      }
      const first = target.classList.item(0);
      const id = target.id === '' ? '' : `#${target.id}`;
      return `${target.tagName.toLowerCase()}${id}${first === null ? '' : `.${first}`}`;
    };
    const onClick = (event: Event): void => {
      const target = event.target;
      const hit = target instanceof Element ? target.closest('button') : null;
      // Un rendu a pu remplacer le bouton entre-temps : on le reconnait alors a son nom.
      if (
        hit !== null &&
        (hit === element || (hit.getAttribute('aria-label') ?? hit.textContent) === label)
      ) {
        lines.push('bouton');
        return;
      }
      const rect = element.getBoundingClientRect();
      const at =
        event instanceof MouseEvent
          ? `${String(Math.round(event.clientX))},${String(Math.round(event.clientY))}`
          : '?';
      const where = `${String(Math.round(rect.left))},${String(Math.round(rect.top))}, ${String(Math.round(rect.width))}x${String(Math.round(rect.height))}`;
      lines.push(
        `ailleurs, sur ${describe(target)} en (${at}) alors que le bouton tient en (${where})`,
      );
    };
    document.addEventListener('click', onClick, { capture: true });
    win.__pressLog = {
      lines,
      stop: () => document.removeEventListener('click', onClick, { capture: true }),
    };
    return label;
  });
}

/** Ce que le document a vu depuis que le journal est arme. */
async function readPressLog(page: Page): Promise<readonly string[]> {
  return page.evaluate(
    () => (window as unknown as { __pressLog?: { lines: string[] } }).__pressLog?.lines ?? [],
  );
}

const PRESS_ATTEMPTS = 3;

/** Au-dela, un clic qui ne part pas est signale : le delai d'un essai est de 30 secondes, le diagnostic en tient trois. */
const PRESS_TIMEOUT_MS = 15_000;

/**
 * Une ligne de journal pour un clic qui ne part pas : sous WebKit en CI, Playwright est resté bloqué 30 secondes a
 * « scrolling into view if needed » sur un bouton visible, stable et actif (une fois vue, sur K5b). Un clic qui
 * ne part pas n'est pas un clic perdu : on ne le recommence pas, on dit ce que la page faisait : repond-elle
 * encore, y a-t-il une boucle de rendu (modifications du DOM en une seconde), des animations, ou en est le
 * defilement. Le diagnostic ne masque jamais l'echec qu'il accompagne.
 */
export async function reportStuckClick(button: Locator): Promise<void> {
  const page = button.page();
  try {
    const engine = page.context().browser()?.browserType().name() ?? '?';
    const label = await button.evaluate(
      (element) => element.getAttribute('aria-label') ?? element.textContent ?? '?',
      undefined,
      { timeout: 2000 },
    );
    const seen = await Promise.race([
      page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            let mutations = 0;
            const observer = new MutationObserver((records) => {
              mutations += records.length;
            });
            observer.observe(document.body, {
              subtree: true,
              childList: true,
              attributes: true,
              characterData: true,
            });
            window.setTimeout(() => {
              observer.disconnect();
              resolve(
                `${String(mutations)} modifications du DOM en 1 s, ${String(document.getAnimations().length)} animations, defilement a ${String(Math.round(window.scrollY))} px, document ${document.hasFocus() ? 'actif' : 'inactif'}`,
              );
            }, 1000);
          }),
      ),
      new Promise<string>((resolve) =>
        setTimeout(() => resolve('la page ne repond pas en 3 s'), 3000),
      ),
    ]);
    console.warn(`[clic bloque] ${engine}, ${label} : ${seen}`);
  } catch {
    // Pas de diagnostic possible : l'echec d'origine reste le seul message.
  }
}

/**
 * Presse un bouton et ne rend la main que lorsque le document a bien recu le clic SUR LUI. Sous Firefox en CI,
 * un clic tombe parfois ailleurs (une CI l'a vu arriver sur un `div`, la page ayant bouge sous le pointeur) ou
 * n'arrive nulle part : le bouton ne reagit pas, et l'essai echoue sur un effet qui ne viendra jamais. Un clic
 * que le bouton n'a pas recu n'a rien fait : on le recommence (trois appuis au plus), avec une ligne
 * `[clic perdu]` qui dit ou il est tombe. Un clic recu par le bouton n'est JAMAIS repete, meme sans effet
 * visible : ce qui s'ensuit (ou non) est l'affaire de l'essai, et un double geste (deux observations, deux
 * fichiers) fausserait ce qu'il verifie. Pour un bouton qui ne quitte pas la page.
 */
export async function pressButton(button: Locator): Promise<void> {
  const page = button.page();
  for (let press = 1; press <= PRESS_ATTEMPTS; press += 1) {
    const label = await armPressLog(button);
    try {
      await button.click({ timeout: PRESS_TIMEOUT_MS });
    } catch (error) {
      await reportStuckClick(button);
      throw error;
    }
    const seen = await readPressLog(page);
    if (seen.includes('bouton')) {
      return;
    }
    const engine = page.context().browser()?.browserType().name() ?? '?';
    const said = seen.length === 0 ? "rien n'est arrive au document" : seen.join(' ; ');
    console.warn(`[clic perdu] ${engine}, ${label}, appui ${String(press)} : ${said}`);
  }
  throw new Error(
    `Le bouton n'a pas recu le clic en ${String(PRESS_ATTEMPTS)} appuis : voir les lignes [clic perdu].`,
  );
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
