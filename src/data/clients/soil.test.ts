import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import soilLyonRaw from '../../../tests/fixtures/live/soil-lyon.json?raw';
import { soilResponse } from '../../../tests/fixtures/soil';
import { server } from '../../../tests/msw';
import { SOIL_HOURLY_VARIABLES, SOIL_MODEL_ID, buildSoilUrl, fetchSoil, mapSoil } from './soil';

describe('buildSoilUrl', () => {
  it('demande ICON, nomme, avec les douze variables du sol, de la neige et de l eau sur sept jours', () => {
    const url = new URL(buildSoilUrl(45.76, 4.84));
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('45.76');
    expect(url.searchParams.get('longitude')).toBe('4.84');
    // Le modele est impose : AROME et ARPEGE ne donnent ni le sol ni la neige au sol.
    expect(url.searchParams.get('models')).toBe(SOIL_MODEL_ID);
    expect(SOIL_MODEL_ID).toBe('icon_seamless');
    expect(url.searchParams.get('hourly')).toBe(
      [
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
      ].join(','),
    );
    expect(SOIL_HOURLY_VARIABLES).toHaveLength(12);
    expect(url.searchParams.get('forecast_days')).toBe('7');
    expect(url.searchParams.get('timezone')).toBe('Europe/Paris');
    // Aucune variable quotidienne : les sommes du jour se font dans le domaine, avec les heures manquantes dites.
    expect(url.searchParams.has('daily')).toBe(false);
  });
});

describe('mapSoil', () => {
  it('range chaque variable dans sa serie : profondeurs, couches, neige, ET0 et pluie', () => {
    const raw = soilResponse();
    const result = mapSoil(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { value } = result;
    expect(value.timeline).toHaveLength(168);
    expect(value.timeline[0]).toBe('2026-09-28T00:00');
    expect(value.temperature.map((row) => row.depthCm)).toEqual([0, 6, 18, 54]);
    expect(value.temperature[1]?.values).toEqual(raw.hourly.soil_temperature_6cm);
    expect(value.moisture.map((row) => [row.fromCm, row.toCm])).toEqual([
      [0, 1],
      [1, 3],
      [3, 9],
      [9, 27],
      [27, 81],
    ]);
    expect(value.moisture[4]?.values).toEqual(raw.hourly.soil_moisture_27_to_81cm);
    expect(value.snowDepth).toEqual(raw.hourly.snow_depth);
    expect(value.et0).toEqual(raw.hourly.et0_fao_evapotranspiration);
    expect(value.precipitation).toEqual(raw.hourly.precipitation);
  });

  it('lit aussi les cles suffixees par le nom du modele', () => {
    const plain = mapSoil(soilResponse());
    const suffixed = mapSoil(soilResponse({ suffix: 'icon_seamless' }));
    expect(suffixed).toEqual(plain);
  });

  it('dit une variable que le modele ne donne pas par une serie vide, jamais par des zeros', () => {
    const result = mapSoil(soilResponse({ omit: ['snow_depth', 'soil_temperature_54cm'] }));
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.snowDepth).toEqual([]);
    expect(result.value.temperature[3]).toEqual({ depthCm: 54, values: [] });
    expect(result.value.temperature[0]?.values).toHaveLength(168);
  });

  it('garde une valeur absente a null : ni un sol a 0 degre ni une neige absente', () => {
    const result = mapSoil({
      hourly: {
        time: ['2026-09-28T10:00', '2026-09-28T11:00'],
        soil_temperature_6cm: [null, 12.5],
        snow_depth: [null, 0],
        et0_fao_evapotranspiration: [null, null],
      },
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        temperature: expect.arrayContaining([{ depthCm: 6, values: [null, 12.5] }]) as unknown,
        snowDepth: [null, 0],
        et0: [null, null],
      },
    });
  });

  it('traite une serie qui n est pas faite de nombres comme absente', () => {
    const result = mapSoil({
      hourly: {
        time: ['2026-09-28T10:00'],
        snow_depth: ['0'] as unknown as readonly number[],
        precipitation: [Number.NaN],
      },
    });
    expect(result).toMatchObject({ ok: true, value: { snowDepth: [], precipitation: [] } });
  });

  it('refuse une reponse sans heures', () => {
    expect(mapSoil({})).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(mapSoil({ hourly: { snow_depth: [0] } })).toMatchObject({ ok: false });
    expect(
      mapSoil({ hourly: { time: [1, 2] as unknown as readonly string[], snow_depth: [0, 0] } }),
    ).toMatchObject({ ok: false });
  });
});

describe('fetchSoil', () => {
  it('lit la reponse du service, et propage son echec', async () => {
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', () => HttpResponse.json(soilResponse())),
    );
    const ok = await fetchSoil(45.76, 4.84);
    expect(ok.ok && ok.value.timeline).toHaveLength(168);
    server.use(http.get('https://api.open-meteo.com/v1/forecast', () => HttpResponse.error()));
    expect((await fetchSoil(45.76, 4.84)).ok).toBe(false);
  });

  it('distingue le quota atteint d une panne', async () => {
    server.use(
      http.get(
        'https://api.open-meteo.com/v1/forecast',
        () => new HttpResponse(null, { status: 429 }),
      ),
    );
    expect(await fetchSoil(45.76, 4.84)).toMatchObject({
      ok: false,
      failure: { kind: 'rate_limited' },
    });
  });
});

describe('mapSoil sur la vraie réponse d\u2019Open-Meteo', () => {
  /*
   * Capture du 29 decembre 2026 (tests/fixtures/live/soil-lyon.json) : ce que le service repond a l'adresse
   * exacte que construit `buildSoilUrl`, pour Lyon. Les essais de K3 n'avaient jusque-la que des reponses
   * fabriquees (le quota du service etait epuise le jour de leur ecriture) : celui-ci prouve que le
   * rangement colle a la vraie forme (cles sans suffixe avec un modele impose, sept jours d'heures).
   */
  const raw = JSON.parse(soilLyonRaw) as Parameters<typeof mapSoil>[0] & {
    readonly hourly_units: Readonly<Record<string, string>>;
  };

  it('range les douze variables sur sept jours d heures, sans une seule valeur absente', () => {
    const result = mapSoil(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { value } = result;
    expect(value.timeline).toHaveLength(168);
    expect(value.timeline[0]).toBe('2026-12-29T00:00');
    expect(value.timeline[167]).toBe('2027-01-04T23:00');
    expect(value.temperature.map((row) => row.depthCm)).toEqual([0, 6, 18, 54]);
    expect(value.moisture.map((row) => [row.fromCm, row.toCm])).toEqual([
      [0, 1],
      [1, 3],
      [3, 9],
      [9, 27],
      [27, 81],
    ]);
    const series = [
      ...value.temperature.map((row) => row.values),
      ...value.moisture.map((row) => row.values),
      value.snowDepth,
      value.et0,
      value.precipitation,
    ];
    expect(series).toHaveLength(12);
    for (const values of series) {
      expect(values).toHaveLength(168);
      expect(values.every((entry) => entry !== null)).toBe(true);
    }
  });

  it('garde les valeurs telles que le service les donne, dans les unites que le code suppose', () => {
    const result = mapSoil(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.temperature[1]?.values).toEqual(raw.hourly?.soil_temperature_6cm);
    expect(result.value.moisture[2]?.values).toEqual(raw.hourly?.soil_moisture_3_to_9cm);
    expect(result.value.snowDepth).toEqual(raw.hourly?.snow_depth);
    // Une autre unite (cm pour la neige, % pour l'humidite) fausserait chaque case sans une erreur.
    expect(raw.hourly_units.soil_temperature_6cm).toBe('\u00b0C');
    expect(raw.hourly_units.soil_moisture_3_to_9cm).toBe('m\u00b3/m\u00b3');
    expect(raw.hourly_units.snow_depth).toBe('m');
    expect(raw.hourly_units.et0_fao_evapotranspiration).toBe('mm');
    expect(raw.hourly_units.precipitation).toBe('mm');
  });
});
