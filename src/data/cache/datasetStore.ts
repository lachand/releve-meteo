import { getDb } from './db';

/**
 * Cache generique a expiration pour les jeux de donnees secondaires
 * (ensemble, verification, qualite de l'air, releve de station). Meme contrat que
 * forecastStore : repli memoire si IndexedDB est indisponible, aucune
 * exception propagee.
 */

export type DatasetKind =
  | 'ensemble'
  | 'verification'
  | 'airQuality'
  | 'nowcast'
  | 'station'
  | 'grid'
  | 'vigilance'
  | 'watch'
  | 'snapshots'
  | 'normals'
  | 'marine'
  | 'journal'
  | 'outlooks'
  | 'calibration'
  | 'rainCalibration'
  | 'previousDay'
  | 'observations'
  | 'apkRelease'
  | 'avalanche'
  | 'soil'
  | 'river'
  | 'obsStations'
  | 'stationObs'
  | 'refresh';

export interface CachedDataset<T> {
  readonly value: T;
  readonly storedAt: number;
  readonly expiresAt: number;
}

/** Version de forme par type de jeu : a incrementer si la structure change. */
const DATASET_SCHEMA: Readonly<Record<DatasetKind, number>> = {
  ensemble: 1,
  // v2 : verification a l'altitude de la station.
  // v3 : fenetre jusqu'a aujourd'hui, avec l'heure de la derniere mesure.
  // v4 : biais par moment de la journee.
  // v5 : erreur par jour (historique de fiabilité).
  // v6 : resumes par jour pour se comparer aux regles simples (veille, normale).
  verification: 6,
  airQuality: 1,
  nowcast: 1,
  // v2 : temperatures des modeles au point de la station.
  // v3 : releve sur 60 h et previsions de la veille (hier, prevu contre reel).
  // v4 : instantanes horaires enregistres (echeances courtes).
  station: 4,
  // v2 : CAPE et code meteo (carte du potentiel d'orage).
  // v3 : rafales et neige tombee (cartes du vent, des rafales et de la neige).
  grid: 3,
  vigilance: 1,
  watch: 1,
  // Instantanes horaires de prevision au point d'une station (echeances courtes).
  snapshots: 1,
  // Normales 1991-2020 du lieu : maxima et minima quotidiens (ERA5).
  normals: 1,
  // Vagues horaires (hauteur, periode, direction) pour le littoral.
  // v2 : houle, clapot, temperature de l'eau et niveau de la mer (un document v1 n'a pas ces
  // series : le relire donnerait des colonnes vides au lieu d'une requete).
  marine: 2,
  // Journal des previsions : le bilan d'hier de chaque jour, par lieu (domain/journal.ts).
  journal: 1,
  // Previsions gardees par lieu, pour dire ce qui a bouge depuis hier (domain/forecastDrift.ts).
  outlooks: 1,
  // Confiance dite contre erreur mesuree, un enregistrement par jour verifie (domain/calibration.ts).
  calibration: 1,
  // Probabilite de pluie annoncee chaque jour, puis le jour pluvieux ou sec qui l'a suivie (domain/rainCalibration.ts).
  rainCalibration: 1,
  // Previsions horaires de la veille de chaque modele au point du lieu, 30 jours (Mon relevé).
  previousDay: 1,
  // Bulletins METAR des aerodromes francais, un seul jeu national (domain/aerodromes.ts).
  observations: 1,
  // La derniere APK publiee (domain/apkUpdate.ts), un seul jeu pour tout le monde.
  apkRelease: 1,
  // Le bulletin d'avalanche d'un massif (domain/avalanche.ts), garde par numero de massif : jamais par cle.
  avalanche: 1,
  // Sol, neige et evapotranspiration d'ICON, heure par heure sur sept jours (domain/soil.ts).
  soil: 1,
  // Station hydrometrique lue, sa courbe de 48 h et ses voisines (domain/river.ts), par lieu.
  river: 1,
  // La liste nationale des stations d'observation de Meteo-France (domain/stationObs.ts), un seul jeu.
  obsStations: 1,
  // Le sol et la neige mesures a la station la plus proche d'un lieu (domain/stationObs.ts), par lieu.
  stationObs: 1,
  // Le rythme d'actualisation automatique, recopie pour le service worker et la page sans interface, et la
  // derniere actualisation menee en arriere-plan (domain/refresh.ts).
  refresh: 1,
};

function keyOf(kind: DatasetKind, placeId: string): string {
  return `${kind}.v${DATASET_SCHEMA[kind]}|${placeId}`;
}

const memoryStore = new Map<string, CachedDataset<unknown>>();

export async function getDataset<T>(
  kind: DatasetKind,
  placeId: string,
): Promise<CachedDataset<T> | null> {
  const key = keyOf(kind, placeId);
  try {
    const db = await getDb();
    if (db === null) {
      return (memoryStore.get(key) as CachedDataset<T> | undefined) ?? null;
    }
    const record = await db.get('datasets', key);
    if (record === undefined) {
      return null;
    }
    return { value: record.value as T, storedAt: record.storedAt, expiresAt: record.expiresAt };
  } catch {
    return null;
  }
}

export async function setDataset<T>(
  kind: DatasetKind,
  placeId: string,
  value: T,
  storedAt: number,
  expiresAt: number,
): Promise<void> {
  const key = keyOf(kind, placeId);
  try {
    const db = await getDb();
    if (db === null) {
      memoryStore.set(key, { value, storedAt, expiresAt });
      return;
    }
    await db.put('datasets', { key, value, storedAt, expiresAt });
  } catch {
    memoryStore.set(key, { value, storedAt, expiresAt });
  }
}

/**
 * Identifiants des lieux qui ont un document de ce type, tous lieux confondus
 * (la sauvegarde y lit les historiques). Seule la version de forme courante
 * compte : un document d'une forme abandonnee n'est pas lisible.
 */
export async function listDatasetPlaceIds(kind: DatasetKind): Promise<readonly string[]> {
  const prefix = `${kind}.v${DATASET_SCHEMA[kind]}|`;
  const fromMemory = (): string[] =>
    [...memoryStore.keys()]
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length));
  try {
    const db = await getDb();
    if (db === null) {
      return fromMemory();
    }
    // Plage de cles « prefixe ... prefixe + dernier caractere » : tous les documents du type.
    const keys = await db.getAllKeys('datasets', IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    return keys.map((key) => key.slice(prefix.length));
  } catch {
    return fromMemory();
  }
}

/** Purge les jeux expires depuis plus de `graceMs` (garde un repli hors ligne). */
export async function pruneExpiredDatasets(now: number, graceMs: number): Promise<void> {
  const limit = now - graceMs;
  const db = await getDb();
  if (db === null) {
    for (const [key, entry] of memoryStore) {
      if (entry.expiresAt < limit) {
        memoryStore.delete(key);
      }
    }
    return;
  }
  const tx = db.transaction('datasets', 'readwrite');
  let cursor = await tx.store.index('byExpiry').openCursor(IDBKeyRange.upperBound(limit));
  while (cursor !== null) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

/** Reinitialise le repli memoire. Utilise par les tests. */
export function resetMemoryDatasetStore(): void {
  memoryStore.clear();
}
