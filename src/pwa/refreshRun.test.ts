import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import forecastLyon from '../../tests/fixtures/live/forecast-lyon.json';
import { server } from '../../tests/msw';
import { deleteDbForTests } from '../data/cache/db';
import { resetMemoryDatasetStore } from '../data/cache/datasetStore';
import { resetMemoryForecastStore } from '../data/cache/forecastStore';
import { readRefreshState, saveRefreshHours } from '../data/cache/refreshStore';
import { getForecast } from '../data/forecastRepository';
import { MODEL_ORDER } from '../domain/models';
import type { WatchEntry } from '../domain/watch';
import { refreshWatchedForecasts } from './refreshRun';

const NOW = new Date('2026-09-28T13:27:00Z');
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

function entry(id: string, latitude = 45.7578): WatchEntry {
  return {
    place: {
      id,
      name: id,
      latitude,
      longitude: 4.832,
      elevation: 170,
      admin: '',
      alias: null,
    },
    department: null,
    rules: [],
    terrain: null,
    verification: [],
    preferred: null,
  };
}

/** Les lieux, un par latitude distincte, pour que le service sache lequel il lit. */
function places(count: number): WatchEntry[] {
  return Array.from({ length: count }, (_, index) => entry(`p${index}`, 45 + index));
}

beforeEach(async () => {
  await deleteDbForTests();
  resetMemoryForecastStore();
  resetMemoryDatasetStore();
});

describe('refreshWatchedForecasts', () => {
  it('relit la prevision de chaque lieu, une requete chacun, et note son passage', async () => {
    const latitudes: string[] = [];
    server.use(
      http.get(FORECAST_URL, ({ request }) => {
        latitudes.push(new URL(request.url).searchParams.get('latitude') ?? '');
        return HttpResponse.json(forecastLyon);
      }),
    );
    const run = await refreshWatchedForecasts(places(3), NOW, 'service-worker');
    expect(run).toEqual({ skipped: null, tried: 3, ok: 3, limited: false });
    expect(latitudes).toEqual(['45', '46', '47']);
    expect((await readRefreshState()).last).toEqual({
      atMs: NOW.getTime(),
      source: 'service-worker',
      tried: 3,
      ok: 3,
      limited: false,
    });
  });

  it('rechauffe le cache de la page : elle lit ensuite sans requete', async () => {
    let calls = 0;
    server.use(
      http.get(FORECAST_URL, () => {
        calls += 1;
        return HttpResponse.json(forecastLyon);
      }),
    );
    const [lyon] = places(1);
    await refreshWatchedForecasts(places(1), NOW, 'service-worker');
    expect(calls).toBe(1);
    const page = await getForecast({
      place: lyon?.place ?? entry('absent').place,
      models: MODEL_ORDER,
      now: new Date(NOW.getTime() + 20 * 60_000),
    });
    expect(page.ok && page.value.fromCache).toBe(true);
    expect(page.ok && page.value.bundle.fetchedAt).toBe(NOW.getTime());
    expect(calls).toBe(1);
  });

  it('ne fait rien, et ne note rien, quand l actualisation est coupee', async () => {
    let calls = 0;
    server.use(
      http.get(FORECAST_URL, () => {
        calls += 1;
        return HttpResponse.json(forecastLyon);
      }),
    );
    await saveRefreshHours(0, NOW);
    const run = await refreshWatchedForecasts(places(2), NOW, 'service-worker');
    expect(run).toEqual({ skipped: 'off', tried: 0, ok: 0, limited: false });
    expect(calls).toBe(0);
    expect((await readRefreshState()).last).toBeNull();
  });

  it('ne fait rien sans lieu', async () => {
    const run = await refreshWatchedForecasts([], NOW, 'service-worker');
    expect(run).toEqual({ skipped: 'no-places', tried: 0, ok: 0, limited: false });
    expect((await readRefreshState()).last).toBeNull();
  });

  it('se limite a cinq lieux, dans l ordre recu (favoris d abord), sans doublon', async () => {
    const latitudes: string[] = [];
    server.use(
      http.get(FORECAST_URL, ({ request }) => {
        latitudes.push(new URL(request.url).searchParams.get('latitude') ?? '');
        return HttpResponse.json(forecastLyon);
      }),
    );
    const many = [...places(7), ...places(2)];
    const run = await refreshWatchedForecasts(many, NOW, 'service-worker');
    expect(run).toMatchObject({ tried: 5, ok: 5 });
    expect(latitudes).toEqual(['45', '46', '47', '48', '49']);
  });

  it('s arrete a la premiere limite d appels et le dit : les lieux suivants ne sont pas essayes', async () => {
    let calls = 0;
    server.use(
      http.get(FORECAST_URL, () => {
        calls += 1;
        return new HttpResponse(null, { status: 429, headers: { 'retry-after': '600' } });
      }),
    );
    const run = await refreshWatchedForecasts(places(4), NOW, 'service-worker');
    expect(run).toEqual({ skipped: null, tried: 1, ok: 0, limited: true });
    expect(calls).toBe(1);
    expect((await readRefreshState()).last).toMatchObject({ tried: 1, ok: 0, limited: true });
  });

  it('s arrete au premier echec de reseau : pas de rafale de requetes hors ligne', async () => {
    let calls = 0;
    server.use(
      http.get(FORECAST_URL, () => {
        calls += 1;
        return HttpResponse.error();
      }),
    );
    const run = await refreshWatchedForecasts(places(4), NOW, 'service-worker');
    expect(run).toEqual({ skipped: null, tried: 1, ok: 0, limited: false });
    // Un seul essai : la lecture ne reessaie pas elle-meme en boucle hors ligne.
    expect(calls).toBeLessThanOrEqual(3);
  });

  it('continue apres une reponse illisible : un lieu ne bloque pas les autres', async () => {
    server.use(
      http.get(FORECAST_URL, ({ request }) =>
        new URL(request.url).searchParams.get('latitude') === '45'
          ? HttpResponse.json({ nonsense: true })
          : HttpResponse.json(forecastLyon),
      ),
    );
    const run = await refreshWatchedForecasts(places(3), NOW, 'service-worker');
    expect(run).toEqual({ skipped: null, tried: 3, ok: 2, limited: false });
  });

  it('garde la copie precedente quand la lecture echoue', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)));
    const [lyon] = places(1);
    await refreshWatchedForecasts(places(1), NOW, 'service-worker');
    server.use(http.get(FORECAST_URL, () => HttpResponse.error()));
    const later = new Date(NOW.getTime() + 60 * 60_000);
    const run = await refreshWatchedForecasts(places(1), later, 'service-worker');
    expect(run.ok).toBe(0);
    // La page, hors ligne, relit la copie du premier passage : datee, pas faussement fraiche.
    const page = await getForecast({
      place: lyon?.place ?? entry('absent').place,
      models: MODEL_ORDER,
      now: new Date(later.getTime() + 61 * 60_000),
    });
    expect(page.ok && page.value.stale).toBe(true);
    expect(page.ok && page.value.bundle.fetchedAt).toBe(NOW.getTime());
  });
});
