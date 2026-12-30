import {
  CALIBRATION,
  calibrationRecordFrom,
  isCalibrationRecord,
  mergeCalibration,
  mergeCalibrations,
} from '../../domain/calibration';
import type { CalibrationRecord } from '../../domain/calibration';
import type { JournalEntry } from '../../domain/journal';
import { getDataset, listDatasetPlaceIds, setDataset } from './datasetStore';
import { loadOutlooks } from './outlookStore';

/*
 * Confiance dite contre erreur mesuree (domain/calibration.ts), par lieu, dans
 * le cache de jeux de donnees. Un enregistrement par jour verifie, ecrit
 * quand le jour entre au journal : le document ne depasse jamais maxDays jours.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MS = (CALIBRATION.maxDays + 30) * DAY_MS;

export async function loadCalibration(placeId: string): Promise<readonly CalibrationRecord[]> {
  const cached = await getDataset<unknown>('calibration', placeId);
  return Array.isArray(cached?.value) ? cached.value.filter(isCalibrationRecord) : [];
}

/**
 * Rapproche le jour du journal de la prevision gardee la veille et de la
 * confiance qu'elle portait. Sans prevision gardee a la bonne echeance, rien
 * n'est enregistre : jamais une confiance devinee apres coup.
 */
export async function recordCalibration(
  placeId: string,
  entry: JournalEntry,
  now: Date,
): Promise<readonly CalibrationRecord[]> {
  const record = calibrationRecordFrom({ entry, issues: await loadOutlooks(placeId) });
  if (record === null) {
    return loadCalibration(placeId);
  }
  const cached = await getDataset<unknown>('calibration', placeId);
  const merged = mergeCalibration(cached?.value, record);
  await setDataset('calibration', placeId, merged, now.getTime(), now.getTime() + RETENTION_MS);
  return merged;
}

/** Les jours verifies de chaque lieu qui en a : ce que la sauvegarde emporte. */
export type CalibrationsByPlace = Readonly<Record<string, readonly CalibrationRecord[]>>;

export async function loadAllCalibrations(): Promise<CalibrationsByPlace> {
  const all: Record<string, readonly CalibrationRecord[]> = {};
  for (const placeId of await listDatasetPlaceIds('calibration')) {
    const records = await loadCalibration(placeId);
    if (records.length > 0) {
      all[placeId] = records;
    }
  }
  return all;
}

/**
 * Reunit chaque historique de la sauvegarde avec celui de l'appareil (le jour
 * de l'appareil l'emporte) : une confiance dite et l'erreur qui l'a suivie ne
 * se refont pas, restaurer ne doit jamais en perdre. Un lieu sans
 * enregistrement lisible ne laisse rien.
 */
export async function restoreCalibrations(
  histories: CalibrationsByPlace,
  now: Date,
): Promise<void> {
  for (const [placeId, incoming] of Object.entries(histories)) {
    const cached = await getDataset<unknown>('calibration', placeId);
    const merged = mergeCalibrations(cached?.value, incoming);
    if (merged.length > 0) {
      await setDataset('calibration', placeId, merged, now.getTime(), now.getTime() + RETENTION_MS);
    }
  }
}
