import type { Place, Preferences } from './types';

/*
 * Actualisation automatique des previsions : combien d'heures entre deux
 * lectures, quand la prochaine est due, quels lieux, et ce que la derniere
 * a fait. Pur : le temps courant est toujours un parametre. Le reglage vaut
 * pour la page ouverte comme pour l'application fermee (Android, ou
 * navigateur installe qui accorde la synchronisation periodique).
 */

/** Heures entre deux actualisations automatiques ; 0 : jamais. */
export type RefreshHours = Preferences['refresh']['hours'];

/** Ordre propose a l'ecran : les rythmes d'abord, « jamais » en dernier. */
export const REFRESH_CHOICES: readonly RefreshHours[] = [1, 2, 0];

/** Toutes les heures : la duree de vie d'une prevision gardee (CACHE_TTL_MS.forecast). */
export const DEFAULT_REFRESH_HOURS: RefreshHours = 1;

/** Un reglage lu du stockage ou d'une sauvegarde : tout ce qui n'est pas un des trois choix vaut le defaut. */
export function normalizeRefreshHours(value: unknown): RefreshHours {
  return value === 0 || value === 1 || value === 2 ? value : DEFAULT_REFRESH_HOURS;
}

/**
 * Lieux actualises application fermee, favoris d'abord : le quota gratuit d'Open-Meteo se partage avec les
 * autres usagers de la meme adresse, et une lecture de prevision (tous les modeles, dix jours) pese plus
 * qu'un appel simple.
 */
export const REFRESH_MAX_PLACES = 5;

/** Attente apres un echec ordinaire (reseau, serveur, reponse illisible) : jamais de boucle serree. */
export const REFRESH_RETRY_MS = 15 * 60 * 1000;

/** Attente apres une limite d'appels sans consigne du service. */
export const REFRESH_LIMITED_MS = 60 * 60 * 1000;

/** Au plus cette attente, meme si le service demande plus : une consigne absurde ne gele pas l'actualisation. */
export const REFRESH_LIMITED_MAX_MS = 6 * 60 * 60 * 1000;

/** Delai minimal d'une minuterie : une echeance deja passee ne declenche pas une rafale de lectures. */
export const REFRESH_MIN_DELAY_MS = 30 * 1000;

const HOUR_MS = 60 * 60 * 1000;

/** La derniere tentative d'actualisation, pour ne pas reessayer trop tot apres un echec. */
export interface RefreshAttempt {
  readonly atMs: number;
  readonly outcome: 'ok' | 'failed' | 'rate_limited';
  /** Delai demande par le service apres une limite d'appels, ou null. */
  readonly retryAfterMs: number | null;
}

/** Le minimum dont le domaine a besoin d'un echec reseau : sa nature, et le delai que le service demande. */
export interface FailureKind {
  readonly kind: string;
  readonly retryAfterMs?: number | null;
}

/** Une tentative echouee, rangee selon ce qu'il faut attendre ensuite. */
export function attemptFromFailure(atMs: number, failure: FailureKind): RefreshAttempt {
  return failure.kind === 'rate_limited'
    ? { atMs, outcome: 'rate_limited', retryAfterMs: failure.retryAfterMs ?? null }
    : { atMs, outcome: 'failed', retryAfterMs: null };
}

export interface RefreshInput {
  /** Instant ou la prevision affichee a ete lue, ou null quand il n'y en a pas. */
  readonly fetchedAtMs: number | null;
  readonly hours: RefreshHours;
  readonly lastAttempt: RefreshAttempt | null;
}

function waitAfter(attempt: RefreshAttempt): number {
  if (attempt.outcome === 'ok') {
    return 0;
  }
  if (attempt.outcome === 'failed') {
    return REFRESH_RETRY_MS;
  }
  const asked = attempt.retryAfterMs ?? REFRESH_LIMITED_MS;
  return Math.min(Math.max(asked, REFRESH_RETRY_MS), REFRESH_LIMITED_MAX_MS);
}

/**
 * L'instant (epoch ms) de la prochaine actualisation, ou null quand elle est coupee. Une prevision jamais
 * lue est due tout de suite ; sinon l'intervalle court depuis sa lecture, repousse apres un echec.
 */
export function nextRefreshAt(input: RefreshInput): number | null {
  if (input.hours === 0) {
    return null;
  }
  const base = input.fetchedAtMs === null ? 0 : input.fetchedAtMs + input.hours * HOUR_MS;
  if (input.lastAttempt === null) {
    return base;
  }
  return Math.max(base, input.lastAttempt.atMs + waitAfter(input.lastAttempt));
}

export function refreshDue(input: RefreshInput & { readonly nowMs: number }): boolean {
  const next = nextRefreshAt(input);
  return next !== null && input.nowMs >= next;
}

/** Le delai d'une minuterie jusqu'a l'echeance, jamais sous le delai minimal ; null quand rien n'est prevu. */
export function refreshDelayMs(input: RefreshInput & { readonly nowMs: number }): number | null {
  const next = nextRefreshAt(input);
  return next === null ? null : Math.max(next - input.nowMs, REFRESH_MIN_DELAY_MS);
}

/** Le pas de la veille du navigateur quand l'actualisation est coupee : la veille des alertes garde ses trois heures. */
export const WATCH_IDLE_INTERVAL_MS = 3 * HOUR_MS;

/**
 * Le rythme que la veille du navigateur demande, en ms : celui de l'actualisation, ou trois heures quand elle
 * est coupee. Le navigateur l'allonge de toute facon a sa guise (souvent 12 h ou plus) : c'est une demande.
 */
export function watchIntervalMs(hours: RefreshHours): number {
  return hours === 0 ? WATCH_IDLE_INTERVAL_MS : hours * HOUR_MS;
}

/** Les lieux a actualiser : sans doublon, dans l'ordre donne (favoris d'abord), au plus `max`. */
export function refreshPlaces(
  places: readonly Place[],
  max: number = REFRESH_MAX_PLACES,
): readonly Place[] {
  const seen = new Set<string>();
  const kept: Place[] = [];
  for (const place of places) {
    if (!seen.has(place.id)) {
      seen.add(place.id);
      kept.push(place);
    }
  }
  return kept.slice(0, max);
}

/**
 * Ce que la derniere actualisation en arriere-plan a fait : qui l'a menee, combien de lieux elle a essaye,
 * combien ont reussi, et si le service a demande d'attendre (limite d'appels).
 */
export interface RefreshRecord {
  readonly atMs: number;
  readonly source: 'android' | 'service-worker';
  readonly tried: number;
  readonly ok: number;
  readonly limited: boolean;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** Un enregistrement lu du stockage : lisible tel quel, ou null (rien a dire, jamais un zero). */
export function normalizeRefreshRecord(value: unknown): RefreshRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const { atMs, source, tried, ok, limited } = record;
  if (
    typeof atMs !== 'number' ||
    !Number.isFinite(atMs) ||
    (source !== 'android' && source !== 'service-worker') ||
    !isCount(tried) ||
    !isCount(ok) ||
    ok > tried ||
    typeof limited !== 'boolean'
  ) {
    return null;
  }
  return { atMs, source, tried, ok, limited };
}
