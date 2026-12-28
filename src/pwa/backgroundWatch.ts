import { DEFAULT_REFRESH_HOURS, watchIntervalMs } from '../domain/refresh';
import { WATCH_RUN_MESSAGE, WATCH_TAG } from './watchTags';

/*
 * Veille en arriere-plan cote page : detection du support reel,
 * activation, arret. Periodic Background Sync n'existe que dans Chrome et
 * Edge, et n'est accorde qu'a une application installee ; ailleurs,
 * l'interface le dit au lieu de promettre une notification qui ne
 * viendra pas (SERVICE_WORKER.md 9).
 */

/**
 * `on` : collecte des instantanes et notifications ; `collecting` : collecte
 * seule, sans permission de notifier (refusee ou pas demandee).
 */
export type WatchStatus = 'unsupported' | 'blocked' | 'needs-install' | 'off' | 'collecting' | 'on';

interface PeriodicSyncManager {
  register(tag: string, options?: { readonly minInterval: number }): Promise<void>;
  unregister(tag: string): Promise<void>;
  getTags(): Promise<string[]>;
}

type SyncRegistration = ServiceWorkerRegistration & {
  readonly periodicSync?: PeriodicSyncManager;
};

/** Attente maximale de l'enregistrement du service worker, ms. */
const READY_WAIT_MS = 5000;

/** Attente maximale d'une reponse du navigateur sur ses permissions, ms. */
const PERMISSION_WAIT_MS = 3000;

/**
 * Le rythme demande au navigateur par defaut : celui de l'actualisation par defaut. Il l'allonge a sa
 * guise, souvent a 12 h ou plus : c'est une demande, pas une promesse.
 */
const DEFAULT_INTERVAL_MS = watchIntervalMs(DEFAULT_REFRESH_HOURS);

async function syncManager(): Promise<{
  readonly registration: SyncRegistration;
  readonly sync: PeriodicSyncManager;
} | null> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof Notification === 'undefined'
  ) {
    return null;
  }
  // Premiere visite : le service worker s'enregistre apres le chargement de la
  // page, puis s'installe. `getRegistration()` rendrait une inscription encore
  // sans worker actif, dont `periodicSync.getTags()` leve InvalidStateError :
  // on attend `ready`, qui ne se resout qu'une fois le worker actif, sans
  // bloquer si le service worker est desactive (developpement), ou `ready` ne
  // se resout jamais.
  const registration = (await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), READY_WAIT_MS)),
  ])) as SyncRegistration | undefined;
  const sync = registration?.periodicSync;
  return registration === undefined || sync === undefined ? null : { registration, sync };
}

/** Le navigateur accorde-t-il la synchronisation periodique (application installee) ? */
async function syncGranted(): Promise<boolean> {
  try {
    const status = await Promise.race([
      navigator.permissions.query({
        // Absent des types DOM : permission propre a Chromium.
        name: 'periodic-background-sync' as Parameters<
          typeof navigator.permissions.query
        >[0]['name'],
      }),
      // Une requete de permission qui ne repond pas ne doit pas laisser
      // l'interface a « verification en cours ».
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), PERMISSION_WAIT_MS)),
    ]);
    return status?.state === 'granted';
  } catch {
    return false;
  }
}

export async function readWatchStatus(): Promise<WatchStatus> {
  try {
    const manager = await syncManager();
    if (manager === null) {
      return 'unsupported';
    }
    const tags = await manager.sync.getTags();
    if (tags.includes(WATCH_TAG)) {
      return Notification.permission === 'granted' ? 'on' : 'collecting';
    }
    if (Notification.permission === 'denied') {
      return 'blocked';
    }
    return (await syncGranted()) ? 'off' : 'needs-install';
  } catch {
    // Etat du navigateur illisible (InvalidStateError...) : la veille n'est
    // pas utilisable, et l'interface le dit au lieu d'attendre sans fin.
    return 'unsupported';
  }
}

/**
 * Demande la permission de notifier et inscrit la veille, au rythme demande (celui de l'actualisation
 * automatique : voir `watchIntervalMs`).
 */
export async function enableWatch(
  minIntervalMs: number = DEFAULT_INTERVAL_MS,
): Promise<WatchStatus> {
  const manager = await syncManager();
  if (manager === null) {
    return 'unsupported';
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return permission === 'denied' ? 'blocked' : 'off';
  }
  try {
    await manager.sync.register(WATCH_TAG, { minInterval: minIntervalMs });
  } catch {
    // Refus du navigateur : application non installee.
    return 'needs-install';
  }
  return 'on';
}

/**
 * Inscrit la collecte des instantanes de prevision seule, sans demander la
 * permission de notifier : rien n'est affiche, des heures sont enregistrees.
 */
export async function enableCollection(
  minIntervalMs: number = DEFAULT_INTERVAL_MS,
): Promise<WatchStatus> {
  const manager = await syncManager();
  if (manager === null) {
    return 'unsupported';
  }
  try {
    await manager.sync.register(WATCH_TAG, { minInterval: minIntervalMs });
  } catch {
    // Refus du navigateur : application non installee.
    return 'needs-install';
  }
  return Notification.permission === 'granted' ? 'on' : 'collecting';
}

/**
 * Change le rythme demande d'une veille deja inscrite (le reglage d'actualisation a change). Sans veille
 * inscrite, ou sans support, il n'y a rien a changer ; un refus du navigateur laisse l'inscription telle quelle.
 */
export async function rescheduleWatch(minIntervalMs: number): Promise<void> {
  try {
    const manager = await syncManager();
    if (manager === null || !(await manager.sync.getTags()).includes(WATCH_TAG)) {
      return;
    }
    await manager.sync.register(WATCH_TAG, { minInterval: minIntervalMs });
  } catch {
    // Etat du navigateur illisible ou inscription refusee : l'ancien rythme reste.
  }
}

/** Demande la permission de notifier, la collecte etant deja inscrite (sur geste de l'utilisateur). */
export async function allowNotifications(): Promise<WatchStatus> {
  const manager = await syncManager();
  if (manager === null) {
    return 'unsupported';
  }
  const permission = await Notification.requestPermission();
  return permission === 'granted' ? 'on' : 'collecting';
}

/** Lance une veille tout de suite, une fois les lieux recopies. */
export async function requestWatchRun(): Promise<void> {
  const manager = await syncManager();
  manager?.registration.active?.postMessage({ type: WATCH_RUN_MESSAGE });
}

export async function disableWatch(): Promise<WatchStatus> {
  const manager = await syncManager();
  if (manager === null) {
    return 'unsupported';
  }
  await manager.sync.unregister(WATCH_TAG);
  return readWatchStatus();
}
