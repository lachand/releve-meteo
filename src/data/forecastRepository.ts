import { CACHE_TTL_MS } from '../domain/constants';
import type { ForecastBundle, ModelId, Place } from '../domain/types';
import { recordDiagnostic } from './cache/diagnostics';
import { getCachedForecast, setCachedForecast } from './cache/forecastStore';
import type { HttpFailure, HttpResult } from './clients/http';
import { fetchForecast } from './clients/openMeteo';
import { mapOpenMeteoResponse } from './mappers/openMeteoMapper';
import { enqueue } from './queue';

/*
 * La prevision d'un lieu, lue a travers le cache de la page. Ce module ne depend de rien qui
 * suppose une page (ni DOM, ni stockage local obligatoire) : le service worker et la page sans
 * interface des widgets lisent la prevision par ici, la meme que la page, et rechauffent ainsi
 * son cache sans seconde requete.
 */

export interface ForecastRequest {
  readonly place: Place;
  readonly models: readonly ModelId[];
  readonly forceRefresh?: boolean;
  /**
   * L'instant de la lecture, quand l'appelant le fixe (une veille, un widget, un essai) : il date la
   * prevision et sa duree de vie, et dit quelles heures sont deja passees. Absent : l'horloge de la machine.
   */
  readonly now?: Date;
}

export interface ForecastResult {
  readonly bundle: ForecastBundle;
  readonly fromCache: boolean;
  readonly stale: boolean; // servi hors ligne au dela du TTL
  readonly missingModels: readonly ModelId[];
  /**
   * Pourquoi la lecture n'a pas eu lieu quand une copie est servie a sa place (reseau coupe, limite d'appels,
   * serveur en panne) : celui qui actualise en arriere-plan ne doit pas prendre cette copie pour une lecture
   * fraiche, ni insister quand le service demande d'attendre. Absent quand le service a repondu ou que le
   * cache suffisait.
   */
  readonly failure?: HttpFailure;
}

/**
 * Un jour passe : les 24 dernieres heures s'affichent en 'estimated',
 * pour situer la prevision par rapport a ce qui vient de se passer.
 * Dix jours de deterministe : ECMWF et GFS portent la fin de la cascade,
 * l'ensemble ECMWF (15 jours) prend le relais dans la vue longue.
 */
export const PAST_DAYS = 1;
export const FORECAST_DAYS = 10;

function missingModelsOf(request: ForecastRequest, bundle: ForecastBundle): readonly ModelId[] {
  return request.models.filter((model) => bundle.series[model] === undefined);
}

export async function getForecast(request: ForecastRequest): Promise<HttpResult<ForecastResult>> {
  const cacheKey = {
    placeId: request.place.id,
    models: request.models,
    pastDays: PAST_DAYS,
    forecastDays: FORECAST_DAYS,
  };
  const now = request.now?.getTime() ?? Date.now();
  const cached = await getCachedForecast(cacheKey);

  if (!request.forceRefresh && cached !== null && cached.expiresAt > now) {
    return {
      ok: true,
      value: {
        bundle: cached.bundle,
        fromCache: true,
        stale: false,
        missingModels: missingModelsOf(request, cached.bundle),
      },
    };
  }

  const queueKey = `forecast:${cacheKey.placeId}|${[...cacheKey.models].sort().join(',')}|${cacheKey.pastDays}|${cacheKey.forecastDays}`;
  return enqueue(queueKey, async () => {
    const response = await fetchForecast({
      latitude: request.place.latitude,
      longitude: request.place.longitude,
      models: request.models,
      pastDays: PAST_DAYS,
      forecastDays: FORECAST_DAYS,
    });

    recordDiagnostic('forecast', response, now);
    if (!response.ok) {
      if (cached !== null) {
        return {
          ok: true,
          value: {
            bundle: cached.bundle,
            fromCache: true,
            stale: true,
            missingModels: missingModelsOf(request, cached.bundle),
            failure: response.failure,
          },
        } satisfies HttpResult<ForecastResult>;
      }
      return response;
    }

    const mapped = mapOpenMeteoResponse({
      place: request.place,
      requestedModels: request.models,
      response: response.value,
      now: new Date(now),
      fetchedAt: now,
    });
    if (!mapped.ok) {
      recordDiagnostic('forecast', mapped, now);
      return mapped;
    }

    await setCachedForecast(cacheKey, mapped.value.bundle, now, now + CACHE_TTL_MS.forecast);
    return {
      ok: true,
      value: {
        bundle: mapped.value.bundle,
        fromCache: false,
        stale: false,
        missingModels: mapped.value.missingModels,
      },
    } satisfies HttpResult<ForecastResult>;
  });
}
