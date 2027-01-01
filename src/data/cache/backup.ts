import { mergeCalibrations } from '../../domain/calibration';
import { normalizeDesignDirection } from '../../domain/designDirections';
import { mergeJournals } from '../../domain/journal';
import { isOwnReading } from '../../domain/ownReadings';
import type { OwnReading } from '../../domain/ownReadings';
import { isQuickObservation, mergeObservations } from '../../domain/quickObservation';
import type { QuickObservation } from '../../domain/quickObservation';
import { mergeRainRecords } from '../../domain/rainCalibration';
import { normalizeRefreshHours } from '../../domain/refresh';
import { readSlotThresholds } from '../../domain/slots';
import { isWithinMetropolitanFrance } from '../../domain/terrain';
import type { AlertRule, ModelId, Place, Preferences } from '../../domain/types';
import { normalizeNotify } from '../../domain/weatherNotices';
import type { NotifyPrefs } from '../../domain/weatherNotices';
import { loadAllCalibrations, restoreCalibrations } from './calibrationStore';
import type { CalibrationsByPlace } from './calibrationStore';
import { loadAllJournals, restoreJournals } from './journalStore';
import type { JournalsByPlace } from './journalStore';
import { isKnownModelId, readAllModelChoices, writeAllModelChoices } from './modelChoice';
import {
  defaultPreferences,
  readAlertRules,
  readPreferences,
  validPeakKwp,
  writePreferences,
} from './preferences';
import { readOwnReadings, writeOwnReadings } from './ownReadingsStore';
import { loadAllRainRecords, restoreRainRecords } from './rainCalibrationStore';
import type { RainRecordsByPlace } from './rainCalibrationStore';
import { readQuickObservations, writeQuickObservations } from './quickObservationsStore';
import { readWatchState, saveWatchDigest, saveWatchNotify } from './watchStore';

/*
 * Sauvegarde des donnees locales : favoris, alertes, reglages, choix de
 * modele, notifications voulues, vos mesures et l'historique de fiabilite
 * (journal, jours verifies, probabilites de pluie annoncees), dans un fichier JSON que l'utilisateur garde
 * ou transfere lui-meme (aucun serveur). Les cles d'API saisies ne sont
 * jamais exportees : ce sont des secrets de cet appareil. Le fichier lu est
 * traite comme une donnee non fiable, valide champ par champ.
 */

export const BACKUP_APP = 'releve-meteo';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  readonly app: typeof BACKUP_APP;
  readonly version: typeof BACKUP_VERSION;
  /** Instant de l'export, ISO 8601 UTC. */
  readonly exportedAt: string;
  readonly preferences: Omit<Preferences, 'apiKeys'>;
  readonly modelChoices: Readonly<Record<string, ModelId>>;
  readonly watch: { readonly digest: boolean; readonly notify: NotifyPrefs };
  /** Vos mesures saisies (Mon relevé) : rien ne peut les recalculer. */
  readonly ownReadings: readonly OwnReading[];
  /** Vos observations rapides, avec ce que disaient les modeles a l'instant du geste : rien ne le relit. */
  readonly quickObservations: readonly QuickObservation[];
  /**
   * Le journal des previsions et les jours verifies de chaque lieu : au-dela de la
   * fenetre de 30 jours de la verification, rien ne peut les recalculer.
   */
  readonly journal: JournalsByPlace;
  readonly calibration: CalibrationsByPlace;
  /** La pluie annoncee chaque jour et le jour pluvieux ou sec qui a suivi : rien ne peut le recalculer. */
  readonly rain: RainRecordsByPlace;
}

export function buildBackup(input: {
  readonly preferences: Preferences;
  readonly modelChoices: Readonly<Record<string, ModelId>>;
  readonly watch: { readonly digest: boolean; readonly notify: NotifyPrefs };
  readonly ownReadings?: readonly OwnReading[];
  readonly quickObservations?: readonly QuickObservation[];
  readonly journal?: JournalsByPlace;
  readonly calibration?: CalibrationsByPlace;
  readonly rain?: RainRecordsByPlace;
  readonly now: Date;
}): BackupFile {
  const { apiKeys: _secrets, ...preferences } = input.preferences;
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: input.now.toISOString(),
    preferences,
    modelChoices: input.modelChoices,
    watch: input.watch,
    ownReadings: input.ownReadings ?? [],
    quickObservations: input.quickObservations ?? [],
    journal: input.journal ?? {},
    calibration: input.calibration ?? {},
    rain: input.rain ?? {},
  };
}

export type BackupFailure = 'unreadable' | 'foreign' | 'version';

export interface ParsedBackup {
  readonly preferences: Preferences;
  readonly modelChoices: Readonly<Record<string, ModelId>>;
  readonly watch: { readonly digest: boolean; readonly notify: NotifyPrefs };
  readonly ownReadings: readonly OwnReading[];
  readonly quickObservations: readonly QuickObservation[];
  readonly journal: JournalsByPlace;
  readonly calibration: CalibrationsByPlace;
  readonly rain: RainRecordsByPlace;
  /** Elements du fichier ecartes parce qu'invalides (lieux, alertes, choix, jours d'historique). */
  readonly dropped: number;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readPlace(value: unknown): Place | null {
  const raw = record(value);
  if (
    raw === null ||
    typeof raw.id !== 'string' ||
    typeof raw.name !== 'string' ||
    typeof raw.latitude !== 'number' ||
    typeof raw.longitude !== 'number' ||
    typeof raw.elevation !== 'number' ||
    !Number.isFinite(raw.latitude) ||
    !Number.isFinite(raw.longitude) ||
    !Number.isFinite(raw.elevation) ||
    !isWithinMetropolitanFrance(raw.latitude, raw.longitude)
  ) {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name,
    latitude: raw.latitude,
    longitude: raw.longitude,
    elevation: raw.elevation,
    admin: typeof raw.admin === 'string' ? raw.admin : null,
    alias: typeof raw.alias === 'string' ? raw.alias : null,
  };
}

/** Un identifiant de lieu est `latitude:longitude` : toute autre cle est ecartee. */
const PLACE_ID = /^-?\d{1,3}(\.\d{1,6})?:-?\d{1,3}(\.\d{1,6})?$/;
/** Lieux d'historique lus au plus, par sorte : un fichier trafique ne remplit pas l'appareil. */
const MAX_HISTORY_PLACES = 60;

/**
 * Lit l'historique d'un type (lieu vers liste de jours) : cles qui ne sont pas des
 * lieux, lieux au-dela du plafond, jours illisibles ou en double sont ecartes et
 * comptes, jamais appliques.
 */
function readHistory<T>(
  value: unknown,
  merge: (list: unknown) => readonly T[],
): { readonly histories: Readonly<Record<string, readonly T[]>>; readonly dropped: number } {
  const source = record(value) ?? {};
  const histories: Record<string, readonly T[]> = {};
  let dropped = 0;
  for (const [placeId, list] of Object.entries(source)) {
    const size = Array.isArray(list) ? list.length : 1;
    if (!PLACE_ID.test(placeId) || Object.keys(histories).length >= MAX_HISTORY_PLACES) {
      dropped += size;
      continue;
    }
    const kept = merge(list);
    dropped += size - kept.length;
    if (kept.length > 0) {
      histories[placeId] = kept;
    }
  }
  return { histories, dropped };
}

/** Lit un fichier de sauvegarde ; une valeur invalide est ecartee et comptee, jamais appliquee. */
export function parseBackup(
  text: string,
):
  | { readonly ok: true; readonly backup: ParsedBackup }
  | { readonly ok: false; readonly failure: BackupFailure } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, failure: 'unreadable' };
  }
  const file = record(raw);
  if (file === null || file.app !== BACKUP_APP) {
    return { ok: false, failure: 'foreign' };
  }
  if (file.version !== BACKUP_VERSION) {
    return { ok: false, failure: 'version' };
  }
  const prefs = record(file.preferences) ?? {};
  let dropped = 0;

  const rawFavourites = Array.isArray(prefs.favourites) ? prefs.favourites : [];
  const favourites: Place[] = [];
  for (const candidate of rawFavourites) {
    const place = readPlace(candidate);
    if (place === null || favourites.some((f) => f.id === place.id)) {
      dropped += 1;
    } else {
      favourites.push(place);
    }
  }

  const rawAlerts: unknown[] = Array.isArray(prefs.alerts) ? prefs.alerts : [];
  const alerts: AlertRule[] = readAlertRules(rawAlerts);
  dropped += rawAlerts.length - alerts.length;

  const units = record(prefs.units);
  const display = record(prefs.display);
  const refresh = record(prefs.refresh);
  const solar = record(prefs.solar);
  const defaults = defaultPreferences();
  const preferences: Preferences = {
    ...defaults,
    favourites,
    units: { temperature: 'C', wind: units?.wind === 'kt' ? 'kt' : 'kmh' },
    theme: prefs.theme === 'light' || prefs.theme === 'dark' ? prefs.theme : 'auto',
    direction: normalizeDesignDirection(prefs.direction),
    display: { quick: display?.quick === true },
    refresh: { hours: normalizeRefreshHours(refresh?.hours) },
    solar: { peakKwp: validPeakKwp(solar?.peakKwp) },
    slots: readSlotThresholds(prefs.slots),
    alerts,
  };

  const rawChoices = record(file.modelChoices) ?? {};
  const modelChoices: Record<string, ModelId> = {};
  for (const [placeId, model] of Object.entries(rawChoices)) {
    if (isKnownModelId(model)) {
      modelChoices[placeId] = model;
    } else {
      dropped += 1;
    }
  }

  // Un fichier d'avant Mon relevé n'a pas ce champ : la liste reste vide, sans rien ecarter.
  const rawReadings: unknown[] = Array.isArray(file.ownReadings) ? file.ownReadings : [];
  const ownReadings = rawReadings.filter(isOwnReading);
  dropped += rawReadings.length - ownReadings.length;

  // Meme chose pour les observations rapides, venues plus tard : un ancien fichier n'en a pas.
  const rawObservations: unknown[] = Array.isArray(file.quickObservations)
    ? file.quickObservations
    : [];
  const quickObservations = rawObservations.filter(isQuickObservation);
  dropped += rawObservations.length - quickObservations.length;

  // Un fichier d'avant l'historique n'a pas ces champs : rien n'est ecarte.
  const journal = readHistory(file.journal, (list) => mergeJournals([], list));
  const calibration = readHistory(file.calibration, (list) => mergeCalibrations([], list));
  const rain = readHistory(file.rain, (list) => mergeRainRecords([], list));
  dropped += journal.dropped + calibration.dropped + rain.dropped;

  const watch = record(file.watch);
  return {
    ok: true,
    backup: {
      preferences,
      modelChoices,
      watch: { digest: watch?.digest === true, notify: normalizeNotify(watch?.notify) },
      ownReadings,
      quickObservations,
      journal: journal.histories,
      calibration: calibration.histories,
      rain: rain.histories,
      dropped,
    },
  };
}

export interface BackupSummary {
  readonly favourites: number;
  readonly alerts: number;
  readonly modelChoices: number;
  readonly ownReadings: number;
  readonly quickObservations: number;
  /** Jours de journal et jours verifies, tous lieux confondus. */
  readonly journalDays: number;
  readonly calibrationDays: number;
  /** Jours de pluie annoncee, tous lieux confondus. */
  readonly rainDays: number;
}

function countDays(histories: Readonly<Record<string, readonly unknown[]>>): number {
  return Object.values(histories).reduce((sum, list) => sum + list.length, 0);
}

export function summarizeBackup(backup: ParsedBackup): BackupSummary {
  return {
    favourites: backup.preferences.favourites.length,
    alerts: backup.preferences.alerts.length,
    modelChoices: Object.keys(backup.modelChoices).length,
    ownReadings: backup.ownReadings.length,
    quickObservations: backup.quickObservations.length,
    journalDays: countDays(backup.journal),
    calibrationDays: countDays(backup.calibration),
    rainDays: countDays(backup.rain),
  };
}

/** Lit l'etat local courant et en fait une sauvegarde. */
export async function collectBackup(now: Date): Promise<BackupFile> {
  const state = await readWatchState();
  return buildBackup({
    preferences: readPreferences(),
    modelChoices: readAllModelChoices(),
    watch: { digest: state.digest, notify: state.notify },
    ownReadings: readOwnReadings(),
    quickObservations: readQuickObservations(),
    journal: await loadAllJournals(),
    calibration: await loadAllCalibrations(),
    rain: await loadAllRainRecords(),
    now,
  });
}

/**
 * Applique une sauvegarde lue : remplace favoris, alertes, reglages, choix de
 * modele et notifications voulues. Les cles d'API de cet appareil sont gardees.
 * L'historique de fiabilite et les observations rapides, eux, sont reunis avec
 * ceux de l'appareil (celui de l'appareil l'emporte) : restaurer ne fait pas
 * perdre ce qui a ete garde depuis la sauvegarde.
 */
export async function restoreBackup(backup: ParsedBackup, now: Date): Promise<void> {
  const current = readPreferences();
  writePreferences({ ...backup.preferences, apiKeys: current.apiKeys });
  writeAllModelChoices(backup.modelChoices);
  writeOwnReadings(backup.ownReadings);
  // Les observations rapides sont reunies a celles de l'appareil, qui l'emportent : un geste fait
  // depuis la sauvegarde ne se perd pas (comme l'historique de fiabilite, juste dessous).
  writeQuickObservations(mergeObservations(backup.quickObservations, readQuickObservations()));
  await restoreJournals(backup.journal, now);
  await restoreCalibrations(backup.calibration, now);
  await restoreRainRecords(backup.rain, now);
  await saveWatchDigest(backup.watch.digest, now);
  await saveWatchNotify(backup.watch.notify, now);
}
