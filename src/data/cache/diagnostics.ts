import type { HttpFailure, HttpResult } from '../clients/http';

/*
 * Journal de diagnostic local : pour chaque source de donnees, la derniere
 * lecture reussie et le dernier echec (nature et heure). Reste sur cet
 * appareil, ne contient que des heures et des natures d'echec, jamais une
 * requete ni une adresse. Il sert a dire ce qui ne repond pas, sans console.
 */

export const DIAGNOSTIC_SOURCES = [
  'forecast',
  'ensemble',
  'verification',
  'station',
  'vigilance',
  'airQuality',
  'nowcast',
  'grid',
  'normals',
  'marine',
  'lightning',
  'satellite',
  'previousDay',
  'observations',
  'apkRelease',
  'avalanche',
  'soil',
  'river',
  'obsStations',
  'stationObs',
] as const;

export type DiagnosticSource = (typeof DIAGNOSTIC_SOURCES)[number];

export interface SourceDiagnostic {
  /** Derniere lecture reussie, epoch ms. */
  readonly lastSuccess: number | null;
  readonly lastFailure: {
    readonly at: number;
    readonly kind: HttpFailure['kind'];
    /** Code HTTP quand la source en a repondu un. */
    readonly status: number | null;
  } | null;
}

export type Diagnostics = Readonly<Record<DiagnosticSource, SourceDiagnostic>>;

const STORAGE_KEY = 'meteo-fr:diagnostics';
const FAILURE_KINDS: ReadonlySet<unknown> = new Set([
  'rate_limited',
  'server_error',
  'network',
  'timeout',
  'aborted',
  'malformed',
]);

/** Ce que le journal demande au stockage local. */
interface LocalStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Le stockage local, ou une erreur quand il n'y en a pas : un service worker n'en a pas, la veille qui y
 * tourne garde alors son journal en memoire, comme une page en mode prive. Aucune declaration du DOM
 * n'est requise, pour que le service worker puisse lire la prevision par le meme chemin que la page.
 */
function localStore(): LocalStore {
  const store = (globalThis as unknown as { localStorage?: LocalStore }).localStorage;
  if (store === undefined) {
    throw new Error('Pas de stockage local');
  }
  return store;
}

const EMPTY: SourceDiagnostic = { lastSuccess: null, lastFailure: null };

function emptyDiagnostics(): Diagnostics {
  return Object.fromEntries(DIAGNOSTIC_SOURCES.map((source) => [source, EMPTY])) as Diagnostics;
}

let memory: Diagnostics | null = null;

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readEntry(raw: unknown): SourceDiagnostic {
  const entry = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const failure = entry.lastFailure as Record<string, unknown> | null | undefined;
  return {
    lastSuccess: isTime(entry.lastSuccess) ? entry.lastSuccess : null,
    lastFailure:
      failure !== null &&
      typeof failure === 'object' &&
      isTime(failure.at) &&
      FAILURE_KINDS.has(failure.kind)
        ? {
            at: failure.at,
            kind: failure.kind as HttpFailure['kind'],
            status: isTime(failure.status) ? failure.status : null,
          }
        : null,
  };
}

/** Journal courant ; une source jamais lue, ou un stockage illisible, vaut « rien a dire ». */
export function readDiagnostics(): Diagnostics {
  if (memory !== null) {
    return memory;
  }
  try {
    const raw: unknown = JSON.parse(localStore().getItem(STORAGE_KEY) ?? 'null');
    const stored = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    return Object.fromEntries(
      DIAGNOSTIC_SOURCES.map((source) => [source, readEntry(stored[source])]),
    ) as Diagnostics;
  } catch {
    return emptyDiagnostics();
  }
}

function write(next: Diagnostics): void {
  try {
    localStore().setItem(STORAGE_KEY, JSON.stringify(next));
    memory = null;
  } catch {
    // Quota ou mode prive : le journal de la session suffit.
    memory = next;
  }
}

/** Note l'issue d'une lecture reseau de cette source. */
export function recordDiagnostic(
  source: DiagnosticSource,
  result: HttpResult<unknown>,
  now: number,
): void {
  const current = readDiagnostics();
  const entry = current[source];
  const next: SourceDiagnostic = result.ok
    ? { ...entry, lastSuccess: now }
    : {
        ...entry,
        lastFailure: {
          at: now,
          kind: result.failure.kind,
          status: 'status' in result.failure ? result.failure.status : null,
        },
      };
  write({ ...current, [source]: next });
}

export function clearDiagnostics(): void {
  memory = null;
  try {
    localStore().removeItem(STORAGE_KEY);
  } catch {
    // Rien a effacer.
  }
}

export function resetDiagnosticsForTests(): void {
  memory = null;
}
