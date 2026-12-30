import { describe, it } from 'vitest';
import { request } from '../../src/data/clients/http';
import {
  fetchStationYear,
  parseMeteostatCsv,
  parseStationRecords,
} from '../../src/data/clients/meteostat';
import { buildPreviousDayUrl, mapPreviousDay } from '../../src/data/clients/previousDay';
import {
  buildStationPointUrl,
  buildStationPreviousDayUrl,
  mapStationPoint,
  mapStationPreviousDay,
} from '../../src/data/clients/openMeteo';
import {
  REANALYSIS_DELAY_DAYS,
  buildPreviousRunsUrl,
  buildReanalysisUrl,
  fetchVerifications,
  reanalysisSeries,
  verificationWindow,
} from '../../src/data/clients/verification';
import type { RawHourlyResponse } from '../../src/data/clients/verification';
import { MODEL_ORDER } from '../../src/domain/models';
import type { StationMatch } from '../../src/domain/stations';
import { BRON, LYON, captureText, check, expectOk, expectSameShape, hasValue } from './support';

type RawOf<F extends (raw: never, models: never) => unknown> = Parameters<F>[0];

const BRON_MATCH: StationMatch = { station: BRON, distanceKm: 8, elevationDelta: 30 };
const BRON_POINT = {
  latitude: BRON.latitude,
  longitude: BRON.longitude,
  elevation: BRON.elevation,
};

describe('Open-Meteo : prévisions de la veille et réanalyse (vérification)', () => {
  it('Previous Runs donne ce que chaque modèle annonçait la veille et avant, avec la forme attendue', async () => {
    const raw = expectOk(
      'Previous Runs',
      await request<unknown>(
        buildPreviousRunsUrl({
          ...BRON_POINT,
          models: MODEL_ORDER,
          window: verificationWindow(new Date(), 0),
        }),
        { timeoutMs: 40000 },
      ),
    );
    expectSameShape('Previous Runs', raw, 'previous-runs-bron.json');
    const hourly = (raw as RawHourlyResponse).hourly ?? {};
    const keys = Object.keys(hourly).filter((key) =>
      key.startsWith('temperature_2m_previous_day1_'),
    );
    check('Previous Runs', keys.length >= 5, `${keys.length} modèles seulement pour la veille`);
    for (const key of keys) {
      check(`Previous Runs (${key})`, hasValue(hourly[key] as (number | null)[]), 'série vide');
    }
  });

  it('l’archive donne la réanalyse, avec la forme attendue', async () => {
    const raw = expectOk(
      'archive',
      await request<RawHourlyResponse>(
        buildReanalysisUrl({
          ...BRON_POINT,
          window: verificationWindow(new Date(), REANALYSIS_DELAY_DAYS),
        }),
        { timeoutMs: 40000 },
      ),
    );
    expectSameShape('archive', raw, 'archive-lyon.json');
    const series = reanalysisSeries(raw);
    check('archive', series !== null, 'réanalyse illisible');
    check(
      'archive',
      (series?.temperature.size ?? 0) >= 24 * 20,
      'moins de 20 jours de température',
    );
  });

  it('se lit en rapport de vérification complet, station Meteostat comprise', async () => {
    const report = expectOk(
      'vérification',
      await fetchVerifications({
        latitude: LYON.latitude,
        longitude: LYON.longitude,
        models: MODEL_ORDER,
        station: BRON_MATCH,
        now: new Date(),
      }),
    );
    check('vérification', report.verifications.length > 0, 'aucune vérification');
    check(
      'vérification',
      report.references.some((reference) => reference.provenance === 'observed'),
      'aucune référence mesurée : la station n’a pas été lue',
    );
    check(
      'vérification',
      report.verifications.some((v) => v.status === 'ready' && v.stats !== null),
      'aucun modèle noté',
    );
    check('vérification', report.observedUntil !== null, 'aucune heure mesurée');
  });
});

describe('Open-Meteo : au point d’une station', () => {
  it('donne la température de chaque modèle au point et à l’altitude de la station', async () => {
    const raw = expectOk(
      'point de station',
      await request<unknown>(buildStationPointUrl({ ...BRON_POINT, models: MODEL_ORDER })),
    );
    const series = expectOk(
      'point de station (lecture)',
      mapStationPoint(raw as RawOf<typeof mapStationPoint>, MODEL_ORDER),
    );
    check('point de station', Object.keys(series.temperature).length >= 5, 'moins de 5 modèles');
  });

  it('donne ce que chaque modèle annonçait la veille au point de la station', async () => {
    const raw = expectOk(
      'veille au point de station',
      await request<unknown>(buildStationPreviousDayUrl({ ...BRON_POINT, models: MODEL_ORDER })),
    );
    const series = expectOk(
      'veille au point de station (lecture)',
      mapStationPreviousDay(raw as RawOf<typeof mapStationPreviousDay>, MODEL_ORDER),
    );
    check(
      'veille au point de station',
      Object.keys(series.temperature).length >= 5,
      'moins de 5 modèles',
    );
  });
});

describe('Open-Meteo : Mon relevé (prévisions de la veille sur 30 jours)', () => {
  it('donne température et pluie de la veille pour chaque modèle', async () => {
    const raw = expectOk(
      'Mon relevé',
      await request<unknown>(buildPreviousDayUrl({ ...LYON, models: MODEL_ORDER }), {
        timeoutMs: 40000,
      }),
    );
    const series = expectOk(
      'Mon relevé (lecture)',
      mapPreviousDay(raw as RawOf<typeof mapPreviousDay>, MODEL_ORDER),
    );
    check(
      'Mon relevé',
      Object.keys(series.temperature).length >= 5,
      'moins de 5 modèles (température)',
    );
    check(
      'Mon relevé',
      Object.keys(series.precipitation).length >= 5,
      'moins de 5 modèles (pluie)',
    );
    check(
      'Mon relevé',
      series.timeline.length >= 24 * 25,
      `${series.timeline.length} heures seulement`,
    );
  });
});

describe('Meteostat : relevés horaires de la station (data.meteostat.net)', () => {
  it('le fichier annuel garde ses colonnes et donne des mesures récentes', async () => {
    const year = new Date().getUTCFullYear();
    const csv = expectOk('Meteostat', await fetchStationYear(BRON.id, year));
    const header = (csv.split(/\r?\n/)[0] ?? '').split(',');
    // Les colonnes de la capture : une colonne renommée rend une série vide, sans erreur.
    const expected = (captureText('meteostat-07480-2026.csv.gz').split(/\r?\n/)[0] ?? '').split(
      ',',
    );
    const missing = expected.filter((column) => !header.includes(column));
    check('Meteostat', missing.length === 0, `colonnes disparues : ${missing.join(', ')}`);

    const series = parseMeteostatCsv(csv);
    check('Meteostat', series.temperature.size > 0, 'aucune température mesurée dans le fichier');
    const since = Date.now() - 4 * 24 * 60 * 60 * 1000;
    const recent = parseStationRecords(csv, since);
    check(
      'Meteostat',
      recent.some((record) => record.temperature.value !== null),
      'aucune température mesurée ces quatre derniers jours',
    );
  });
});
