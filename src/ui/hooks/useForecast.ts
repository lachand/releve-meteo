import { useEffect, useState } from 'react';
import { MODEL_ORDER } from '../../domain/models';
import { attemptFromFailure, refreshDelayMs } from '../../domain/refresh';
import type { RefreshAttempt, RefreshHours } from '../../domain/refresh';
import type { Place } from '../../domain/types';
import type { HttpFailure, HttpResult } from '../../data/clients/http';
import type { ForecastResult } from '../../data/repository';
import { getForecast } from '../../data/repository';
import { ensureStorageHeadroom } from '../../pwa/storage';
import { usePageActive } from './usePageActive';

export type ForecastState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly result: ForecastResult }
  | { readonly status: 'error'; readonly failure: HttpFailure; readonly failedAt: number };

interface Settled {
  readonly place: Place;
  readonly outcome: HttpResult<ForecastResult>;
  /** Instant (epoch ms) ou l'echec a ete constate : base de l'heure de reprise annoncee. */
  readonly settledAt: number;
  /** La derniere tentative, pour ne pas reessayer trop tot apres un echec. */
  readonly attempt: RefreshAttempt;
}

/** Une relecture demandee par la minuterie, pour le lieu qui etait ouvert. */
interface Reload {
  readonly place: Place;
  readonly count: number;
}

/** Ce que la tentative dit : lue, ou pourquoi elle n'a pas pu l'etre. */
function attemptOf(outcome: HttpResult<ForecastResult>, atMs: number): RefreshAttempt {
  if (!outcome.ok) {
    return attemptFromFailure(atMs, outcome.failure);
  }
  if (!outcome.value.stale) {
    return { atMs, outcome: 'ok', retryAfterMs: null };
  }
  // Une copie perimee servie a la place de la lecture : la lecture a echoue, pour la raison donnee.
  return attemptFromFailure(atMs, outcome.value.failure ?? { kind: 'network' });
}

/**
 * Recharge la prevision quand le lieu change. N'appelle jamais apres
 * demontage. "loading" est derive (aucun resultat pour le lieu courant)
 * plutot que pose par un setState synchrone en tete d'effet.
 *
 * `refreshHours` : toutes les heures ou toutes les deux heures, la prevision affichee est relue sans que
 * l'ecran clignote, tant que la page est visible et le reseau disponible (jamais en arriere-plan de la
 * page : c'est le travail de la veille et des widgets). Une relecture qui echoue laisse l'ecran tel qu'il
 * est, date, et ne recommence qu'apres une attente (15 minutes, ou ce que le service demande, de 15 minutes a
 * six heures). La lecture passe par le cache : une copie plus recente, faite entretemps par le service
 * worker ou un widget, est reprise sans requete.
 */
export function useForecast(
  place: Place | null,
  refreshHours: RefreshHours = 0,
): ForecastState | null {
  const [settled, setSettled] = useState<Settled | null>(null);
  const [reload, setReload] = useState<Reload | null>(null);
  const active = usePageActive();

  useEffect(() => {
    if (place === null) {
      return;
    }
    let cancelled = false;
    // Une relecture de la minuterie, pour ce lieu : elle ne remplace jamais une prevision lisible par un echec.
    const automatic = reload !== null && reload.place === place;
    getForecast({ place, models: MODEL_ORDER }).then((outcome) => {
      if (!cancelled) {
        const settledAt = Date.now();
        const attempt = attemptOf(outcome, settledAt);
        setSettled((previous) =>
          automatic &&
          previous !== null &&
          previous.place === place &&
          previous.outcome.ok &&
          !(outcome.ok && !outcome.value.stale)
            ? { ...previous, attempt }
            : { place, outcome, settledAt, attempt },
        );
      }
      if (outcome.ok) {
        // Ecriture importante en cache : verifie le quota (SERVICE_WORKER.md 8).
        void ensureStorageHeadroom(Date.now());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [place, reload]);

  // La prochaine relecture : une minuterie, seulement pour le lieu dont la prevision est lue.
  const current = settled !== null && settled.place === place ? settled : null;
  const fetchedAtMs =
    current !== null && current.outcome.ok ? current.outcome.value.bundle.fetchedAt : null;
  const attempt = current === null ? null : current.attempt;
  useEffect(() => {
    if (place === null || attempt === null || !active) {
      return;
    }
    const delay = refreshDelayMs({
      fetchedAtMs,
      hours: refreshHours,
      lastAttempt: attempt,
      nowMs: Date.now(),
    });
    if (delay === null) {
      return;
    }
    const timer = setTimeout(
      () => setReload((previous) => ({ place, count: (previous?.count ?? 0) + 1 })),
      delay,
    );
    return () => clearTimeout(timer);
  }, [place, fetchedAtMs, attempt, active, refreshHours]);

  if (place === null) {
    return null;
  }
  if (current === null) {
    return { status: 'loading' };
  }
  return current.outcome.ok
    ? { status: 'ready', result: current.outcome.value }
    : { status: 'error', failure: current.outcome.failure, failedAt: current.settledAt };
}
