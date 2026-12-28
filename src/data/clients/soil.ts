import { WATER_BALANCE_DAYS } from '../../domain/soil';
import type { SoilHourly } from '../../domain/soil';
import type { LocalIsoHour } from '../../domain/types';
import { request } from './http';
import type { HttpResult } from './http';

/**
 * Sol, neige et evapotranspiration d'ICON (DWD), par Open-Meteo, heure par heure sur sept jours :
 * temperature du sol a 0, 6, 18 et 54 cm, humidite du sol en cinq couches (0-1, 1-3, 3-9, 9-27 et
 * 27-81 cm), hauteur de neige au sol, evapotranspiration de reference (ET0) et pluie.
 *
 * Le modele est impose et nomme : AROME et ARPEGE ne donnent ni le sol ni la neige au sol (decouvert
 * par K0, BACKLOG.md « Ecarts constates »), et le modele retenu de l'ecran change d'une heure a l'autre.
 * La pluie du bilan vient du meme modele que l'ET0 : une difference entre deux modeles n'aurait pas de
 * proprietaire. Avec un seul modele, Open-Meteo rend les cles sans suffixe ; on accepte aussi la forme
 * suffixee par le nom du modele (`soil_temperature_6cm_icon_seamless`), sans quoi un changement de
 * forme du service viderait l'ecran sans erreur.
 */

/** Identifiant du modele demande : ICON « seamless » (ICON-D2, puis ICON-EU, puis ICON global). */
export const SOIL_MODEL_ID = 'icon_seamless';

const TEMPERATURE_VARIABLES = [
  { depthCm: 0, key: 'soil_temperature_0cm' },
  { depthCm: 6, key: 'soil_temperature_6cm' },
  { depthCm: 18, key: 'soil_temperature_18cm' },
  { depthCm: 54, key: 'soil_temperature_54cm' },
] as const;

const MOISTURE_VARIABLES = [
  { fromCm: 0, toCm: 1, key: 'soil_moisture_0_to_1cm' },
  { fromCm: 1, toCm: 3, key: 'soil_moisture_1_to_3cm' },
  { fromCm: 3, toCm: 9, key: 'soil_moisture_3_to_9cm' },
  { fromCm: 9, toCm: 27, key: 'soil_moisture_9_to_27cm' },
  { fromCm: 27, toCm: 81, key: 'soil_moisture_27_to_81cm' },
] as const;

const SNOW_DEPTH = 'snow_depth';
const ET0 = 'et0_fao_evapotranspiration';
const PRECIPITATION = 'precipitation';

/** Les variables demandees, dans l'ordre de la reponse enregistree (tests/fixtures/soil.ts). */
export const SOIL_HOURLY_VARIABLES = [
  ...TEMPERATURE_VARIABLES.map((variable) => variable.key),
  ...MOISTURE_VARIABLES.map((variable) => variable.key),
  SNOW_DEPTH,
  ET0,
  PRECIPITATION,
] as const;

type Series = readonly (number | null)[];
type RawBlock = Readonly<
  Record<string, readonly (number | null)[] | readonly string[] | undefined>
>;

interface RawSoil {
  readonly hourly?: RawBlock;
}

export function buildSoilUrl(latitude: number, longitude: number): string {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('models', SOIL_MODEL_ID);
  url.searchParams.set('hourly', SOIL_HOURLY_VARIABLES.join(','));
  url.searchParams.set('timezone', 'Europe/Paris');
  url.searchParams.set('forecast_days', String(WATER_BALANCE_DAYS));
  return url.toString();
}

function isNumericSeries(values: unknown): values is Series {
  return (
    Array.isArray(values) &&
    values.every((value) => value === null || (typeof value === 'number' && !Number.isNaN(value)))
  );
}

function isTimeline(values: unknown): values is readonly LocalIsoHour[] {
  return Array.isArray(values) && values.every((value) => typeof value === 'string');
}

/**
 * La serie d'une variable : sa cle exacte, sinon la premiere cle qui la prolonge d'un suffixe de
 * modele. Une serie absente ou qui n'est pas faite de nombres est vide : l'ecran dit alors que le
 * modele n'en donne pas, il ne l'invente pas.
 */
function pickSeries(hourly: RawBlock, key: string): Series {
  const name =
    key in hourly ? key : Object.keys(hourly).find((candidate) => candidate.startsWith(`${key}_`));
  const values = name === undefined ? undefined : hourly[name];
  return isNumericSeries(values) ? values : [];
}

export function mapSoil(raw: RawSoil): HttpResult<SoilHourly> {
  const hourly = raw.hourly;
  if (hourly === undefined || !isTimeline(hourly.time)) {
    return { ok: false, failure: { kind: 'malformed', detail: 'sol sans heures' } };
  }
  return {
    ok: true,
    value: {
      timeline: hourly.time,
      temperature: TEMPERATURE_VARIABLES.map(({ depthCm, key }) => ({
        depthCm,
        values: pickSeries(hourly, key),
      })),
      moisture: MOISTURE_VARIABLES.map(({ fromCm, toCm, key }) => ({
        fromCm,
        toCm,
        values: pickSeries(hourly, key),
      })),
      snowDepth: pickSeries(hourly, SNOW_DEPTH),
      et0: pickSeries(hourly, ET0),
      precipitation: pickSeries(hourly, PRECIPITATION),
    },
  };
}

export async function fetchSoil(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<HttpResult<SoilHourly>> {
  const result = await request<RawSoil>(buildSoilUrl(latitude, longitude), { signal });
  return result.ok ? mapSoil(result.value) : result;
}
