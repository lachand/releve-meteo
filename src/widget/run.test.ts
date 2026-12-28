import 'fake-indexeddb/auto';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import forecastLyon from '../../tests/fixtures/live/forecast-lyon.json';
import { VIGILANCE_BUCKET, rhoneBulletin } from '../../tests/fixtures/vigilance';
import { vigilanceHandlers } from '../../tests/vigilanceMsw';
import { server } from '../../tests/msw';
import { deleteDbForTests } from '../data/cache/db';
import { resetMemoryDatasetStore } from '../data/cache/datasetStore';
import { readRefreshState } from '../data/cache/refreshStore';
import { saveWatchEntries } from '../data/cache/watchStore';
import { getForecast } from '../data/forecastRepository';
import { MODEL_ORDER } from '../domain/models';
import type { WatchEntry } from '../domain/watch';
import { WIDGET_MAX_PLACES } from './payload';
import { placeFromSearch, runWidget } from './run';

const NOW = new Date('2026-09-28T13:27:00Z');
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

function entry(id: string, name: string, latitude = 45.7578): WatchEntry {
  return {
    place: {
      id,
      name,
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

beforeEach(async () => {
  resetMemoryDatasetStore();
  await deleteDbForTests();
});

describe('placeFromSearch', () => {
  it('lit un lieu de l adresse, avec son nom et son altitude', () => {
    expect(placeFromSearch('?lat=45.49&lon=5.47&nom=Virieu&alt=468')).toMatchObject({
      id: '45.4900:5.4700',
      name: 'Virieu',
      latitude: 45.49,
      longitude: 5.47,
      elevation: 468,
    });
    expect(placeFromSearch('?lat=45.49&lon=5.47')?.name).toBe('Lieu');
  });

  it('rend null sans coordonnees valides', () => {
    expect(placeFromSearch('')).toBeNull();
    expect(placeFromSearch('?lat=45.49')).toBeNull();
    expect(placeFromSearch('?lat=x&lon=5')).toBeNull();
  });
});

describe('runWidget', () => {
  it('lit les lieux veilles recopies par la page et calcule le contenu de chacun', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)));
    await saveWatchEntries([entry('lyon', 'Lyon'), entry('brest', 'Brest')], 'kmh', NOW);
    const payload = await runWidget('', NOW);
    expect(payload.places.map((place) => place.id)).toEqual(['lyon', 'brest']);
    expect(payload.unreachable).toEqual([]);
    expect(payload.places[0]?.now?.model).toBeTruthy();
  });

  it('se limite au nombre de lieux du widget, et signale celui dont la prevision echoue', async () => {
    server.use(
      http.get(FORECAST_URL, ({ request }) =>
        // Un lieu dont la prevision echoue de facon durable (apres les reessais).
        new URL(request.url).searchParams.get('latitude') === '46.5'
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(forecastLyon),
      ),
    );
    // Un de plus que la limite, dont le deuxieme est injoignable.
    const entries = Array.from({ length: WIDGET_MAX_PLACES + 1 }, (_, index) =>
      entry(`p${index}`, `P${index}`, index === 1 ? 46.5 : 45.7578),
    );
    await saveWatchEntries(entries, 'kmh', NOW);
    const payload = await runWidget('', NOW);
    expect(payload.places.map((place) => place.id)).toEqual(
      Array.from({ length: WIDGET_MAX_PLACES }, (_, index) => `p${index}`).filter(
        (id) => id !== 'p1',
      ),
    );
    expect(payload.unreachable).toEqual(['p1']);
    expect(payload.places.length + payload.unreachable.length).toBe(WIDGET_MAX_PLACES);
  });

  it('lit la vigilance une fois par departement et la met dans les notes de chaque lieu', async () => {
    const counts = { listings: 0, documents: 0 };
    server.use(
      http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)),
      ...vigilanceHandlers(rhoneBulletin({ storms: 3 }), { counts }),
    );
    const rhone = { code: '69', name: 'Rhône' };
    await saveWatchEntries(
      [
        { ...entry('lyon', 'Lyon'), department: rhone },
        { ...entry('villeurbanne', 'Villeurbanne'), department: rhone },
        entry('sans', 'Sans departement'),
      ],
      'kmh',
      NOW,
    );
    const payload = await runWidget('', NOW);
    expect(counts).toEqual({ listings: 1, documents: 1 });
    const kinds = (id: string) =>
      payload.places.find((place) => place.id === id)?.notes.map((note) => note.kind) ?? [];
    expect(kinds('lyon')).toContain('vigilance');
    expect(kinds('villeurbanne')).toContain('vigilance');
    expect(kinds('sans')).not.toContain('vigilance');
  });

  it('ignore une vigilance illisible : le widget garde ses autres notes', async () => {
    server.use(
      http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)),
      http.get(`${VIGILANCE_BUCKET}/`, () => new HttpResponse(null, { status: 500 })),
    );
    await saveWatchEntries(
      [{ ...entry('lyon', 'Lyon'), department: { code: '69', name: 'Rhône' } }],
      'kmh',
      NOW,
    );
    const payload = await runWidget('', NOW);
    expect(payload.places).toHaveLength(1);
    expect(payload.places[0]?.notes.map((note) => note.kind)).not.toContain('vigilance');
    expect(payload.places[0]?.notes.length).toBeGreaterThan(0);
  });

  it('prend le lieu de l adresse quand aucun lieu n a ete recopie', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)));
    const payload = await runWidget('?lat=45.7578&lon=4.832&nom=Lyon', NOW);
    expect(payload.places).toHaveLength(1);
    expect(payload.places[0]?.name).toBe('Lyon');
  });

  it('rend un contenu vide sans lieu recopie ni lieu dans l adresse', async () => {
    const payload = await runWidget('', NOW);
    expect(payload.places).toEqual([]);
    expect(payload.unreachable).toEqual([]);
  });

  it('garde les lieux recopies plutot que celui de l adresse', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)));
    await saveWatchEntries([entry('lyon', 'Lyon')], 'kmh', NOW);
    const payload = await runWidget('?lat=48&lon=2&nom=Paris', NOW);
    expect(payload.places.map((place) => place.id)).toEqual(['lyon']);
  });
});

describe('runWidget : l actualisation en arriere-plan de la page', () => {
  it('relit le service pour chaque lieu et rechauffe le cache que la page relira sans requete', async () => {
    let calls = 0;
    server.use(
      http.get(FORECAST_URL, () => {
        calls += 1;
        return HttpResponse.json(forecastLyon);
      }),
    );
    const lyon = entry('lyon', 'Lyon');
    const brest = entry('brest', 'Brest');
    await saveWatchEntries([lyon, brest], 'kmh', NOW);
    await runWidget('', NOW);
    expect(calls).toBe(2);
    // Dix minutes plus tard, la page ouvre Lyon : la copie du widget suffit.
    const later = new Date(NOW.getTime() + 10 * 60_000);
    const page = await getForecast({ place: lyon.place, models: MODEL_ORDER, now: later });
    expect(page.ok && page.value.fromCache).toBe(true);
    expect(page.ok && page.value.bundle.fetchedAt).toBe(NOW.getTime());
    expect(calls).toBe(2);
  });

  it('relit le service meme quand la copie gardee est fraiche : c est une actualisation', async () => {
    let calls = 0;
    server.use(
      http.get(FORECAST_URL, () => {
        calls += 1;
        return HttpResponse.json(forecastLyon);
      }),
    );
    await saveWatchEntries([entry('lyon', 'Lyon')], 'kmh', NOW);
    await runWidget('', NOW);
    await runWidget('', new Date(NOW.getTime() + 5 * 60_000));
    expect(calls).toBe(2);
  });

  it('note son passage quand on lui dit qui il est : lieux essayes, reussis, limite d appels', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)));
    await saveWatchEntries([entry('lyon', 'Lyon'), entry('brest', 'Brest')], 'kmh', NOW);
    await runWidget('', NOW, 'android');
    expect((await readRefreshState()).last).toEqual({
      atMs: NOW.getTime(),
      source: 'android',
      tried: 2,
      ok: 2,
      limited: false,
    });
  });

  it('compte un lieu injoignable parmi les essayes et pas parmi les reussis', async () => {
    server.use(
      http.get(FORECAST_URL, ({ request }) =>
        new URL(request.url).searchParams.get('latitude') === '46.5'
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(forecastLyon),
      ),
    );
    await saveWatchEntries([entry('lyon', 'Lyon'), entry('loin', 'Loin', 46.5)], 'kmh', NOW);
    await runWidget('', NOW, 'android');
    const last = (await readRefreshState()).last;
    expect(last).toMatchObject({ tried: 2, ok: 1, limited: false });
  });

  it('dit que le service a demande d attendre, sans rien presenter comme actualise', async () => {
    server.use(
      http.get(
        FORECAST_URL,
        () => new HttpResponse(null, { status: 429, headers: { 'retry-after': '600' } }),
      ),
    );
    await saveWatchEntries([entry('lyon', 'Lyon')], 'kmh', NOW);
    const payload = await runWidget('', NOW, 'android');
    expect(payload.places).toEqual([]);
    expect(payload.unreachable).toEqual(['lyon']);
    expect((await readRefreshState()).last).toMatchObject({ tried: 1, ok: 0, limited: true });
  });

  it('ne note rien sans source (un essai a la main dans un navigateur) ni sans lieu', async () => {
    server.use(http.get(FORECAST_URL, () => HttpResponse.json(forecastLyon)));
    await saveWatchEntries([entry('lyon', 'Lyon')], 'kmh', NOW);
    await runWidget('', NOW);
    expect((await readRefreshState()).last).toBeNull();
    await deleteDbForTests();
    resetMemoryDatasetStore();
    await runWidget('', NOW, 'android');
    expect((await readRefreshState()).last).toBeNull();
  });
});
