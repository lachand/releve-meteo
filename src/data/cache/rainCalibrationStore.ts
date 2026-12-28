import { localIsoFromUtc } from '../../domain/time';
import type { LocalIsoHour } from '../../domain/types';
import {
  RAIN_CALIBRATION,
  mergeRainRecords,
  outcomeFromReanalysis,
  outcomeFromStation,
  pruneRainRecords,
  rainAnnouncements,
  reanalysisWindow,
  settleRecords,
} from '../../domain/rainCalibration';
import type { AnnouncedDay, RainRecord, ReanalysisWindow } from '../../domain/rainCalibration';
import type { StationRecord } from '../../domain/stationCheck';
import { getDataset, listDatasetPlaceIds, setDataset } from './datasetStore';

/*
 * Probabilites de pluie annoncees (domain/rainCalibration.ts), par lieu, dans le
 * cache de jeux de donnees. Un enregistrement par jour annonce : en attente
 * d'abord, puis tranche d'apres la station ou la reanalyse. Le document ne
 * depasse jamais maxDays jours, et un jour que rien ne tranche est abandonne.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MS = (RAIN_CALIBRATION.maxDays + 30) * DAY_MS;

/** Le jour de Paris de cet instant, AAAA-MM-JJ. */
function todayOf(now: Date): string {
  return localIsoFromUtc(now.getTime()).slice(0, 10);
}

async function save(placeId: string, records: readonly RainRecord[], now: Date): Promise<void> {
  await setDataset(
    'rainCalibration',
    placeId,
    records,
    now.getTime(),
    now.getTime() + RETENTION_MS,
  );
}

export async function loadRainRecords(placeId: string): Promise<readonly RainRecord[]> {
  const cached = await getDataset<unknown>('rainCalibration', placeId);
  return mergeRainRecords(cached?.value, []);
}

/**
 * Garde les probabilites que cette lecture de l'ensemble annonce a 24 h de
 * midi du jour (a douze heures pres). Rien n'est ecrit quand rien ne change.
 */
export async function recordRainAnnouncements(
  placeId: string,
  days: readonly AnnouncedDay[],
  issuedAt: number,
  now: Date,
): Promise<readonly RainRecord[]> {
  const existing = await loadRainRecords(placeId);
  const announced = rainAnnouncements({ days, issuedAt });
  if (announced.length === 0) {
    return existing;
  }
  const merged = pruneRainRecords(mergeRainRecords(existing, announced), todayOf(now));
  if (JSON.stringify(merged) !== JSON.stringify(existing)) {
    await save(placeId, merged, now);
  }
  return merged;
}

/** Tranche les jours finis qui attendent, avec `outcomeOf`, et abandonne ceux que rien n'a tranches a temps. */
async function settle(
  placeId: string,
  now: Date,
  outcomeOf: Parameters<typeof settleRecords>[2],
): Promise<readonly RainRecord[]> {
  const existing = await loadRainRecords(placeId);
  const today = todayOf(now);
  const next = pruneRainRecords(settleRecords(existing, today, outcomeOf), today);
  if (next !== existing) {
    await save(placeId, next, now);
  }
  return next;
}

/** Tranche les jours en attente d'apres le releve de la station (observe). */
export function settleRainFromStation(
  placeId: string,
  records: readonly StationRecord[],
  now: Date,
): Promise<readonly RainRecord[]> {
  return settle(placeId, now, (date) => outcomeFromStation(records, date));
}

/** Les dates a demander a la reanalyse pour ce lieu, ou null quand aucun jour n'attend. */
export async function pendingRainWindow(
  placeId: string,
  now: Date,
): Promise<ReanalysisWindow | null> {
  return reanalysisWindow(await loadRainRecords(placeId), todayOf(now));
}

/** Tranche les jours en attente d'apres la reanalyse (estime : jamais une mesure). */
export function settleRainFromReanalysis(
  placeId: string,
  hourly: ReadonlyMap<LocalIsoHour, number>,
  now: Date,
): Promise<readonly RainRecord[]> {
  return settle(placeId, now, (date) => outcomeFromReanalysis(hourly, date));
}

/** Les jours de chaque lieu qui en a : ce que la sauvegarde emporte. */
export type RainRecordsByPlace = Readonly<Record<string, readonly RainRecord[]>>;

export async function loadAllRainRecords(): Promise<RainRecordsByPlace> {
  const all: Record<string, readonly RainRecord[]> = {};
  for (const placeId of await listDatasetPlaceIds('rainCalibration')) {
    const records = await loadRainRecords(placeId);
    if (records.length > 0) {
      all[placeId] = records;
    }
  }
  return all;
}

/**
 * Reunit chaque historique de la sauvegarde avec celui de l'appareil (le jour
 * de l'appareil l'emporte, un jour tranche l'emporte sur un jour en attente) :
 * une probabilite dite la veille ne se refait pas, restaurer ne doit jamais en
 * perdre. Un lieu sans enregistrement lisible ne laisse rien.
 */
export async function restoreRainRecords(histories: RainRecordsByPlace, now: Date): Promise<void> {
  for (const [placeId, incoming] of Object.entries(histories)) {
    const cached = await getDataset<unknown>('rainCalibration', placeId);
    const merged = pruneRainRecords(mergeRainRecords(cached?.value, incoming), todayOf(now));
    if (merged.length > 0) {
      await save(placeId, merged, now);
    }
  }
}
