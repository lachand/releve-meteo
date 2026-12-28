import type { ReanalysisWindow } from '../../domain/rainCalibration';
import type { LocalIsoHour } from '../../domain/types';
import { request } from './http';
import type { HttpResult } from './http';

/*
 * Pluie horaire de la reanalyse ERA5 (archive-api.open-meteo.com) pour les
 * jours annonces que la station n'a pas pu trancher : une estimation sur une
 * maille d'environ 30 km, jamais une mesure, publiee avec environ cinq jours
 * de retard. Une seule requete pour tous les jours en attente d'un lieu. Seules
 * les coordonnees du lieu partent, comme pour la prevision.
 *
 * `models=era5` est demande en toutes lettres : sans lui le service choisit
 * « best_match », un autre produit pour les jours recents (autre maille,
 * cumuls differents, des valeurs jusqu'a aujourd'hui), et l'etiquette
 * « reanalyse ERA5 » serait fausse. Avec ERA5, la serie s'arrete bien environ
 * cinq jours avant aujourd'hui (capture du 28 decembre : derniere heure
 * connue le 23 a minuit), ce que `reanalysisDelayDays` suppose.
 */

interface RawRainReanalysis {
  readonly hourly?: {
    readonly time?: readonly string[];
    readonly precipitation?: readonly (number | null)[];
  };
}

export function buildRainReanalysisUrl(input: {
  readonly latitude: number;
  readonly longitude: number;
  readonly window: ReanalysisWindow;
}): string {
  const url = new URL('https://archive-api.open-meteo.com/v1/archive');
  url.searchParams.set('latitude', String(input.latitude));
  url.searchParams.set('longitude', String(input.longitude));
  url.searchParams.set('hourly', 'precipitation');
  url.searchParams.set('models', 'era5');
  url.searchParams.set('timezone', 'Europe/Paris');
  url.searchParams.set('start_date', input.window.startDate);
  url.searchParams.set('end_date', input.window.endDate);
  return url.toString();
}

/** La pluie de chaque heure connue ; une heure sans valeur est absente, jamais un zero. */
export function mapRainReanalysis(
  raw: RawRainReanalysis,
): HttpResult<ReadonlyMap<LocalIsoHour, number>> {
  const times = raw.hourly?.time;
  const values = raw.hourly?.precipitation;
  if (times === undefined || values === undefined) {
    return {
      ok: false,
      failure: { kind: 'malformed', detail: 'reanalyse sans serie horaire de pluie' },
    };
  }
  const hourly = new Map<LocalIsoHour, number>();
  for (const [index, time] of times.entries()) {
    const value = values[index] ?? null;
    if (value !== null) {
      hourly.set(time as LocalIsoHour, value);
    }
  }
  return { ok: true, value: hourly };
}

export async function fetchRainReanalysis(input: {
  readonly latitude: number;
  readonly longitude: number;
  readonly window: ReanalysisWindow;
  readonly signal?: AbortSignal;
}): Promise<HttpResult<ReadonlyMap<LocalIsoHour, number>>> {
  const result = await request<RawRainReanalysis>(buildRainReanalysisUrl(input), {
    signal: input.signal,
    timeoutMs: 25000,
  });
  return result.ok ? mapRainReanalysis(result.value) : result;
}
