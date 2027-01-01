import { isValidHours } from '../../domain/alertSchedule';
import { DEFAULT_DESIGN_DIRECTION, normalizeDesignDirection } from '../../domain/designDirections';
import { DEFAULT_REFRESH_HOURS, normalizeRefreshHours } from '../../domain/refresh';
import type { RefreshHours } from '../../domain/refresh';
import { NO_SLOT_THRESHOLDS, readSlotThresholds } from '../../domain/slots';
import type { AlertRule, Place, Preferences, SlotThresholds } from '../../domain/types';

const STORAGE_KEY = 'meteo-fr:prefs';

export function defaultPreferences(): Preferences {
  return {
    version: 1,
    favourites: [],
    units: { temperature: 'C', wind: 'kmh' },
    theme: 'auto',
    direction: DEFAULT_DESIGN_DIRECTION,
    display: { quick: false },
    refresh: { hours: DEFAULT_REFRESH_HOURS },
    solar: { peakKwp: null },
    slots: NO_SLOT_THRESHOLDS,
    apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
    alerts: [],
  };
}

// Repli en memoire : localStorage indisponible (mode prive strict) ou lecture
// deja tombee sur des defauts a cause d'un JSON corrompu ou d'une version
// inconnue, cf. ARCHITECTURE.md section 4.6.
let memoryFallback: Preferences | null = null;

function isPreferences(value: unknown): value is Preferences {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { version?: unknown }).version === 1 &&
    Array.isArray((value as { favourites?: unknown }).favourites)
  );
}

const ALERT_VARIABLES: ReadonlySet<unknown> = new Set(['temperature', 'precipitation', 'wind']);
const AIR_ALERT_VARIABLES: ReadonlySet<unknown> = new Set(['uv', 'aqi', 'pm25', 'pollen']);

export function isAlertRule(value: unknown): value is AlertRule {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const rule = value as Record<string, unknown>;
  return (
    typeof rule.id === 'string' &&
    typeof rule.placeId === 'string' &&
    typeof rule.threshold === 'number' &&
    Number.isFinite(rule.threshold) &&
    typeof rule.enabled === 'boolean' &&
    (rule.kind === 'air'
      ? // L'air, les pollens et l'UV : toujours « au-dessus de », grandeurs propres.
        AIR_ALERT_VARIABLES.has(rule.variable) && rule.comparator === 'gt'
      : ALERT_VARIABLES.has(rule.variable) &&
        (rule.comparator === 'lt' || rule.comparator === 'gt') &&
        // Les regles enregistrees avant l'alerte d'ecart n'ont pas de `kind`.
        (rule.kind === undefined ||
          rule.kind === 'value' ||
          rule.kind === 'spread' ||
          // Probabilite d'ensemble : un pourcentage lisible, sinon la regle est ecartee.
          (rule.kind === 'probability' &&
            typeof rule.probability === 'number' &&
            rule.probability > 0 &&
            rule.probability <= 100)))
  );
}

/**
 * Une regle lisible, ses champs facultatifs nettoyes : une plage ou une pause mal formee est
 * retiree, jamais gardee (une plage illisible ferait taire la regle, une pause illisible aussi) ;
 * la regle, elle, reste. Une regle d'avant ces champs passe telle quelle.
 */
function cleanedRule(rule: AlertRule): AlertRule {
  const raw = rule as { hours?: unknown; pausedUntilUtcMs?: unknown };
  const hoursOk = raw.hours === undefined || isValidHours(raw.hours);
  const pauseOk =
    raw.pausedUntilUtcMs === undefined ||
    (typeof raw.pausedUntilUtcMs === 'number' && Number.isFinite(raw.pausedUntilUtcMs));
  if (hoursOk && pauseOk) {
    return rule;
  }
  const { hours, pausedUntilUtcMs, ...rest } = rule;
  return {
    ...rest,
    ...(hoursOk && hours !== undefined ? { hours } : {}),
    ...(pauseOk && pausedUntilUtcMs !== undefined ? { pausedUntilUtcMs } : {}),
  };
}

/** Les regles lisibles d'une liste lue du stockage ou d'une sauvegarde, champs facultatifs nettoyes. */
export function readAlertRules(values: readonly unknown[]): AlertRule[] {
  return values.filter(isAlertRule).map(cleanedRule);
}

/** Puissance crete maximale acceptee, kWc : au-dela, c'est une faute de frappe. */
export const PEAK_KWP_MAX = 100;

/** Puissance crete exploitable (arrondie au dixieme), ou null : jamais 0 ni une valeur absurde. */
export function validPeakKwp(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > PEAK_KWP_MAX) {
    return null;
  }
  return Math.round(value * 10) / 10;
}

const API_KEY_FORMAT = /^[\x21-\x7e]{8,4096}$/;

/**
 * Une cle d'API exploitable, sans les espaces ni retours a la ligne d'un copier-coller, ou `null` : d'au
 * moins 8 caracteres, tous ASCII imprimables et sans espace (un en-tete HTTP n'en accepte pas d'autres, et
 * `fetch` leve une erreur sur un caractere hors ASCII). On ne garde jamais une cle a moitie valide.
 */
export function validApiKey(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return API_KEY_FORMAT.test(trimmed) ? trimmed : null;
}

/**
 * Une empreinte courte (FNV-1a sur 32 bits) d'une cle, pour recharger un jeu de donnees quand la cle
 * change sans jamais mettre la cle elle-meme dans un identifiant. Ce n'est pas un condensat
 * cryptographique : elle ne protege rien, elle distingue deux cles saisies a la suite.
 */
export function apiKeyFingerprint(key: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Les cles relues du stockage : une entree absente, d'un enregistrement ancien ou abimee vaut `null`. */
function readApiKeys(stored: unknown): Preferences['apiKeys'] {
  const keys = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  return {
    meteofrance: validApiKey(keys.meteofrance),
    // Un enregistrement d'avant la cle des observations n'en a pas : elle vaut null, et celle du
    // bulletin continue de servir.
    meteofranceObservations: validApiKey(keys.meteofranceObservations),
    infoclimat: validApiKey(keys.infoclimat),
  };
}

/**
 * La cle qui ouvre l'API « Donnees d'observation » de Meteo-France : la cle des observations quand
 * l'utilisateur en a saisi une, sinon celle du bulletin d'avalanche (une seule application du portail,
 * souscrite aux deux API, n'a qu'une cle). Jamais la cle d'un autre service.
 */
export function observationsApiKey(apiKeys: Preferences['apiKeys']): string | null {
  return apiKeys.meteofranceObservations ?? apiKeys.meteofrance;
}

/** Regles lisibles seulement : une regle mal formee est ecartee, jamais evaluee. */
function normalize(preferences: Preferences): Preferences {
  const alerts: unknown = (preferences as { alerts?: unknown }).alerts;
  const solar = (preferences as { solar?: { peakKwp?: unknown } }).solar;
  const rawRefresh: unknown = (preferences as { refresh?: unknown }).refresh;
  const refresh =
    typeof rawRefresh === 'object' && rawRefresh !== null
      ? (rawRefresh as { hours?: unknown })
      : undefined;
  return {
    ...preferences,
    apiKeys: readApiKeys((preferences as { apiKeys?: unknown }).apiKeys),
    // Un enregistrement d'avant les directions visuelles n'a pas de `direction` : l'aspect d'origine.
    direction: normalizeDesignDirection((preferences as { direction?: unknown }).direction),
    // Un enregistrement d'avant la lecture rapide n'a pas de `display` : lecture complete.
    display: { quick: (preferences as { display?: { quick?: unknown } }).display?.quick === true },
    // Un enregistrement d'avant l'actualisation automatique n'a pas de `refresh` : toutes les heures.
    refresh: { hours: normalizeRefreshHours(refresh?.hours) },
    alerts: Array.isArray(alerts) ? readAlertRules(alerts) : [],
    solar: { peakKwp: validPeakKwp(solar?.peakKwp) },
    // Un enregistrement d'avant les seuils de « Quand ? » n'a pas de `slots` : aucun seuil.
    slots: readSlotThresholds((preferences as { slots?: unknown }).slots),
  };
}

export function readPreferences(): Preferences {
  if (memoryFallback !== null) {
    return memoryFallback;
  }
  if (typeof localStorage === 'undefined') {
    return defaultPreferences();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return defaultPreferences();
    }
    const parsed: unknown = JSON.parse(raw);
    return isPreferences(parsed) ? normalize(parsed) : defaultPreferences();
  } catch {
    return defaultPreferences();
  }
}

export function writePreferences(preferences: Preferences): void {
  if (typeof localStorage === 'undefined') {
    memoryFallback = preferences;
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    memoryFallback = null;
  } catch {
    memoryFallback = preferences;
  }
}

/** Reinitialise le repli memoire. Utilise par les tests. */
export function resetMemoryPreferencesForTests(): void {
  memoryFallback = null;
}

export interface AddFavouriteResult {
  readonly preferences: Preferences;
  readonly wasFirstFavourite: boolean;
}

/** Idempotent : ajouter un lieu deja favori le laisse a sa place. */
export function addFavourite(preferences: Preferences, place: Place): AddFavouriteResult {
  if (preferences.favourites.some((favourite) => favourite.id === place.id)) {
    return { preferences, wasFirstFavourite: false };
  }
  return {
    preferences: { ...preferences, favourites: [...preferences.favourites, place] },
    wasFirstFavourite: preferences.favourites.length === 0,
  };
}

export function removeFavourite(preferences: Preferences, placeId: string): Preferences {
  return {
    ...preferences,
    favourites: preferences.favourites.filter((favourite) => favourite.id !== placeId),
  };
}

/** `orderedIds` porte l'ordre voulu en entier ; tout id inconnu est ignore. */
export function reorderFavourites(
  preferences: Preferences,
  orderedIds: readonly string[],
): Preferences {
  const byId = new Map(preferences.favourites.map((favourite) => [favourite.id, favourite]));
  const reordered = orderedIds
    .map((id) => byId.get(id))
    .filter((favourite): favourite is Place => favourite !== undefined);
  return { ...preferences, favourites: reordered };
}

export function setAlias(
  preferences: Preferences,
  placeId: string,
  alias: string | null,
): Preferences {
  return {
    ...preferences,
    favourites: preferences.favourites.map((favourite) =>
      favourite.id === placeId ? { ...favourite, alias } : favourite,
    ),
  };
}

export function setWindUnit(preferences: Preferences, wind: 'kmh' | 'kt'): Preferences {
  return { ...preferences, units: { ...preferences.units, wind } };
}

export function setTheme(preferences: Preferences, theme: Preferences['theme']): Preferences {
  return { ...preferences, theme };
}

export function setDirection(
  preferences: Preferences,
  direction: Preferences['direction'],
): Preferences {
  return { ...preferences, direction };
}

export function setQuickReading(preferences: Preferences, quick: boolean): Preferences {
  return { ...preferences, display: { quick } };
}

/** Le rythme d'actualisation automatique ; une valeur hors des trois choix vaut le rythme par defaut. */
export function setRefreshHours(preferences: Preferences, hours: RefreshHours): Preferences {
  return { ...preferences, refresh: { hours: normalizeRefreshHours(hours) } };
}

/** Les seuils de « Quand ? » : un seuil illisible ou hors bornes est ecarte, jamais garde a moitie. */
export function setSlotThresholds(preferences: Preferences, slots: SlotThresholds): Preferences {
  return { ...preferences, slots: readSlotThresholds(slots) };
}

export function setPeakKwp(preferences: Preferences, peakKwp: number | null): Preferences {
  return { ...preferences, solar: { peakKwp: validPeakKwp(peakKwp) } };
}

export function setApiKey(
  preferences: Preferences,
  kind: keyof Preferences['apiKeys'],
  key: string | null,
): Preferences {
  return { ...preferences, apiKeys: { ...preferences.apiKeys, [kind]: validApiKey(key) } };
}

export function setAlerts(preferences: Preferences, alerts: readonly AlertRule[]): Preferences {
  return { ...preferences, alerts };
}

export function addAlert(preferences: Preferences, rule: AlertRule): Preferences {
  return setAlerts(preferences, [...preferences.alerts, rule]);
}

export function toggleAlert(preferences: Preferences, id: string): Preferences {
  return setAlerts(
    preferences,
    preferences.alerts.map((rule) => (rule.id === id ? { ...rule, enabled: !rule.enabled } : rule)),
  );
}

/**
 * Met une regle en pause jusqu'a cet instant (epoch ms), ou la reprend (null). Une regle inconnue ne
 * change rien. Reprendre retire le champ : une regle sans pause est la meme qu'avant les pauses.
 */
export function setAlertPause(
  preferences: Preferences,
  id: string,
  untilUtcMs: number | null,
): Preferences {
  return setAlerts(
    preferences,
    preferences.alerts.map((rule) => {
      if (rule.id !== id) {
        return rule;
      }
      if (untilUtcMs === null) {
        const { pausedUntilUtcMs: _paused, ...rest } = rule;
        return rest;
      }
      return { ...rule, pausedUntilUtcMs: untilUtcMs };
    }),
  );
}

export function removeAlert(preferences: Preferences, id: string): Preferences {
  return setAlerts(
    preferences,
    preferences.alerts.filter((rule) => rule.id !== id),
  );
}
