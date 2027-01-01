import { beforeEach, describe, expect, it } from 'vitest';
import type { CalibrationRecord } from '../../domain/calibration';
import type { JournalEntry } from '../../domain/journal';
import type { RainRecord } from '../../domain/rainCalibration';
import type { AlertRule, Place } from '../../domain/types';
import { NO_SLOT_THRESHOLDS } from '../../domain/slots';
import { DEFAULT_NOTIFY } from '../../domain/weatherNotices';
import {
  BACKUP_APP,
  BACKUP_VERSION,
  buildBackup,
  collectBackup,
  parseBackup,
  restoreBackup,
  summarizeBackup,
} from './backup';
import { loadAllCalibrations, loadCalibration } from './calibrationStore';
import { deleteDbForTests } from './db';
import { resetMemoryDatasetStore, setDataset } from './datasetStore';
import { loadAllJournals, loadJournal, recordJournal } from './journalStore';
import { clearModelChoices, readAllModelChoices, writeModelChoice } from './modelChoice';
import { loadAllRainRecords, loadRainRecords } from './rainCalibrationStore';
import { readOwnReadings, writeOwnReadings } from './ownReadingsStore';
import { readQuickObservations, writeQuickObservations } from './quickObservationsStore';
import type { QuickObservation } from '../../domain/quickObservation';
import {
  addAlert,
  addFavourite,
  defaultPreferences,
  readPreferences,
  setApiKey,
  writePreferences,
} from './preferences';
import { readWatchState, saveWatchDigest, saveWatchNotify } from './watchStore';

const NOW = new Date('2026-09-28T13:27:00Z');

const LYON: Place = {
  id: '45.7578:4.8320',
  name: 'Lyon',
  latitude: 45.7578,
  longitude: 4.832,
  elevation: 170,
  admin: 'Rhône',
  alias: 'Chez nous',
};

const FROST: AlertRule = {
  id: 'gel',
  placeId: LYON.id,
  variable: 'temperature',
  comparator: 'lt',
  threshold: 2,
  enabled: true,
};

beforeEach(async () => {
  localStorage.clear();
  clearModelChoices();
  await deleteDbForTests();
  resetMemoryDatasetStore();
});

const SLOTS_WRITTEN = {
  rainMaxMm: 0.2,
  gustMaxKmh: 40,
  tempMinC: 8,
  tempMaxC: 22,
  hours: { fromHour: 9, toHour: 18 },
} as const;

function fullBackupText(): string {
  const preferences = addAlert(addFavourite(defaultPreferences(), LYON).preferences, FROST);
  return JSON.stringify(
    buildBackup({
      preferences: {
        ...preferences,
        theme: 'dark',
        direction: 'gazette',
        display: { quick: true },
        refresh: { hours: 2 },
        slots: SLOTS_WRITTEN,
      },
      modelChoices: { [LYON.id]: 'arpege' },
      watch: { digest: true, notify: { ...DEFAULT_NOTIFY, risks: true, mode: 'instant', hour: 6 } },
      now: NOW,
    }),
  );
}

describe('buildBackup', () => {
  it('ne contient jamais les cles d API saisies sur cet appareil', () => {
    const withKey = setApiKey(defaultPreferences(), 'meteofrance', 'secret-123abc');
    const withBoth = setApiKey(withKey, 'meteofranceObservations', 'secret-456def');
    const backup = buildBackup({
      preferences: withBoth,
      modelChoices: {},
      watch: { digest: false, notify: DEFAULT_NOTIFY },
      now: NOW,
    });
    expect(JSON.stringify(backup)).not.toContain('secret-123');
    expect(JSON.stringify(backup)).not.toContain('secret-456');
    expect(backup).toMatchObject({
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: NOW.toISOString(),
    });
  });
});

describe('parseBackup', () => {
  it('relit une sauvegarde complete', () => {
    const parsed = parseBackup(fullBackupText());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const { backup } = parsed;
    expect(backup.preferences.favourites).toEqual([LYON]);
    expect(backup.preferences.alerts).toEqual([FROST]);
    expect(backup.preferences.theme).toBe('dark');
    // La direction visuelle voyage avec la sauvegarde, comme le theme.
    expect(backup.preferences.direction).toBe('gazette');
    expect(backup.preferences.display.quick).toBe(true);
    expect(backup.preferences.refresh.hours).toBe(2);
    // Les seuils de « Quand ? » voyagent avec la sauvegarde.
    expect(backup.preferences.slots).toEqual(SLOTS_WRITTEN);
    expect(backup.modelChoices).toEqual({ [LYON.id]: 'arpege' });
    expect(backup.watch).toEqual({
      digest: true,
      notify: { ...DEFAULT_NOTIFY, risks: true, mode: 'instant', hour: 6 },
    });
    expect(backup.dropped).toBe(0);
    expect(summarizeBackup(backup)).toEqual({
      favourites: 1,
      alerts: 1,
      modelChoices: 1,
      ownReadings: 0,
      quickObservations: 0,
      journalDays: 0,
      calibrationDays: 0,
      rainDays: 0,
    });
  });

  it('refuse ce qui n est pas une sauvegarde de Relevé, sans rien appliquer', () => {
    expect(parseBackup('{pas du json')).toEqual({ ok: false, failure: 'unreadable' });
    expect(parseBackup('42')).toEqual({ ok: false, failure: 'foreign' });
    expect(parseBackup('[]')).toEqual({ ok: false, failure: 'foreign' });
    expect(parseBackup(JSON.stringify({ app: 'autre', version: 1 }))).toEqual({
      ok: false,
      failure: 'foreign',
    });
    expect(parseBackup(JSON.stringify({ app: BACKUP_APP, version: 2 }))).toEqual({
      ok: false,
      failure: 'version',
    });
  });

  it('ecarte et compte les elements invalides : lieux hors France, doublons, alertes, choix', () => {
    const text = JSON.stringify({
      app: BACKUP_APP,
      version: 1,
      preferences: {
        favourites: [
          LYON,
          LYON,
          { ...LYON, id: 'bruxelles', latitude: 50.85, longitude: 4.35 },
          { ...LYON, id: 'x', latitude: 'nord' },
          { ...LYON, id: 'y', elevation: Number.NaN },
          'texte',
          null,
        ],
        alerts: [FROST, { id: 'x', variable: 'neige' }],
        units: { wind: 'kt' },
        theme: 'inconnu',
        direction: 'neon',
        display: { quick: 'oui' },
        refresh: { hours: 'souvent' },
        slots: { rainMaxMm: 'trop', tempMinC: 30, tempMaxC: 10, hours: { fromHour: 8, toHour: 9 } },
        solar: { peakKwp: 500 },
      },
      modelChoices: { lyon: 'arome', brest: 'meteo-fantaisie' },
    });
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const { preferences, modelChoices, dropped, watch } = parsed.backup;
    expect(preferences.favourites).toEqual([LYON]);
    expect(preferences.alerts).toEqual([FROST]);
    expect(preferences.units.wind).toBe('kt');
    expect(preferences.theme).toBe('auto');
    // Une direction inconnue vaut l'aspect d'origine, jamais une page sans style.
    expect(preferences.direction).toBe('carnet');
    expect(preferences.display.quick).toBe(false);
    // Un rythme illisible vaut toutes les heures : jamais « jamais » par erreur.
    expect(preferences.refresh.hours).toBe(1);
    expect(preferences.solar.peakKwp).toBeNull();
    // Des seuils illisibles ne deviennent jamais des limites : aucun seuil.
    expect(preferences.slots).toEqual(NO_SLOT_THRESHOLDS);
    expect(modelChoices).toEqual({ lyon: 'arome' });
    // 6 lieux ecartes, 1 alerte, 1 choix.
    expect(dropped).toBe(8);
    expect(watch).toEqual({ digest: false, notify: DEFAULT_NOTIFY });
  });

  it('garde la plage d heures et la pause d une alerte, et ne retire que ce qui est illisible', () => {
    const scheduled: AlertRule = {
      ...FROST,
      id: 'nuit',
      hours: { fromHour: 22, toHour: 7 },
      pausedUntilUtcMs: Date.parse('2026-12-14T06:00:00Z'),
    };
    const parse = (alerts: unknown[]) => {
      const parsed = parseBackup(
        JSON.stringify({ app: BACKUP_APP, version: 1, preferences: { alerts } }),
      );
      if (!parsed.ok) {
        throw new Error('sauvegarde illisible');
      }
      return parsed.backup;
    };

    // Une sauvegarde d'avant ces champs se relit comme avant.
    expect(parse([FROST]).preferences.alerts).toEqual([FROST]);
    expect(parse([scheduled]).preferences.alerts).toEqual([scheduled]);

    // Une plage ou une pause illisible est retiree ; la regle reste, et ne compte pas comme perdue.
    const damaged = parse([
      { ...scheduled, id: 'plage', hours: { fromHour: 5, toHour: 5 } },
      { ...scheduled, id: 'pause', pausedUntilUtcMs: 'demain' },
    ]);
    const [noHours, noPause] = damaged.preferences.alerts;
    expect(noHours).toEqual({
      ...FROST,
      id: 'plage',
      pausedUntilUtcMs: scheduled.pausedUntilUtcMs,
    });
    expect(noPause).toEqual({ ...FROST, id: 'pause', hours: scheduled.hours });
    expect(damaged.dropped).toBe(0);
  });

  it('tolere un fichier sans reglages', () => {
    const parsed = parseBackup(JSON.stringify({ app: BACKUP_APP, version: 1 }));
    expect(parsed.ok && parsed.backup.preferences.favourites).toEqual([]);
    const lenient = parseBackup(
      JSON.stringify({
        app: BACKUP_APP,
        version: 1,
        preferences: { favourites: 'oups', alerts: 3, theme: 'light' },
      }),
    );
    expect(lenient.ok && lenient.backup.preferences.theme).toBe('light');
    // Un fichier d'avant les directions visuelles n'en a pas : le carnet, l'aspect d'origine.
    expect(parsed.ok && parsed.backup.preferences.direction).toBe('carnet');
    expect(lenient.ok && lenient.backup.preferences.direction).toBe('carnet');
  });
});

describe('parseBackup, Mon relevé', () => {
  it('relit les saisies valides et ecarte les autres, un ancien fichier n en a pas', () => {
    const good = { placeId: 'lyon', date: '2026-09-27', tempMax: 21, tempMin: null, rain: null };
    const text = JSON.stringify({
      ...JSON.parse(fullBackupText()),
      ownReadings: [good, { placeId: 'lyon', date: 'hier' }],
    });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.backup.ownReadings).toEqual([good]);
    expect(parsed.ok && parsed.backup.dropped).toBe(1);

    const { ownReadings: _removed, ...legacy } = JSON.parse(fullBackupText()) as Record<
      string,
      unknown
    >;
    const old = parseBackup(JSON.stringify(legacy));
    expect(old.ok && old.backup.ownReadings).toEqual([]);
    expect(old.ok && old.backup.dropped).toBe(0);
  });
});

function quickObservation(
  hour: string,
  nature: QuickObservation['nature'],
  takenAt: number,
): QuickObservation {
  return {
    id: `lyon|${hour}`,
    placeId: 'lyon',
    takenAt,
    hour,
    nature,
    models: [
      { model: 'arome', precipitation: 0.8, snowfall: null, visibility: null, weatherCode: 61 },
    ],
  };
}

describe('parseBackup, observations rapides', () => {
  it('relit les observations valides et ecarte les autres, un ancien fichier n en a pas', () => {
    const good = quickObservation('2026-10-03T16:00', 'rain', 10);
    const text = JSON.stringify({
      ...JSON.parse(fullBackupText()),
      quickObservations: [good, { id: 'x', nature: 'pluie' }, null],
    });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.backup.quickObservations).toEqual([good]);
    expect(parsed.ok && parsed.backup.dropped).toBe(2);
    expect(parsed.ok && summarizeBackup(parsed.backup).quickObservations).toBe(1);

    const { quickObservations: _removed, ...legacy } = JSON.parse(fullBackupText()) as Record<
      string,
      unknown
    >;
    const old = parseBackup(JSON.stringify(legacy));
    expect(old.ok && old.backup.quickObservations).toEqual([]);
    expect(old.ok && old.backup.dropped).toBe(0);
  });
});

describe('collectBackup et restoreBackup, observations rapides', () => {
  it('les observations suivent la sauvegarde et sont reunies a celles de l appareil, qui l emportent', async () => {
    const fromBackup = quickObservation('2026-10-03T16:00', 'rain', 10);
    const shared = quickObservation('2026-10-03T18:00', 'dry', 20);
    writeQuickObservations([fromBackup, shared]);
    const text = JSON.stringify(await collectBackup(NOW));

    // L'appareil a depuis corrige l'observation de 18 h et en a note une autre.
    const corrected = quickObservation('2026-10-03T18:00', 'fog', 30);
    const newer = quickObservation('2026-10-04T09:00', 'snow', 40);
    writeQuickObservations([newer, corrected]);

    const parsed = parseBackup(text);
    if (!parsed.ok) {
      throw new Error('sauvegarde illisible');
    }
    await restoreBackup(parsed.backup, NOW);
    expect(readQuickObservations().map((entry) => `${entry.hour}:${entry.nature}`)).toEqual([
      '2026-10-04T09:00:snow',
      '2026-10-03T18:00:fog',
      '2026-10-03T16:00:rain',
    ]);
  });
});

describe('collectBackup et restoreBackup', () => {
  it('sauvegarde l etat local puis le restaure sur un autre appareil, cles d API gardees', async () => {
    const preferences = addAlert(addFavourite(defaultPreferences(), LYON).preferences, FROST);
    writePreferences(
      setApiKey(
        setApiKey(preferences, 'meteofrance', 'cle-appareil-1'),
        'meteofranceObservations',
        'cle-observations-1',
      ),
    );
    writeModelChoice(LYON.id, 'ecmwf');
    await saveWatchDigest(true, NOW);
    await saveWatchNotify({ ...DEFAULT_NOTIFY, rain: true, hour: 8 }, NOW);
    const reading = { placeId: LYON.id, date: '2026-09-27', tempMax: 21, tempMin: null, rain: 2 };
    writeOwnReadings([reading]);

    const text = JSON.stringify(await collectBackup(NOW));
    expect(text).not.toContain('cle-appareil-1');
    expect(text).not.toContain('cle-observations-1');

    // Autre appareil : etat vide, avec sa propre cle.
    localStorage.clear();
    clearModelChoices();
    await deleteDbForTests();
    resetMemoryDatasetStore();
    writePreferences(
      setApiKey(
        setApiKey(defaultPreferences(), 'meteofrance', 'cle-appareil-2'),
        'meteofranceObservations',
        'cle-observations-2',
      ),
    );

    const parsed = parseBackup(text);
    if (!parsed.ok) {
      throw new Error('sauvegarde illisible');
    }
    await restoreBackup(parsed.backup, NOW);
    const restored = readPreferences();
    expect(restored.favourites).toEqual([LYON]);
    expect(restored.alerts).toEqual([FROST]);
    expect(restored.apiKeys.meteofrance).toBe('cle-appareil-2');
    expect(restored.apiKeys.meteofranceObservations).toBe('cle-observations-2');
    expect(readAllModelChoices()).toEqual({ [LYON.id]: 'ecmwf' });
    // Vos mesures saisies suivent la sauvegarde : rien ne peut les recalculer.
    expect(readOwnReadings()).toEqual([reading]);
    const watch = await readWatchState();
    expect(watch.digest).toBe(true);
    expect(watch.notify).toEqual({ ...DEFAULT_NOTIFY, rain: true, hour: 8 });
  });
});

function journalEntry(date: string, stationName = 'Lyon / Bron'): JournalEntry {
  return {
    date,
    stationName,
    hours: 24,
    observedMin: 11,
    observedMax: 22,
    models: [{ model: 'icon_d2', mae: 0.9, bias: -0.2 }],
  };
}

function calibrationRecord(date: string, error = 1): CalibrationRecord {
  return { date, level: 'high', error, model: 'arome', issuedAt: 1 };
}

function rainRecord(date: string, probability = 0.4, wet?: boolean): RainRecord {
  return wet === undefined
    ? { date, probability, issuedAt: 1 }
    : { date, probability, issuedAt: 1, outcome: { wet, mm: wet ? 3 : 0, source: 'station' } };
}

describe('sauvegarde de l historique de fiabilite', () => {
  it('emporte le journal et les jours verifies de chaque lieu, dans le fichier', async () => {
    await recordJournal(LYON.id, journalEntry('2026-09-27'), NOW);
    await recordJournal('43.2965:5.3698', journalEntry('2026-09-26'), NOW);
    await setDataset(
      'calibration',
      LYON.id,
      [calibrationRecord('2026-09-27')],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );
    await setDataset(
      'rainCalibration',
      LYON.id,
      [rainRecord('2026-09-27', 0.4, true)],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );
    const backup = await collectBackup(NOW);
    expect(Object.keys(backup.journal).sort()).toEqual(['43.2965:5.3698', LYON.id]);
    expect(backup.calibration).toEqual({ [LYON.id]: [calibrationRecord('2026-09-27')] });
    expect(backup.rain).toEqual({ [LYON.id]: [rainRecord('2026-09-27', 0.4, true)] });
    expect(backup).toMatchObject({ app: BACKUP_APP, version: BACKUP_VERSION });
  });

  it('relit l historique, le compte, et lit sans le moindre ecart un fichier d avant', () => {
    const text = JSON.stringify({
      ...JSON.parse(fullBackupText()),
      journal: { [LYON.id]: [journalEntry('2026-09-27'), journalEntry('2026-09-26')] },
      calibration: { [LYON.id]: [calibrationRecord('2026-09-27')] },
      rain: { [LYON.id]: [rainRecord('2026-09-27', 0.4, true), rainRecord('2026-09-28')] },
    });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.backup.journal[LYON.id]).toHaveLength(2);
    expect(parsed.ok && parsed.backup.calibration[LYON.id]).toHaveLength(1);
    expect(parsed.ok && parsed.backup.rain[LYON.id]).toHaveLength(2);
    expect(parsed.ok && parsed.backup.dropped).toBe(0);
    expect(parsed.ok && summarizeBackup(parsed.backup)).toMatchObject({
      journalDays: 2,
      calibrationDays: 1,
      rainDays: 2,
    });

    // Un fichier d'avant l'historique n'a pas ces champs : rien n'est ecarte.
    const old = parseBackup(fullBackupText());
    expect(old.ok && old.backup.journal).toEqual({});
    expect(old.ok && old.backup.calibration).toEqual({});
    expect(old.ok && old.backup.rain).toEqual({});
    expect(old.ok && old.backup.dropped).toBe(0);
  });

  it('ecarte et compte ce qui est abime : cles qui ne sont pas des lieux, entrees illisibles, doublons', () => {
    const text = JSON.stringify({
      ...JSON.parse(fullBackupText()),
      journal: {
        [LYON.id]: [journalEntry('2026-09-27'), journalEntry('2026-09-27'), { date: 'x' }, null],
        'pas un lieu': [journalEntry('2026-09-26'), journalEntry('2026-09-25')],
        autre: 'texte',
      },
      calibration: {
        [LYON.id]: 'texte',
        '45.0:5.0': [calibrationRecord('2026-09-27'), { level: 'high' }],
      },
      rain: {
        [LYON.id]: [
          rainRecord('2026-09-27', 0.4),
          rainRecord('2026-09-27', 0.9),
          { ...rainRecord('2026-09-26'), probability: 4 },
          // Un jour « pluvieux » avec 0,2 mm : le fichier a ete modifie.
          { ...rainRecord('2026-09-25'), outcome: { wet: true, mm: 0.2, source: 'station' } },
        ],
        'pas un lieu': [rainRecord('2026-09-24')],
      },
    });
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      throw new Error('sauvegarde illisible');
    }
    expect(Object.keys(parsed.backup.journal)).toEqual([LYON.id]);
    expect(parsed.backup.journal[LYON.id]).toHaveLength(1);
    expect(Object.keys(parsed.backup.calibration)).toEqual(['45.0:5.0']);
    expect(parsed.backup.rain[LYON.id]?.map((r) => r.date)).toEqual(['2026-09-27']);
    // Journal : un doublon et deux illisibles, deux entrees d'une cle qui n'est pas un lieu, une valeur
    // qui n'est pas une liste. Confiance : une valeur qui n'est pas une liste, une entree illisible.
    // Pluie annoncee : un doublon, une probabilite hors de 0 a 1, une issue incoherente, un jour d'une cle
    // qui n'est pas un lieu.
    expect(parsed.backup.dropped).toBe(3 + 2 + 1 + 1 + 1 + 4);
  });

  it('refuse les cles dangereuses et plafonne le nombre de lieux', () => {
    const many = Object.fromEntries(
      Array.from({ length: 70 }, (_, i) => [
        `45.${String(1000 + i)}:5.0000`,
        [journalEntry('2026-09-27')],
      ]),
    );
    const text = `{"app":"${BACKUP_APP}","version":1,"journal":${JSON.stringify(many).replace(/^\{/, '{"__proto__":[],')}}`;
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      throw new Error('sauvegarde illisible');
    }
    expect(Object.keys(parsed.backup.journal)).toHaveLength(60);
    expect(Object.getPrototypeOf(parsed.backup.journal)).toBe(Object.prototype);
    // 10 lieux au-dela du plafond ; `__proto__` est une cle vide, sans entree a compter.
    expect(parsed.backup.dropped).toBe(10);
  });

  it('restaure l historique sur un autre appareil, en reunissant avec ce qu il a deja', async () => {
    await recordJournal(LYON.id, journalEntry('2026-09-27'), NOW);
    await recordJournal(LYON.id, journalEntry('2026-09-26'), NOW);
    await setDataset(
      'calibration',
      LYON.id,
      [calibrationRecord('2026-09-27', 0.5)],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );
    await setDataset(
      'rainCalibration',
      LYON.id,
      [rainRecord('2026-09-27', 0.2, true), rainRecord('2026-09-26', 0.7, false)],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );
    const text = JSON.stringify(await collectBackup(NOW));

    // Autre appareil : il a garde un jour de plus, et son propre bilan du 27.
    localStorage.clear();
    clearModelChoices();
    await deleteDbForTests();
    resetMemoryDatasetStore();
    await recordJournal(LYON.id, journalEntry('2026-09-28'), NOW);
    await recordJournal(LYON.id, journalEntry('2026-09-27', 'Station de cet appareil'), NOW);
    await setDataset(
      'calibration',
      LYON.id,
      [calibrationRecord('2026-09-27', 2)],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );
    await setDataset(
      'rainCalibration',
      LYON.id,
      [rainRecord('2026-09-27', 0.9, false)],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );

    const parsed = parseBackup(text);
    if (!parsed.ok) {
      throw new Error('sauvegarde illisible');
    }
    await restoreBackup(parsed.backup, NOW);

    const journal = await loadJournal(LYON.id);
    expect(journal.map((e) => e.date)).toEqual(['2026-09-28', '2026-09-27', '2026-09-26']);
    expect(journal[1]?.stationName).toBe('Station de cet appareil');
    expect((await loadCalibration(LYON.id)).map((r) => [r.date, r.error])).toEqual([
      ['2026-09-27', 2],
    ]);
    expect(Object.keys(await loadAllJournals())).toEqual([LYON.id]);
    expect(Object.keys(await loadAllCalibrations())).toEqual([LYON.id]);
    // Pluie annoncee : le jour de cet appareil l'emporte, celui que seule la sauvegarde a est ajoute.
    expect(
      (await loadRainRecords(LYON.id)).map((r) => [r.date, r.probability, r.outcome?.wet]),
    ).toEqual([
      ['2026-09-27', 0.9, false],
      ['2026-09-26', 0.7, false],
    ]);
    expect(Object.keys(await loadAllRainRecords())).toEqual([LYON.id]);
  });
});
