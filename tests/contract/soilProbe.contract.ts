import { describe, it } from 'vitest';

/*
 * SONDE TEMPORAIRE de K3 (sol, neige, evapotranspiration), retiree des que la reponse est lue.
 *
 * Le quota quotidien d'Open-Meteo est compte par adresse, et celle de la machine de developpement
 * etait epuisee (429) : cette sonde lit la vraie reponse depuis le reseau de GitHub, une seule fois,
 * pour savoir quels modeles portent quelles variables et sous quelles cles. Elle imprime, elle ne
 * verifie rien : elle ne peut pas echouer.
 */

const POINTS = [
  { name: 'lyon', latitude: 45.76, longitude: 4.84 },
  { name: 'chamonix', latitude: 45.92, longitude: 6.87 },
  { name: 'marseille', latitude: 43.3, longitude: 5.37 },
] as const;

const HOURLY = [
  'soil_temperature_0cm',
  'soil_temperature_6cm',
  'soil_temperature_18cm',
  'soil_temperature_54cm',
  'soil_moisture_0_to_1cm',
  'soil_moisture_1_to_3cm',
  'soil_moisture_3_to_9cm',
  'soil_moisture_9_to_27cm',
  'soil_moisture_27_to_81cm',
  'snow_depth',
  'et0_fao_evapotranspiration',
  'precipitation',
];
const DAILY = ['et0_fao_evapotranspiration', 'precipitation_sum'];
const MODELS_FOR_LYON = [
  'icon_seamless',
  'dwd_icon_seamless',
  'icon_d2',
  'icon_eu',
  'icon_global',
  'meteofrance_seamless',
  'meteofrance_arome_france_hd',
  'ecmwf_ifs025',
  null,
];
const SAMPLE_INDEXES = [0, 12, 24, 48, 96, 144, 191];

type Series = readonly (number | null | string)[];

function url(point: (typeof POINTS)[number], models: string | null): string {
  const query = new URL('https://api.open-meteo.com/v1/forecast');
  query.searchParams.set('latitude', String(point.latitude));
  query.searchParams.set('longitude', String(point.longitude));
  query.searchParams.set('hourly', HOURLY.join(','));
  query.searchParams.set('daily', DAILY.join(','));
  if (models !== null) {
    query.searchParams.set('models', models);
  }
  query.searchParams.set('forecast_days', '8');
  query.searchParams.set('timezone', 'Europe/Paris');
  return query.toString();
}

function summarise(group: string, block: Record<string, Series> | undefined): string[] {
  if (block === undefined) {
    return [`  ${group}: absent`];
  }
  return Object.entries(block)
    .filter(([key]) => key !== 'time')
    .map(([key, values]) => {
      const nonNull = values.filter((value) => value !== null).length;
      const sample = SAMPLE_INDEXES.map((index) => String(values[index] ?? 'null')).join(' ');
      return `  ${group}.${key} n=${values.length} nonNull=${nonNull} sample=[${sample}]`;
    });
}

async function probe(point: (typeof POINTS)[number], models: string | null): Promise<void> {
  const label = `${point.name} models=${models ?? '(none)'}`;
  try {
    const response = await fetch(url(point, models), { signal: AbortSignal.timeout(30_000) });
    const text = await response.text();
    if (!response.ok) {
      console.log(`K3PROBE ${label} http=${response.status} body=${text.slice(0, 300)}`);
      return;
    }
    const json = JSON.parse(text) as {
      elevation?: number;
      hourly?: Record<string, Series>;
      hourly_units?: Record<string, string>;
      daily?: Record<string, Series>;
      daily_units?: Record<string, string>;
    };
    const lines = [
      `K3PROBE ${label} http=${response.status} elevation=${String(json.elevation)}`,
      ...summarise('hourly', json.hourly),
      ...summarise('daily', json.daily),
      `  units=${JSON.stringify({ ...json.hourly_units, ...json.daily_units })}`,
    ];
    console.log(lines.join('\n'));
    if (models === 'icon_seamless' && point.name !== 'marseille') {
      console.log(`K3RAW ${point.name} icon_seamless ${text}`);
    }
  } catch (error) {
    console.log(`K3PROBE ${label} failed=${String(error)}`);
  }
}

describe('K3 : sonde temporaire du sol, de la neige et de l’ET0 (retirée après lecture)', () => {
  it('imprime la vraie réponse pour chaque modèle, sans rien vérifier', async () => {
    for (const models of MODELS_FOR_LYON) {
      const [lyon] = POINTS;
      await probe(lyon, models);
    }
    await probe(POINTS[1], 'icon_seamless');
    await probe(POINTS[2], 'icon_seamless');
  });
});
