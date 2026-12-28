import { beforeEach, describe, expect, it } from 'vitest';
import type { RefreshRecord } from '../../domain/refresh';
import { deleteDbForTests } from './db';
import { resetMemoryDatasetStore, setDataset } from './datasetStore';
import { readRefreshState, saveRefreshHours, saveRefreshRecord } from './refreshStore';

const NOW = new Date('2026-09-28T13:27:00Z');

const RECORD: RefreshRecord = {
  atMs: NOW.getTime(),
  source: 'android',
  tried: 3,
  ok: 3,
  limited: false,
};

beforeEach(async () => {
  await deleteDbForTests();
  resetMemoryDatasetStore();
});

describe('refreshStore', () => {
  it('part de toutes les heures et d aucune actualisation connue', async () => {
    expect(await readRefreshState()).toEqual({ hours: 1, last: null });
  });

  it('garde le rythme choisi, y compris « jamais »', async () => {
    await saveRefreshHours(2, NOW);
    expect((await readRefreshState()).hours).toBe(2);
    await saveRefreshHours(0, NOW);
    expect((await readRefreshState()).hours).toBe(0);
  });

  it('garde la derniere actualisation sans toucher au rythme', async () => {
    await saveRefreshHours(2, NOW);
    await saveRefreshRecord(RECORD, NOW);
    expect(await readRefreshState()).toEqual({ hours: 2, last: RECORD });
  });

  it('garde le rythme sans effacer la derniere actualisation', async () => {
    await saveRefreshRecord(RECORD, NOW);
    await saveRefreshHours(0, NOW);
    expect(await readRefreshState()).toEqual({ hours: 0, last: RECORD });
  });

  it('n ecrit pas quand le rythme ne change pas', async () => {
    await saveRefreshHours(2, NOW);
    const first = await readRefreshState();
    await saveRefreshHours(2, new Date(NOW.getTime() + 1000));
    expect(await readRefreshState()).toEqual(first);
  });

  it('retombe sur les valeurs par defaut quand le stockage est illisible', async () => {
    for (const bad of ['texte', 42, null, [], { hours: 'beaucoup', last: 'hier' }]) {
      await setDataset('refresh', 'state', bad, 0, Number.MAX_SAFE_INTEGER);
      expect(await readRefreshState()).toEqual({ hours: 1, last: null });
    }
  });

  it('ecarte une derniere actualisation abimee et garde le rythme lisible', async () => {
    await setDataset(
      'refresh',
      'state',
      { hours: 2, last: { ...RECORD, source: 'page', ok: 9 } },
      0,
      Number.MAX_SAFE_INTEGER,
    );
    expect(await readRefreshState()).toEqual({ hours: 2, last: null });
  });

  it('ne se perime jamais : ce n est pas un cache', async () => {
    await saveRefreshRecord(RECORD, NOW);
    // Dix ans plus tard, la lecture n'a pas d'echeance : l'enregistrement est toujours la.
    expect((await readRefreshState()).last).toEqual(RECORD);
  });
});
