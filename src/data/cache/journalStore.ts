import { JOURNAL, isJournalEntry, mergeJournal, mergeJournals } from '../../domain/journal';
import type { JournalEntry } from '../../domain/journal';
import { getDataset, listDatasetPlaceIds, setDataset } from './datasetStore';

/*
 * Journal des previsions (domain/journal.ts), par lieu, dans le cache de jeux
 * de donnees de l'appareil. Un seul document par lieu, ecrit a chaque bilan
 * d'hier : il ne depasse jamais JOURNAL.maxDays jours.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Le document vit un peu plus que ce qu'il contient : un lieu laisse un an d'ecart se perdre. */
const RETENTION_MS = (JOURNAL.maxDays + 30) * DAY_MS;

export async function loadJournal(placeId: string): Promise<readonly JournalEntry[]> {
  const cached = await getDataset<unknown>('journal', placeId);
  return Array.isArray(cached?.value) ? cached.value.filter(isJournalEntry) : [];
}

/** Ajoute le bilan (celui du meme jour est remplace) et rend le journal du lieu. */
export async function recordJournal(
  placeId: string,
  entry: JournalEntry,
  now: Date,
): Promise<readonly JournalEntry[]> {
  const cached = await getDataset<unknown>('journal', placeId);
  const merged = mergeJournal(cached?.value, entry);
  await setDataset('journal', placeId, merged, now.getTime(), now.getTime() + RETENTION_MS);
  return merged;
}

/** Le journal de chaque lieu qui en a un : ce que la sauvegarde emporte. */
export type JournalsByPlace = Readonly<Record<string, readonly JournalEntry[]>>;

export async function loadAllJournals(): Promise<JournalsByPlace> {
  const journals: Record<string, readonly JournalEntry[]> = {};
  for (const placeId of await listDatasetPlaceIds('journal')) {
    const entries = await loadJournal(placeId);
    if (entries.length > 0) {
      journals[placeId] = entries;
    }
  }
  return journals;
}

/**
 * Reunit chaque journal de la sauvegarde avec celui de l'appareil (le jour de
 * l'appareil l'emporte) : restaurer ne fait jamais perdre les jours gardes
 * depuis. Un lieu sans entree lisible ne laisse rien.
 */
export async function restoreJournals(histories: JournalsByPlace, now: Date): Promise<void> {
  for (const [placeId, incoming] of Object.entries(histories)) {
    const cached = await getDataset<unknown>('journal', placeId);
    const merged = mergeJournals(cached?.value, incoming);
    if (merged.length > 0) {
      await setDataset('journal', placeId, merged, now.getTime(), now.getTime() + RETENTION_MS);
    }
  }
}
