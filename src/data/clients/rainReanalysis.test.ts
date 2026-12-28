import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import capture from '../../../tests/fixtures/live/archive-rain-lyon.json';
import { server } from '../../../tests/msw';
import { outcomeFromReanalysis } from '../../domain/rainCalibration';
import { buildRainReanalysisUrl, fetchRainReanalysis, mapRainReanalysis } from './rainReanalysis';

const WINDOW = { startDate: '2026-09-20', endDate: '2026-09-25' };

describe('buildRainReanalysisUrl', () => {
  it('demande la pluie horaire des jours a trancher, a l heure de Paris', () => {
    const url = new URL(
      buildRainReanalysisUrl({ latitude: 45.7578, longitude: 4.832, window: WINDOW }),
    );
    expect(url.origin + url.pathname).toBe('https://archive-api.open-meteo.com/v1/archive');
    expect(url.searchParams.get('latitude')).toBe('45.7578');
    expect(url.searchParams.get('longitude')).toBe('4.832');
    expect(url.searchParams.get('hourly')).toBe('precipitation');
    // Sans `models`, le service choisit « best_match » : pour les jours recents, un autre produit que
    // ERA5 (autre maille, autres cumuls, des valeurs jusqu'a aujourd'hui). Le bilan dit « ERA5 » : on le demande.
    expect(url.searchParams.get('models')).toBe('era5');
    expect(url.searchParams.get('timezone')).toBe('Europe/Paris');
    expect(url.searchParams.get('start_date')).toBe('2026-09-20');
    expect(url.searchParams.get('end_date')).toBe('2026-09-25');
  });
});

describe('mapRainReanalysis', () => {
  it('garde la pluie de chaque heure connue, et ecarte celle qui manque : jamais un zero', () => {
    const result = mapRainReanalysis({
      hourly: {
        time: ['2026-09-20T00:00', '2026-09-20T01:00', '2026-09-20T02:00'],
        precipitation: [0.4, null, 0],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...result.value]).toEqual([
      ['2026-09-20T00:00', 0.4],
      ['2026-09-20T02:00', 0],
    ]);
  });

  it('refuse une reponse sans serie de pluie', () => {
    expect(mapRainReanalysis({})).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(mapRainReanalysis({ hourly: { time: ['2026-09-20T00:00'] } })).toMatchObject({
      ok: false,
      failure: { kind: 'malformed' },
    });
  });
});

describe('capture reelle (ERA5, Lyon, du 15 au 28 decembre 2026, lue le 28)', () => {
  const result = mapRainReanalysis(capture);
  const hourly = result.ok ? result.value : new Map<string, number>();

  it('garde les heures que ERA5 a publiees et laisse de cote les suivantes, jamais comptees a zero', () => {
    expect(result.ok).toBe(true);
    // Quinze jours demandes : ERA5 s'arrete le 23 a minuit (environ cinq jours de retard).
    expect(capture.hourly.time).toHaveLength(336);
    expect(hourly.size).toBe(193);
    expect(hourly.get('2026-12-23T00:00')).toBe(0);
    expect(hourly.has('2026-12-23T01:00')).toBe(false);
    expect(hourly.has('2026-12-28T12:00')).toBe(false);
  });

  it('tranche les jours complets, pluvieux ou secs, d apres la reanalyse', () => {
    expect(outcomeFromReanalysis(hourly, '2026-12-17')).toEqual({
      wet: false,
      mm: 0,
      source: 'reanalysis',
    });
    expect(outcomeFromReanalysis(hourly, '2026-12-18')).toEqual({
      wet: true,
      mm: 6.9,
      source: 'reanalysis',
    });
    expect(outcomeFromReanalysis(hourly, '2026-12-22')).toEqual({
      wet: true,
      mm: 13.7,
      source: 'reanalysis',
    });
  });

  it('laisse en attente un jour que ERA5 n a publie que pour une heure : un jour sec ne se devine pas', () => {
    // Le 23 : une heure connue, 0 mm. Le compter sec serait une erreur silencieuse ; il attend.
    expect(outcomeFromReanalysis(hourly, '2026-12-23')).toBeNull();
    expect(outcomeFromReanalysis(hourly, '2026-12-24')).toBeNull();
  });
});

describe('fetchRainReanalysis', () => {
  it('lit la reponse du service, et propage son echec', async () => {
    server.use(
      http.get('https://archive-api.open-meteo.com/v1/archive', () =>
        HttpResponse.json({ hourly: { time: ['2026-09-20T00:00'], precipitation: [1.2] } }),
      ),
    );
    const ok = await fetchRainReanalysis({ latitude: 45, longitude: 5, window: WINDOW });
    expect(ok.ok && ok.value.get('2026-09-20T00:00')).toBe(1.2);
    server.use(
      http.get('https://archive-api.open-meteo.com/v1/archive', () => HttpResponse.error()),
    );
    expect((await fetchRainReanalysis({ latitude: 45, longitude: 5, window: WINDOW })).ok).toBe(
      false,
    );
  });
});
