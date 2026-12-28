import { describe, expect, it, vi } from 'vitest';
import { ENSEMBLE_RAIN_DAY_MM } from './ensemble';
import {
  RAIN_CALIBRATION,
  isRainRecord,
  mergeRainRecords,
  outcomeFromReanalysis,
  outcomeFromStation,
  pruneRainRecords,
  rainAnnouncements,
  rainReliability,
  reanalysisWindow,
  settleRecords,
} from './rainCalibration';
import type { RainOutcome, RainRecord } from './rainCalibration';
import type { StationRecord } from './stationCheck';
import { addLocalDays, utcMsFromLocalIso } from './time';
import type { LocalIsoHour } from './types';

const HOUR = 60 * 60 * 1000;
const DATE = '2026-10-04';

/** Midi (Paris) d'un jour, epoch ms. */
function noon(date: string): number {
  return utcMsFromLocalIso(`${date}T12:00`);
}

function pad(hour: number): string {
  return String(hour).padStart(2, '0');
}

function repeat<T>(value: T, count: number): T[] {
  return Array.from({ length: count }, () => value);
}

/** Les heures d'un jour de station : `values[h]` est le cumul de l'heure h, null quand elle n'a rien mesure. */
function stationDay(date: string, values: readonly (number | null)[]): StationRecord[] {
  const none = { value: null, provenance: 'observed' } as const;
  return values.map((value, hour) => ({
    time: `${date}T${pad(hour)}:00` as LocalIsoHour,
    temperature: none,
    humidity: none,
    precipitation: { value, provenance: 'observed' },
    windSpeed: none,
    windDirection: none,
    windGust: none,
    pressure: none,
  }));
}

function reanalysisDay(date: string, values: readonly number[]): Map<LocalIsoHour, number> {
  return new Map(values.map((value, hour) => [`${date}T${pad(hour)}:00` as LocalIsoHour, value]));
}

const WET: RainOutcome = { wet: true, mm: 3, source: 'station' };
const DRY: RainOutcome = { wet: false, mm: 0, source: 'station' };

/** Un jour annonce, pas encore tranche. */
function pending(date: string, probability = 0.5, issuedAt = 1): RainRecord {
  return { date, probability, issuedAt };
}

/** Un jour annonce puis tranche. */
function settled(
  date: string,
  probability: number,
  wet: boolean,
  source: RainOutcome['source'] = 'station',
): RainRecord {
  return { date, probability, issuedAt: 1, outcome: { wet, mm: wet ? 3 : 0, source } };
}

/** Le n-ieme jour (a partir du 1er aout 2026), pour des listes de jours distincts. */
function dateOf(index: number): string {
  return addLocalDays('2026-08-01T12:00', index).slice(0, 10);
}

/** `count` jours annonces a `probability`, dont `wet` pluvieux (les premiers). */
function series(
  start: number,
  count: number,
  probability: number,
  wet: number,
  source: RainOutcome['source'] = 'station',
): RainRecord[] {
  return Array.from({ length: count }, (_, i) =>
    settled(dateOf(start + i), probability, i < wet, source),
  );
}

describe('seuils', () => {
  it('sont chiffres dans le domaine', () => {
    expect(RAIN_CALIBRATION).toEqual({
      maxDays: 365,
      wetDayMm: 1,
      minMembers: 10,
      stationMinHours: 20,
      reanalysisMinHours: 23,
      targetLeadHours: 24,
      leadToleranceHours: 12,
      reanalysisDelayDays: 6,
      expiryDays: 40,
      binEdges: [0.1, 0.3, 0.5, 0.7, 0.9],
      minDaysPerBin: 8,
      minDays: 30,
      minUncertainDays: 10,
      intervalZ: 1.96,
      verdictZ: 2,
    });
  });

  it('compte un jour pluvieux avec le seuil de la probabilite annoncee', () => {
    expect(RAIN_CALIBRATION.wetDayMm).toBe(ENSEMBLE_RAIN_DAY_MM);
  });
});

describe('rainAnnouncements', () => {
  const day = (date: string, rainProbability: number | null, memberCount = 51) => ({
    date,
    rainProbability,
    memberCount,
  });

  it('garde la probabilite annoncee vers 24 h avant midi du jour', () => {
    const issuedAt = noon(DATE) - 24 * HOUR;
    expect(rainAnnouncements({ days: [day(DATE, 0.4)], issuedAt })).toEqual([
      { date: DATE, probability: 0.4, issuedAt },
    ]);
  });

  it('ne garde que le jour a l echeance voulue : ni la veille, ni le surlendemain', () => {
    const issuedAt = noon('2026-10-05') - 24 * HOUR;
    const days = ['2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07'].map((d) => day(d, 0.5));
    expect(rainAnnouncements({ days, issuedAt }).map((record) => record.date)).toEqual([
      '2026-10-05',
    ]);
  });

  it('accepte l echeance a douze heures pres, pas au dela', () => {
    const count = (leadHours: number): number =>
      rainAnnouncements({ days: [day(DATE, 0.3)], issuedAt: noon(DATE) - leadHours * HOUR }).length;
    expect(count(12)).toBe(1);
    expect(count(36)).toBe(1);
    expect(count(11.9)).toBe(0);
    expect(count(36.1)).toBe(0);
  });

  it('saute un jour sans probabilite ou sans assez de membres, mais garde un zero', () => {
    const issuedAt = noon(DATE) - 24 * HOUR;
    expect(rainAnnouncements({ days: [day(DATE, null)], issuedAt })).toEqual([]);
    const few = day(DATE, 0.4, RAIN_CALIBRATION.minMembers - 1);
    expect(rainAnnouncements({ days: [few], issuedAt })).toEqual([]);
    const enough = day(DATE, 0.4, RAIN_CALIBRATION.minMembers);
    expect(rainAnnouncements({ days: [enough], issuedAt })).toHaveLength(1);
    expect(rainAnnouncements({ days: [day(DATE, 0)], issuedAt })).toEqual([
      { date: DATE, probability: 0, issuedAt },
    ]);
  });

  it('ecarte une probabilite hors de 0 a 1', () => {
    const issuedAt = noon(DATE) - 24 * HOUR;
    expect(rainAnnouncements({ days: [day(DATE, 1.2)], issuedAt })).toEqual([]);
    expect(rainAnnouncements({ days: [day(DATE, -0.1)], issuedAt })).toEqual([]);
    expect(rainAnnouncements({ days: [day(DATE, Number.NaN)], issuedAt })).toEqual([]);
  });
});

describe('outcomeFromStation', () => {
  it('tranche un jour pluvieux des que le cumul connu atteint 1 mm, meme avec des heures manquantes', () => {
    const records = stationDay(DATE, [...repeat(null, 6), 0.5, 0.75, ...repeat(null, 16)]);
    expect(outcomeFromStation(records, DATE)).toEqual({ wet: true, mm: 1.25, source: 'station' });
  });

  it('compte pluvieux un cumul d exactement 1 mm', () => {
    const records = stationDay(DATE, [0.25, 0.25, 0.25, 0.25, ...repeat(0, 20)]);
    expect(outcomeFromStation(records, DATE)).toEqual({ wet: true, mm: 1, source: 'station' });
  });

  it('compte pluvieux dix heures a 0,1 mm : 1 mm, pas 0,9999999999999999', () => {
    const records = stationDay(DATE, [...repeat(0.1, 10), ...repeat(0, 14)]);
    expect(outcomeFromStation(records, DATE)).toEqual({ wet: true, mm: 1, source: 'station' });
  });

  it('tranche un jour sec quand assez d heures sont mesurees', () => {
    const values = [...repeat(0, 19), 0.5, ...repeat(null, 4)];
    expect(outcomeFromStation(stationDay(DATE, values), DATE)).toEqual({
      wet: false,
      mm: 0.5,
      source: 'station',
    });
  });

  it('ne tranche pas un jour sec sur moins de 20 heures : une heure sans mesure n est pas un zero', () => {
    const values = [...repeat(0, 19), ...repeat(null, 5)];
    expect(outcomeFromStation(stationDay(DATE, values), DATE)).toBeNull();
    expect(outcomeFromStation(stationDay(DATE, repeat(null, 24)), DATE)).toBeNull();
    expect(outcomeFromStation([], DATE)).toBeNull();
  });

  it('ignore les heures d un autre jour', () => {
    const records = [
      ...stationDay('2026-10-03', repeat(5, 24)),
      ...stationDay(DATE, repeat(0, 24)),
    ];
    expect(outcomeFromStation(records, DATE)).toEqual({ wet: false, mm: 0, source: 'station' });
  });

  it('compte une heure une seule fois', () => {
    const hours = stationDay(DATE, [0.25, 0.25, 0.25, 0.25, ...repeat(0, 20)]);
    expect(outcomeFromStation([...hours, ...hours], DATE)).toEqual({
      wet: true,
      mm: 1,
      source: 'station',
    });
  });
});

describe('outcomeFromReanalysis', () => {
  it('tranche un jour sec : cumul sous 1 mm sur la journee', () => {
    const hourly = reanalysisDay(DATE, [...repeat(0, 23), 0.5]);
    expect(outcomeFromReanalysis(hourly, DATE)).toEqual({
      wet: false,
      mm: 0.5,
      source: 'reanalysis',
    });
  });

  it('tranche un jour pluvieux des 1 mm', () => {
    const hourly = reanalysisDay(DATE, [...repeat(0, 23), 1]);
    expect(outcomeFromReanalysis(hourly, DATE)).toEqual({ wet: true, mm: 1, source: 'reanalysis' });
  });

  it('ne tranche pas un jour sec sur moins de 23 heures, mais accepte un jour de 23 heures', () => {
    expect(outcomeFromReanalysis(reanalysisDay(DATE, repeat(0, 22)), DATE)).toBeNull();
    expect(outcomeFromReanalysis(reanalysisDay(DATE, repeat(0, 23)), DATE)).toEqual({
      wet: false,
      mm: 0,
      source: 'reanalysis',
    });
  });

  it('tranche un jour pluvieux meme incomplet : le cumul connu est un minimum', () => {
    expect(outcomeFromReanalysis(reanalysisDay(DATE, [2]), DATE)).toEqual({
      wet: true,
      mm: 2,
      source: 'reanalysis',
    });
  });

  it('ignore les heures d un autre jour et une serie vide', () => {
    expect(outcomeFromReanalysis(reanalysisDay('2026-10-03', repeat(0, 24)), DATE)).toBeNull();
    expect(outcomeFromReanalysis(new Map(), DATE)).toBeNull();
  });
});

describe('settleRecords', () => {
  it('rend le jour tranche avec son issue, et laisse en attente celui que rien ne tranche', () => {
    const records = [pending('2026-10-04'), pending('2026-10-03')];
    const result = settleRecords(records, '2026-10-05', (date) =>
      date === '2026-10-04' ? WET : null,
    );
    expect(result).toEqual([{ ...pending('2026-10-04'), outcome: WET }, pending('2026-10-03')]);
  });

  it('ne touche pas un jour deja tranche', () => {
    const done = { ...pending('2026-10-04'), outcome: WET };
    const outcomeOf = vi.fn(() => DRY);
    const records = [done];
    expect(settleRecords(records, '2026-10-05', outcomeOf)).toBe(records);
    expect(outcomeOf).not.toHaveBeenCalled();
  });

  it('ne tranche pas un jour qui n est pas fini', () => {
    const outcomeOf = vi.fn(() => WET);
    const records = [pending('2026-10-05'), pending('2026-10-06')];
    expect(settleRecords(records, '2026-10-05', outcomeOf)).toBe(records);
    expect(outcomeOf).not.toHaveBeenCalled();
  });

  it('rend la meme liste quand rien n est tranche', () => {
    const records = [pending('2026-10-03')];
    expect(settleRecords(records, '2026-10-05', () => null)).toBe(records);
  });
});

describe('reanalysisWindow', () => {
  it('rend null quand aucun jour en attente n a encore de reanalyse', () => {
    expect(reanalysisWindow([], '2026-10-20')).toBeNull();
    expect(reanalysisWindow([pending('2026-10-15')], '2026-10-20')).toBeNull();
    expect(reanalysisWindow([{ ...pending('2026-10-10'), outcome: WET }], '2026-10-20')).toBeNull();
  });

  it('couvre du plus ancien jour en attente au plus recent qu une reanalyse peut trancher', () => {
    const records = [
      pending('2026-10-16'),
      pending('2026-10-14'),
      { ...pending('2026-10-10'), outcome: WET },
      pending('2026-09-30'),
    ];
    // Six jours avant le 20 octobre : le 14 est le dernier jour que la reanalyse publie.
    expect(reanalysisWindow(records, '2026-10-20')).toEqual({
      startDate: '2026-09-30',
      endDate: '2026-10-14',
    });
  });
});

describe('isRainRecord', () => {
  it('lit un jour annonce, tranche ou non', () => {
    expect(isRainRecord(pending(DATE, 0.4))).toBe(true);
    expect(isRainRecord(settled(DATE, 0.4, true, 'reanalysis'))).toBe(true);
    expect(isRainRecord(pending(DATE, 0))).toBe(true);
    expect(isRainRecord(pending(DATE, 1))).toBe(true);
  });

  it('refuse ce qui n est pas un jour lisible', () => {
    expect(isRainRecord(null)).toBe(false);
    expect(isRainRecord('x')).toBe(false);
    expect(isRainRecord({ ...pending(DATE), date: '4 octobre' })).toBe(false);
    expect(isRainRecord({ ...pending(DATE), probability: 1.5 })).toBe(false);
    expect(isRainRecord({ ...pending(DATE), probability: -0.1 })).toBe(false);
    expect(isRainRecord({ ...pending(DATE), probability: Number.NaN })).toBe(false);
    expect(isRainRecord({ ...pending(DATE), probability: '0.4' })).toBe(false);
    expect(isRainRecord({ ...pending(DATE), issuedAt: Number.POSITIVE_INFINITY })).toBe(false);
    expect(isRainRecord({ ...pending(DATE), issuedAt: '1' })).toBe(false);
  });

  it('refuse une issue illisible ou incoherente avec son cumul', () => {
    const base = pending(DATE);
    expect(isRainRecord({ ...base, outcome: 'pluie' })).toBe(false);
    expect(isRainRecord({ ...base, outcome: null })).toBe(false);
    expect(isRainRecord({ ...base, outcome: { wet: true, mm: 3, source: 'satellite' } })).toBe(
      false,
    );
    expect(isRainRecord({ ...base, outcome: { wet: 'oui', mm: 3, source: 'station' } })).toBe(
      false,
    );
    expect(isRainRecord({ ...base, outcome: { wet: true, mm: -1, source: 'station' } })).toBe(
      false,
    );
    expect(
      isRainRecord({ ...base, outcome: { wet: true, mm: Number.NaN, source: 'station' } }),
    ).toBe(false);
    // Un jour « pluvieux » avec 0,2 mm, ou « sec » avec 4 mm : le fichier a ete modifie.
    expect(isRainRecord({ ...base, outcome: { wet: true, mm: 0.2, source: 'station' } })).toBe(
      false,
    );
    expect(isRainRecord({ ...base, outcome: { wet: false, mm: 4, source: 'station' } })).toBe(
      false,
    );
  });
});

describe('mergeRainRecords', () => {
  it('reunit les deux listes, un jour une seule fois, du plus recent au plus ancien', () => {
    const merged = mergeRainRecords(
      [pending('2026-10-02'), pending('2026-10-04')],
      [pending('2026-10-03'), pending('2026-10-04')],
    );
    expect(merged.map((record) => record.date)).toEqual(['2026-10-04', '2026-10-03', '2026-10-02']);
  });

  it('garde la plus recente de 365 jours au plus', () => {
    const many = Array.from({ length: RAIN_CALIBRATION.maxDays + 5 }, (_, i) => pending(dateOf(i)));
    const merged = mergeRainRecords(many, []);
    expect(merged).toHaveLength(RAIN_CALIBRATION.maxDays);
    expect(merged[0]?.date).toBe(dateOf(RAIN_CALIBRATION.maxDays + 4));
  });

  it('garde le jour tranche plutot que le jour en attente, quelle que soit la liste', () => {
    const done = settled(DATE, 0.3, true);
    expect(mergeRainRecords([pending(DATE)], [done])).toEqual([done]);
    expect(mergeRainRecords([done], [pending(DATE)])).toEqual([done]);
  });

  it('garde celui de l appareil quand les deux jours sont tranches', () => {
    const device = settled(DATE, 0.3, true);
    const backup = settled(DATE, 0.9, false, 'reanalysis');
    expect(mergeRainRecords([device], [backup])).toEqual([device]);
  });

  it('garde l annonce la plus proche de 24 h avant midi quand les deux jours sont en attente', () => {
    const near = pending(DATE, 0.4, noon(DATE) - 25 * HOUR);
    const far = pending(DATE, 0.9, noon(DATE) - 34 * HOUR);
    expect(mergeRainRecords([far], [near])).toEqual([near]);
    expect(mergeRainRecords([near], [far])).toEqual([near]);
  });

  it('garde celui de l appareil a egalite', () => {
    const device = pending(DATE, 0.4, noon(DATE) - 20 * HOUR);
    const backup = pending(DATE, 0.8, noon(DATE) - 28 * HOUR);
    expect(mergeRainRecords([device], [backup])).toEqual([device]);
  });

  it('ecarte les enregistrements illisibles et ce qui n est pas une liste', () => {
    const valid = pending(DATE);
    expect(mergeRainRecords([null, { date: 'x' }, valid], 'pas une liste')).toEqual([valid]);
    expect(mergeRainRecords(undefined, null)).toEqual([]);
  });
});

describe('pruneRainRecords', () => {
  it('abandonne un jour jamais tranche au bout de 40 jours, jamais un jour tranche', () => {
    const records = [
      pending('2026-09-10'),
      pending('2026-09-09'),
      settled('2026-01-01', 0.5, false),
    ];
    // Du 10 septembre au 20 octobre : 40 jours, encore gardes ; le 9 : 41 jours.
    expect(pruneRainRecords(records, '2026-10-20').map((record) => record.date)).toEqual([
      '2026-09-10',
      '2026-01-01',
    ]);
  });

  it('rend la meme liste quand rien n est abandonne', () => {
    const records = [pending('2026-10-04')];
    expect(pruneRainRecords(records, '2026-10-20')).toBe(records);
  });
});

describe('rainReliability', () => {
  it('rend null sans aucun jour', () => {
    expect(rainReliability([])).toBeNull();
  });

  it('compte les jours tranches, ceux en attente et ceux tranches par la reanalyse', () => {
    const summary = rainReliability([
      pending('2026-10-05'),
      settled('2026-10-04', 0.4, true),
      settled('2026-10-03', 0.2, false, 'reanalysis'),
      settled('2026-10-01', 0.9, true, 'reanalysis'),
    ]);
    expect(summary).toMatchObject({
      days: 3,
      pending: 1,
      estimatedDays: 2,
      from: '2026-10-01',
      to: '2026-10-04',
      wetDays: 2,
    });
    expect(summary?.expectedWetDays).toBeCloseTo(1.5, 10);
  });

  it('ne tranche rien et le dit quand aucun jour n est encore tranche', () => {
    const summary = rainReliability([pending('2026-10-05')]);
    expect(summary).toMatchObject({
      days: 0,
      pending: 1,
      from: null,
      to: null,
      verdict: 'collecting',
    });
    expect(summary?.bins.every((bin) => bin.status === 'empty')).toBe(true);
  });

  it('range chaque probabilite dans sa tranche, la borne haute dans la tranche du dessus', () => {
    const probabilities = [0, 0.099, 0.1, 0.29, 0.3, 0.5, 0.7, 0.9, 1];
    const records = probabilities.map((p, i) => settled(dateOf(i), p, false));
    const bins = rainReliability(records)?.bins ?? [];
    expect(bins.map((bin) => [bin.from, bin.to, bin.days])).toEqual([
      [0, 0.1, 2],
      [0.1, 0.3, 2],
      [0.3, 0.5, 1],
      [0.5, 0.7, 1],
      [0.7, 0.9, 1],
      [0.9, 1, 2],
    ]);
  });

  it('dit la probabilite annoncee en moyenne et la part de jours pluvieux de chaque tranche', () => {
    const records = [
      settled(dateOf(0), 0.5, true),
      settled(dateOf(1), 0.6, false),
      settled(dateOf(2), 0.6, true, 'reanalysis'),
    ];
    const bin = rainReliability(records)?.bins[3];
    expect(bin?.days).toBe(3);
    expect(bin?.wetDays).toBe(2);
    expect(bin?.announced).toBeCloseTo(0.5666666667, 8);
    expect(bin?.observed).toBeCloseTo(2 / 3, 10);
    expect(bin?.estimatedDays).toBe(1);
  });

  it('laisse vide une tranche sans jour : ni probabilite ni part inventee', () => {
    const bin = rainReliability([settled(dateOf(0), 0.05, false)])?.bins[3];
    expect(bin).toMatchObject({
      days: 0,
      wetDays: 0,
      announced: null,
      observed: null,
      estimatedDays: 0,
      status: 'empty',
    });
  });

  describe('lecture d une tranche', () => {
    // Dix jours annonces a 60 % : la part observee est jugee face a son intervalle de confiance.
    const bin = (wet: number, count = 10) =>
      rainReliability(series(0, count, 0.6, wet))?.bins[3]?.status;

    it('reste en collecte sous 8 jours, quoi qu il soit arrive', () => {
      expect(bin(0, 7)).toBe('collecting');
      expect(bin(7, 7)).toBe('collecting');
    });

    it('conclut des 8 jours', () => {
      expect(bin(0, 8)).toBe('drier');
    });

    it('dit coherente une part observee dont l intervalle contient la probabilite annoncee', () => {
      expect(bin(6)).toBe('consistent');
      expect(bin(4)).toBe('consistent');
    });

    it('dit qu il a plu plus souvent qu annonce quand la part observee est nettement au dessus', () => {
      expect(bin(10)).toBe('wetter');
    });

    it('dit qu il a plu moins souvent qu annonce quand la part observee est nettement au dessous', () => {
      expect(bin(0)).toBe('drier');
    });
  });

  describe('verdict d ensemble', () => {
    // 40 jours annonces a 50 % : attendu 20 jours pluvieux, ecart type de racine de 10.
    const verdict = (wet: number, count = 40, probability = 0.5) =>
      rainReliability(series(0, count, probability, wet))?.verdict;

    it('reste en collecte sous 30 jours', () => {
      expect(verdict(14, 29)).toBe('collecting');
    });

    it('reste en collecte sans assez de jours incertains, meme avec beaucoup de jours', () => {
      // 40 jours annonces a 5 % : presque rien n'y est incertain.
      expect(verdict(2, 40, 0.05)).toBe('collecting');
      const nine = [...series(0, 9, 0.5, 4), ...series(9, 21, 0.05, 1)];
      expect(rainReliability(nine)?.verdict).toBe('collecting');
      const ten = [...series(0, 10, 0.5, 5), ...series(10, 20, 0.05, 1)];
      expect(rainReliability(ten)?.verdict).toBe('consistent');
    });

    it('dit coherent un total de jours pluvieux proche de l attendu', () => {
      expect(verdict(20)).toBe('consistent');
      expect(verdict(26)).toBe('consistent');
      expect(verdict(14)).toBe('consistent');
    });

    it('dit qu il a plu plus souvent qu annonce quand l ecart depasse deux ecarts types', () => {
      expect(verdict(27)).toBe('wetter');
    });

    it('dit qu il a plu moins souvent qu annonce quand l ecart depasse deux ecarts types', () => {
      expect(verdict(13)).toBe('drier');
    });

    it('rend le nombre de jours incertains qu il a fallu', () => {
      const summary = rainReliability([...series(0, 10, 0.5, 5), ...series(10, 20, 0.05, 1)]);
      expect(summary?.uncertainDays).toBe(10);
      expect(summary?.days).toBe(30);
    });
  });
});
