export type HttpFailure =
  | { readonly kind: 'rate_limited'; readonly retryAfterMs: number }
  | { readonly kind: 'server_error'; readonly status: number }
  | { readonly kind: 'network' }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'aborted' }
  | { readonly kind: 'malformed'; readonly detail: string };

export type HttpResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: HttpFailure };

/**
 * Le code HTTP derriere un echec, quand il y en a un : un 4xx (autre que 429) est rendu en `malformed`
 * avec « HTTP 404 » pour detail, un 5xx en `server_error`, un 429 en `rate_limited`. Rien pour les
 * echecs sans reponse (reseau, delai, abandon) ni pour une reponse illisible.
 */
export function httpStatusOf(failure: HttpFailure): number | null {
  if (failure.kind === 'server_error') {
    return failure.status;
  }
  if (failure.kind === 'rate_limited') {
    return 429;
  }
  if (failure.kind === 'malformed') {
    const match = /^HTTP (\d{3})$/.exec(failure.detail);
    return match === null ? null : Number(match[1]);
  }
  return null;
}

export interface RequestOptions {
  readonly timeoutMs?: number; // defaut 10000
  readonly retries?: number; // defaut 2, backoff exponentiel avec jitter
  readonly signal?: AbortSignal;
  /**
   * En-tetes de la requete, par exemple la cle d'une API : l'appelant les met ici et jamais dans
   * l'adresse, que l'on peut journaliser ; ce module n'en garde aucune trace.
   */
  readonly headers?: Readonly<Record<string, string>>;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRIES = 2;
const BACKOFF_BASE_MS = 300;
const DEFAULT_RETRY_AFTER_MS = 5_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Backoff exponentiel (300ms, 600ms, 1200ms, ...) avec 30% de gigue pour
// eviter que des clients synchronises ne cognent le serveur au meme instant.
function backoffDelayMs(attempt: number): number {
  const base = BACKOFF_BASE_MS * 2 ** attempt;
  return base + Math.random() * base * 0.3;
}

function parseRetryAfterMs(header: string | null): number {
  if (header === null) {
    return DEFAULT_RETRY_AFTER_MS;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  return DEFAULT_RETRY_AFTER_MS;
}

function isRetryable(failure: HttpFailure): boolean {
  return (
    failure.kind === 'network' || failure.kind === 'timeout' || failure.kind === 'server_error'
  );
}

type BodyParser<T> = (response: Response) => Promise<T>;

async function parseJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function parseText(response: Response): Promise<string> {
  return response.text();
}

/**
 * Decompresse un corps gzip servi tel quel (fichier `.csv.gz` avec
 * `Content-Type: application/gzip`, que le navigateur ne decode pas de
 * lui-meme, contrairement a `Content-Encoding: gzip`).
 */
async function parseGzipText(response: Response): Promise<string> {
  if (response.body === null) {
    return '';
  }
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

async function attemptRequest<T>(
  url: string,
  timeoutMs: number,
  callerSignal: AbortSignal | undefined,
  headers: RequestOptions['headers'],
  parse: BodyParser<T>,
): Promise<HttpResult<T>> {
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const signal =
    callerSignal === undefined
      ? timeoutController.signal
      : AbortSignal.any([timeoutController.signal, callerSignal]);

  try {
    let response: Response;
    try {
      response = await fetch(url, headers === undefined ? { signal } : { signal, headers });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          ok: false,
          failure: { kind: callerSignal?.aborted === true ? 'aborted' : 'timeout' },
        };
      }
      return { ok: false, failure: { kind: 'network' } };
    }

    if (response.status === 429) {
      return {
        ok: false,
        failure: {
          kind: 'rate_limited',
          retryAfterMs: parseRetryAfterMs(response.headers.get('Retry-After')),
        },
      };
    }
    if (response.status >= 500) {
      return { ok: false, failure: { kind: 'server_error', status: response.status } };
    }
    if (!response.ok) {
      return { ok: false, failure: { kind: 'malformed', detail: `HTTP ${response.status}` } };
    }

    try {
      const value = await parse(response);
      return { ok: true, value };
    } catch {
      return { ok: false, failure: { kind: 'malformed', detail: 'JSON invalide' } };
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Aucune exception n'est levee pour un echec reseau. Les erreurs sont des valeurs. */
export function request<T>(url: string, options: RequestOptions = {}): Promise<HttpResult<T>> {
  return requestWith<T>(url, options, parseJson);
}

/** Variante texte ; `gzip: true` pour un fichier compresse servi brut. */
export function requestText(
  url: string,
  options: RequestOptions & { readonly gzip?: boolean } = {},
): Promise<HttpResult<string>> {
  return requestWith(url, options, options.gzip === true ? parseGzipText : parseText);
}

async function requestWith<T>(
  url: string,
  options: RequestOptions,
  parse: BodyParser<T>,
): Promise<HttpResult<T>> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;

  let attempt = 0;
  for (;;) {
    const result = await attemptRequest<T>(url, timeoutMs, options.signal, options.headers, parse);
    if (result.ok || attempt >= retries || !isRetryable(result.failure)) {
      return result;
    }
    await delay(backoffDelayMs(attempt));
    attempt += 1;
  }
}
