import { describe, it } from 'vitest';
import { fetchForecast, fetchNowcast } from '../../src/data/clients/openMeteo';
import { mapOpenMeteoResponse } from '../../src/data/mappers/openMeteoMapper';
import { mapNowcast } from '../../src/data/mappers/nowcastMapper';
import { MODEL_ORDER } from '../../src/domain/models';
import { LYON, check, expectOk, expectSameShape, hasValue } from './support';

describe('Open-Meteo : prévision (api.open-meteo.com)', () => {
  it('répond avec la forme attendue, et se lit en un relevé de plusieurs modèles', async () => {
    const raw = expectOk(
      'prévision',
      await fetchForecast({
        latitude: LYON.latitude,
        longitude: LYON.longitude,
        models: MODEL_ORDER,
        pastDays: 2,
        forecastDays: 7,
      }),
    );
    expectSameShape('prévision', raw, 'forecast-lyon.json');

    const { bundle, missingModels } = expectOk(
      'prévision (lecture par le mapper de l’application)',
      mapOpenMeteoResponse({
        place: LYON,
        requestedModels: MODEL_ORDER,
        response: raw,
        now: new Date(),
        fetchedAt: Date.now(),
      }),
    );
    check(
      'prévision',
      bundle.timeline.length >= 24 * 7,
      `${bundle.timeline.length} heures seulement`,
    );
    check(
      'prévision',
      missingModels.length <= 2,
      `modèles absents de la réponse : ${missingModels.join(', ')}`,
    );
    for (const series of Object.values(bundle.series)) {
      check(
        `prévision (${series.model})`,
        series.hourly.length === bundle.timeline.length,
        'série horaire plus courte que la chronologie',
      );
      // Une série entièrement vide, sans erreur, est ce que laisse une variable renommée.
      check(
        `prévision (${series.model})`,
        hasValue(series.hourly.map((point) => point.temperature.value)),
        'aucune température lue',
      );
      check(
        `prévision (${series.model})`,
        series.daily.length >= 7 && series.daily.some((day) => day.tempMax.value !== null),
        'aucun maximum journalier lu',
      );
    }
  });

  it('donne la pluie au quart d’heure (nowcast AROME)', async () => {
    const raw = expectOk('nowcast', await fetchNowcast(LYON.latitude, LYON.longitude));
    expectSameShape('nowcast', raw, 'nowcast-lyon.json');
    const nowcast = expectOk('nowcast (lecture)', mapNowcast(raw));
    check(
      'nowcast',
      nowcast.times.length >= 12,
      `${nowcast.times.length} pas de 15 minutes seulement`,
    );
    check('nowcast', hasValue(nowcast.precipitation), 'aucune précipitation lue');
  });
});
