import type { DesignDirection } from './designDirections';

/**
 * Modeles deterministes interroges chez Open-Meteo. Catalogue complet
 * (portee, maille, forces, faiblesses) dans `models.ts`.
 */
export type ModelId = 'arome' | 'arome_france' | 'icon_d2' | 'arpege' | 'icon_eu' | 'ecmwf' | 'gfs';

export type Provenance = 'observed' | 'estimated' | 'forecast';

export type TerrainKind = 'coastal' | 'mountain' | 'plateau' | 'plain';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unavailable';

export type WeatherVariable = 'temperature' | 'precipitation' | 'wind';

/** Instant ISO 8601 local, timezone Europe/Paris, ex: '2026-08-17T14:00'. */
export type LocalIsoHour = string;

export interface Place {
  readonly id: string; // `${lat.toFixed(4)}:${lon.toFixed(4)}`
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number; // metres
  readonly admin: string | null; // departement
  readonly alias: string | null; // saisi par l'utilisateur
}

export interface TerrainProfile {
  readonly kind: TerrainKind;
  readonly elevation: number;
  readonly distanceToCoastKm: number;
}

/** Une mesure porte toujours sa provenance. Jamais de number nu dans le domaine. */
export interface Measure {
  readonly value: number | null;
  readonly provenance: Provenance;
}

export interface HourlyPoint {
  readonly time: LocalIsoHour;
  readonly temperature: Measure;
  readonly precipitation: Measure;
  readonly windSpeed: Measure;
  readonly windGust: Measure;
  readonly windDirection: Measure;
  readonly pressure: Measure;
  readonly dewPoint: Measure;
  readonly cloudCover: Measure;
  readonly radiation: Measure;
  /** Humidite relative a 2 m, %. */
  readonly humidity: Measure;
  /** Temperature ressentie, °C. */
  readonly apparentTemperature: Measure;
  /** Probabilite de precipitation, %. Absente pour la plupart des modeles deterministes. */
  readonly precipitationProbability: Measure;
  /** Chute de neige, cm par heure. */
  readonly snowfall: Measure;
  /** Energie potentielle convective disponible, J/kg. Moteur des orages. */
  readonly cape: Measure;
  /** Visibilite, m. */
  readonly visibility: Measure;
  /** Altitude de l'isotherme 0 °C, m. */
  readonly freezingLevel: Measure;
  /** Code de temps WMO (table WW simplifiee Open-Meteo). */
  readonly weatherCode: number | null;
  /** Jour (true) ou nuit (false) au sens astronomique, null si inconnu. */
  readonly isDay: boolean | null;
}

export interface DailyPoint {
  readonly date: string; // 'YYYY-MM-DD'
  readonly tempMax: Measure;
  readonly tempMin: Measure;
  readonly precipitationSum: Measure;
  readonly uvIndexMax: Measure;
  /** Rafale maximale du jour, km/h. */
  readonly windGustMax: Measure;
  /** Vent moyen maximal du jour, km/h. */
  readonly windSpeedMax: Measure;
  /** Direction dominante du vent, degres. */
  readonly windDirectionDominant: Measure;
  /** Nombre d'heures avec precipitation. */
  readonly precipitationHours: Measure;
  /** Cumul de neige, cm. */
  readonly snowfallSum: Measure;
  readonly sunrise: string | null;
  readonly sunset: string | null;
  readonly weatherCode: number | null;
}

export interface ModelSeries {
  readonly model: ModelId;
  readonly hourly: readonly HourlyPoint[];
  readonly daily: readonly DailyPoint[];
}

export interface ForecastBundle {
  readonly place: Place;
  readonly fetchedAt: number; // epoch ms
  readonly timeline: readonly LocalIsoHour[]; // axe commun a toutes les series
  readonly series: Partial<Record<ModelId, ModelSeries>>;
}

/** Stockage localStorage, cle unique `meteo-fr:prefs`. ARCHITECTURE.md section 4.6. */
export interface Preferences {
  readonly version: 1;
  readonly favourites: readonly Place[]; // ordre significatif
  readonly units: { readonly temperature: 'C'; readonly wind: 'kmh' | 'kt' };
  readonly theme: 'auto' | 'light' | 'dark';
  /**
   * Direction visuelle (DESIGN.md section 10) : l'aspect, independamment de `theme` qui ne dit que clair ou
   * sombre. `carnet` est l'aspect d'origine.
   */
  readonly direction: DesignDirection;
  /** Affichage : `quick` ne garde de l'accueil que l'essentiel, en grand. */
  readonly display: { readonly quick: boolean };
  /**
   * Actualisation automatique des previsions : toutes les `hours` heures, ou jamais (0). Elle vaut pour la
   * page ouverte et, application fermee, pour ce que la plateforme permet (domain/refresh.ts).
   */
  readonly refresh: { readonly hours: 0 | 1 | 2 };
  readonly solar: { readonly peakKwp: number | null };
  /** Seuils de « Quand ? », les memes pour tous les lieux : ils restent sur l'appareil et dans la sauvegarde. */
  readonly slots: SlotThresholds;
  /**
   * Cles d'API saisies par l'utilisateur : elles restent sur l'appareil (jamais dans le depot, une
   * sauvegarde, un bilan ou le journal de diagnostic) et ne partent que vers le service qui les delivre.
   * `meteofrance` : la cle personnelle et gratuite du portail des API de Meteo-France, pour le bulletin
   * d'avalanche. `meteofranceObservations` : celle de l'API « Donnees d'observation » (le sol et la
   * neige mesures a une station), quand elle est distincte ; vide, c'est la cle du bulletin qui sert.
   */
  readonly apiKeys: {
    readonly meteofrance: string | null;
    readonly meteofranceObservations: string | null;
    readonly infoclimat: string | null;
  };
  readonly alerts: readonly AlertRule[];
}

/**
 * Les heures de la journee qui comptent pour une regle, en heure murale du lieu : de `fromHour`
 * (comprise) a `toHour` (exclue), chacune de 0 a 23. `fromHour` plus grand que `toHour` : la plage
 * passe minuit (22 a 7 : de 22 h a 7 h) ; `toHour` a 0 : jusqu'a minuit.
 */
export interface AlertHours {
  readonly fromHour: number;
  readonly toHour: number;
}

/**
 * Les seuils que l'utilisateur ecrit pour « Quand ? » : une grandeur sans seuil vaut `null` (pas de
 * limite), jamais 0. La pluie est celle de l'heure (mm), le vent est lu en rafales (km/h : c'est la
 * seule grandeur de vent que l'ensemble donne), `hours` est la plage d'heures murales du lieu.
 */
export interface SlotThresholds {
  readonly rainMaxMm: number | null;
  readonly gustMaxKmh: number | null;
  readonly tempMinC: number | null;
  readonly tempMaxC: number | null;
  readonly hours: AlertHours | null;
}

interface AlertRuleBase {
  readonly id: string;
  readonly placeId: string;
  readonly comparator: 'lt' | 'gt';
  readonly threshold: number;
  readonly enabled: boolean;
  /** Absent : toutes les heures comptent (regles enregistrees avant l'existence du champ). */
  readonly hours?: AlertHours;
  /** Instant UTC (epoch ms) jusqu'auquel la regle est en pause ; absent ou passe : elle reprend. */
  readonly pausedUntilUtcMs?: number;
}

/**
 * Regle sur une grandeur de prevision. 'value' (defaut, regles enregistrees
 * avant l'existence du champ) : la valeur du modele retenu franchit le seuil.
 * 'spread' : les modeles s'ecartent de plus que le seuil, dans l'unite de la
 * grandeur ; le sens est alors toujours 'gt'. 'probability' : au moins
 * `probability` % des membres de l'ensemble franchissent le seuil la meme heure.
 */
export interface WeatherAlertRule extends AlertRuleBase {
  readonly kind?: 'value' | 'spread' | 'probability';
  readonly variable: WeatherVariable;
  /** Pourcentage de membres, ]0, 100], pour les regles 'probability' seulement. */
  readonly probability?: number;
}

/** Grandeurs de qualite de l'air, de pollens et d'UV (CAMS Europe, prevues). */
export type AirVariable = 'uv' | 'aqi' | 'pm25' | 'pollen';

/** Regle sur l'air, les pollens ou l'UV : toujours « au-dessus de », sur 72 h. */
export interface AirAlertRule extends AlertRuleBase {
  readonly kind: 'air';
  readonly variable: AirVariable;
  readonly comparator: 'gt';
}

export type AlertRule = WeatherAlertRule | AirAlertRule;

/** Une regle a creer : l'identifiant est donne a l'enregistrement. */
export type NewAlertRule = Omit<WeatherAlertRule, 'id'> | Omit<AirAlertRule, 'id'>;
