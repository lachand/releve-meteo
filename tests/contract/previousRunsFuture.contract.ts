import { describe, it } from 'vitest';
import { request } from '../../src/data/clients/http';
import { OPEN_METEO_MODEL_IDS } from '../../src/data/clients/openMeteo';
import type { RawForecastResponse } from '../../src/data/clients/openMeteo';
import { LYON, note } from './support';

/*
 * Sonde, jamais bloquante : que renvoie Previous Runs pour des heures FUTURES ? La question est
 * restee ouverte (BACKLOG, Ecarts du 2026-10-04) : « La prevision a bougé » garde donc la
 * prevision de la veille sur l'appareil. Le resultat s'ecrit dans le resume du job ; rien n'est
 * decide ici, et un service injoignable ne rend pas la sonde rouge (les autres tests le disent).
 */

const MODELS = ['arome', 'ecmwf'] as const;

describe('Sonde : Previous Runs sur des heures futures', () => {
  it('relève ce que _previous_day1 donne pour les heures à venir', async () => {
    const url = new URL('https://previous-runs-api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(LYON.latitude));
    url.searchParams.set('longitude', String(LYON.longitude));
    url.searchParams.set('models', MODELS.map((model) => OPEN_METEO_MODEL_IDS[model]).join(','));
    url.searchParams.set('hourly', 'temperature_2m,temperature_2m_previous_day1');
    url.searchParams.set('past_days', '1');
    url.searchParams.set('forecast_days', '4');
    url.searchParams.set('timezone', 'Europe/Paris');
    const result = await request<RawForecastResponse>(url.toString(), { timeoutMs: 25000 });
    if (!result.ok) {
      note(`Previous Runs, heures futures : non observé (${result.failure.kind}).`);
      return;
    }
    const hourly = result.value.hourly ?? {};
    const time = (hourly.time ?? []) as readonly string[];
    const nowParis = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Paris',
      dateStyle: 'short',
      timeStyle: 'short',
    })
      .format(new Date())
      .replace(' ', 'T');
    const future = time
      .map((value, index) => ({ value, index }))
      .filter(({ value }) => value > nowParis);
    for (const model of MODELS) {
      const id = OPEN_METEO_MODEL_IDS[model];
      const latest = (hourly[`temperature_2m_${id}`] ?? []) as readonly (number | null)[];
      const previous = (hourly[`temperature_2m_previous_day1_${id}`] ?? []) as readonly (
        number | null
      )[];
      const withValue = future.filter(
        ({ index }) => previous[index] !== null && previous[index] !== undefined,
      );
      const different = withValue.filter(({ index }) => previous[index] !== latest[index]);
      note(
        `Previous Runs, heures futures (${id}) : ${future.length} heures à venir demandées, ` +
          `${withValue.length} avec une valeur _previous_day1, ${different.length} différentes du dernier calcul. ` +
          'Lecture probable : _previous_day1 est la prévision émise 24 h avant l’heure prévue ; au-delà de ' +
          '24 h elle n’existe pas encore et le calcul courant est renvoyé.',
      );
    }
  });
});
