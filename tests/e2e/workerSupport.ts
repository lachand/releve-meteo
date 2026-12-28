import type { Page } from '@playwright/test';
import { DAY_MS } from './fixtureDays';

/*
 * Ce que les essais du service worker (veille, actualisation en arriere-plan) ont en commun : decaler les
 * reponses enregistrees, et livrer un vrai evenement `periodicsync` au service worker.
 */

/** Decale un horodatage ISO ('YYYY-MM-DD', 'YYYY-MM-DDTHH:mm' ou complet) de `days` jours. */
export function shiftIso(iso: string, days: number): string {
  const shifted = (ms: number) => new Date(ms + days * DAY_MS).toISOString();
  if (iso.length === 10) {
    return shifted(Date.parse(`${iso}T00:00:00Z`)).slice(0, 10);
  }
  if (iso.length === 16) {
    return shifted(Date.parse(`${iso}:00Z`)).slice(0, 16);
  }
  return shifted(Date.parse(iso));
}

export async function dispatchPeriodicSync(page: Page, tag: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const registrationId = new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', (event) => {
      const registration = event.registrations.find((r) => !r.isDeleted);
      if (registration !== undefined) {
        resolve(registration.registrationId);
      }
    });
  });
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.dispatchPeriodicSyncEvent', {
    origin: new URL(page.url()).origin,
    registrationId: await registrationId,
    tag,
  });
}
