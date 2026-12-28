import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RainOutcome, RainRecord } from '../../domain/rainCalibration';
import type { StationRecord } from '../../domain/stationCheck';
import { utcMsFromLocalIso } from '../../domain/time';
import type { LocalIsoHour } from '../../domain/types';
import { getDataset, resetMemoryDatasetStore, setDataset } from './datasetStore';
import { deleteDbForTests } from './db';
import {
  loadAllRainRecords,
  loadRainRecords,
  pendingRainWindow,
  recordRainAnnouncements,
  restoreRainRecords,
  settleRainFromReanalysis,
  settleRainFromStation,
} from './rainCalibrationStore';

// 9 h a Paris le 5 octobre 2026.
const NOW = new Date('2026-10-05T07:00:00Z');
const HOUR = 60 * 60 * 1000;

function noon(date: string): number {
  return utcMsFromLocalIso(`${date}T12:00`);
}

function day(date: string, rainProbability: number | null, memberCount = 51) {
  return { date, rainProbability, memberCount };
}

function pending(date: string, probability = 0.5, issuedAt = noon(date) - 24 * HOUR): RainRecord {
  return { date, probability, issuedAt };
}

function done(date: string, probability: number, wet: boolean): RainRecord {
  const outcome: RainOutcome = { wet, mm: wet ? 3 : 0, source: 'station' };
  return { date, probability, issuedAt: noon(date) - 24 * HOUR, outcome };
}

function stationDay(date: string, values: readonly (number | null)[]): StationRecord[] {
  const none = { value: null, provenance: 'observed' } as const;
  return values.map((value, hour) => ({
    time: `${date}T${String(hour).padStart(2, '0')}:00` as LocalIsoHour,
    temperature: none,
    humidity: none,
    precipitation: { value, provenance: 'observed' },
    windSpeed: none,
    windDirection: none,
    windGust: none,
    pressure: none,
  }));
}

async function seed(placeId: string, records: readonly unknown[]): Promise<void> {
  await setDataset('rainCalibration', placeId, records, NOW.getTime(), NOW.getTime() + HOUR);
}

beforeEach(async () => {
  resetMemoryDatasetStore();
  await deleteDbForTests();
});
afterEach(() => resetMemoryDatasetStore());

describe('rainCalibrationStore', () => {
  it('rend rien pour un lieu sans jour annonce', async () => {
    expect(await loadRainRecords('lyon')).toEqual([]);
  });

  it('ecarte un enregistrement abime sans casser', async () => {
    await seed('lyon', [{ date: 'x' }, null, pending('2026-10-03')]);
    expect((await loadRainRecords('lyon')).map((record) => record.date)).toEqual(['2026-10-03']);
    await setDataset(
      'rainCalibration',
      'lyon',
      'pas une liste',
      NOW.getTime(),
      NOW.getTime() + HOUR,
    );
    expect(await loadRainRecords('lyon')).toEqual([]);
  });
});

describe('rainCalibrationStore, annonces', () => {
  // Lue le 4 octobre a midi : 24 h avant midi du 5.
  const issuedAt = noon('2026-10-05') - 24 * HOUR;

  it('garde la probabilite annoncee a l echeance voulue, par lieu', async () => {
    const records = await recordRainAnnouncements(
      'lyon',
      [day('2026-10-05', 0.4), day('2026-10-06', 0.9)],
      issuedAt,
      NOW,
    );
    expect(records).toEqual([{ date: '2026-10-05', probability: 0.4, issuedAt }]);
    expect(await loadRainRecords('lyon')).toEqual(records);
    expect(await loadRainRecords('brest')).toEqual([]);
  });

  it('n ecrit rien quand aucun jour n est a l echeance voulue', async () => {
    const records = await recordRainAnnouncements('lyon', [day('2026-10-08', 0.9)], issuedAt, NOW);
    expect(records).toEqual([]);
    expect(await getDataset('rainCalibration', 'lyon')).toBeNull();
  });

  it('ne reecrit rien quand l annonce est deja gardee', async () => {
    await recordRainAnnouncements('lyon', [day('2026-10-05', 0.4)], issuedAt, NOW);
    const later = new Date(NOW.getTime() + HOUR);
    await recordRainAnnouncements('lyon', [day('2026-10-05', 0.4)], issuedAt, later);
    expect((await getDataset('rainCalibration', 'lyon'))?.storedAt).toBe(NOW.getTime());
  });

  it('remplace une annonce par une autre plus proche de 24 h, jamais l inverse', async () => {
    const far = noon('2026-10-05') - 34 * HOUR;
    await recordRainAnnouncements('lyon', [day('2026-10-05', 0.9)], far, NOW);
    expect((await loadRainRecords('lyon'))[0]?.probability).toBe(0.9);
    await recordRainAnnouncements('lyon', [day('2026-10-05', 0.4)], issuedAt, NOW);
    expect((await loadRainRecords('lyon'))[0]?.probability).toBe(0.4);
    await recordRainAnnouncements('lyon', [day('2026-10-05', 0.9)], far, NOW);
    expect((await loadRainRecords('lyon'))[0]?.probability).toBe(0.4);
  });

  it('ne change jamais un jour deja tranche', async () => {
    await seed('lyon', [done('2026-10-05', 0.7, true)]);
    await recordRainAnnouncements('lyon', [day('2026-10-05', 0.1)], issuedAt, NOW);
    expect((await loadRainRecords('lyon'))[0]?.probability).toBe(0.7);
  });
});

describe('rainCalibrationStore, station', () => {
  it('tranche le jour fini d apres la station, et laisse celui du jour en attente', async () => {
    await seed('lyon', [pending('2026-10-05'), pending('2026-10-04')]);
    const records = await settleRainFromStation(
      'lyon',
      stationDay('2026-10-04', [...Array<number>(10).fill(0), 2, 1, ...Array<number>(12).fill(0)]),
      NOW,
    );
    expect(records.map((record) => [record.date, record.outcome?.wet])).toEqual([
      ['2026-10-05', undefined],
      ['2026-10-04', true],
    ]);
    expect((await loadRainRecords('lyon'))[1]?.outcome).toEqual({
      wet: true,
      mm: 3,
      source: 'station',
    });
  });

  it('ne tranche pas un jour sec que la station a trop peu mesure', async () => {
    await seed('lyon', [pending('2026-10-04')]);
    const few = stationDay('2026-10-04', [
      ...Array<number>(6).fill(0),
      ...Array<null>(18).fill(null),
    ]);
    const records = await settleRainFromStation('lyon', few, NOW);
    expect(records[0]?.outcome).toBeUndefined();
  });

  it('abandonne un jour que rien n a tranche en quarante jours, jamais un jour tranche', async () => {
    await seed('lyon', [
      pending('2026-10-04'),
      pending('2026-08-01'),
      done('2026-01-10', 0.3, false),
    ]);
    const records = await settleRainFromStation(
      'lyon',
      stationDay('2026-10-04', Array<number>(24).fill(0)),
      NOW,
    );
    expect(records.map((record) => record.date)).toEqual(['2026-10-04', '2026-01-10']);
    expect((await loadRainRecords('lyon')).map((record) => record.date)).toEqual([
      '2026-10-04',
      '2026-01-10',
    ]);
  });

  it('ne reecrit rien quand la station ne tranche rien', async () => {
    await seed('lyon', [pending('2026-10-04')]);
    await settleRainFromStation('lyon', [], new Date(NOW.getTime() + HOUR));
    expect((await getDataset('rainCalibration', 'lyon'))?.storedAt).toBe(NOW.getTime());
  });
});

describe('rainCalibrationStore, reanalyse', () => {
  it('dit la fenetre a demander, ou null quand rien n attend', async () => {
    expect(await pendingRainWindow('lyon', NOW)).toBeNull();
    await seed('lyon', [pending('2026-10-04'), pending('2026-09-20'), pending('2026-09-25')]);
    // Six jours avant le 5 octobre : le 29 septembre. Le 4 octobre attend encore.
    expect(await pendingRainWindow('lyon', NOW)).toEqual({
      startDate: '2026-09-20',
      endDate: '2026-09-25',
    });
  });

  it('tranche d apres la reanalyse, et le dit : une estimation, pas une mesure', async () => {
    await seed('lyon', [pending('2026-09-25'), pending('2026-09-26')]);
    const hourly = new Map<LocalIsoHour, number>();
    for (let hour = 0; hour < 24; hour += 1) {
      const time = (date: string) => `${date}T${String(hour).padStart(2, '0')}:00` as LocalIsoHour;
      hourly.set(time('2026-09-25'), hour === 15 ? 2.5 : 0);
      hourly.set(time('2026-09-26'), 0);
    }
    const records = await settleRainFromReanalysis('lyon', hourly, NOW);
    expect(records.map((record) => record.outcome)).toEqual([
      { wet: false, mm: 0, source: 'reanalysis' },
      { wet: true, mm: 2.5, source: 'reanalysis' },
    ]);
  });

  it('ne change pas un jour deja tranche par la station', async () => {
    await seed('lyon', [done('2026-09-25', 0.5, true)]);
    const hourly = new Map<LocalIsoHour, number>();
    for (let hour = 0; hour < 24; hour += 1) {
      hourly.set(`2026-09-25T${String(hour).padStart(2, '0')}:00` as LocalIsoHour, 0);
    }
    const records = await settleRainFromReanalysis('lyon', hourly, NOW);
    expect(records[0]?.outcome).toEqual({ wet: true, mm: 3, source: 'station' });
  });
});

describe('rainCalibrationStore, sauvegarde', () => {
  it('rend les jours de chaque lieu qui en a, sans les lieux vides ou illisibles', async () => {
    await seed('lyon', [done('2026-10-03', 0.4, true), pending('2026-10-04')]);
    await seed('vide', []);
    await setDataset(
      'rainCalibration',
      'abime',
      'pas une liste',
      NOW.getTime(),
      NOW.getTime() + HOUR,
    );
    const all = await loadAllRainRecords();
    expect(Object.keys(all)).toEqual(['lyon']);
    expect(all.lyon?.map((record) => record.date)).toEqual(['2026-10-04', '2026-10-03']);
  });

  it('restaure en reunissant avec l historique de l appareil, qui l emporte un meme jour', async () => {
    await seed('lyon', [done('2026-10-03', 0.4, true)]);
    await restoreRainRecords(
      {
        lyon: [done('2026-10-03', 0.9, false), done('2026-10-01', 0.2, false)],
        brest: [done('2026-09-30', 0.6, true)],
      },
      NOW,
    );
    expect(
      (await loadRainRecords('lyon')).map((record) => [record.date, record.probability]),
    ).toEqual([
      ['2026-10-03', 0.4],
      ['2026-10-01', 0.2],
    ]);
    expect((await loadRainRecords('brest')).map((record) => record.date)).toEqual(['2026-09-30']);
  });

  it('ne restaure pas un jour annonce qu aucune issue n a tranche depuis quarante jours', async () => {
    await restoreRainRecords({ lyon: [pending('2026-08-01'), pending('2026-10-04')] }, NOW);
    expect((await loadRainRecords('lyon')).map((record) => record.date)).toEqual(['2026-10-04']);
  });

  it('ne laisse rien pour un lieu sans enregistrement lisible', async () => {
    await restoreRainRecords({ lyon: [] }, NOW);
    expect(await getDataset('rainCalibration', 'lyon')).toBeNull();
  });
});
