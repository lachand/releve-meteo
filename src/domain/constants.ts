import type { TerrainKind, WeatherVariable } from './types';

export const TERRAIN_THRESHOLDS = {
  mountainElevationM: 900,
  plateauElevationM: 300,
  coastalDistanceKm: 10,
} as const;

/** Seuils de dispersion inter-modeles. Bornes basses inclusives. */
export const CONFIDENCE_THRESHOLDS = {
  temperature: { high: 1.5, medium: 3.5 }, // ecart max-min, °C
  wind: { high: 8, medium: 18 }, // ecart max-min, km/h
  precipitation: { high: 0.3, medium: 0.7 }, // coefficient de variation
} as const;

/** Penalites terrain: degrade d'un cran le niveau de la variable visee. */
export const TERRAIN_PENALTIES: Readonly<Record<TerrainKind, readonly WeatherVariable[]>> = {
  coastal: ['wind'],
  mountain: ['precipitation', 'temperature'],
  plateau: [],
  plain: [],
} as const;

export const RELIABILITY = {
  retentionDays: 90,
  minSamples: 10,
} as const;

export const CACHE_TTL_MS = {
  forecast: 60 * 60 * 1000,
  geocoding: 30 * 24 * 60 * 60 * 1000,
  vigilance: 15 * 60 * 1000,
  radar: 15 * 60 * 1000,
  /** L'ensemble ECMWF est reexecute toutes les 6 h. */
  ensemble: 3 * 60 * 60 * 1000,
  /** Les mesures de la station arrivent heure par heure : les scores suivent. */
  verification: 60 * 60 * 1000,
  airQuality: 3 * 60 * 60 * 1000,
  /** Pas de 15 min : le nowcast vieillit vite. */
  nowcast: 10 * 60 * 1000,
  /** Meteostat publie les releves horaires avec quelques heures de retard. */
  station: 30 * 60 * 1000,
  /** Les normales 1991-2020 ne changent pas : un mois suffit largement. */
  normals: 30 * 24 * 60 * 60 * 1000,
  /** Les modeles de vagues tournent toutes les 6 a 12 h. */
  marine: 3 * 60 * 60 * 1000,
  /** Les executions de la veille ne changent plus : six heures suffisent. */
  previousDay: 6 * 60 * 60 * 1000,
  /** Le relais est reecrit toutes les demi-heures ; le navigateur garde le fichier cinq minutes. */
  observations: 5 * 60 * 1000,
  /**
   * Une publication d'APK par construction de la CI, au plus quelques-unes par jour : six heures
   * suffisent, et GitHub limite a 60 requetes par heure et par adresse sans compte.
   */
  apkRelease: 6 * 60 * 60 * 1000,
  /**
   * Un bulletin par jour, vers 16 h, et un amendement de temps en temps : une demi-heure suffit pour ne pas
   * rater un amendement, et reste loin des limites de l'API (la cle gratuite en permet des dizaines par minute).
   */
  avalanche: 30 * 60 * 1000,
  /**
   * ICON tourne toutes les trois a six heures, et le sol change lentement : trois heures suffisent,
   * comme pour la mer, et la requete (douze variables sur sept jours) reste rare.
   */
  soil: 3 * 60 * 60 * 1000,
  /**
   * Les stations publient par lots, a l'heure ou toutes les dix minutes : une mesure a jour a rarement plus
   * d'une heure. Dix minutes gardent l'ecran pres de la derniere publication, sans lire trois fois le service
   * a chaque ouverture (la lecture des mesures d'une station pese de 6 a 65 ko).
   */
  river: 10 * 60 * 1000,
  /**
   * La liste des stations (mise a jour a l'heure par Meteo-France, d'apres sa documentation) change a peine :
   * un jour suffit, et la lire une fois par jour laisse presque tout le quota de la cle aux mesures.
   */
  obsStations: 24 * 60 * 60 * 1000,
  /**
   * Une station publie une mesure par heure : une demi-heure garde l'ecran pres de la derniere publication
   * sans relire (jusqu'a trois stations) a chaque ouverture du feuillet.
   */
  stationObs: 30 * 60 * 1000,
} as const;
