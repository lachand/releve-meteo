/*
 * De la neige puis un melange pluie et neige, AJOUTES A LA MAIN a la capture reelle de la prevision de
 * Lyon (tests/fixtures/live/forecast-lyon.json) : ce n'est PAS une capture.
 *
 * Les captures versionnees ne contiennent aucune heure de neige (elles datent de la fin de septembre), et
 * Open-Meteo n'a pas pu etre interroge le jour ou ce cas a ete ecrit (quota du jour epuise, HTTP 429).
 * Les valeurs suivent donc la DOCUMENTATION du service, pas une mesure : `precipitation` en mm d'eau (neige
 * en equivalent eau), `snowfall` en cm de neige fraiche sur l'heure ecoulee, au rapport fixe de 0,7 cm par
 * millimetre d'eau, et le code WMO du temps. Deterministes.
 *
 * - Le 28 septembre 2026 de 15 h a 20 h (heure de Paris) : 1 mm d'eau par heure, 0,7 cm de neige par
 *   heure (toute l'eau tombe en neige), code 73. Jour : 6 mm d'eau, 4,2 cm, 6 heures, code 73.
 * - Le 29 septembre de 6 h a 10 h : 2 mm d'eau par heure, 0,7 cm de neige par heure (la moitie de l'eau
 *   tombe en neige), code de pluie 61, pour que le melange ne se lise que dans les quantites, comme dans
 *   la vraie reponse (aucun code « pluie et neige melees » n'existe). Jour : 10 mm d'eau, 3,5 cm, 5 heures.
 *
 * Seules les series que le modele fournit (au moins une valeur) sont reecrites, et seulement aux heures ou
 * il donne deja une valeur : AROME HD garde sa neige et son code de temps entierement a null, comme dans la
 * vraie reponse, et la cascade les lit chez le modele suivant.
 */

export interface RawForecast {
  readonly hourly: Record<string, (number | string | null)[]>;
  readonly daily: Record<string, (number | string | null)[]>;
  readonly [key: string]: unknown;
}

type Series = readonly (number | string | null)[];

interface Spell {
  readonly from: string;
  readonly to: string;
  readonly precipitation: number;
  readonly snowfall: number;
  readonly weatherCode: number;
}

const SPELLS: readonly Spell[] = [
  {
    from: '2026-09-28T15:00',
    to: '2026-09-28T20:00',
    precipitation: 1,
    snowfall: 0.7,
    weatherCode: 73,
  },
  {
    from: '2026-09-29T06:00',
    to: '2026-09-29T10:00',
    precipitation: 2,
    snowfall: 0.7,
    weatherCode: 61,
  },
];

interface Day {
  readonly date: string;
  readonly precipitationSum: number;
  readonly precipitationHours: number;
  readonly snowfallSum: number;
  readonly weatherCode: number;
}

const DAYS: readonly Day[] = [
  {
    date: '2026-09-28',
    precipitationSum: 6,
    precipitationHours: 6,
    snowfallSum: 4.2,
    weatherCode: 73,
  },
  {
    date: '2026-09-29',
    precipitationSum: 10,
    precipitationHours: 5,
    snowfallSum: 3.5,
    weatherCode: 61,
  },
];

function provided(series: Series): boolean {
  return series.some((value) => value !== null);
}

/** Les valeurs que `pick` propose, la ou la serie en avait deja une ; le reste tel quel. */
function rewrite(
  series: Series,
  keys: Series,
  pick: (key: string) => number | undefined,
): (number | string | null)[] {
  return series.map((value, index) => {
    const key = keys[index];
    const next = typeof key === 'string' ? pick(key) : undefined;
    return value !== null && next !== undefined ? next : value;
  });
}

function spellAt(time: string): Spell | undefined {
  return SPELLS.find((spell) => time >= spell.from && time <= spell.to);
}

export function withSnow(body: RawForecast): RawForecast {
  const hourly: Record<string, (number | string | null)[]> = { ...body.hourly };
  const times = body.hourly['time'] ?? [];
  for (const [name, series] of Object.entries(body.hourly)) {
    if (!provided(series)) {
      continue;
    }
    if (name.startsWith('precipitation_') && !name.startsWith('precipitation_probability_')) {
      hourly[name] = rewrite(series, times, (time) => spellAt(time)?.precipitation);
    } else if (name.startsWith('snowfall_')) {
      hourly[name] = rewrite(series, times, (time) => spellAt(time)?.snowfall);
    } else if (name.startsWith('weather_code_')) {
      hourly[name] = rewrite(series, times, (time) => spellAt(time)?.weatherCode);
    }
  }
  const daily: Record<string, (number | string | null)[]> = { ...body.daily };
  const dates = body.daily['time'] ?? [];
  const dayAt = (date: string): Day | undefined => DAYS.find((day) => day.date === date);
  for (const [name, series] of Object.entries(body.daily)) {
    if (!provided(series)) {
      continue;
    }
    if (name.startsWith('precipitation_sum_')) {
      daily[name] = rewrite(series, dates, (date) => dayAt(date)?.precipitationSum);
    } else if (name.startsWith('precipitation_hours_')) {
      daily[name] = rewrite(series, dates, (date) => dayAt(date)?.precipitationHours);
    } else if (name.startsWith('snowfall_sum_')) {
      daily[name] = rewrite(series, dates, (date) => dayAt(date)?.snowfallSum);
    } else if (name.startsWith('weather_code_')) {
      daily[name] = rewrite(series, dates, (date) => dayAt(date)?.weatherCode);
    }
  }
  return { ...body, hourly, daily };
}
