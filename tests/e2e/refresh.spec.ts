import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { FIXTURE_NOW, LYON_URL, stubApis } from './apiStub';
import { test } from './fixtures';
import { daysSinceFixture } from './fixtureDays';
import { dispatchPeriodicSync, shiftIso } from './workerSupport';

/*
 * Actualisation automatique des previsions, de bout en bout.
 *
 * Page ouverte : l'horloge est conduite par l'essai (page.clock.install), qui saute des heures ; la prevision
 * du lieu est relue a l'echeance du reglage, et seulement a elle.
 *
 * Application fermee : un vrai evenement `periodicsync` est livre au service worker (Chromium seul), qui
 * relit la prevision des lieux veilles, la garde dans le cache de la page, et note son passage. L'horloge du
 * service worker n'est pas figee : les reponses enregistrees sont decalees d'autant de jours (voir
 * fixtureDays.ts).
 */

/** Les lectures de la prevision principale (dix jours, un jour passe) : celles que l'actualisation refait. */
function trackForecastReads(page: Page): { readonly count: () => number } {
  let count = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      url.origin === 'https://api.open-meteo.com' &&
      url.pathname === '/v1/forecast' &&
      url.searchParams.get('forecast_days') === '10' &&
      url.searchParams.get('past_days') === '1'
    ) {
      count += 1;
    }
  });
  return { count: () => count };
}

async function openLyonWithRunningClock(page: Page): Promise<{ readonly count: () => number }> {
  await page.clock.install({ time: FIXTURE_NOW });
  await stubApis(page, { clock: 'external' });
  const reads = trackForecastReads(page);
  await page.goto(LYON_URL);
  await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
  return reads;
}

/** Laisse aux requetes eventuelles le temps de partir, avant d'affirmer qu'aucune n'est partie. */
async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(600);
}

/**
 * Saute d'une minute a chaque essai, jusqu'a ce que la relecture parte. Le retour du reseau arrive a la page de
 * facon asynchrone (l'evenement `online`, puis le rendu qui pose la minuterie) : un saut unique, fait trop tot,
 * passe avant que la minuterie n'existe, et celle-ci (30 secondes au moins) court alors en temps reel, bien
 * au-dela de l'attente de l'essai. C'est ce qu'un essai a fait en CI (mobile-380) : une lecture attendue, une
 * seule vue, apres 15 secondes. Chaque saut est une minute de plus : la minuterie, quand elle existe, tombe.
 */
async function jumpUntilReadAgain(
  page: Page,
  reads: { readonly count: () => number },
): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.clock.fastForward('01:00');
        return reads.count();
      },
      { timeout: 15000 },
    )
    .toBe(2);
  // Une seule lecture, pas une rafale : l'echeance deja passee ne declenche qu'une relecture.
  await settle(page);
  expect(reads.count()).toBe(2);
}

async function chooseRhythm(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Réglages' }).click();
  const section = page.getByRole('region', { name: 'Actualisation automatique' });
  await section.getByRole('radio', { name }).check();
  await expect(section.getByRole('radio', { name })).toBeChecked();
  await page.getByRole('button', { name: 'Fermer' }).click();
}

test.describe('page ouverte', () => {
  test('relit la prévision du lieu toutes les heures par défaut, et pas avant', async ({
    page,
  }) => {
    const reads = await openLyonWithRunningClock(page);
    expect(reads.count()).toBe(1);

    await page.clock.fastForward('55:00');
    await settle(page);
    expect(reads.count()).toBe(1);

    await page.clock.fastForward('10:00');
    await expect.poll(reads.count, { timeout: 15000 }).toBe(2);
    // L'écran reste affiché pendant la relecture : jamais de retour à un chargement.
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible();
  });

  test('ne relit rien quand l’actualisation est coupée, et le choix survit au rechargement', async ({
    page,
  }) => {
    const reads = await openLyonWithRunningClock(page);
    await chooseRhythm(page, 'Jamais');
    await page.clock.fastForward('03:00:00');
    await settle(page);
    expect(reads.count()).toBe(1);

    await page.reload();
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Réglages' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Actualisation automatique' })
        .getByRole('radio', { name: 'Jamais' }),
    ).toBeChecked();
  });

  test('attend deux heures quand le réglage le dit', async ({ page }) => {
    const reads = await openLyonWithRunningClock(page);
    await chooseRhythm(page, 'Toutes les 2 heures');
    await page.clock.fastForward('01:30:00');
    await settle(page);
    expect(reads.count()).toBe(1);
    await page.clock.fastForward('01:00:00');
    await expect.poll(reads.count, { timeout: 15000 }).toBe(2);
  });

  test('ne tente rien hors ligne, et relit au retour du réseau', async ({
    page,
    context,
    browserName,
  }) => {
    // Les événements de connexion de la page suivent le contexte hors ligne de façon propre à chaque moteur.
    test.skip(browserName !== 'chromium', 'Événements online et offline : Chromium seul');
    const reads = await openLyonWithRunningClock(page);
    await context.setOffline(true);
    await page.clock.fastForward('03:00:00');
    await settle(page);
    expect(reads.count()).toBe(1);
    await context.setOffline(false);
    // Au retour du réseau l'échéance est passée : une lecture, après le délai minimal de 30 secondes.
    await jumpUntilReadAgain(page, reads);
  });

  test('relit au retour du réseau même quand la page ne l’apprend qu’après le saut d’horloge', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Événements online et offline : Chromium seul');
    const reads = await openLyonWithRunningClock(page);
    // La page croit le réseau absent tant que l'essai ne la détrompe pas : le retour qu'elle apprend tard,
    // après l'horloge, est l'ordre que la CI a produit au hasard.
    await page.evaluate(() => {
      const win = window as unknown as { __online: boolean };
      win.__online = false;
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => win.__online });
    });
    await context.setOffline(true);
    await page.clock.fastForward('03:00:00');
    await settle(page);
    expect(reads.count()).toBe(1);
    await context.setOffline(false);
    // Le réseau est revenu, la page ne le sait pas encore : elle l'apprend 300 ms (réelles) après le premier
    // saut. Sa minuterie (30 secondes au moins) est alors posée après l'horloge, et seul un saut de plus la fait
    // tomber : un saut unique, fait avant, ne trouverait rien.
    const learning = page.waitForTimeout(300).then(() =>
      page.evaluate(() => {
        (window as unknown as { __online: boolean }).__online = true;
        window.dispatchEvent(new Event('online'));
      }),
    );
    await Promise.all([learning, jumpUntilReadAgain(page, reads)]);
  });
});

test.describe('réglages', () => {
  test('disent le rythme, ce qui se passe application fermée, et le quota gratuit', async ({
    page,
  }) => {
    await stubApis(page);
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Réglages' }).click();
    const section = page.getByRole('region', { name: 'Actualisation automatique' });
    await expect(section.getByRole('radio')).toHaveCount(3);
    await expect(section.getByRole('radio', { name: 'Toutes les heures' })).toBeChecked();
    await expect(section).toContainText('Relevé ouvert, la prévision du lieu affiché est relue');
    // Onglet de navigateur : rien application fermée, et le texte le dit.
    await expect(section).toContainText(
      'Application fermée : rien, ce navigateur ne le permet pas',
    );
    await expect(section).toContainText('Aucune actualisation en arrière-plan pour l’instant.');
    await expect(section).toContainText('quota gratuit d’Open-Meteo');
  });

  test('recopient le rythme choisi pour ce qui tourne sans la page', async ({ page }) => {
    await stubApis(page);
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await chooseRhythm(page, 'Toutes les 2 heures');
    await expect.poll(() => storedRefreshState(page).then((state) => state?.hours)).toBe(2);
  });
});

interface StoredRefresh {
  readonly hours?: number;
  readonly last?: { readonly source: string; readonly tried: number; readonly ok: number } | null;
}

/** L'état d'actualisation écrit dans IndexedDB, lu depuis la page. */
async function storedRefreshState(page: Page): Promise<StoredRefresh | null> {
  return page.evaluate(
    () =>
      new Promise<StoredRefresh | null>((resolve, reject) => {
        const open = indexedDB.open('meteo-fr');
        open.onerror = () => reject(open.error ?? new Error('ouverture'));
        open.onsuccess = () => {
          const request = open.result
            .transaction('datasets')
            .objectStore('datasets')
            .get('refresh.v1|state');
          request.onsuccess = () => {
            const record = request.result as { value?: StoredRefresh } | undefined;
            resolve(record?.value ?? null);
          };
          request.onerror = () => reject(request.error ?? new Error('lecture'));
        };
      }),
  );
}

/** Lieu veillé et rythme, écrits comme la page les recopierait. */
async function seedBackground(page: Page, hours: 0 | 1 | 2): Promise<void> {
  await page.evaluate(async (wantedHours) => {
    const place = {
      id: '45.7578:4.8320',
      name: 'Lyon',
      latitude: 45.7578,
      longitude: 4.832,
      elevation: 170,
      admin: 'Rhône',
      alias: null,
    };
    const watch = {
      entries: [
        {
          place,
          department: null,
          rules: [],
          terrain: null,
          verification: [],
          preferred: null,
        },
      ],
      windUnit: 'kmh',
      notified: {},
      lastRunUtcMs: null,
    };
    const put = (store: IDBObjectStore, key: string, value: unknown) =>
      store.put({ key, value, storedAt: Date.now(), expiresAt: Number.MAX_SAFE_INTEGER });
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('meteo-fr');
      open.onerror = () => reject(open.error ?? new Error('ouverture'));
      open.onsuccess = () => {
        const tx = open.result.transaction('datasets', 'readwrite');
        const store = tx.objectStore('datasets');
        put(store, 'watch.v1|all', watch);
        put(store, 'refresh.v1|state', { hours: wantedHours, last: null });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('ecriture'));
      };
    });
  }, hours);
}

/** Le service worker et ses lectures de prévision : celles qui comptent sont comptées. */
async function stubWorkerForecast(
  context: BrowserContext,
  days: number,
): Promise<{ readonly count: () => number }> {
  const forecast = JSON.parse(readFileSync('tests/fixtures/live/forecast-lyon.json', 'utf8')) as {
    hourly: { time: string[] };
    daily: { time: string[] };
  };
  forecast.hourly.time = forecast.hourly.time.map((t) => shiftIso(t, days));
  forecast.daily.time = forecast.daily.time.map((t) => shiftIso(t, days));
  let count = 0;
  await context.route('https://api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    if (
      url.searchParams.get('forecast_days') === '10' &&
      url.searchParams.get('past_days') === '1'
    ) {
      count += 1;
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(forecast),
    });
  });
  return { count: () => count };
}

test.describe('application fermée (service worker)', () => {
  test('relit la prévision des lieux veillés, une requête chacun, et note son passage', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Periodic Background Sync et DevTools : Chromium seul');
    const reads = await stubWorkerForecast(context, daysSinceFixture());
    await stubApis(page);
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => navigator.serviceWorker.ready);
    // La page a déjà lu la sienne ; le service worker relit à son tour (route du contexte, comptée à part).
    await seedBackground(page, 1);
    const before = reads.count();

    await dispatchPeriodicSync(page, 'releve-veille');
    await expect
      .poll(async () => (await storedRefreshState(page))?.last ?? null, { timeout: 15000 })
      .toMatchObject({
        source: 'service-worker',
        tried: 1,
        ok: 1,
        limited: false,
      });
    expect(reads.count() - before).toBe(1);
  });

  test('ne relit rien quand l’actualisation est coupée', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Periodic Background Sync et DevTools : Chromium seul');
    const reads = await stubWorkerForecast(context, daysSinceFixture());
    await stubApis(page);
    await page.goto(LYON_URL);
    await expect(page.getByText('Modèle retenu', { exact: true })).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await seedBackground(page, 0);
    const before = reads.count();

    await dispatchPeriodicSync(page, 'releve-veille');
    await page.waitForTimeout(2500);
    expect(reads.count() - before).toBe(0);
    expect((await storedRefreshState(page))?.last ?? null).toBeNull();
  });
});
