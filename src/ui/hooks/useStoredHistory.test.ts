import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setDataset } from '../../data/cache/datasetStore';
import { deleteDbForTests } from '../../data/cache/db';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { recordJournal } from '../../data/cache/journalStore';
import { recordRainAnnouncements } from '../../data/cache/rainCalibrationStore';
import type { CalibrationRecord } from '../../domain/calibration';
import type { JournalEntry } from '../../domain/journal';
import { useCalibration, useJournal, useRainRecords } from './useStoredHistory';

const NOW = new Date('2026-09-29T08:00:00Z');

function entry(date: string): JournalEntry {
  return {
    date,
    stationName: 'Lyon / Bron',
    hours: 24,
    observedMin: 11,
    observedMax: 22,
    models: [{ model: 'icon_d2', mae: 0.9, bias: -0.2 }],
  };
}

function record(date: string): CalibrationRecord {
  return { date, level: 'high', error: 1, model: 'arome', issuedAt: 1 };
}

beforeEach(async () => {
  resetMemoryDatasetStore();
  await deleteDbForTests();
});

describe('useJournal', () => {
  it('rend null le temps de lire, puis le journal du lieu, le même objet d’un rendu à l’autre', async () => {
    // Un objet neuf à chaque rendu relancerait les effets qui en dépendent (graphiques, bilans).
    await recordJournal('lyon', entry('2026-09-28'), NOW);
    const { result, rerender } = renderHook(() => useJournal('lyon', 'a'));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    const loaded = result.current;
    expect(loaded?.map((e) => e.date)).toEqual(['2026-09-28']);
    rerender();
    expect(result.current).toBe(loaded);
  });

  it('relit quand la clé de rafraîchissement change, sans repasser par null', async () => {
    await recordJournal('lyon', entry('2026-09-27'), NOW);
    const { result, rerender } = renderHook(({ key }) => useJournal('lyon', key), {
      initialProps: { key: 'a' },
    });
    await waitFor(() => expect(result.current?.length).toBe(1));
    await recordJournal('lyon', entry('2026-09-28'), NOW);
    rerender({ key: 'b' });
    // Le journal déjà lu reste affiché pendant la relecture : pas de clignotement.
    expect(result.current).not.toBeNull();
    await waitFor(() => expect(result.current?.length).toBe(2));
  });

  it('ne montre jamais le journal d’un autre lieu', async () => {
    await recordJournal('lyon', entry('2026-09-28'), NOW);
    const { result, rerender } = renderHook(({ id }) => useJournal(id, 'a'), {
      initialProps: { id: 'lyon' },
    });
    await waitFor(() => expect(result.current?.length).toBe(1));
    rerender({ id: 'brest' });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual([]));
  });
});

describe('useCalibration', () => {
  it('rend les jours vérifiés du lieu, ou une liste vide quand il n’y en a pas', async () => {
    await setDataset(
      'calibration',
      'lyon',
      [record('2026-09-28')],
      NOW.getTime(),
      NOW.getTime() + 1000,
    );
    const { result } = renderHook(() => useCalibration('lyon', 'a'));
    await waitFor(() => expect(result.current?.map((r) => r.date)).toEqual(['2026-09-28']));
    const empty = renderHook(() => useCalibration('brest', 'a'));
    await waitFor(() => expect(empty.result.current).toEqual([]));
  });
});

describe('useRainRecords', () => {
  it('rend les jours annonces du lieu, ou une liste vide, sans jamais montrer ceux d un autre lieu', async () => {
    // Le 30 septembre a midi (heure de Paris) est a 24 h de cette lecture.
    const issuedAt = Date.parse('2026-09-29T10:00:00Z');
    await recordRainAnnouncements(
      'lyon',
      [{ date: '2026-09-30', rainProbability: 0.6, memberCount: 51 }],
      issuedAt,
      NOW,
    );
    const { result, rerender } = renderHook(({ id }) => useRainRecords(id, 'a'), {
      initialProps: { id: 'lyon' },
    });
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(result.current).toEqual([{ date: '2026-09-30', probability: 0.6, issuedAt }]),
    );
    const loaded = result.current;
    rerender({ id: 'lyon' });
    expect(result.current).toBe(loaded);
    rerender({ id: 'brest' });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual([]));
  });
});
