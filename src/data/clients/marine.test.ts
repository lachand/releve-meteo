import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import dunkerque from '../../../tests/fixtures/live/marine-dunkerque.json';
import marseille from '../../../tests/fixtures/live/marine-marseille.json';
import { server } from '../../../tests/msw';
import { buildMarineUrl, fetchMarine, mapMarine } from './marine';

const EMPTY = {
  wavePeriod: [],
  waveDirection: [],
  swellHeight: [],
  swellPeriod: [],
  swellDirection: [],
  windWaveHeight: [],
  windWavePeriod: [],
  windWaveDirection: [],
  seaTemperature: [],
  seaLevel: [],
};

describe('marine', () => {
  it('demande les vagues, la houle, le clapot, la température de l’eau et le niveau de la mer sur trois jours', () => {
    const url = new URL(buildMarineUrl(48.39, -4.49));
    expect(url.origin + url.pathname).toBe('https://marine-api.open-meteo.com/v1/marine');
    // Dans l'ordre des réponses enregistrées (tests/fixtures/live/marine-*.json).
    expect(url.searchParams.get('hourly')).toBe(
      [
        'wave_height',
        'wave_period',
        'wave_direction',
        'wind_wave_height',
        'wind_wave_period',
        'wind_wave_direction',
        'swell_wave_height',
        'swell_wave_period',
        'swell_wave_direction',
        'sea_surface_temperature',
        'sea_level_height_msl',
      ].join(','),
    );
    expect(url.searchParams.get('forecast_days')).toBe('3');
    // Le modèle n'est jamais imposé : un modèle de vagues seul ne donne pas la température de l'eau.
    expect(url.searchParams.has('models')).toBe(false);
  });

  it('garde les séries, et accepte l’absence de tout sauf de la hauteur des vagues', () => {
    const time = ['2026-09-28T10:00'];
    expect(mapMarine({ hourly: { time, wave_height: [1.2] } })).toEqual({
      ok: true,
      value: { timeline: time, waveHeight: [1.2], ...EMPTY },
    });
    expect(
      mapMarine({
        hourly: { time, wave_height: [1.2], wave_period: [8], wave_direction: [270] },
      }),
    ).toMatchObject({ ok: true, value: { wavePeriod: [8], waveDirection: [270] } });
  });

  it('range la houle, le clapot, l’eau et le niveau dans leur propre série', () => {
    const time = ['2026-09-28T10:00'];
    const result = mapMarine({
      hourly: {
        time,
        wave_height: [1.2],
        swell_wave_height: [0.9],
        swell_wave_period: [10],
        swell_wave_direction: [260],
        wind_wave_height: [0.7],
        wind_wave_period: [4],
        wind_wave_direction: [310],
        sea_surface_temperature: [17.5],
        sea_level_height_msl: [-0.3],
      },
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        swellHeight: [0.9],
        swellPeriod: [10],
        swellDirection: [260],
        windWaveHeight: [0.7],
        windWavePeriod: [4],
        windWaveDirection: [310],
        seaTemperature: [17.5],
        seaLevel: [-0.3],
      },
    });
  });

  it('garde une valeur absente à null : ni une eau à 0 °C ni un niveau de zéro', () => {
    const result = mapMarine({
      hourly: {
        time: ['2026-09-28T10:00'],
        wave_height: [null],
        sea_surface_temperature: [null],
        sea_level_height_msl: [null],
      },
    });
    expect(result).toMatchObject({
      ok: true,
      value: { waveHeight: [null], seaTemperature: [null], seaLevel: [null] },
    });
  });

  it('lit la réponse enregistrée de Marseille, heure par heure, sur trois jours', () => {
    const result = mapMarine(marseille);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.timeline).toHaveLength(72);
    expect(result.value.timeline[0]).toBe('2026-12-13T00:00');
    // Toutes les séries ont une case par heure, et la première heure est celle de la capture.
    for (const series of [
      result.value.waveHeight,
      result.value.wavePeriod,
      result.value.waveDirection,
      result.value.swellHeight,
      result.value.windWaveHeight,
      result.value.seaTemperature,
      result.value.seaLevel,
    ]) {
      expect(series).toHaveLength(72);
    }
    expect(result.value.seaTemperature[0]).toBe(16);
    expect(result.value.seaLevel[0]).toBe(-0.55);
    expect(result.value.swellHeight[0]).toBe(0.4);
    expect(result.value.windWaveHeight[0]).toBe(0.48);
  });

  it('lit la réponse enregistrée de Dunkerque : une marée qui monte de plusieurs mètres', () => {
    const result = mapMarine(dunkerque);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const levels = result.value.seaLevel.filter((level): level is number => level !== null);
    expect(levels).toHaveLength(72);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(4);
  });

  it('refuse une réponse sans vagues', () => {
    expect(mapMarine({})).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(mapMarine({ hourly: { time: ['2026-09-28T10:00'] } })).toMatchObject({ ok: false });
  });

  it('lit la réponse du service, et propage son échec', async () => {
    server.use(
      http.get('https://marine-api.open-meteo.com/v1/marine', () =>
        HttpResponse.json({ hourly: { time: ['2026-09-28T10:00'], wave_height: [0.9] } }),
      ),
    );
    const ok = await fetchMarine(48.39, -4.49);
    expect(ok.ok && ok.value.waveHeight).toEqual([0.9]);
    server.use(http.get('https://marine-api.open-meteo.com/v1/marine', () => HttpResponse.error()));
    expect((await fetchMarine(48.39, -4.49)).ok).toBe(false);
  });
});
