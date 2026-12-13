import type { MarineHourly } from '../../domain/marine';
import type { LocalIsoHour } from '../../domain/types';
import { request } from './http';
import type { HttpResult } from './http';

/**
 * Mer d'Open-Meteo Marine (marine-api.open-meteo.com), heure par heure : hauteur significative des
 * vagues, periode et direction, la houle et le clapot a part, la temperature de l'eau en surface et
 * le niveau de la mer (maree comprise). Seuls les lieux du littoral l'interrogent ; un point sans
 * mer repond sans valeur.
 *
 * Le modele n'est jamais impose (`models`) : l'API compose elle-meme chaque grandeur depuis le
 * modele qui la porte (vagues, temperature de la mer, courants et marees sont des jeux distincts de
 * Meteo-France et du CEPMMT), et un modele de vagues seul rend la temperature de l'eau vide.
 */

type Series = readonly (number | null)[];

interface RawMarine {
  readonly hourly?: {
    readonly time?: readonly string[];
    readonly wave_height?: Series;
    readonly wave_period?: Series;
    readonly wave_direction?: Series;
    readonly swell_wave_height?: Series;
    readonly swell_wave_period?: Series;
    readonly swell_wave_direction?: Series;
    readonly wind_wave_height?: Series;
    readonly wind_wave_period?: Series;
    readonly wind_wave_direction?: Series;
    readonly sea_surface_temperature?: Series;
    readonly sea_level_height_msl?: Series;
  };
}

export const MARINE_FORECAST_DAYS = 3;

/** Dans l'ordre des reponses enregistrees (tests/fixtures/live/marine-*.json). */
const HOURLY = [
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
] as const;

export function buildMarineUrl(latitude: number, longitude: number): string {
  const url = new URL('https://marine-api.open-meteo.com/v1/marine');
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('hourly', HOURLY.join(','));
  url.searchParams.set('timezone', 'Europe/Paris');
  url.searchParams.set('forecast_days', String(MARINE_FORECAST_DAYS));
  return url.toString();
}

export function mapMarine(raw: RawMarine): HttpResult<MarineHourly> {
  const hourly = raw.hourly;
  const time = hourly?.time;
  const height = hourly?.wave_height;
  if (hourly === undefined || time === undefined || height === undefined) {
    return { ok: false, failure: { kind: 'malformed', detail: 'marine sans vagues' } };
  }
  return {
    ok: true,
    value: {
      timeline: time as readonly LocalIsoHour[],
      waveHeight: height,
      wavePeriod: hourly.wave_period ?? [],
      waveDirection: hourly.wave_direction ?? [],
      swellHeight: hourly.swell_wave_height ?? [],
      swellPeriod: hourly.swell_wave_period ?? [],
      swellDirection: hourly.swell_wave_direction ?? [],
      windWaveHeight: hourly.wind_wave_height ?? [],
      windWavePeriod: hourly.wind_wave_period ?? [],
      windWaveDirection: hourly.wind_wave_direction ?? [],
      seaTemperature: hourly.sea_surface_temperature ?? [],
      seaLevel: hourly.sea_level_height_msl ?? [],
    },
  };
}

export async function fetchMarine(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<HttpResult<MarineHourly>> {
  const result = await request<RawMarine>(buildMarineUrl(latitude, longitude), { signal });
  return result.ok ? mapMarine(result.value) : result;
}
