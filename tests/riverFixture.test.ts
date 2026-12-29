import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { emptyObservations, shiftedObservations, withoutStations } from './fixtures/river';

const probeRaw = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'live', 'hubeau-probe-lyon.json'),
  'utf8',
);
const probe = JSON.parse(probeRaw) as {
  readonly count: number;
  readonly data: readonly { readonly code_station: string; readonly date_obs: string }[];
};

// 10 h 27 locales le 28 septembre 2026 : l'horloge figee des essais de bout en bout.
const NOW = Date.parse('2026-09-28T08:27:00Z');
const MINUTE = 60_000;

describe('shiftedObservations', () => {
  it('place la mesure la plus recente a l age demande et garde les ecarts entre mesures', () => {
    const shifted = shiftedObservations(probe, NOW, 15);
    const times = shifted.data.map((row) => Date.parse(row.date_obs));
    expect(Math.max(...times)).toBe(NOW - 15 * MINUTE);
    const original = probe.data.map((row) => Date.parse(row.date_obs));
    const offset = (times[0] ?? 0) - (original[0] ?? 0);
    expect(times.map((time, index) => time - (original[index] ?? 0))).toEqual(
      times.map(() => offset),
    );
  });

  it('ne change ni les stations, ni les valeurs, ni les methodes', () => {
    const shifted = shiftedObservations(probe, NOW, 0);
    expect(shifted.data.map(({ date_obs: _date, ...rest }) => rest)).toEqual(
      probe.data.map(({ date_obs: _date, ...rest }) => rest),
    );
  });

  it('ecrit des dates a la seconde, avec un Z, comme le service', () => {
    for (const row of shiftedObservations(probe, NOW, 7).data) {
      expect(row.date_obs).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    }
  });

  it('rend telle quelle une reponse sans mesure datee', () => {
    expect(shiftedObservations(emptyObservations(), NOW, 5)).toEqual({ count: 0, data: [] });
    const undated = { data: [{ code_station: 'A' }, { code_station: 'B', date_obs: 'hier' }] };
    expect(shiftedObservations(undated, NOW, 5)).toEqual(undated);
    expect(shiftedObservations('texte', NOW, 5)).toBe('texte');
  });

  it('laisse en place une ligne sans date valide parmi des lignes datees', () => {
    const mixed = {
      data: [
        { code_station: 'A', date_obs: '2026-12-29T06:00:00Z' },
        { code_station: 'B', date_obs: 'hier' },
      ],
    };
    const shifted = shiftedObservations(mixed, NOW, 0);
    expect(shifted.data[0]?.date_obs).toBe('2026-09-28T08:27:00Z');
    expect(shifted.data[1]).toEqual({ code_station: 'B', date_obs: 'hier' });
  });
});

describe('withoutStations', () => {
  it('retire les lignes des stations nommees et recompte', () => {
    const saone = probe.data.filter((row) => row.code_station === 'U472002001').length;
    const without = withoutStations(probe, ['U472002001']);
    expect(without.data.some((row) => row.code_station === 'U472002001')).toBe(false);
    expect(without.data).toHaveLength(probe.data.length - saone);
    expect(without.count).toBe(without.data.length);
  });

  it('rend telle quelle une reponse qui n est pas une liste', () => {
    expect(withoutStations({ erreur: 1 }, ['A'])).toEqual({ erreur: 1 });
  });
});
