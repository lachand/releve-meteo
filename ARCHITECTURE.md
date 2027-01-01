# ARCHITECTURE.md

## 1. Principe structurant

Trois couches, dépendances à sens unique :

```
ui/  ────────►  data/  ────────►  domain/
                                     ▲
ui/  ───────────────────────────────┘
```

- `domain/` ne dépend de rien.
- `data/` dépend de `domain/` (pour les types et le mapping) et des API du navigateur.
- `ui/` dépend des deux.

Toute violation de ce sens est refusée par ESLint (`import/no-restricted-paths`).

## 2. Arborescence

```
src/
├── domain/
│   ├── types.ts
│   ├── constants.ts
│   ├── models.ts          # catalogue des 7 modeles (portee, maille, forces, faiblesses)
│   ├── modelSelection.ts  # score explicable, cascade dynamique
│   ├── modelCascade.ts    # segments, completion des champs absents
│   ├── dailyBlend.ts      # un modele par jour, completion
│   ├── terrain.ts
│   ├── confidence.ts
│   ├── reliability.ts     # MAE, biais, RMSE, table pluie/sec
│   ├── stations.ts        # station de reference la plus proche
│   ├── phenomena.ts       # orage, pluie forte, neige, verglas, gel, brouillard, vent, chaleur
│   ├── ensemble.ts        # quantiles d'ensemble, probabilites
│   ├── nowcast.ts         # resume de la pluie au quart d'heure
│   ├── stationCheck.ts    # dernier releve de station face a chaque modele
│   ├── aerodromes.ts      # bulletin METAR de l'aerodrome voisin, son age
│   ├── grid.ts            # grille de la carte de prevision
│   ├── gridLayers.ts      # vent, rafales, neige cumulee sur 24 h, aerodromes du relais dans les cases (K5)
│   ├── imageArea.ts       # images WMS : instants, Mercator, zone carree
│   ├── lightning.ts       # eclairs observes : instants et zone des images
│   ├── sun.ts             # hauteur du soleil (formule NOAA)
│   ├── astro.ts           # lune (phase, eclairement, lever, coucher, prochaines phases) et crepuscules, calcules (K8)
│   ├── designDirections.ts # les cinq directions visuelles : liste, valeur par defaut, lecture defensive (DESIGN.md 10)
│   ├── nightSky.ts        # la nuit (du crepuscule civil du soir a celui du matin) et la nebulosite prevue heure par heure (K8)
│   ├── records.ts         # rang d'une valeur parmi les jours comparables de 1991 a 2020, et extremes de ces jours, reanalyse (K9)
│   ├── satellite.ts       # satellite observe : produits, zone, images a montrer
│   ├── marine.ts          # mer : vagues, houle, clapot, eau, niveau de la mer et marees
│   ├── soil.ts            # sol, neige au sol et ET0 d'ICON : profil du sol, hauteur de neige, bilan pluie moins ET0 sur 7 jours
│   ├── rainCalibration.ts # probabilites de pluie annoncees, puis jour pluvieux ou sec : table de fiabilite
│   ├── baselines.ts       # fiabilite : l'erreur du modele a cote de « demain comme aujourd'hui » et de la normale, jour par jour (K6)
│   ├── apkUpdate.ts       # mises a jour de l'application Android : notes de la publication, version installee, offre
│   ├── geometry.ts        # point dans un anneau (lancer de rayon)
│   ├── massif.ts          # massif d'un lieu par ses coordonnees (contours officiels), boites des massifs
│   ├── avalanche.ts       # bulletin d'avalanche : indice, tranches, pentes, validite
│   ├── derived.ts
│   └── time.ts
├── data/
│   ├── clients/
│   │   ├── openMeteo.ts       # prevision 7 modeles, nowcast
│   │   ├── ensemble.ts        # ECMWF ENS 51 membres
│   │   ├── verification.ts    # previsions passees + reference
│   │   ├── meteostat.ts       # observations de station
│   │   ├── observations.ts    # fichier du relais : bulletins METAR des aerodromes
│   │   ├── airQuality.ts      # CAMS : indice europeen, particules, pollens
│   │   ├── geocoding.ts
│   │   ├── forecastGrid.ts    # carte de prevision : une requete multi-points
│   │   ├── rainviewer.ts
│   │   ├── eumetview.ts       # EUMETView (WMS d'EUMETSAT) : capacites et adresse des images
│   │   ├── lightning.ts       # eclairs observes (imageur d'eclairs de MTG)
│   │   ├── satellite.ts       # satellite observe : infrarouge, type de nuage
│   │   ├── marine.ts          # mer et houle (Open-Meteo Marine)
│   │   ├── soil.ts            # sol, neige et ET0 (ICON, par Open-Meteo)
│   │   ├── rainReanalysis.ts  # pluie horaire ERA5 (archive Open-Meteo) pour trancher les jours de la veille
│   │   ├── apkRelease.ts      # publication de la derniere APK (API publique de GitHub), pour les mises a jour de l'application Android
│   │   ├── avalanche.ts       # bulletin d'avalanche (API de Meteo-France, cle de l'utilisateur) : XML lu en un bulletin
│   │   ├── massifs.ts         # contours des 35 massifs, fichier statique livre avec l'application
│   │   └── http.ts
│   ├── mappers/
│   │   ├── openMeteoMapper.ts
│   │   └── nowcastMapper.ts
│   ├── cache/
│   │   ├── db.ts
│   │   ├── forecastStore.ts
│   │   ├── geocodingStore.ts
│   │   ├── datasetStore.ts    # cache generique a expiration (v2)
│   │   ├── rainCalibrationStore.ts # probabilites de pluie annoncees, par lieu (genre 'rainCalibration')
│   │   ├── modelChoice.ts     # choix manuel du modele, par lieu
│   │   ├── apkUpdatePostponed.ts # « Plus tard » : la derniere version repoussee (localStorage)
│   │   ├── welcomeClosed.ts   # cartes du premier lancement fermees (localStorage, hors sauvegarde)
│   │   └── preferences.ts
│   ├── queue.ts
│   └── repository.ts
├── ui/
│   ├── components/
│   ├── symbols/           # pictogrammes du temps, flèches de vent
│   ├── views/             # App + une vue par onglet
│   ├── hooks/
│   ├── parts.ts           # reperes `data-part` et `data-sheet` : les seuls points d'accroche des directions visuelles
│   ├── designDirections.ts # noms, phrases et traits (icones, trait, actions nommees) de chaque direction
│   ├── directionContext.ts # la direction en cours, pour les icones et les noms d'action seulement
│   ├── tabIcons.tsx       # pictogrammes d'onglet et d'action, une famille par direction
│   └── styles/
│       ├── tokens.css     # jetons du carnet (l'aspect d'origine) et polices du carnet
│       ├── directions.css # jetons des quatre autres directions, clairs et sombres, polices, apercus
│       ├── structure/     # console.css, gazette.css, ciel.css, lisible.css : la mise en page de chaque direction
│       └── base.css
├── pwa/
│   ├── sw.ts
│   ├── install.ts
│   ├── cacheNames.ts      # noms, durées et plafonds des caches de tuiles (§4.27)
│   ├── tileCache.ts       # garde des tuiles, partagée par le service worker et la page (§4.27)
│   └── storage.ts         # quota, persistance, purge des tuiles
└── main.tsx

public/
├── manifest.webmanifest
├── icons/
├── offline.html
├── data/coastline-fr.json
└── data/massifs-bra.json      # contours officiels des 35 massifs (scripts/generate-massifs.py)

tests/
├── fixtures/
├── e2e/
└── setup.ts
```

## 3. Couche domaine

### 3.1 `types.ts`

```ts
export type ModelId =
  | 'arome' | 'arome_france' | 'icon_d2' | 'arpege' | 'icon_eu' | 'ecmwf' | 'gfs';

export type Provenance = 'observed' | 'estimated' | 'forecast';

export type TerrainKind = 'coastal' | 'mountain' | 'plateau' | 'plain';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unavailable';

export type WeatherVariable = 'temperature' | 'precipitation' | 'wind';

/** Instant ISO 8601 local, timezone Europe/Paris, ex: '2026-08-17T14:00'. */
export type LocalIsoHour = string;

export interface Place {
  readonly id: string;            // `${lat.toFixed(4)}:${lon.toFixed(4)}`
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number;     // metres
  readonly admin: string | null;  // departement
  readonly alias: string | null;  // saisi par l'utilisateur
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
  readonly humidity: Measure;
  readonly apparentTemperature: Measure;
  readonly precipitationProbability: Measure;
  readonly snowfall: Measure;               // cm/h
  readonly cape: Measure;                   // J/kg
  readonly visibility: Measure;             // m
  readonly freezingLevel: Measure;          // m
  readonly weatherCode: number | null;
  readonly isDay: boolean | null;
}

export interface DailyPoint {
  readonly date: string;          // 'YYYY-MM-DD'
  readonly tempMax: Measure;
  readonly tempMin: Measure;
  readonly precipitationSum: Measure;
  readonly uvIndexMax: Measure;
  readonly windGustMax: Measure;
  readonly windSpeedMax: Measure;
  readonly windDirectionDominant: Measure;
  readonly precipitationHours: Measure;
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
  readonly fetchedAt: number;                 // epoch ms
  readonly timeline: readonly LocalIsoHour[]; // axe commun a toutes les series
  readonly series: Partial<Record<ModelId, ModelSeries>>;
}
```

Invariant à faire respecter par le mapper et vérifier par les tests : **toutes les séries d'un bundle partagent exactement `timeline`**, alignées par index. Si un modèle a une couverture plus courte, ses points manquants sont des `Measure` à `value: null`, pas un tableau plus court. Sans cet invariant, tout le code de comparaison inter-modèles devient une source de bugs d'alignement.

### 3.2 `constants.ts`

```ts
export const TERRAIN_THRESHOLDS = {
  mountainElevationM: 900,
  plateauElevationM: 300,
  coastalDistanceKm: 10,
} as const;

/** Seuils de dispersion inter-modeles. Bornes basses inclusives. */
export const CONFIDENCE_THRESHOLDS = {
  temperature: { high: 1.5, medium: 3.5 },   // ecart max-min, °C
  wind:        { high: 8,   medium: 18 },    // ecart max-min, km/h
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
  avalanche: 30 * 60 * 1000,
  radar: 15 * 60 * 1000,
  ensemble: 3 * 60 * 60 * 1000,
  verification: 12 * 60 * 60 * 1000,
  airQuality: 3 * 60 * 60 * 1000,
  nowcast: 10 * 60 * 1000,
} as const;
```

Les portees des modeles ne sont plus des constantes de cascade : elles vivent dans le catalogue `models.ts` (section 3.9), avec le reste de la connaissance par modele.

Aucun de ces nombres ne doit apparaître ailleurs que dans ce fichier.

### 3.3 `modelCascade.ts` et `modelSelection.ts`

La cascade fixe par échéance des lots 1 à 6 (AROME jusqu'à 36 h, ARPEGE jusqu'à 96 h, puis ICON-EU et GFS) est remplacée par une **sélection explicable** (ROADMAP.md phase A). `modelCascade.ts` ne fait plus que manipuler les segments ; le choix est fait par `modelSelection.ts`.

```ts
// modelCascade.ts
export interface CascadeSegment { readonly model: ModelId; readonly startIndex: number; readonly endIndex: number; }
export type FillableField = 'precipitation' | 'windSpeed' | ... | 'weatherCode';   // tout sauf temperature
export type BlendedPoint = HourlyPoint & {
  readonly model: ModelId;
  readonly filledFrom: Readonly<Partial<Record<FillableField, ModelId>>>;
};
export function transitionIndices(segments): readonly number[];
export function modelAt(segments, index): ModelId | null;
export function blendByCascade(bundle, segments): readonly BlendedPoint[];
export function blendedPointAt(bundle, segments, index): BlendedPoint | null;

// modelSelection.ts
export interface SelectionContext {
  readonly latitude: number; readonly longitude: number;
  readonly terrain: TerrainKind;
  readonly available: readonly ModelId[];
  readonly verification: readonly ModelVerification[];
}
export interface Criterion { readonly kind: 'resolution' | 'mediumRange' | 'localSkill'; readonly points: number; readonly detail: {...} }
export interface ModelRanking {
  readonly model: ModelId; readonly score: number; readonly criteria: readonly Criterion[];
  readonly eligible: boolean; readonly ineligibility: 'unavailable' | 'outOfDomain' | 'outOfRange' | null;
}
export function rankModels(context, leadHours): readonly ModelRanking[];
export function selectBestModel(context, leadHours): ModelRanking | null;
export function buildSelectedCascade(input: {
  timeline, now, context, preferred?: ModelId | null, hysteresisPoints?: number,
  hasData?: (model, index) => boolean,
}): readonly CascadeSegment[];
```

Score, en points, somme de critères nommés (`SELECTION_WEIGHTS`) :

- **maille et terrain** : `10 × exp(-échéance / 60 h) × terrainFit(modèle, terrain)`, où `terrainFit = maille_km^-s` avec `s` = 1 en montagne, 0,8 sur la côte, 0,5 sur plateau, 0,3 en plaine ;
- **moyenne échéance** : `10 × (1 - exp(-échéance / 60 h)) × qualité a priori` (ECMWF 1 ; ICON-EU 0,8 ; ARPEGE 0,78 ; régionaux 0,7 ; GFS 0,68) ;
- **erreur mesurée ici** : par variable (température 0,5, pluie 0,3, vent 0,2), `6 × poids × (MAE des pairs - MAE du modèle) / MAE des pairs` borné à ±1, multiplié par `n / (n + 15)` (retrait vers zéro sur petit échantillon), à l'échéance vérifiée la plus proche.

Éligibilité : présent dans la réponse, domaine géographique (ICON-D2 ne couvre pas l'ouest et le sud), échéance dans la portée du catalogue, et **donnée effectivement présente à cet index** (`hasData`). Un choix manuel (`preferred`) est retenu partout où il est éligible ; au-delà, la sélection automatique reprend, transition visible. Hystérésis de 0,5 point pour éviter les allers-retours entre deux scores proches.

Complétion : un champ absent chez le modèle retenu (AROME 1,3 km : nébulosité, pression, code de temps...) est pris au modèle le plus fin qui le fournit à la même heure, et nommé dans `filledFrom`. La température n'est jamais complétée : c'est elle qui définit la couverture d'un modèle. Aucune moyenne, aucun lissage.

### 3.4 `terrain.ts`

```ts
export interface CoastlinePoint { readonly lat: number; readonly lon: number; }

/** Distance orthodromique au point de littoral le plus proche, en km. */
export function distanceToCoastKm(
  latitude: number,
  longitude: number,
  coastline: readonly CoastlinePoint[],
): number;

/** Bounding box metropole + verification fine. Corse incluse. */
export function isWithinMetropolitanFrance(latitude: number, longitude: number): boolean;

/**
 * Priorite des regles, dans cet ordre strict:
 *   1. distanceToCoastKm < 10  -> 'coastal'  (prime sur l'altitude)
 *   2. elevation > 900         -> 'mountain'
 *   3. elevation > 300         -> 'plateau'
 *   4. sinon                   -> 'plain'
 * Comparaisons strictes: 900 m exactement n'est pas 'mountain'.
 */
export function classifyTerrain(input: {
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number;
  readonly distanceToCoastKm: number;
}): TerrainProfile;
```

Le fichier `public/data/coastline-fr.json` est un tableau de points échantillonnés tous les 2 km environ, généré une fois et versionné. Cible : moins de 60 ko après gzip.

### 3.5 `confidence.ts`

```ts
export interface Dispersion {
  readonly variable: WeatherVariable;
  readonly spread: number;        // °C, km/h, ou coefficient de variation
  readonly modelCount: number;
}

export interface ConfidenceVerdict {
  readonly level: ConfidenceLevel;                          // minimum des niveaux
  readonly byVariable: Readonly<Partial<Record<WeatherVariable, ConfidenceLevel>>>;
  readonly drivers: readonly WeatherVariable[];             // variables qui tirent vers le bas
  readonly modelCount: number;
}

/** null si moins de 2 modeles ont une valeur non nulle a cet index. */
export function dispersionAt(
  bundle: ForecastBundle,
  index: number,
  variable: WeatherVariable,
): Dispersion | null;

/** Applique les seuils puis la penalite terrain. */
export function gradeDispersion(
  dispersion: Dispersion,
  terrain: TerrainProfile,
): ConfidenceLevel;

/**
 * Verdict global. level = minimum des niveaux par variable.
 * Si modelCount < 2 sur toutes les variables -> 'unavailable'.
 */
export function confidenceAt(
  bundle: ForecastBundle,
  index: number,
  terrain: TerrainProfile,
): ConfidenceVerdict;

/** Fourchette min/max inter-modeles, pour la bande d'incertitude. */
export function spreadBand(
  bundle: ForecastBundle,
  variable: WeatherVariable,
): readonly { readonly min: number | null; readonly max: number | null }[];
```

Ordre des niveaux pour le calcul du minimum : `high > medium > low > unavailable`. La pénalité terrain dégrade d'un cran, sans jamais descendre en dessous de `low` (une pénalité ne rend pas une donnée indisponible).

Coefficient de variation des précipitations : si la moyenne est nulle, retourner `spread: 0` et non `NaN`. Tous les modèles annoncent zéro pluie : c'est un accord parfait, donc confiance élevée.

### 3.6 `reliability.ts` et `stations.ts`

```ts
export interface VerificationPair { readonly predicted: number | null; readonly observed: number | null; }
export interface ErrorStats { readonly mae: number; readonly bias: number; readonly rmse: number; readonly count: number; }
export interface RainContingency { hits; misses; falseAlarms; correctNegatives; accuracy: number | null; heidke: number | null }
export interface ModelVerification {
  readonly model: ModelId; readonly variable: WeatherVariable; readonly leadDays: number;
  readonly stats: ErrorStats | null;          // null si 'collecting'
  readonly rain: RainContingency | null;      // precipitations seulement
  readonly sampleCount: number;
  readonly status: 'ready' | 'collecting';
  readonly reference: Provenance;             // 'observed' (station) ou 'estimated' (reanalyse)
}
export function errorStats(pairs): ErrorStats | null;        // paires incompletes ignorees, jamais 0
export function rainContingency(pairs, thresholdMm = 0.2): RainContingency;
export function verifyModel(input): ModelVerification;       // seuil RELIABILITY.minSamples
export function rankByError(verifications): readonly ModelVerification[];
// Conserves de la specification initiale : ArchivedForecast, scoreFromSamples, matchSamples, pruneArchive.

// stations.ts
export interface Station { id; name; latitude; longitude; elevation: number | null }
export function nearestStation(input): StationMatch | null; // < 30 km et < 200 m de denivele
```

L'archive locale prévue au Lot 7 n'est pas construite : la Previous Runs API d'Open-Meteo sert les prévisions émises jusqu'à J-7 sur des mois, ce qui rend la vérification disponible dès la première visite (voir BACKLOG.md, Écarts constatés).

### 3.7 `derived.ts`

```ts
/** Formule de Magnus-Tetens. Tolerance attendue: 0.1 °C. */
export function dewPoint(temperatureC: number, relativeHumidity: number): number;

export function frostRisk(minTemperatureC: number | null): 'none' | 'possible' | 'likely';

export function fogRisk(input: {
  readonly temperatureC: number;
  readonly dewPointC: number;
  readonly windSpeedKmh: number;
}): 'none' | 'possible' | 'likely';

/** Cumul glissant. Les null sont ignores, pas comptes comme zero. */
export function rollingSum(
  values: readonly (number | null)[],
  windowSize: number,
): readonly (number | null)[];

/** Production PV estimee, en kWh. systemLoss par defaut 0.20. */
export function solarYieldKwh(
  radiationWm2: readonly (number | null)[],
  peakKwp: number,
  systemLoss?: number,
): number;
```

Seuils : `frostRisk` retourne `likely` en dessous de 0 °C, `possible` entre 0 et 2 °C. `fogRisk` retourne `likely` si l'écart température moins point de rosée est inférieur à 1 °C et le vent inférieur à 8 km/h.

### 3.8 `time.ts`

```ts
/** Difference en heures entre deux instants ISO locaux, tolerante au changement d'heure. */
export function hoursBetween(from: LocalIsoHour, to: LocalIsoHour): number;

/** Index du premier point de timeline egal ou posterieur a now. -1 si aucun. */
export function indexOfNow(timeline: readonly LocalIsoHour[], now: Date): number;

/** Jours civils entre les dates de deux heures murales : 1 le lendemain, a toute heure ; un jour de 23 h ou de 25 h compte pour un. */
export function calendarDaysBetween(from: LocalIsoHour, to: LocalIsoHour): number;

/** Detecte un saut d'offset UTC dans la serie (passage heure ete/hiver). */
export function hasDstTransition(timeline: readonly LocalIsoHour[]): boolean;
```

Toute arithmétique de dates passe par ce module. Aucun `new Date(str)` ailleurs dans `domain/`.

### 3.9 `models.ts`

Catalogue déclaratif, seule source de connaissance par modèle : libellé, producteur, maille (km), portée (h), cadence, domaine (`france`, `central_europe`, `europe`, `global`), rang de finesse, variables horaires absentes chez Open-Meteo, points forts et points faibles (textes d'interface). `MODEL_ORDER` va du plus fin au plus large. `coversLocation` teste l'emprise d'ICON-D2 avec une marge d'un demi-degré. Portées et variables vérifiées en direct le 2026-09-28.

### 3.10 `phenomena.ts`

`detectPhenomena(points)` regroupe en épisodes les heures à risque (deux heures calmes ou moins entre deux heures à risque : même épisode) pour huit phénomènes, chacun avec ses seuils nommés (`PHENOMENON_THRESHOLDS`) et sa valeur de pointe : orage (code 95-99, CAPE 500 / 1000 / 2000 J/kg avec pluie), forte pluie (4 et 7,6 mm/h), neige (cumul horaire ou code), pluie verglaçante (codes 56/57/66/67, ou pluie sans neige par température négative), gel (2, 0, -5 °C), brouillard (visibilité 1000 / 200 m, code 45/48, ou air saturé et vent faible), vent fort (rafales 60 / 80 / 100 km/h), chaleur (30 / 33 / 36 °C). Chaque épisode porte le modèle de son point de pointe. Les codes de neige viennent de `precipitationPhase.ts` (§3.30), qui lit en plus le mélange de pluie et de neige.

### 3.11 `ensemble.ts`, `nowcast.ts`, `dailyBlend.ts`

- `ensemble.ts` : quantiles (méthode 7), agrégation journalière par membre (max, min, cumul) puis quantiles et probabilités de dépassement (1 mm, 10 mm) ; une journée de membre trop lacunaire est écartée, jamais complétée par des zéros.
- `nowcast.ts` : `summarizeNowcast(times, values, now)` : sec, début de pluie dans N min, pluie en cours et fin prévue. Un trou interrompt l'analyse : on ne suppose jamais qu'une valeur absente est sèche.
- `dailyBlend.ts` : un modèle par jour, choisi par le même score (échéance du midi) parmi ceux qui couvrent la journée entière ; champs quotidiens absents complétés et nommés (`filledFrom`).

### 3.12 `whenPicks.ts`

« Quand ? » (I6). `whenWindow({ nowIndex, lastIndex, horizonHours? })` donne les index que l'on peut demander : de l'heure qui suit l'heure courante à 72 h plus tard, sans dépasser la dernière heure couverte par la cascade (`lastCoveredIndex(points)`) ; `null` sans heure courante ou sans heure future. `whenPicks({ timeline, nowIndex, lastIndex, horizonHours? })` en tire les pastilles, 8 h, 14 h et 20 h de chaque jour de la fenêtre, dans l'ordre du temps, chacune avec son index et son décalage en jours civils (`calendarDaysBetween`). Le calcul porte sur les heures murales de la chronologie de Paris : une heure répétée par le changement d'heure d'automne n'est proposée qu'une fois, une heure que le printemps supprime n'est pas inventée. Aucune valeur météo n'entre ici : la réponse est composée par `briefingAt` (voir plus haut) côté `ui/`.

### 3.13 `quickObservation.ts`

Observation rapide « il pleut ici » (I7). Pur : aucun accès au temps ni au stockage, l'instant du geste est un paramètre.

```ts
export type ObservedNature = 'rain' | 'dry' | 'fog' | 'snow';
export interface ModelSnapshot {
  readonly model: ModelId;
  readonly precipitation: number | null; // mm dans l'heure
  readonly snowfall: number | null;      // cm dans l'heure
  readonly visibility: number | null;    // m
  readonly weatherCode: number | null;
}
export interface QuickObservation {
  readonly id: string;        // `lieu|heure` : un geste par lieu et par heure
  readonly placeId: string;
  readonly takenAt: number;   // epoch ms
  readonly hour: LocalIsoHour; // l'heure de « Maintenant », figée
  readonly nature: ObservedNature;
  readonly models: readonly ModelSnapshot[];
}
export function makeObservation(input: { bundle; nowIndex; nature; now }): QuickObservation | null;
export function modelSaid(snapshot: ModelSnapshot, nature: ObservedNature): 'yes' | 'no' | 'unknown';
export function verdictOf(snapshot: ModelSnapshot, nature: ObservedNature): 'right' | 'wrong' | 'not_noted';
export function summarizeObservations(list: readonly QuickObservation[], placeId: string): ObservationsSummary;
export function upsertObservation(list, observation): readonly QuickObservation[];
export function removeObservation(list, id): readonly QuickObservation[];
export function mergeObservations(base, preferred): readonly QuickObservation[];
export function isQuickObservation(value: unknown): value is QuickObservation;
```

- **Figé à la prise** : `snapshotModels` copie, pour chaque modèle du catalogue qui a l'heure, les quatre valeurs de `bundle.series[modèle].hourly[nowIndex]`. Une valeur absente reste `null` (règle 3 d'AGENTS.md) ; rien n'est relu ensuite, ce qui rend l'observation indépendante des mises à jour de prévision.
- **Les seuils sont nommés** (`QUICK_OBSERVATIONS`) : pluie dès 0,1 mm dans l'heure, brouillard sous 1 000 m ou code 45 ou 48, neige dès 0,1 cm ou code 71 à 77, 85 ou 86. Pluie et « sec » ne lisent que le cumul ; brouillard et neige lisent deux valeurs (l'une suffit). **Sans valeur lisible, `modelSaid` répond `unknown` et `verdictOf` répond `not_noted` : jamais « sec », jamais « faux ».**
- **Le bilan ne conclut pas trop tôt** : `summarizeObservations` compte (par modèle et par nature : juste, faux, non noté) et ne classe (`ranked`) que les modèles ayant 8 observations comparables ; `remaining` dit combien il en manque avant de comparer.
- **Réunion** : `mergeObservations(base, preferred)` garde une observation par identifiant, celle de `preferred` l'emporte, la plus récente en tête, 400 au plus. La restauration d'une sauvegarde l'appelle avec les observations de l'appareil comme `preferred` : restaurer ne fait jamais perdre une observation déjà gardée.
- Le magasin (`data/cache/quickObservationsStore.ts`, clé `meteo-fr:quick-observations`, repli mémoire), le hook (`ui/hooks/useQuickObservations.ts`, objet à identité stable) et le fichier de sauvegarde (champ optionnel `quickObservations`, `isQuickObservation` pour chaque enregistrement) sont dans leurs couches ; la couche `domain/` n'en connaît rien.

### 3.14 `freePoint.ts`

Lieu libre : un point de la carte devient un lieu (I8). Pur : les coordonnées sont des paramètres, la carte n'est pas lue ici.

```ts
export const FREE_POINT = { decimals: 2 } as const; // un centième de degré, environ 1,1 km
export function wrapLongitude(longitude: number): number;
export function freePlace(latitude: number, longitude: number): Place | null;
```

- **Arrondi d'abord, jugement ensuite** : `freePlace` arrondit le point au centième de degré, puis le juge (`isWithinMetropolitanFrance`) : c'est le point que l'on ouvre qui doit être en France. Hors de France, ou coordonnées non finies, `null` : rien à ouvrir, l'interface le dit.
- **Même identifiant que les liens partagés** : `lat.toFixed(4):lon.toFixed(4)`, de sorte qu'un lien vers les mêmes coordonnées rouvre le même lieu. Le nom est celui des coordonnées (« Point 45,76° N, 4,84° E »), `admin` et `alias` valent `null` : un point de carte n'est pas une commune.
- **L'altitude vaut 0**, valeur que `openMeteoMapper` remplace par celle de la réponse du modèle (`place.elevation === 0` : « non résolue »). Elle n'est jamais inventée ici ; tout ce qui s'appuie sur l'altitude doit donc lire le lieu résolu (`bundle.place`), pas celui qui a été ouvert : l'étoile des favoris et les normales climatiques le font depuis I8.
- **`wrapLongitude`** rend une longitude dans [-180, 180[ telle quelle (le calcul modulo y ajouterait une erreur d'arrondi : 4,84 deviendrait 4,840000000000032) et ramène les autres (Leaflet en rend de plus grandes quand le monde est répété à l'écran). Un zéro n'est jamais négatif (`|| 0`).
- Le branchement est dans l'interface : `ui/hooks/useMapPicker.ts` écoute `contextmenu` (clic droit et appui long) et lit le centre de la carte pour le bouton, `ui/components/MapPicker.tsx` porte le réticule et le bouton, `viewModel.openPoint` ouvre le lieu et donne le focus au titre. La couche `domain/` n'en connaît rien.

### 3.15 `aerodromes.ts`

Le bulletin METAR de l'aérodrome voisin (J5), lu dans le fichier du relais (§4.9). Pur : l'instant courant est un paramètre.

```ts
export interface AerodromeReport extends Station {
  readonly observedAtMs: number;          // heure du bulletin, UTC
  readonly temperature: number | null;    // °C
  readonly dewPoint: number | null;
  readonly windDirection: number | null;  // degres d'ou vient le vent ; null si variable ou inconnu
  readonly windVariable: boolean;
  readonly windSpeed: number | null;      // km/h (le client convertit les noeuds du fichier)
  readonly windGust: number | null;
  readonly pressure: number | null;       // QNH, hPa
  readonly visibility: number | null;     // m ; 10000 : dix kilometres ou plus
  readonly weather: string | null;        // groupes de temps present du METAR
  readonly sky: SkyCover | null;
  readonly bulletin: string | null;       // le METAR tel que publie
}
export const AERODROME_AGE = { oldAfterMinutes: 90, usableUntilMinutes: 180 } as const;
export type AerodromeObservation =
  | { status: 'none' }
  | { status: 'expired'; match: AerodromeMatch }
  | { status: 'ready'; match: AerodromeMatch; old: boolean };
export function reportAgeMinutes(report: AerodromeReport, now: Date): number;
export function aerodromeObservation(input: {
  latitude: number; longitude: number; elevation: number;
  reports: readonly AerodromeReport[]; now: Date;
}): AerodromeObservation;
```

- **Les limites de la station de contrôle** : le choix passe par `nearestStation` (devenue générique, `StationMatch<S>`), donc `STATION_MATCH` : 30 km et 200 m de dénivelé, un aérodrome d'altitude inconnue seulement dans le tiers de la distance. La distance et le dénivelé sont toujours rendus : ils disent jusqu'où la mesure vaut pour le lieu.
- **Le récent d'abord** : parmi les bulletins de trois heures au plus, le plus proche l'emporte (`ready`) ; un aérodrome un peu plus loin mais récent passe avant un plus proche dont le bulletin est trop ancien. S'il n'y en a aucun, le plus proche, `expired` : la page dit de quand il date et ne montre aucune valeur. Aucun à portée : `none`.
- **`old`** : un bulletin de plus de 90 minutes est montré avec une réserve, pas retiré (un aérodrome peut n'émettre qu'un bulletin par heure ou par demi-heure, plus des bulletins spéciaux).
- **Une valeur absente reste `null`**, jamais `0` ; un vent calme est un `0`, une mesure. L'âge n'est jamais négatif (horloge en retard) ; la liste reçue n'est jamais modifiée.
- La couche `domain/` ne lit ni le fichier ni l'horloge : le client (`data/clients/observations.ts`) produit les `AerodromeReport`, `App.tsx` donne `now`.

### 3.16 `sun.ts`, `imageArea.ts` et `satellite.ts`

Le satellite observé (J6). Trois fichiers purs : le temps courant est un paramètre, aucune lecture du réseau.

```ts
// sun.ts
export const SUN = { minimumForVisibleLight: 10 } as const;   // degres
export function sunElevation(latitude: number, longitude: number, atMs: number): number;
export function sunIsHighEnough(elevation: number, minimum?: number): boolean;

// imageArea.ts : la geometrie commune des images WMS (eclairs, satellite)
export interface ImageArea {
  readonly south: number; readonly west: number; readonly north: number; readonly east: number;   // degres
  readonly mercator: { minX: number; minY: number; maxX: number; maxY: number };                  // metres
  readonly width: number; readonly height: number;                                                // pixels
}
export function frameTimes(latestMs: number, count: number, stepMinutes: number): readonly number[];
export function squareImageArea(
  center: { latitude: number; longitude: number }, halfExtentKm: number, width: number,
): ImageArea;

// satellite.ts
export type SatelliteProductId = 'infrared' | 'cloudType';
export interface SatelliteProduct { id: SatelliteProductId; layer: string; needsSunlight: boolean }
export const SATELLITE_PRODUCTS: readonly SatelliteProduct[];
export const SATELLITE: { frames: 13; stepMinutes: 10; halfExtentKm: 400; width: 640; gridDegrees: 0.5; format: 'image/jpeg' };
export function satelliteArea(center: { latitude: number; longitude: number }): ImageArea;
export function satellitePlan(input: {
  product: SatelliteProduct; center: { latitude: number; longitude: number }; latest: number;
}): { area: ImageArea; latest: number; times: readonly number[]; withheld: number; sunElevation: number | null };
```

- **`sunElevation`** : formule de la NOAA (déclinaison et équation du temps en série, sans réfraction), précise à 0,02 ° sur 2026-2030. Elle a été **validée contre la bibliothèque `ephem`**, hors dépôt (écart maximal 0,013 ° sur 4000 instants tirés au hasard), et ses huit cas de référence figent la comparaison dans `sun.test.ts` (tolérance 0,05 °).
- **Pourquoi un seuil de soleil** : le « type de nuage » (Cloud Type RGB) est fait de lumière du jour ; de nuit le service renvoie une image entièrement noire. `satellitePlan` n'en demande que les images où le soleil est à `SUN.minimumForVisibleLight` (10 °) ou plus **au lieu**, et dit combien il en écarte (`withheld`) et la hauteur du soleil à la dernière image (`sunElevation`, `null` pour l'infrarouge, qui vaut de jour comme de nuit). Le seuil est un choix de prudence, pas une valeur de la source (BACKLOG.md, Écarts constatés du 2026-12-13).
- **`satelliteArea`** : 800 km de côté, 640 pixels de large, **centre arrondi au demi-degré** : deux lieux voisins partagent les mêmes images, et le service ne reçoit pas la position exacte. Deux lieux de la même case peuvent donc avoir, au même instant, un soleil de part et d'autre du seuil (cas figé dans `satellite.test.ts`).
- **`imageArea.ts`** est la géométrie qu'avaient les éclairs (`lightning.ts` en garde deux minces enveloppes) : instants des images à pas constant en remontant depuis la dernière, projection de Mercator et son inverse, zone carrée.

### 3.17 `marine.ts`

La mer des lieux du littoral (E4, étendue en J7). Pur : le temps courant est un paramètre, aucune lecture du réseau.

```ts
export interface MarineHourly {
  timeline: LocalIsoHour[];
  waveHeight; wavePeriod; waveDirection;              // vagues : hauteur significative (m), periode (s), origine (degres)
  swellHeight; swellPeriod; swellDirection;           // houle : vagues venues de loin
  windWaveHeight; windWavePeriod; windWaveDirection;  // clapot : vagues levees par le vent sur place
  seaTemperature;                                     // eau en surface, degres Celsius
  seaLevel;                                           // niveau de la mer, m au-dessus du niveau moyen
}   // chaque serie : (number | null)[], la case i va avec timeline[i] ; une serie absente est vide

export function waveOutlook(input: { series: MarineHourly; now: Date; hours?: number }): WaveOutlook | null;
export function waveForm(heightM: number): string;                 // echelle de Douglas
export const SEA_LEVEL = { significantRange: 0.5, extremeRadiusHours: 3 } as const;
export function seaLevelOutlook(input: { series: MarineHourly; now: Date; hours?: number }): SeaLevelOutlook | null;
```

- **Une grandeur absente reste `null`**, jamais `0` : une houle absente n'est pas une mer sans houle, une eau sans température n'est pas une eau à 0 °C, un niveau absent n'est pas un niveau de zéro.
- **`waveOutlook`** : fenêtre de 1 heure avant à 48 heures après `now` ; `null` sans aucune hauteur de vagues connue (un point trop à l'intérieur des terres) ; `current` est l'heure courante quand sa hauteur totale est connue ; chaque heure porte aussi sa houle, son clapot (`WaveComponent` : hauteur, période, direction), la température de l'eau et le niveau.
- **`seaLevelOutlook`** : `null` avec moins de deux niveaux connus sur la fenêtre. `significant` quand l'écart entre le plus haut et le plus bas niveau (arrondi au centimètre) atteint `SEA_LEVEL.significantRange` (0,5 m) : en dessous (Marseille : 0,24 m sur 48 h), le niveau suit surtout la pression et les bruits du modèle, et **aucune pleine ni basse mer n'est annoncée**. Une pleine (ou basse) mer est le plus haut (ou bas) niveau des `extremeRadiusHours` (3) heures de part et d'autre, **confirmé par des niveaux connus des deux côtés** (jamais une extrémité de série ni une case manquante) ; un palier de niveaux égaux ne compte qu'une fois, à son début ; seules les heures à venir comptent. La tendance (`rising` ou `falling`) se lit sur l'heure suivante. Ces deux seuils sont des **choix de prudence**, pas des valeurs de la source (BACKLOG, « Écarts constatés »).
- Les heures de pleine et de basse mer sont celles de **valeurs horaires** : à une heure près, ce que dit l'interface.
- Tests : `marine.test.ts` (19, **100 % de couverture**), dont les deux captures réelles (Marseille, Dunkerque : 8 extrêmes alternés sur 48 h, écart de 4,87 m).

### 3.18 `rainCalibration.ts`

Les probabilités de pluie annoncées sont-elles justes ? (J8, N9). Pur : le jour courant est un paramètre, aucune lecture du réseau ni de l'appareil.

```ts
export const RAIN_CALIBRATION = {
  maxDays: 365, wetDayMm: 1 /* ENSEMBLE_RAIN_DAY_MM */, minMembers: 10,
  stationMinHours: 20, reanalysisMinHours: 23, targetLeadHours: 24, leadToleranceHours: 12,
  reanalysisDelayDays: 6, expiryDays: 40, binEdges: [0.1, 0.3, 0.5, 0.7, 0.9], minDaysPerBin: 8,
  minDays: 30, minUncertainDays: 10, intervalZ: 1.96, verdictZ: 2,
} as const;

export interface RainRecord { date; probability; issuedAt; outcome?: { wet: boolean; mm: number; source: 'station' | 'reanalysis' } }
export function rainAnnouncements(input: { days: readonly AnnouncedDay[]; issuedAt: number }): readonly RainRecord[];
export function outcomeFromStation(records: readonly StationRecord[], date: string): RainOutcome | null;
export function outcomeFromReanalysis(hourly: ReadonlyMap<LocalIsoHour, number>, date: string): RainOutcome | null;
export function settleRecords(records, today: string, outcomeOf: (date: string) => RainOutcome | null): readonly RainRecord[];
export function reanalysisWindow(records, today: string): { startDate: string; endDate: string } | null;
export function mergeRainRecords(local: unknown, incoming: unknown): readonly RainRecord[];
export function pruneRainRecords(records, today: string): readonly RainRecord[];
export function rainReliability(records): RainReliability | null;   // 6 tranches, verdict
```

- **La probabilité comparée est celle que l'application annonce** : `EnsembleDay.rainProbability`, la part des membres d'ECMWF ENS (`ecmwf_ifs025`, 51 membres) dont le cumul de la journée atteint 1 mm. Elle est gardée **telle qu'elle était lue** à 24 h avant midi du jour, à 12 h près (même convention que la confiance sur la température) : jamais recalculée après coup, un zéro est une probabilité (donc gardé), une journée avec moins de 10 membres est écartée.
- **Un jour est pluvieux à partir de 1 mm**, le seuil de la probabilité annoncée. **Station** (provenance `observed`) : un cumul connu d'au moins 1 mm tranche toujours (les heures manquantes ne peuvent que l'augmenter) ; un jour sec demande 20 heures mesurées (une heure sans mesure n'est pas un zéro). **Réanalyse ERA5** (provenance `estimated`) : mêmes règles avec 23 heures (24 heures un jour normal, 23 ou 25 un jour de changement d'heure). Les cumuls sont arrondis au millième de millimètre : dix heures à 0,1 mm font 1 mm, pas 0,9999999999999999.
- **Un jour que rien ne tranche n'est jamais compté sec** : il attend ; `reanalysisWindow` n'ouvre que les jours d'au moins **6 jours** (la réanalyse a environ cinq jours de retard : voir §4.12), et `pruneRainRecords` abandonne un jour toujours en attente au bout de **40 jours**. Un jour tranché ne se retranche pas (`settleRecords` rend la liste reçue quand rien ne change).
- **`mergeRainRecords`** (écriture, lecture et restauration passent par elle) : un jour une seule fois ; un jour tranché l'emporte sur un jour en attente ; entre deux annonces, la plus proche de 24 h avant midi ; entre deux jours tranchés, celui de l'appareil ; les enregistrements illisibles (dont un `outcome` incohérent : `wet` doit valoir `mm >= 1`) sont écartés ; du plus récent au plus ancien, 365 jours au plus.
- **`rainReliability`** : six tranches (moins de 10 %, 10 à 30 %, 30 à 50 %, 50 à 70 %, 70 à 90 %, 90 % et plus), toujours présentes, vides comprises. Par tranche : jours, jours pluvieux, probabilité annoncée en moyenne, part observée, et un état : `empty`, `collecting` (moins de 8 jours : aucune lecture), puis `consistent`, `wetter` ou `drier` selon que la probabilité annoncée moyenne tombe dans l'**intervalle de Wilson à 95 %** de la part observée, au-dessus ou au-dessous. Verdict sur l'ensemble : `collecting` tant qu'il y a moins de **30 jours tranchés dont 10 annoncés entre 10 et 90 %** (les jours à 3 % ou à 97 % ne disent presque rien), puis un test sur le total des jours pluvieux contre la somme des probabilités annoncées (variance Σp(1-p), écart d'au moins 2 écarts types : `wetter` ou `drier`, sinon `consistent`). Les écarts des tranches peuvent se compenser dans le total : l'interface montre les deux.
- **Tous ces seuils sont des choix de prudence**, chiffrés ici et nulle part ailleurs, qu'aucune donnée n'a encore éprouvés (BACKLOG, « Écarts constatés »).
- Tests : `rainCalibration.test.ts` (54, **100 % de couverture**), dont dix heures à 0,1 mm, les jours de changement d'heure, un jour à une seule heure connue, des enregistrements abîmés, la fusion dans les deux sens et chaque tranche.

### 3.19 `apkUpdate.ts`

Faut-il proposer une mise à jour de l'application Android ? (J11.) Pur : aucune lecture du réseau ni de l'appareil, tout est paramètre.

```ts
export type AppChannel = 'direct' | 'play';                         // l'APK de GitHub, ou Google Play (J10)
export interface ApkVersion { code: number; name: string }          // le numéro qu'Android compare, et le nom affiché
export interface PublishedApk { version: ApkVersion; commit: string | null }
export type UpdateState = 'unknown' | 'current' | 'available';
export interface UpdateOffer { state: UpdateState; newer: PublishedApk | null; showBanner: boolean }
export function parseApkNotes(notes: unknown): PublishedApk | null;       // « Version : 0.1.14 (code 14) » et « Commit : 920bf07 »
export function parseAssetDigest(digest: unknown): string | null;         // « sha256:<64 hexadécimaux> », en minuscules
export function parseInstalledVersion(text: unknown): ApkVersion | null;  // {"versionCode":14,"versionName":"0.1.14","channel":"direct"}
export function parseInstalledChannel(text: unknown): AppChannel | null;  // « direct » ou « play » exactement, sinon null
export function updateOffer(input: { installed: ApkVersion; published: PublishedApk | null; postponedCode: number | null }): UpdateOffer;
```

- **Des notes qui ne disent pas leur version ne proposent rien, et ne disent pas « à jour » non plus** : `updateOffer` rend `unknown` (jamais `current`), et l'interface écrit « La publication ne dit pas sa version : rien n'est proposé. » C'est le cas d'une publication d'avant J11, qui n'écrivait pas la version.
- **Strictement plus grand** : une version publiée de même numéro, ou plus ancienne, est `current` : on ne propose jamais de revenir en arrière. Un numéro valide va de 1 à 2 100 000 000 (le plus grand `versionCode` qu'Android accepte) ; un nombre négatif, décimal, nul, trop grand ou une chaîne est refusé, côté notes comme côté appareil.
- **« Plus tard »** ne masque le bandeau que pour la version repoussée (`postponedCode`) : une version plus récente le fait revenir.
- **Le commit n'est qu'un détail** : absent ou mal formé il reste `null` sans rien casser (7 à 40 hexadécimaux, minuscules).
- **L'empreinte** n'est jamais lue dans les notes (n'importe quel texte y serait accepté) : `parseAssetDigest` ne lit que le champ `digest` que GitHub calcule sur la pièce envoyée.
- Tests : `apkUpdate.test.ts` (**100 % de couverture**).

### 3.20 `geometry.ts`, `massif.ts` et `avalanche.ts`

Le bulletin d'avalanche d'un lieu (K2) : retrouver son massif **par ses coordonnées**, puis dire si le bulletin lu est en vigueur. Purs : aucun réseau, le temps est un paramètre.

```ts
// geometry.ts
export type Ring = readonly (readonly [number, number])[];                 // [longitude, latitude], anneau fermé
export function insideRing(latitude: number, longitude: number, ring: Ring): boolean;   // lancer de rayon

// massif.ts
export type MassifZone = 'Alpes du Nord' | 'Alpes du Sud' | 'Corse' | 'Pyrénées';
export interface Massif { id: number; name: string; zone: MassifZone; rings: readonly Ring[] }
export function massifAt(latitude: number, longitude: number, massifs: readonly Massif[]): Massif | null;
export const MASSIF_REGIONS: readonly MassifRegion[];                      // trois boîtes : Alpes, Pyrénées, Corse
export function mayBeInMassif(latitude: number, longitude: number): boolean;

// avalanche.ts
export type AvalancheIndex = 1 | 2 | 3 | 4 | 5;
export const AVALANCHE_INDEX_NAMES: Record<AvalancheIndex, string>;        // faible, limité, marqué, fort, très fort
export type AvalancheScope =                                               // où s'applique une tranche
  | { kind: 'massif' } | { kind: 'below' | 'above'; altitudeM: number }
  | { kind: 'direction'; side: 'E' | 'S' | 'O' | 'N' } | { kind: 'unknown'; raw: string };
export interface AvalancheBand { scope: AvalancheScope; index: AvalancheIndex; evolution: AvalancheIndex | null }
export interface AvalancheBulletin { massifId; issuedWall; issuedUtcMs; validUntilWall; validUntilUtcMs; amended;
  bands; maxIndex; riskComment; slopes; spontaneous; triggered; summary; nextDay; stability; snowQuality; notice }
export function bulletinStatus(validUntilUtcMs: number, nowUtcMs: number): 'valid' | 'expired';
```

- **Jamais de repli sur le massif le plus proche** (contrairement aux départements) : hors des contours officiels il n'y a pas de bulletin, et le bulletin d'une autre montagne serait pire que pas de bulletin. Une coordonnée illisible ne donne aucun massif. Le centre de Grenoble tombe dans « Chartreuse » et celui de Chambéry dans « Bauges » (les contours englobent des piémonts) : c'est pourquoi l'altitude du lieu est dite à côté du bulletin (§4.15).
- **`mayBeInMassif`** : trois boîtes (marge de 0,1 degré) qui contiennent tous les massifs ; un essai vérifie que chaque sommet du fichier livré y tient. Hors de ces boîtes (Paris, Brest, Lyon), les contours (150 ko) ne sont même pas lus.
- **Les mots de l'échelle sont ceux de Météo-France** (« Indice de risque limité », « risque marqué évoluant en risque limité »), jamais les nôtres ; aucun niveau n'a de couleur dans l'application.
- **Un bulletin est en vigueur jusqu'à son échéance, puis périmé** (`bulletinStatus`, l'instant exact est déjà périmé) : même règle que la vigilance, un bulletin périmé se dit périmé, il n'est jamais montré comme celui du jour.
- **Dates** : le bulletin écrit des heures murales de Paris sans fuseau (`2026-12-28T16:00:00`). `time.ts` gagne `utcMsFromParisWall(text)`, qui les convertit avec l'heure d'été et rend `null` pour un jour ou une heure qui n'existe pas (30 février, 24 h) ou un fuseau explicite, qu'on ne réinterprète pas.
- Tests : `geometry.test.ts`, `massif.test.ts`, `avalanche.test.ts` (**100 % de couverture**).

### 3.21 `soil.ts`

Le sol, la neige au sol et l'eau d'un lieu (K3), d'après ICON. Pur : le temps courant est un paramètre, aucune lecture du réseau.

```ts
export interface SoilHourly {
  timeline: LocalIsoHour[];
  temperature: { depthCm: number; values: (number | null)[] }[];                   // 0, 6, 18 et 54 cm, degres Celsius
  moisture: { fromCm: number; toCm: number; values: (number | null)[] }[];         // 0-1, 1-3, 3-9, 9-27 et 27-81 cm, m3/m3
  snowDepth: (number | null)[];                                                     // metres
  et0: (number | null)[];                                                           // mm par heure (reference FAO-56)
  precipitation: (number | null)[];                                                 // mm par heure
}   // chaque serie : la case i va avec timeline[i] ; une serie absente est vide

export const SOIL_WINDOW_HOURS = 48;     // fenetre des minimum et maximum
export const WATER_BALANCE_DAYS = 7;     // jours civils du bilan, aujourd'hui compris
export const SNOW_TRACE_M = 0.005;       // en dessous : « pas de neige au sol » (une prudence de l'application, pas une valeur de la source)
export function hasSnow(depthMetres: number): boolean;
export function soilProfile(input: { series: SoilHourly; now: Date; hours?: number }): SoilProfile;
export function snowOutlook(input: { series: SoilHourly; now: Date }): SnowOutlook;     // { time, current, peak }
export function waterBalance(input: { series: SoilHourly; now: Date }): WaterBalance;   // { days, total }
```

- **Une grandeur absente reste `null`**, jamais `0` : une neige à 0 est une valeur (« pas de neige »), une neige sans valeur est une absence (« ICON ne donne pas de hauteur de neige pour ce point »). Une série absente ou vide donne des lignes de `null`, jamais des zéros.
- **`soilProfile`** : pour chaque profondeur et chaque couche, la valeur de l'heure courante (la première heure dont l'écart à `now` est de moins d'une heure en arrière et de zéro en avant) et le minimum et le maximum de la fenêtre (de 1 heure avant exclue à 48 heures après incluse). `hasTemperature` et `hasMoisture` disent si au moins une valeur existe.
- **`snowOutlook`** : la hauteur de l'heure courante et le plus haut niveau des sept jours avec son heure (la plus proche en cas d'égalité) ; `peak` est `null` quand aucune hauteur n'est connue.
- **`waterBalance`** : sept jours civils de Paris à partir d'aujourd'hui. **Formule écrite dans le code et à l'écran** : bilan du jour = pluie du jour moins ET0 du jour, chacune arrondie au dixième avant la soustraction ; bilan sur 7 jours = somme des 7 bilans, de sorte que le tableau s'additionne. **Un jour n'est compté que si toutes ses heures sont dans la série avec une valeur** (23, 24 ou 25 heures : les jours de changement d'heure sont corrects) ; le total n'est donné que si les sept jours sont complets. Un jour incomplet reste dans la liste avec des `null`, il n'est jamais complété par des zéros.
- Tests : `soil.test.ts` (28, **100 % de couverture**), dont un jour de 25 heures (octobre) et un de 23 heures (mars).

### 3.22 `refresh.ts`

L'actualisation automatique des prévisions (K13) : quand la prochaine est due, quels lieux, ce que la dernière a fait. Pur : le temps courant est toujours un paramètre.

```ts
export type RefreshHours = Preferences['refresh']['hours'];    // 0 (jamais) | 1 | 2
export const REFRESH_CHOICES: readonly RefreshHours[];        // [1, 2, 0], l'ordre de l'ecran
export const DEFAULT_REFRESH_HOURS: RefreshHours;             // 1
export function normalizeRefreshHours(value: unknown): RefreshHours;   // tout autre valeur : le defaut, jamais un « jamais » par erreur
export const REFRESH_MAX_PLACES = 5;
export const REFRESH_RETRY_MS: number;           // 15 minutes apres un echec ordinaire
export const REFRESH_LIMITED_MS: number;         // 1 heure apres une limite d'appels sans consigne
export const REFRESH_LIMITED_MAX_MS: number;     // 6 heures au plus, quoi que demande le service
export const REFRESH_MIN_DELAY_MS: number;       // 30 secondes : une echeance passee ne declenche pas une rafale
export interface RefreshAttempt { atMs: number; outcome: 'ok' | 'failed' | 'rate_limited'; retryAfterMs: number | null }
export interface FailureKind { kind: string; retryAfterMs?: number | null }
export function attemptFromFailure(atMs: number, failure: FailureKind): RefreshAttempt;
export interface RefreshInput { fetchedAtMs: number | null; hours: RefreshHours; lastAttempt: RefreshAttempt | null }
export function nextRefreshAt(input: RefreshInput): number | null;
export function refreshDue(input: RefreshInput & { nowMs: number }): boolean;
export function refreshDelayMs(input: RefreshInput & { nowMs: number }): number | null;   // jamais sous REFRESH_MIN_DELAY_MS
export function refreshPlaces(places: readonly Place[], max?: number): readonly Place[];   // sans doublon, dans l'ordre donne, au plus `max`
export interface RefreshRecord { atMs: number; source: 'android' | 'service-worker'; tried: number; ok: number; limited: boolean }
export function normalizeRefreshRecord(value: unknown): RefreshRecord | null;
export const WATCH_IDLE_INTERVAL_MS: number;     // 3 heures : le pas de la veille des alertes quand l'actualisation est coupee
export function watchIntervalMs(hours: RefreshHours): number;   // le rythme demande au navigateur
```

- **Prochaine échéance** : jamais (`null`) quand le réglage est « jamais » ; sinon la lecture affichée plus le rythme (tout de suite quand rien n'a été lu), repoussée après un échec : 15 minutes, ou ce que le service demande après une limite d'appels, **bornée de 15 minutes à 6 heures** (une consigne de 30 secondes ne déclenche pas de rafale, une consigne de 24 heures ne gèle pas l'actualisation).
- **Un enregistrement illisible vaut « rien »** (`null`), jamais des zéros : `ok` ne dépasse pas `tried`, les comptes sont des entiers positifs.
- Tests : `refresh.test.ts` (31, **100 % de couverture**).

### 3.23 `gridLayers.ts`

Ce que la carte de prévision lit de la grille, en plus de la pluie et de la température (K5). Pur : le temps courant est un paramètre.

```ts
export interface WindCell { speed: number | null; gust: number | null; direction: number | null }   // km/h, km/h, degres d'ou vient le vent
export function windCells(grid: ForecastGrid, index: number): WindCell[];                       // une case par point, null = absent
export const SNOW_WINDOW_HOURS = 24;
export function lastSnowStart(covered: number): number;                                         // dernier depart dont la fenetre de 24 h tient dans la portee
export function snowTotals(grid: ForecastGrid, start: number): (number | null)[];               // cm cumules sur les 24 h qui suivent `start`, arrondis au 0,01
export const SNOW_DONORS: Partial<Record<ModelId, ModelId>>;                                   // { arome: 'arome_france' } : le voisin qui donne la neige (K5b)
export function snowDonorOf(model: ModelId): ModelId | null;                                   // null : le modele la donne lui-meme, ou rien ne la complete
export function hasSnowfall(grid: ForecastGrid): boolean;                                      // au moins une valeur de neige (un zero est une valeur)
export function withBorrowedSnow(main: ForecastGrid, donor: ForecastGrid): ForecastGrid | null; // la neige du voisin, alignee par la date ; null si les points different
export interface GridObservation { report: AerodromeReport; ageMinutes: number; old: boolean; pointIndex: number; distanceKm: number; direction: Compass | null }
export function gridObservations(input: { grid: ForecastGrid; origin: { latitude: number; longitude: number }; reports: readonly AerodromeReport[]; now: Date }): GridObservation[];
```

- **La grille porte désormais huit variables** : `ForecastGrid` gagne `windGusts` (km/h, le maximum de l'heure écoulée) et `snowfall` (cm de neige fraîche tombée pendant l'heure écoulée, **pas** l'épaisseur au sol). La requête (`buildForecastGridUrl`) demande `temperature_2m, precipitation, wind_speed_10m, wind_direction_10m, cape, weather_code, wind_gusts_10m, snowfall` : huit variables, donc **pas plus de poids d'appel** pour Open-Meteo (le seuil est à dix). `precipitation` compte la neige en équivalent eau. **Version de forme du cache : `DATASET_SCHEMA.grid = 3`** (une grille de la version 2 n'a ni rafales ni neige : la relire montrerait des cases vides au lieu de redemander).
- **Une série absente (un modèle qui ne fournit pas la variable) vaut une grille de `null`**, jamais de zéros : la carte dit la case vide.
- **`snowTotals`** : le cumul des 24 heures qui suivent l'échéance de départ (lignes `start + 1` à `start + 24`). **`null` pour une case à laquelle manque au moins une heure**, ou quand la fenêtre dépasse la grille ; un cumul n'est jamais complété par un zéro. `lastSnowStart(covered) = covered - 24` : le curseur de la carte s'arrête là.
- **`gridObservations`** : les bulletins du relais d'au plus **180 minutes** (`AERODROME_AGE.usableUntilMinutes`) dont la position tombe dans une case ; `old` au-delà de **90 minutes** ; la distance (haversine) et la direction (rose à huit points, `null` sur le lieu) se comptent depuis le lieu. Tri par code OACI, stable. L'altitude n'est pas filtrée : elle est dite à côté.
- **La neige empruntée (K5b)** : AROME HD renvoie `snowfall` et `weather_code` entièrement à `null` (réponse réelle du 29 décembre 2026) ; `SNOW_DONORS` lui donne AROME France (même producteur, même domaine, neige fournie : un essai relit ces trois faits dans `MODEL_SPECS`, et vérifie qu'un voisin n'emprunte rien lui-même). `withBorrowedSnow` rend la grille du modèle de la carte avec la série `snowfall` du voisin **alignée par la date, jamais par le rang** (une heure que le voisin ne donne pas reste `null`, jamais zéro), et `ForecastGrid.snowfallFrom` (optionnel) nomme le voisin ; tout le reste de la grille est celui du modèle de la carte. `null` quand les points ne se superposent pas. `MapView` charge la grille du voisin (`getForecastGrid(place, donor)`, même cache que la carte du désaccord) **à la demande** : `ForecastMap` reçoit `snowDonor` `{ model, state, onRequest }` et appelle `onRequest` au premier choix de la couche Neige quand sa grille n'a aucune valeur de neige ; la demande vaut pour un lieu.
- Tests : `gridLayers.test.ts`, **100 % de couverture**.

La présentation (pur, `src/ui/`) : `forecastPaint.ts` (couleur et texte de chaque case selon la couche, flèche de vent), `gridLayerPresentation.ts` (résumés, légendes, textes sous la carte, portée du curseur), `gridObservationPresentation.ts` (étiquettes et liste des mesures d'aérodromes), `mapLabels.ts` (écriture des étiquettes dans le DOM de Leaflet, sans `innerHTML`), `mapScales.ts` (échelles de couleur : vent 20 à 80 km/h, rafales 40 à 100 km/h, neige 0,5 à 20 cm).

### 3.24 `baselines.ts`

Se comparer à une règle simple (K6) : l'erreur de chaque modèle pour la prévision de la veille, à côté de celle de deux règles sans modèle, sur les **mêmes jours**. Pur : le temps courant n'y entre jamais.

```ts
export type BaselineKind = 'tempMax' | 'tempMin' | 'wind' | 'rain';
export const BASELINES: { minHours: 22; minDays: 10; minEachRainCase: 3; rainDayMm: 1 };
export interface DaySummary { date: string; value: number }                    // la grandeur résumée sur un jour
export interface DayPair { date: string; forecast: number; observed: number }  // le modèle et la mesure, sur les mêmes heures
export function referenceDays(series: ReadonlyMap<LocalIsoHour, number>, kind: BaselineKind, range?: DateRange): DaySummary[];
export function dayPairs(pairs: readonly VerificationPair[], kind: BaselineKind): DayPair[];
export function compareErrors(input: { kind: ErrorKind; pairs: readonly DayPair[]; reference: readonly DaySummary[]; normalOf: ((date: string) => number | null) | null }): ErrorLine;
export function compareRain(input: { pairs: readonly DayPair[]; reference: readonly DaySummary[] }): RainLine;
export function normalLookup(climate: ClimateDaily | null, kind: 'tempMax' | 'tempMin'): ((date: string) => number | null) | null;
export function baselineTables(data: BaselineData, climate: ClimateDaily | null): BaselineTable[];
```

- **Une seule échéance : la veille (`previous_day1`).** « Demain comme aujourd'hui » n'a de sens qu'à un jour : plus loin, la comparaison serait fausse. Les autres échéances restent dans le tableau « Erreur absolue par modèle et par échéance ».
- **Un résumé par jour**, jamais heure par heure : maximum du jour (`tempMax`), minimum (`tempMin`), moyenne (`wind`, en km/h), cumul (`rain`, mm, **sommé au centième** pour que dix fois 0,1 mm fassent 1 mm et non 0,9999999999999999). Un jour compte s'il a au moins **22 heures** communes au modèle et à la mesure (`BASELINES.minHours`) ; la mesure de la veille, qui sert de règle, doit avoir ses 22 heures aussi.
- **Les trois erreurs d'une température ou du vent** (`compareErrors`) : l'erreur absolue moyenne du modèle (son résumé prévu la veille contre le résumé mesuré), celle de « demain comme aujourd'hui » (le résumé mesuré de la veille du jour contre celui du jour) et celle de la normale (la moyenne 1991-2020 des maximales ou des minimales autour du jour, `dayNormal`). **Les trois portent sur le même jeu de jours** : un jour sans veille mesurée, ou sans normale quand elle est demandée, ne compte pour aucune des trois. `ready` à partir de **10 jours** (`BASELINES.minDays`) ; sinon `collecting`, avec le nombre de jours comparables et la raison (`few-days`). Aucune erreur n'est donnée à la place d'un nombre insuffisant de jours.
- **La pluie se compte en jours** (`compareRain`) : un jour « de pluie » est un jour à **1 mm** au moins (`BASELINES.rainDayMm`). Trois lignes de jours bien annoncés : le modèle, « demain comme aujourd'hui » (la veille du jour était-elle de pluie ?) et « toujours la situation la plus fréquente » (le cas, pluie ou sec, le plus fréquent sur ces jours ; à égalité, sec). **Cette dernière est choisie sur les jours mêmes qu'elle devine** : elle les connaît d'avance, elle est donc avantagée, et l'écran le dit. `ready` à partir de 10 jours dont **3 de pluie et 3 secs au moins** (`BASELINES.minEachRainCase`) ; sinon `collecting` avec la raison `few-days` ou `few-cases`. Les jours de pluie ne sont jamais ramenés à une moyenne de millimètres : une erreur moyenne sur la pluie est dominée par quelques orages.
- **La normale** : `normalLookup(climate, kind)` rend la fonction qui donne la normale d'un jour (`null` sans climat chargé). Le vent n'a pas de normale (`normal: 'none'`). Température sans climat chargé : `normal: 'unavailable'`, le modèle et la veille restent comparés et la colonne de la normale reste absente de chiffres (jamais zéro).
- **`baselineTables`** met les lignes en tableaux, dans l'ordre des grandeurs (`tempMax`, `tempMin`, `wind`, `rain`) et des modèles (`MODEL_ORDER`) ; une grandeur sans référence, ou qu'aucun modèle ne chiffre, n'a pas de tableau. La provenance d'un tableau est celle de la référence de la grandeur : `observed` (station) ou `estimated` (réanalyse ERA5).
- Tests : `baselines.test.ts`, **100 % de couverture** (dont une somme de pluie écrite d'abord rouge : sans l'arrondi au centième, dix heures à 0,1 mm ne font pas un jour de pluie).

La présentation (pur, `src/ui/`) : `baselinePresentation.ts` (titres, unités, phrases « en collecte », cases soulignées, notes sous un tableau, limite de l'échantillon) et `referenceSentence.ts` (la phrase « mesures de la station ... » ou « réanalyse ERA5 », partagée avec le tableau des erreurs par échéance).

### 3.25 `slots.ts`

« Quand ? » avec les seuils de l'utilisateur (K7) : les créneaux des heures qui viennent où la prévision du modèle retenu reste dans ses limites. Pur : le temps courant est un paramètre (`nowIndex`), aucun `Date.now()`.

```ts
export const SLOTS: { minHours: 2; minMembers: 10 };
export const NO_SLOT_THRESHOLDS: SlotThresholds;                   // tout a null : aucun seuil
export const SLOT_BOUNDS: { rainMaxMm; gustMaxKmh; tempC };        // bornes et decimales acceptees
export function isSlotHours(value: unknown): value is AlertHours;  // heures valides, plage d'au moins 2 h (minuit compris)
export function readSlotThresholds(value: unknown): SlotThresholds;   // lecture defensive, champ par champ
export function hasWeatherThreshold(thresholds: SlotThresholds): boolean;
export function findSlots(input: { points: readonly (AlertPoint | null)[]; nowIndex: number; thresholds: SlotThresholds }): SlotSearch;
export function slotAgreement(input: { ensemble: EnsembleHourly | null; slot: Slot; thresholds: SlotThresholds }): SlotAgreement | null;
```

- **`SlotThresholds`** : `{ rainMaxMm, gustMaxKmh, tempMinC, tempMaxC, hours }`. Chaque champ `null` veut dire « pas de limite » ; **`0` est un seuil** (« aucune pluie »), jamais confondu avec l'absence. **Le vent se lit en rafales** : l'ensemble ECMWF ne donne que les rafales, et un seul mot pour la recherche et pour la part des membres évite deux lectures du « vent ». Bornes écrites dans `SLOT_BOUNDS` : pluie de 0 à 50 mm par heure (deux décimales), rafales de 0 à 300 km/h (une décimale), température de -60 à 60 °C (une décimale). `readSlotThresholds` relit champ par champ : un champ illisible ou hors bornes redevient `null` sans emporter les autres, `-0` n'existe pas, un minimum au-dessus du maximum annule les deux températures, une plage d'heures invalide devient `null`.
- **La fenêtre est celle de « Quand ? »** (`whenWindow` : de l'heure qui suit `nowIndex` à 72 heures plus tard, ou à la fin de la cascade si elle s'arrête avant). `nowIndex` est le premier point de la timeline égal ou postérieur à maintenant : à 15 h 27, c'est 16 h, et la fenêtre commence à 17 h. `SlotSearch` dit `unset` (aucun seuil de pluie, de rafales ou de température : une plage d'heures seule ne cherche rien), `unavailable` (pas de fenêtre) ou `ready` avec les créneaux et `horizonHours`, le nombre d'heures réellement vérifiées.
- **Une heure respecte les seuils** quand **chaque grandeur qui a un seuil** est présente et dans ses limites, **bornes comprises**, et que l'heure est dans la plage (`hoursInclude`, heure du mur, minuit compris). **Une valeur absente ne compte jamais comme bonne** : elle coupe le créneau (jamais `?? 0`). Une grandeur sans seuil est ignorée.
- **Un créneau** est une suite d'au moins **2 heures** consécutives (`SLOTS.minHours`, un choix de prudence : une heure isolée n'est pas un créneau). Deux index voisins de la timeline sont deux heures réelles de suite, y compris les jours de 23 et de 25 heures. `start` est l'étiquette de la première heure, `last` celle de la dernière, `end` celle de l'heure qui suit (`localIsoFromUtc`, changement d'heure compris). **L'étiquette d'une précipitation Open-Meteo est le cumul de l'heure écoulée** : le créneau dit « de 17h à 19h » comme le créneau sec (`dryWindow`), sans décaler d'une heure.
- **La transition de modèle est visible dans le créneau** : `segments` le découpe par `point.model` (modèle, première heure, nombre d'heures) ; `filledBy` liste les modèles qui ont complété une grandeur testée (`filledFrom`) ; `values` donne la valeur la plus forte (pluie, rafales) et les extrêmes de température, `null` pour une grandeur sans seuil.
- **`slotAgreement`** : la part des membres de l'ensemble ECMWF IFS 0.25° (51) qui respectent aussi **tous** les seuils à **chaque** heure du créneau. Un membre qui franchit un seuil compte contre, même s'il lui manque une valeur ailleurs ; un membre sans franchissement mais avec une valeur absente **n'est pas compté** (il pourrait dire l'un ou l'autre) : `members` est le nombre de membres dont on peut dire oui ou non, `total` celui de l'ensemble. `null` quand l'ensemble manque, quand moins de **10** membres sont comptables (`SLOTS.minMembers`), quand une heure du créneau manque dans la prévision de l'ensemble ou y est ambiguë (étiquette répétée), et quand une grandeur à seuil n'existe pas dans l'ensemble (les rafales d'un ensemble réduit). La plage d'heures est déjà jugée par le créneau : elle n'entre pas dans la part des membres.
- Tests : `slots.test.ts` (49, **100 % de couverture**, écrits avant le module), dont les jours de 23 et de 25 heures, les bornes comprises et la transition de modèle ; chaque règle ci-dessus a été desserrée une à une pour s'assurer que son essai devient rouge.

La présentation (pur, `src/ui/`) : `slotsForm.ts` (le formulaire en texte, les fautes champ par champ, le vent dans l'unité choisie) et `slotsPresentation.ts` (« Vos seuils : ... », « Selon vos seuils, N créneaux ... », le titre d'un créneau, le modèle de chaque morceau, les valeurs prévues, la phrase de l'ensemble). Aucun mot de verdict.

### 3.26 `astro.ts` et `nightSky.ts`

Astronomie (K8) : la lune et les crépuscules sont **calculés** par l'application, la nébulosité de la nuit est **prévue** par un modèle nommé. Deux fichiers purs : le temps courant est un paramètre, aucun `Date.now()`, aucun réseau.

```ts
// astro.ts
export const COMPUTED = 'computed';                                   // la 4e provenance : « calculé »
export const ASTRO: { principalPhaseDegrees: 6; twilightAngles: { civil: -6; nautical: -12; astronomical: -18 } };
export type TwilightKind = 'civil' | 'nautical' | 'astronomical';
export type MoonPhaseName = 'new' | 'waxing-crescent' | 'first-quarter' | 'waxing-gibbous'
                          | 'full' | 'waning-gibbous' | 'last-quarter' | 'waning-crescent';
export type PrincipalPhase = 'new' | 'first-quarter' | 'full' | 'last-quarter';
export function moonPhaseName(elongationDegrees: number): MoonPhaseName;
export function moonState(atMs: number): { elongation: number; illumination: number; waxing: boolean; phase: MoonPhaseName };
export function nextPrincipalPhase(atMs: number, phase: PrincipalPhase): number | null;   // instant, ou null
export function moonRiseSet(latitude: number, longitude: number, fromMs: number, toMs: number): { rise: number | null; set: number | null };
export function twilight(latitude: number, longitude: number, kind: TwilightKind, fromMs: number, toMs: number): { dawn: number | null; dusk: number | null };

// nightSky.ts
export const NIGHT: { clearMaxPercent: 25; overcastMinPercent: 75 };
export type CloudLevel = 'clear' | 'variable' | 'overcast';
export function nightWindow(latitude: number, longitude: number, nowMs: number): { from: number; to: number } | null;
export function cloudLevel(percent: number): CloudLevel;
export function nightClouds(points: readonly (AlertPoint | null)[], window: NightWindow): NightClouds | null;
```

- **Formules** : la lune suit **Meeus, chapitre 47, tronqué** (30 termes de longitude, 30 de latitude, 4 de distance, facteur E et trois termes additifs) ; le soleil est celui de `sun.ts` (NOAA). Rien n'est lu sur le réseau ni embarqué en table : la formule et quelques constantes. **Précision mesurée contre `ephem` 4.2.1**, hors dépôt, sur des instants tirés au hasard de 2026 à 2030 : éclairement de la lune à 0,15 point de pourcentage près (2000 instants) ; lever et coucher de la lune à 0,7 minute près (300 cas, six lieux de France) ; crépuscules civil et nautique à 0,08 minute près et astronomique à 0,41 minute près (300 cas chacun, aucune divergence sur l'existence d'un crépuscule) ; instants des phases principales à 3,6 minutes près (200 départs). `astro.test.ts` fige la comparaison avec des tables de référence tirées d'`ephem` (tolérances : 0,3 point d'éclairement, 6 minutes pour une phase, 2 minutes pour un lever, un coucher ou un crépuscule), y compris les cas limites de Lille et de Strasbourg où le crépuscule astronomique n'existe pas en juin.
- **La 4e provenance, « calculé »** (`COMPUTED`, `data-provenance="computed"`) : réservée aux valeurs astronomiques que l'application calcule elle-même, sans mesure ni modèle météo. Le type de domaine `Provenance` (`observed`, `estimated`, `forecast`) et `Measure.provenance` **ne changent pas** : aucune valeur météo ne peut être « calculée ». C'est un écart assumé avec la lettre de la règle 7 d'AGENTS.md (BACKLOG, Écarts constatés), que le propriétaire est invité à confirmer. Les tests vérifient les deux sens : aucune valeur d'astronomie sans « calculé », aucune valeur météo avec.
- **Jour et fenêtre** : le lever, le coucher et les crépuscules sont ceux du **jour de Paris** qui contient maintenant (de minuit à minuit, 23 h ou 25 h les jours de changement d'heure). `moonRiseSet` et `twilight` parcourent la fenêtre à pas fixe (10 minutes pour la lune, 5 pour le soleil) et affinent chaque franchissement par dichotomie ; **une fenêtre vide ou inversée donne `null`**. Une lune qui ne se lève pas ce jour-là (`rise: null`) est dite telle quelle (« pas de lever aujourd'hui »), jamais remplacée par l'heure du lendemain ; un crépuscule qui n'existe pas (soleil qui ne descend pas assez bas) vaut `null` et s'affiche « aucun ».
- **Phases** : `moonPhaseName` donne la phase principale (nouvelle lune, premier quartier, pleine lune, dernier quartier) à **6 degrés** d'élongation près, sinon la phase intermédiaire (croissant, gibbeuse, croissant, gibbeuse) selon le quadrant. `nextPrincipalPhase` cherche le franchissement de l'élongation cible sur 35 jours (pas de 3 h, dichotomie) et rend `null` si elle n'est pas trouvée.
- **La nuit** (`nightWindow`) : du **crépuscule civil du soir** (soleil à 6 degrés sous l'horizon) à celui du matin ; **en pleine nuit, elle commence maintenant**. `null` quand le soleil ne descend pas à -6 degrés dans les 36 heures qui viennent (nuits blanches). Le crépuscule civil est le choix de prudence : il ne dit pas que le ciel est noir, seulement que la nuit commence.
- **La nébulosité** (`nightClouds`) lit la **nébulosité totale** (`cloudCover`) des points de la cascade, sans couches (basse, moyenne, haute) : aucune requête de plus, aucun hôte de plus. Une heure compte quand son étiquette tombe dans [début, fin[ de la nuit. Niveaux : `clear` à 25 % ou moins, `overcast` à 75 % ou plus, `variable` entre les deux (échelle des octas, un choix de prudence : aucune valeur de la source). **Une valeur absente reste `null`** : elle forme sa propre tranche (« nébulosité absente »), n'entre pas dans la moyenne, jamais comptée comme 0 %. Une tranche est une suite d'heures de même niveau ; **un point hors cascade (`null`) coupe la tranche et le morceau de modèle qui le jouxtent**, jamais un trou comblé en silence.
- **Le modèle de la nébulosité est dit** : `segments` découpe la nuit par modèle **source de la valeur** (celui qui l'a complétée quand le modèle retenu ne la donnait pas, `filledFrom.cloudCover`), `fills` liste les couples (modèle retenu, modèle qui complète) : AROME 1,3 km ne donne pas la nébulosité chez Open-Meteo (BACKLOG, Écarts du 2026-08-18), l'interface le dit au lieu de laisser croire que le modèle retenu l'a prévue. `end` est l'étiquette de l'heure qui suit la dernière heure de la nuit couverte.
- Tests : `astro.test.ts` (87) et `nightSky.test.ts` (20), **100 % de couverture** (instructions, branches, fonctions, lignes), écrits avant les modules. La dernière règle ajoutée (un point hors cascade coupe la tranche) a son essai vérifié rouge sans elle.

La présentation (pur, `src/ui/`) : `astroPresentation.ts` (les huit noms de phase, « Gibbeuse décroissante, 95 % du disque éclairé. », l'heure arrondie à la minute, « pas de lever aujourd'hui », la date de la prochaine pleine lune, les lignes de crépuscule, la phrase de la nuit, chaque tranche, le modèle de chaque morceau et la phrase « n'a pas la nébulosité pour ces heures : elle vient de »). L'éclairement n'est jamais arrondi à « 100 % » sans pleine lune ni à « 0 % » sans nouvelle lune. **Aucune phrase ne juge la nuit** (ni « bonne nuit pour observer », ni conseil).

### 3.27 `records.ts`

Rang et extrêmes du jour (K9) : où se place la prévision du jour parmi les **jours comparables** de la réanalyse ERA5, de 1991 à 2020. Pur : aucune requête, aucune horloge, aucun `Date.now()` ; les données sont celles que `normals.ts` lit déjà.

```ts
// normals.ts (partagé)
export interface WindowDay { index: number; date: string }
export function windowDays(climate: ClimateDaily, monthDay: string): readonly WindowDay[] | null;   // la fenêtre des normales

// records.ts
export const RECORDS: { minSamples: 100 };
export type ClimateSeries = 'tempMax' | 'tempMin';
export interface DayExtreme { value: number; date: string }            // la valeur et le jour qui l'a portée
export interface ComparableDays { values: readonly number[]; years: number; lowest: DayExtreme; highest: DayExtreme }
export interface Standing { samples: number; below: number; equal: number; above: number; share: number }
export function comparableDays(climate: ClimateDaily, monthDay: string, series: ClimateSeries): ComparableDays | null;
export function standingOf(days: ComparableDays, value: number): Standing;
```

- **Aucune requête de plus, aucun hôte de plus** : le rang se calcule sur la série quotidienne de 1991 à 2020 (maximum et minimum) que l'application lit déjà **une fois par lieu** pour ses normales (`getClimate`, genre `normals`, 30 jours de garde). La taille de la réponse et le quota sont ceux des normales, déjà payés ; la requête et la version du cache ne changent pas. **La pluie est écartée de K9** : elle demanderait `precipitation_sum` dans la requête (une variable de plus pour tous les lieux) et ni la taille ni le quota ne se mesuraient le jour du développement (BACKLOG, Écarts constatés).
- **Les jours comparables sont ceux des normales** : `windowDays` est la **seule définition** de la fenêtre (3 jours de part et d'autre de la date, sur toute la période, circulaire d'une fin d'année à l'autre, 29 février ignoré), partagée par `dayNormal` et `comparableDays`. Au plus 7 × 30 = 210 valeurs.
- **Rien n'est dit sur trop peu de jours** : `comparableDays` rend `null` sous 20 années ayant une valeur (`NORMALS.minYears`) ou sous 100 valeurs (`RECORDS.minSamples`), ou pour une date illisible. Une valeur absente n'est ni comptée ni prise pour zéro.
- **Le rang** (`standingOf`) compte les jours strictement plus bas, égaux et strictement plus hauts ; `share` est le **rang moyen** (les égaux comptent pour moitié), de 0 à 1. Les extrêmes (`lowest`, `highest`) gardent le **jour le plus récent** à égalité (les dates de la série sont dans l'ordre).
- **La période se dit « de 1991 à 2020 »**, jamais « depuis 1991 » : la série s'arrête en 2020.
- Tests : `records.test.ts` (**100 %**, écrits avant le module) contre un recalcul **indépendant en Python** (formule de la série fabriquée dans `tests/fixtures/climateFormula.ts`, neuf cas : bornes de l'année, 29 février, valeurs hors de la série, égalités) ; `normals.test.ts` gagne les cas de `windowDays` (fenêtre circulaire, 29 février, date illisible).

La présentation (pur, `src/ui/`) : `recordsPresentation.ts` (« plus élevé que celui de 87 % des jours comparables », retourné en « plus bas que celui de 88 % » sous la moitié, « sans exception » au-dessus ou au-dessous de tous avec leur nombre, « identique » quand tous sont égaux, **jamais 0 % ni 100 %** : l'arrondi à 100 s'écrit « d'au moins 99 % »). La phrase nomme le modèle qui prévoit, la période et la source (« réanalyse ERA5, estimation »).

### 3.28 `river.ts`

Cours d'eau (K1) : quelle station de mesure lire autour d'un lieu, et ce qu'elle dit (hauteur d'eau, débit, âge de la mesure, tendance, extrêmes). Pur : aucune requête, aucune horloge, aucun `Date.now()` ; le temps est un paramètre (`now`), les instants sont des millisecondes depuis 1970 (UTC).

```ts
export const RIVER: {
  radiusKm: 20; candidateCount: 6; neighbourCount: 3;
  windowHours: 48; probeHours: 3; trendHours: 3; trendToleranceMinutes: 30;
  oldAfterMinutes: 120; usableUntilMinutes: 180;
  snapStepsPerDegree: 10; snapMarginKm: 8;
};
export function snapToGrid(point: GeoPoint): GeoPoint;                 // au dixième de degré
export function stationSearchBox(point: GeoPoint): SearchBox;          // boîte autour du point arrondi : rayon + marge
export function nearbyStations(stations: readonly RiverStation[], origin: GeoPoint): RiverCandidate[];
export function latestReadings(rows: readonly RiverProbeRow[]): RiverLatest[];
export function chooseStation(candidates, latest, now: Date): RiverCandidate | null;
export function neighbourStations(candidates, latest, chosen, now): RiverNeighbour[];
export function buildSeries(rows: readonly RiverRow[]): RiverSeries[];
export function chartPoints(points: readonly RiverPoint[]): ChartPoint[];
export function hourlySamples(points: readonly RiverPoint[]): RiverPoint[];
export function trendOf(points: readonly RiverPoint[]): RiverTrend | null;
export function observeRiver(input: { data: RiverData; now: Date }): RiverObservation;   // none | quiet | ready
```

- **La position envoyée est arrondie.** `stationSearchBox` ne part pas du lieu mais de son **arrondi au dixième de degré** (`snapToGrid`, environ 11 km), et lui ajoute le rayon de 20 km et une **marge de 8 km** (la demi-diagonale d'une maille de 0,1 degré en France) : la boîte contient toujours le disque de 20 km autour de la position exacte, et la position exacte ne part pas. La distance, elle, est calculée sur l'appareil, avec la position exacte (`haversineKm`).
- **Le choix de la station est déterministe** : `nearbyStations` garde les stations à 20 km ou moins, de la plus proche à la plus lointaine, **à distance égale par code** (le choix ne change pas d'une lecture à l'autre), six au plus (la lecture rapide les demande toutes en une requête). Un code qui revient n'est gardé qu'une fois.
- **La station lue est la plus proche qui a transmis** : `chooseStation` saute une station dont la dernière mesure **ayant une valeur** date de plus de 3 heures (`usableUntilMinutes`) ; l'observation dit alors laquelle a été sautée (`skipped`) et la phrase de l'écran le dit. Quand aucune station n'a transmis, l'observation est `quiet` (avec la plus proche), jamais une valeur périmée. Au-delà de 2 heures (`oldAfterMinutes`) mais en deçà de 3, la mesure est lue et dite « ancienne ».
- **Une valeur absente n'est ni zéro ni une mesure** : `latestReadings` garde, par station et par grandeur, la dernière ligne **qui a une valeur** (une ligne `null` plus récente est ignorée, avec sa méthode) ; `chartPoints` insère une valeur `null` pour chaque mesure manquante d'un trou (plus d'une fois et demie le pas de la série), si bien que la courbe est coupée au lieu d'enjamber le trou. Le pas est celui de la série (5, 10 ou 60 minutes selon la station).
- **La tendance** (`trendOf`) est la dernière valeur moins celle de 3 heures plus tôt : le départ est la mesure la plus proche **d'avant** ces 3 heures, jusqu'à une demi-heure de plus ; au-delà, ou sans mesure, **il n'y a pas de tendance** et l'écran dit « pas assez de mesures pour la dire ». Le calcul part de la dernière mesure, pas de l'heure actuelle. La durée réelle entre les deux mesures est donnée (`windowMinutes`) et dite.
- **La méthode accompagne chaque valeur** : `RiverRow`, `RiverProbeRow`, `RiverLatest` et les stations voisines portent `method` (mesurée, reconstituée, calculée, interpolée, inconnue). La couche d'interface s'en sert pour la provenance : **observée seulement pour une valeur mesurée par la station**, estimée sinon. Le débit de l'Yzeron, calculé par le producteur à partir de la hauteur, ne se dit jamais mesuré.
- **Unités** : le domaine est en unités du SI (mètres, mètres cubes par seconde) ; la conversion des millimètres et des litres par seconde du service est faite par le client (§4.25).
- Tests : `river.test.ts` (**73, 100 % de couverture**, écrits avant le module), contre les captures réelles de Lyon pour la lecture, avec des cas construits pour les bornes (stations à égalité, 3 heures pile, un trou, une série d'une seule valeur, une mesure sans valeur plus récente) ; 20 mutations écrites à la main, toutes détectées.

### 3.29 `stationObs.ts`

Sol et neige mesurés à une station de Météo-France (K3b) : quelles stations de la liste sont proches d'un lieu, et ce que dit une mesure horaire (température du sol à 10, 20, 50 et 100 cm, état du sol, hauteur de neige, âge de la mesure). Pur : aucune requête, aucune horloge, aucun `Date.now()` ; le temps est un paramètre (`now`). Les valeurs sont des **mesures** (`observed`), jamais mêlées aux prévisions d'ICON de `soil.ts` (§3.21).

```ts
export const STATION_OBS: {
  radiusKm: 50; probeCount: 3; oldAfterMinutes: 90; usableUntilMinutes: 180;
  soilKelvin: { min: 233.15; max: 333.15 }; snowMetresMax: 20;
};
export const GROUND_STATE_CODES: readonly [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export function isGroundStateCode(value: unknown): value is GroundStateCode;
export function kelvinToSoilCelsius(kelvin: number | null): number | null;   // au dixième, null hors de -40 à +60 °C, jamais -0
export function plausibleSnowDepth(metres: number | null): number | null;    // 0 est une mesure, null hors de 0 à 20 m
export function groundStateOf(code: number | null): GroundStateCode | null;
export function readingFrom(raw: RawReading): StationReading;                // kelvins en degrés, neige en mètres, chaque valeur seule
export function hasSoilOrSnow(reading: StationReading): boolean;
export function readingAgeMinutes(reading: StationReading, now: Date): number;   // minutes entières, jamais négatives
export function isOld(reading: StationReading, now: Date): boolean;          // plus de 90 minutes
export function isUsable(reading: StationReading, now: Date): boolean;       // 180 minutes au plus, et au moins un capteur
export function nearbyStations(stations: readonly ObsStation[], latitude: number, longitude: number): ObsCandidate[];
export function altitudeGapMetres(station: ObsStation, elevation: number): number | null;
```

- **Les unités sont celles du descriptif technique de Météo-France** (juin 2026) : kelvins pour `t_10`, `t_20`, `t_50` et `t_100`, mètres pour `sss` (hauteur totale de la couverture neigeuse), code de 0 à 9 pour `etat_sol`. Une valeur **hors de ce qu'un sol ou un manteau peut avoir** (des degrés Celsius pris pour des kelvins, par exemple) est **écartée** (`null`), jamais corrigée. **La lecture réelle du 29 décembre 2026 confirme les kelvins** (281,25 à 283,05 K, soit 8,1 à 9,9 °C à Lyon-Bron) ; **elle ne confirme pas le mètre de `sss`** (la station lue publiait 0, qui ne dit pas l'unité).
- **`null` n'est pas `0`** : un capteur muet ou absent est `null` de bout en bout ; un `0` de neige est une mesure. `readingFrom` range chaque valeur seule : une température absente ne change pas les autres.
- **Le choix de la station est déterministe** : `nearbyStations` garde les stations à **50 km ou moins**, de la plus proche à la plus lointaine, **à distance égale par numéro**. La distance est arrondie au dixième de kilomètre et **c'est cette valeur qui se compare au rayon** : celle que l'écran montre est celle qui a décidé. Le client en lit trois au plus (`probeCount`), l'une après l'autre : **trois stations sans capteur plus proches qu'une qui mesure la cacheraient** (limite connue, dite par la fiche ; pour Lyon, Tête d'Or ne mesure pas le sol et Bron le mesure, voir §4.26).
- **Âge** : une mesure est dite **ancienne** au-delà de 90 minutes et **n'est plus utilisée** au-delà de 180 minutes ou quand elle ne dit rien du sol ni de la neige (`isUsable`). Ces deux seuils sont des choix de l'application, pas des valeurs du service ; une mesure datée du futur (horloge décalée) vaut 0 minute. La lecture réelle a rendu, à 11 h 05 UTC, la mesure de 10 h 00 (`reference_time` à 10 h 10) : **la mesure de H heures n'est sans doute publiée qu'à H h 10**, donc au plus 70 minutes d'âge avant la suivante, sous le seuil de 90 minutes (une seule lecture ne le prouve pas ; un essai garde ce raisonnement).
- Tests : `stationObs.test.ts` (**29, 100 % de couverture**, écrits avant le module), les distances de référence recalculées à part (Python, rayon de 6 371 km) ; les quatre stations des essais sont des **lignes réelles de la liste** du service (`tests/fixtures/stationObs.ts`, lue le 29 décembre 2026) ; la mesure horaire des essais est **la copie de l'enregistrement réel de Lyon-Bron** (une station qui mesure le sol) ou, sans aucune valeur de sol ni de neige, **de Lyon-Tête d'Or** (une station qui ne le mesure pas), lus le 29 décembre 2026 (`tests/fixtures/stationObs.ts`, `tests/fixtures/live/meteofrance-obs-horaire-lyon-bron.json` et `tests/fixtures/live/meteofrance-obs-horaire-lyon-tete-d-or.json`, voir §4.26), dont seuls changent la station, les instants et les valeurs de sol et de neige.

### 3.30 `precipitationPhase.ts`

Pluie, neige ou pluie et neige mêlées (K15) : ce que la prévision d'un modèle dit de la phase de l'eau qui tombe. Pur : aucune horloge, aucune dépendance. Il lit trois grandeurs d'une heure ou d'un jour **du même modèle** (le cumul en mm d'eau, la neige en cm, le code de temps) et rend une phase. Aucune n'est une mesure : c'est une lecture de la prévision, et l'écran le dit.

```ts
export const SNOW_CM_PER_MM_WATER: 0.7;   // rapport fixe d'Open-Meteo : 7 cm de neige pour 10 mm d'eau
export const WET_MIN_MM: 0.1;             // une heure ou un jour est mouillé à partir de là
export const MIXED_SNOW_SHARE: { min: 0.1; max: 0.9 };
export const SNOW_WEATHER_CODES: ReadonlySet<number>;   // 71, 73, 75, 77, 85, 86 ; `phenomena.ts` les importe
export type PrecipitationPhase = 'dry' | 'rain' | 'snow' | 'mixed' | 'unknown';
export interface PhaseInput { precipitationMm: number | null; snowfallCm: number | null; weatherCode: number | null }
export interface PhaseReading { phase: PrecipitationPhase; snowShare: number | null; basis: 'amounts' | 'code' | null }
export interface PrecipitationSummary { waterMm: number | null; snowCm: number | null; phase: PrecipitationPhase }
export function classifyPrecipitation(input: PhaseInput): PhaseReading;
export function summarizePrecipitation(hours: readonly PhaseInput[]): PrecipitationSummary;
export function phaseInputOfPoint(point: Pick<HourlyPoint, 'precipitation' | 'snowfall' | 'weatherCode'>): PhaseInput;
export function phaseInputOfDay(day: Pick<DailyPoint, 'precipitationSum' | 'snowfallSum' | 'weatherCode'>): PhaseInput;
export const PRECIPITATION_PHASES: readonly PrecipitationPhase[];   // K18 : pour valider une phase relue du stockage
export function upcomingPhase(points: readonly (PhasePoint | null)[], now: Date, hours: number): PrecipitationPhase;   // K18
```

- **Les millimètres sont des millimètres d'eau.** `precipitation` d'Open-Meteo est le total de la pluie, des averses et de la neige, la neige comptée en équivalent eau ; `snowfall` est la hauteur de neige fraîche en **centimètres**, au rapport fixe de 0,7 cm par mm (« 7 cm snow = 10 mm precipitation water equivalent »). Ce rapport est celui du modèle, pas celui du terrain.
- **La phase se lit d'abord dans les quantités.** La part de l'eau tombée en neige vaut `(snowfallCm / 0,7) / precipitationMm`, **plafonnée à 1** ; jusqu'à 10 % c'est de la pluie, à partir de 90 % de la neige, entre les deux un **mélange** (`MIXED_SNOW_SHARE`, deux seuils de Relevé, bornes comprises, avec une tolérance de 1e-9 : 5,67 cm sur 9 mm font 0,8999999999999999 en virgule flottante). Sous 0,1 mm, **sec**, quel que soit le code.
- **Le code de temps ne vient qu'après.** Sans cumul ou sans neige annoncés, il ne sait dire que pluie (51 à 57, 61 à 67, 80 à 82, 95 à 99) ou neige (71 à 77, 85, 86). **Un code que les quantités ne confirment pas donne le mélange** (le modèle annonce les deux). Aucun code d'Open-Meteo ne dit le mélange (ni le 68 ni le 69 de la table OMM) : **il ne se lit que dans les quantités**.
- **Rien de connu, phase inconnue.** `unknown` se dit « précipitations », jamais « pluie » par défaut ; une heure sans cumul ni code est sautée par `summarizePrecipitation` (comme dans les autres cumuls : l'absence de donnée n'est ni du sec ni de la pluie).
- **Une fenêtre** (les 24 heures d'une alerte, un jour de trois heures en trois heures) : mélange si une heure l'est ou si la pluie et la neige s'y trouvent ; inconnue si une heure mouillée n'a pas de phase ; sinon la phase commune ; sinon sèche si toutes les heures le sont, inconnue s'il n'y a rien.
- **`null` n'est pas `0`** : `waterMm` et `snowCm` valent `null` quand **aucune** heure n'a de valeur, jamais zéro ; une neige annoncée à 0 est une valeur.
- **Qui s'en sert** : `dayDigest.ts` (`snowCm`, `phase` du résumé d'un lieu), `weatherNotices.ts` (`RainAhead.snowCm`, `.startPhase`, `.phase`), `phenomena.ts` (les codes de neige) et, dans `src/widget/`, `notes.ts`. La présentation (pur, `src/ui/`) : `precipitationPresentation.ts` (les phrases, la note « Les millimètres sont des millimètres d'eau », les titres de ligne, d'alerte et de notification) ; l'interface s'en sert dans `NowPanel`, `HourlyStrip`, `DailyList`, `WeatherSymbol` (le symbole du mélange, `phase="mixed"`) et `SymbolLegend`.
- Tests : `precipitationPhase.test.ts` (**62, 100 % de couverture**, écrits avant le module), `precipitationPresentation.test.ts` (22) ; 50 mutations dont 46 détectées au premier passage, 2 survivantes tuées par un essai ajouté (les bornes sans la tolérance d'arrondi), 2 équivalentes (BACKLOG, « Écarts constatés »).
- **K18 : la même lecture, aux autres surfaces.** Chaque lecture reste **pure** et rend une `PrecipitationPhase` ; aucune ne devine, et une phase absente reste « inconnue » :
  - `upcomingPhase(points, now, hours)` : les heures du modèle retenu de l'heure courante (qui a commencé jusqu'à une heure plus tôt) à `hours` heures plus tard ; **sans aucune heure dans la fenêtre : inconnue, jamais sec**. Sert au quart d'heure (nowcast), dont la requête (`minutely_15=precipitation`) ne porte ni neige ni code de temps.
  - `comparisonPhase(...series)` (`dayDigest.ts`) sur les `ComparisonHour` d'un ou de deux lieux (champs `snowfall` et `weatherCode` ajoutés) : sec, pluie, neige ou mélange pour tous les lieux ensemble (un lieu en pluie et l'autre en neige font un mélange) ; **sans aucune heure, inconnue, jamais sec**.
  - `dryWindowPhase({ points, now })` (`dryWindow.ts`) sur les heures de **jour** qui restent aujourd'hui (l'heure courante comprise) : le périmètre même du créneau, pour que l'écran dise « pluie » ou « précipitations » d'après les heures qu'il vient de juger ; **sans heure de jour, inconnue**.
  - `divergencePhase(bundle, outlook)` (`divergence.ts`) sur **tous les modèles**, de l'heure de début à l'heure de fin de l'écart : un seul modèle qui annonce de la neige suffit à la dire.
  - `DaySummary.phase?` et `DayDrift.phase` (`forecastDrift.ts`) : la phase de chaque jour gardée avec la prévision de la veille. **Facultative en lecture** (`isDaySummary` accepte son absence : un enregistrement d'avant K18 reste valide) et validée contre `PRECIPITATION_PHASES` ; `driftPhase(before, now)` : sans phase la veille se lit comme pluie ou sec, **une veille de neige, de mélange ou inconnue qui devient pluie ou sec s'écrit « inconnue »**, jamais « pluie ».
  - `SlotValues.rainPhase` (`slots.ts`) : la phase des heures du créneau, `null` quand la pluie n'a pas de seuil (rien à dire).
  - `phenomena.ts` : `liquidMm` (privée) ne compte que la **part liquide** pour la forte pluie (l'eau tombée en neige n'est pas une forte pluie ; phase inconnue : tout le cumul, par prudence ; sans hauteur de neige, le code de neige décide).
  - Présentation (pur, `src/ui/`) : `precipitationPresentation.ts` gagne `precipitationComplement`, `wetNoun`, `wetPartitive` et `waterUnit` (« mm » pour la pluie et le sec, « mm d'eau » sinon) ; `weekPresentation.ts` (`weekCumulSentence`, `daysPhase`). **Tant qu'il ne tombe que de la pluie ou rien, chaque phrase est celle d'avant** (essais d'égalité dans chaque fichier de test).
- **Widget** : la charge utile (`src/widget/payload.ts`) type `WidgetDay` avec `snowCm` et `phase` (le résumé `dayDigest` les portait déjà) ; le Kotlin les lit comme **facultatifs** (`WidgetDay.snowCm`, `WidgetDay.phase`, valeurs par défaut `null`), et `WidgetFormat.precipitation(day, mm)` choisit ses mots : un contenu sans phase, la pluie et le sec disent « de pluie » comme avant. Un essai (`payload.test.ts`) verrouille les six clés de `day`.
- Tests K18 : environ 125 essais de plus (4 670 à 4 799), domaine toujours à 100 % de couverture.

### 3.31 `designDirections.ts`

```ts
export const DESIGN_DIRECTIONS = ['carnet', 'console', 'gazette', 'ciel', 'lisible'] as const;
export type DesignDirection = (typeof DESIGN_DIRECTIONS)[number];
export const DEFAULT_DESIGN_DIRECTION: DesignDirection;       // 'carnet', l'aspect d'origine
export function isDesignDirection(value: unknown): value is DesignDirection;
export function normalizeDesignDirection(value: unknown): DesignDirection;   // toute autre valeur : le carnet
```

Le domaine ne connaît que la liste et la lecture défensive : aucune couleur, aucun nom affiché (DESIGN.md section 10). Les identifiants sont la valeur stockée dans les préférences et l'attribut `data-direction` de `<html>`.

**Ce que l'interface en fait** (aucune règle de domaine) :

- `ui/designDirections.ts` : `DIRECTION_TEXTS` (nom et phrase affichés dans les réglages) et `DIRECTION_TRAITS` (famille d'icônes `'glyphe' | 'fin' | 'carre' | 'doux' | 'aucune'`, épaisseur du trait, actions de l'en-tête nommées ou non).
- `ui/hooks/useAppliedDirection.ts` : pose `data-direction` sur `<html>` (rien pour le carnet). `ui/hooks/useThemeColorMeta.ts` et `useAndroidBars.ts` relisent la couleur réelle du fond de la page (`ui/hooks/pageBackground.ts`) au changement de thème ou de direction, pour la barre du navigateur et pour les barres du système d'Android.
- `ui/directionContext.ts` : `DirectionContext` et `useDirection()`. **Seuls** les pictogrammes (`ui/tabIcons.tsx`) et le nom écrit des actions de l'en-tête (`ui/components/ActionLabel.tsx`) le lisent ; tout le reste de l'aspect est du CSS.
- `ui/parts.ts` : le registre des repères `data-part` (`part('nom')`) et des feuillets `data-sheet`. Les feuilles de `ui/styles/structure/` ne visent **que** ces repères : `ui/parts.test.ts` vérifie que chaque repère écrit dans une feuille existe au registre, et que chaque repère du registre est posé dans le balisage.
- `ui/components/DirectionPicker.tsx` : le choix dans Réglages, avec un aperçu vivant par direction (les jetons de la direction sur un petit élément `[data-preview-direction]`).

**Règles de structure** (`styles/structure/*.css`) : tout sous `@media screen` (l'impression garde la mise en page du carnet) ; sélecteurs plats ; espacements seulement par `--esp-*` ; les feuillets `now`, `wide` et `fold` restent sur toute la largeur dans les directions à colonnes ; les composants dont la mise en page dépend de leur propre largeur (liste des jours, rose des vents, comparaison à la station, choix du style) emploient une requête de conteneur, pas de fenêtre.

- Tests : `domain/designDirections.test.ts` (4, **100 % de couverture**, écrits avant le module), `ui/designDirections.test.ts` (4), `ui/parts.test.ts` (7), `ui/tabIcons.test.tsx` (19), `ui/styles/*.test.ts` et `ui/styles/structure/structure.test.ts` (jetons, contraste, notes en italique, structure), `tests/fonts.test.ts` (3), `tests/e2e/directions.spec.ts` et `tests/e2e/directions-layout.spec.ts` (TESTING.md 6.8).

## 4. Couche données

### 4.1 Correspondance des identifiants de modèle

```ts
export const OPEN_METEO_MODEL_IDS: Readonly<Record<ModelId, string>> = {
  arome: 'meteofrance_arome_france_hd',
  arome_france: 'meteofrance_arome_france',
  icon_d2: 'icon_d2',
  arpege: 'meteofrance_arpege_europe',
  icon_eu: 'icon_eu',
  ecmwf: 'ecmwf_ifs025',
  gfs: 'gfs_seamless',
} as const;
```

L'agent doit vérifier ces identifiants contre la documentation Open-Meteo au démarrage du lot 1 et consigner toute divergence.

### 4.2 Client Open-Meteo

```ts
export interface ForecastQuery {
  readonly latitude: number;
  readonly longitude: number;
  readonly models: readonly ModelId[];
  readonly pastDays?: number;      // 0 a 92
  readonly forecastDays?: number;  // defaut 7
}

export function buildForecastUrl(query: ForecastQuery): string;

export async function fetchForecast(
  query: ForecastQuery,
  signal?: AbortSignal,
): Promise<RawForecastResponse>;
```

URL produite, forme attendue :

```
https://api.open-meteo.com/v1/forecast
  ?latitude=45.4936&longitude=5.4708
  &models=meteofrance_arome_france_hd,meteofrance_arpege_europe,icon_eu,gfs_seamless
  &hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,
          wind_direction_10m,pressure_msl,dew_point_2m,cloud_cover,
          shortwave_radiation,weather_code
  &daily=temperature_2m_max,temperature_2m_min,precipitation_sum,
         uv_index_max,sunrise,sunset,weather_code
  &timezone=Europe%2FParis
  &past_days=3&forecast_days=7
```

Quand plusieurs modèles sont demandés, Open-Meteo suffixe les clés de variables par le nom du modèle. Payload de référence, tronqué :

```json
{
  "latitude": 45.49,
  "longitude": 5.47,
  "elevation": 468.0,
  "timezone": "Europe/Paris",
  "utc_offset_seconds": 7200,
  "hourly_units": {
    "time": "iso8601",
    "temperature_2m_meteofrance_arome_france_hd": "°C",
    "temperature_2m_meteofrance_arpege_europe": "°C",
    "precipitation_meteofrance_arome_france_hd": "mm"
  },
  "hourly": {
    "time": ["2026-08-17T00:00", "2026-08-17T01:00", "2026-08-17T02:00"],
    "temperature_2m_meteofrance_arome_france_hd": [14.2, 13.8, null],
    "temperature_2m_meteofrance_arpege_europe": [14.6, 14.1, 13.9],
    "precipitation_meteofrance_arome_france_hd": [0.0, 0.2, null],
    "precipitation_meteofrance_arpege_europe": [0.0, 0.1, 0.0]
  }
}
```

Points à traiter obligatoirement dans le mapper :

- La clé de variable est `${variable}_${openMeteoModelId}`. Écrire une fonction dédiée et la tester, ne pas concaténer à la volée dans la boucle de mapping.
- `null` en fin de série pour AROME est le cas normal, pas une erreur. C'est exactement la fin de son échéance.
- `utc_offset_seconds` change au milieu de la série lors du passage heure d'été et heure d'hiver. Les chaînes `time` restent en heure locale et sautent ou répètent une heure. `hasDstTransition` doit le détecter, et l'axe des graphiques doit rester correct.
- Si un modèle demandé est totalement absent du payload, le bundle est construit sans lui. Ce n'est pas une erreur bloquante.

### 4.3 Couche HTTP

```ts
export type HttpFailure =
  | { readonly kind: 'rate_limited'; readonly retryAfterMs: number }
  | { readonly kind: 'server_error'; readonly status: number }
  | { readonly kind: 'network' }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'aborted' }
  | { readonly kind: 'malformed'; readonly detail: string };

export type HttpResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly failure: HttpFailure };

export interface RequestOptions {
  readonly timeoutMs?: number;   // defaut 10000
  readonly retries?: number;     // defaut 2, backoff exponentiel avec jitter
  readonly signal?: AbortSignal;
}

export async function request<T>(url: string, options?: RequestOptions): Promise<HttpResult<T>>;
```

Aucune exception n'est levée pour un échec réseau. Les erreurs sont des valeurs. Cela force l'UI à traiter chaque cas.

### 4.4 File de requêtes

```ts
/** Deduplique les appels concurrents sur la meme cle et limite la concurrence. */
export function enqueue<T>(key: string, task: () => Promise<T>): Promise<T>;
export function pendingCount(): number;
```

Deux composants demandant le même lieu simultanément déclenchent une seule requête réseau.

### 4.5 Schéma IndexedDB

Base `meteo-fr`, version 2. La version 1 crée `forecasts` et `geocoding` ; la version 2 ajoute `datasets` (cache générique à expiration : ensemble, vérification, qualité de l'air, nowcast ; clé `${kind}.v${schema}|${placeId}`). Les magasins `archive` et `reliability` décrits ci-dessous ne sont pas créés (vérification par la Previous Runs API, voir 3.6). La clé des prévisions est préfixée par la version de forme du bundle (`v2|...`) : un bundle d'une version antérieure n'est jamais relu.

```ts
export interface DbSchema {
  forecasts: {
    key: string;            // `${placeId}|${modelsHash}|${pastDays}|${forecastDays}`
    value: {
      key: string;
      bundle: ForecastBundle;
      storedAt: number;
      expiresAt: number;
    };
    indexes: { byExpiry: number };        // sur expiresAt
  };
  geocoding: {
    key: string;            // requete normalisee, minuscules sans accents
    value: { key: string; places: Place[]; storedAt: number; expiresAt: number };
    indexes: { byExpiry: number };
  };
  archive: {
    key: number;            // autoIncrement
    value: ArchivedForecast;
    indexes: {
      byPlace: string;                    // placeId
      byTarget: string;                   // targetTime
      byPlaceModel: [string, string];     // [placeId, model]
      byIssued: number;                   // issuedAt, pour la purge
    };
  };
  reliability: {
    key: [string, string, string];        // [placeId, model, variable]
    value: ReliabilityScore & { placeId: string; updatedAt: number };
    indexes: Record<string, never>;
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
    indexes: Record<string, never>;
  };
}
```

Migrations : la fonction `upgrade(db, oldVersion, newVersion)` traite chaque version incrémentalement, avec un test dédié par saut de version. Ne jamais supprimer et recréer la base en production pour migrer, cela détruit l'historique de fiabilité de l'utilisateur, qui est irremplaçable.

Repli : si `indexedDB` est indisponible (mode privé strict, Safari verrouillé), basculer sur une implémentation en mémoire respectant la même interface. L'application reste fonctionnelle, sans persistance, avec un message discret dans les réglages.

### 4.6 Préférences (localStorage)

Clé unique `meteo-fr:prefs`, valeur JSON versionnée :

```ts
export interface Preferences {
  readonly version: 1;
  readonly favourites: readonly Place[];   // ordre significatif
  readonly units: { readonly temperature: 'C'; readonly wind: 'kmh' | 'kt' };
  readonly theme: 'auto' | 'light' | 'dark';
  readonly direction: DesignDirection;      // direction visuelle (DESIGN.md 10), independante du theme ; 'carnet' par defaut
  readonly solar: { readonly peakKwp: number | null };
  readonly slots: SlotThresholds;          // seuils de « Quand ? » (K7), les memes pour tous les lieux
  readonly display: { readonly quick: boolean };
  readonly apiKeys: {
    readonly meteofrance: string | null;              // bulletin d'avalanche (API DonneesPubliquesBRA)
    readonly meteofranceObservations: string | null;  // mesure d'une station (API « Donnees d'observation »), K16
    readonly infoclimat: string | null;
  };
  readonly alerts: readonly AlertRule[];
}

export interface AlertRule {
  readonly id: string;
  readonly placeId: string;
  readonly variable: WeatherVariable;
  readonly comparator: 'lt' | 'gt';
  readonly threshold: number;
  readonly enabled: boolean;
}
```

Lecture défensive : un JSON corrompu ou d'une version inconnue retourne les préférences par défaut sans faire planter l'application.

**La direction visuelle (`direction`)** est une préférence comme le thème : gardée sur l'appareil, **reprise par la sauvegarde en fichier** (ce n'est pas un secret) et remise à « carnet » par « Purger les données locales ». `normalize` la lit avec `normalizeDesignDirection` : un enregistrement d'avant les directions, ou une valeur inconnue, vaut `'carnet'`, jamais une erreur. Le script de pré-peinture de `index.html` lit la même clé pour poser thème et direction avant le premier affichage (`ui/prePaint.test.ts` garde que les deux lisent la même forme).

**Les clés d'API (`apiKeys`) sont des secrets de l'appareil** (K2) : saisies par l'utilisateur dans Réglages, jamais dans le dépôt, **jamais dans la sauvegarde en fichier, le bilan, le journal de diagnostic, une adresse ou une clé de cache**, et effacées par « Purger les données locales » (la clé est dans cette valeur). `validApiKey` n'en garde qu'une exploitable (8 à 4 096 caractères ASCII imprimables, sans espace : un en-tête HTTP n'en accepte pas d'autres) et rend `null` pour une clé à moitié valide. `apiKeyFingerprint` en tire une empreinte courte (FNV-1a, 8 hexadécimaux, qui ne protège rien) pour recharger un jeu de données quand la clé change, sans jamais mettre la clé elle-même dans un identifiant. **Météo-France a deux clés distinctes (K16, 30 décembre 2026)** : `meteofrance` (le bulletin d'avalanche) et `meteofranceObservations` (la mesure d'une station), chacune dans son champ des Réglages, avec son essai et son effacement, parce que le portail délivre une clé par application et qu'une API peut avoir la sienne. `observationsApiKey(apiKeys)` dit laquelle ouvre l'API « Données d'observation » : celle des stations quand elle existe, **à défaut celle du bulletin** (une seule application souscrite aux deux API n'a qu'une clé : rien ne change pour qui n'en a saisi qu'une), **jamais la clé d'un autre service** ; le bulletin, lui, ne prend jamais la clé des stations. Un enregistrement d'avant K16 lit `meteofranceObservations` comme vide. Aucune des deux n'est dans la sauvegarde, et la restauration garde celles de l'appareil.

**Les seuils de « Quand ? » (`slots`, K7)** sont une préférence comme les autres : gardés sur l'appareil, **repris par la sauvegarde en fichier** (ce n'est pas un secret) et effacés par « Purger les données locales ». `normalize` et `readBackup` les relisent par `readSlotThresholds` : un enregistrement d'avant (sans `slots`) ou illisible vaut « aucun seuil », un champ valide est gardé même si un autre est abîmé. `setSlotThresholds` relit aussi ce qu'on lui donne : rien de hors bornes n'est jamais écrit. Ils valent pour tous les lieux (une limite de personne, pas de lieu, contrairement aux alertes).

Autres clés `localStorage` de l'appareil, chacune avec son magasin et son repli mémoire : `meteo-fr:own-readings` (« Mon relevé », H10), `meteo-fr:section:<id>` (le choix d'ouvrir ou de replier un feuillet de Fiabilité, par appareil) et `meteo-fr:quick-observations` (observations rapides, I7 : 400 au plus, tous lieux, un enregistrement par lieu et par heure). « Mon relevé » et les observations rapides entrent dans la sauvegarde (champs optionnels `ownReadings` et `quickObservations`) ; le choix des feuillets n'y entre pas, ce n'est pas une donnée. À la restauration, les observations rapides sont **réunies** à celles de l'appareil, qui l'emportent heure par heure.

### 4.7 Repository

Façade unique consommée par l'UI. C'est le seul point d'entrée que `ui/` connaît.

```ts
export interface ForecastRequest {
  readonly place: Place;
  readonly models: readonly ModelId[];
  readonly forceRefresh?: boolean;
}

export interface ForecastResult {
  readonly bundle: ForecastBundle;
  readonly fromCache: boolean;
  readonly stale: boolean;          // servi hors ligne au dela du TTL
  readonly missingModels: readonly ModelId[];
}

export async function getForecast(
  request: ForecastRequest,
): Promise<HttpResult<ForecastResult>>;

export async function searchPlaces(query: string): Promise<HttpResult<readonly Place[]>>;

// Jeux secondaires : cache a expiration, repli sur la copie perimee hors ligne.
export interface DatasetResult<T> { readonly value: T; readonly fetchedAt: number; readonly stale: boolean; }
export function getEnsemble(place: Place): Promise<HttpResult<DatasetResult<EnsembleHourly>>>;
export function getVerifications(place: Place, models: readonly ModelId[]): Promise<HttpResult<DatasetResult<VerificationReport>>>;
export function getAirQuality(place: Place): Promise<HttpResult<DatasetResult<AirQualitySeries>>>;
export function getNowcast(place: Place): Promise<HttpResult<DatasetResult<Nowcast>>>;
export async function getObservedPrecipitation(place: Place, days: number): Promise<HttpResult<readonly Measure[]>>;
export function getSatellite(
  product: SatelliteProductId, center: { latitude: number; longitude: number }, signal?: AbortSignal,
): Promise<HttpResult<SatelliteFrames>>;
export async function getReliability(place: Place): Promise<readonly ReliabilityScore[]>;
export async function archiveForScoring(bundle: ForecastBundle): Promise<void>;
```

### 4.8 Sources secondaires

| Client | Hôte | Contenu | Provenance |
|---|---|---|---|
| `openMeteo.ts` (`fetchForecast`) | `api.open-meteo.com` | 7 modèles, 18 variables horaires, 12 quotidiennes, `past_days=1`, `forecast_days=10` | `forecast` (passé : `estimated`) |
| `openMeteo.ts` (`fetchNowcast`) | `api.open-meteo.com` | AROME 1,3 km, `minutely_15` précipitation, 3 h | `forecast` |
| `ensemble.ts` | `ensemble-api.open-meteo.com` | ECMWF ENS `ecmwf_ifs025`, 51 membres, 15 jours | `forecast` |
| `verification.ts` | `previous-runs-api.open-meteo.com` | `<variable>_previous_day{1,2,3,5,7}_<modele>`, 36 jours | `forecast` |
| `verification.ts` | `archive-api.open-meteo.com` | ERA5, fenêtre se terminant 6 jours avant aujourd'hui | `estimated` |
| `meteostat.ts` | `data.meteostat.net` | CSV gzip annuel par station, UTC, sources filtrées (`metar`, `dwd_poi`...) | `observed` |
| `airQuality.ts` | `air-quality-api.open-meteo.com` | CAMS : indice européen, PM2,5, PM10, O3, NO2, UV, pollens | `forecast` |
| `marine.ts` | `marine-api.open-meteo.com` | Mer : vagues, houle, clapot, température de l'eau, niveau de la mer, 3 jours horaires, lieux du littoral seulement (§4.11) | `forecast` |
| `soil.ts` | `api.open-meteo.com` | Sol, neige au sol et ET0 d'**ICON (DWD)** : température du sol à 4 profondeurs, humidité en 5 couches, hauteur de neige, évapotranspiration de référence et pluie, 7 jours horaires, tous les lieux (§4.16) | `forecast` |
| `rainReanalysis.ts` | `archive-api.open-meteo.com` | Pluie horaire de la **réanalyse ERA5** (`models=era5`), pour trancher les jours annoncés que la station n'a pas tranchés ; publiée avec environ cinq jours de retard (§4.12) | `estimated` |
| `observations.ts` | `raw.githubusercontent.com` | Bulletins METAR des aérodromes français (63 vus), un fichier statique renouvelé par une tâche planifiée du dépôt (§4.9) | `observed` |
| `avalanche.ts` | `public-api.meteofrance.fr` | Bulletin d'estimation du risque d'avalanche d'un massif (XML), avec la **clé personnelle de l'utilisateur** dans l'en-tête `apikey` ; rien n'est demandé sans clé (§4.15) | `forecast` (texte d'experts) |
| `massifs.ts` | (même origine) `/data/massifs-bra.json` | Contours officiels des 35 massifs, fichier statique livré avec l'application, lu seulement pour un lieu qui peut être en massif | (aucune donnée météo) |
| `vigilance.ts` | `meteofrance.s3.sbg.io.cloud.ovh.net` | Vigilance départementale officielle (niveau 1 à 4 par phénomène, tranches d'heures d'aujourd'hui et de demain), lue dans le dossier du dernier bulletin du bucket public de Météo-France (§4.14) | expertise de prévisionnistes (jamais calculée par Relevé) |

La vérification compare la prévision **au point de la station** de référence quand il y en a une (sinon au point du lieu), variable par variable : station si elle a mesuré au moins la moitié de la fenêtre, sinon réanalyse. La liste des stations (`public/data/stations-fr.json`) est générée par `scripts/generate-stations.py` : seules les stations qui publient réellement des observations récentes sont retenues.

### 4.9 Relais des observations (J5)

Aucun service gratuit et sans clé, ouvert aux navigateurs (CORS), ne donne des mesures françaises récentes (BACKLOG.md, J0 et Écarts constatés du 2026-12-13). Un petit programme du dépôt les lit à la place du navigateur et publie **un seul fichier statique** : ce n'est pas un serveur que l'on exploite, c'est une tâche planifiée qui écrit un fichier.

```
NOAA (aviationweather.gov, METAR)
   -> scripts/observations-relay.mjs      GitHub Actions, a 7 et 37 de chaque heure
   -> scripts/publish-observations.sh     un commit orphelin "[skip ci]", poussee forcee
   -> branche `observations` : latest.json + README.md
   -> raw.githubusercontent.com/<depot>/observations/latest.json   (CORS ouvert, cache de 5 minutes)
   -> data/clients/observations.ts -> domain/aerodromes.ts -> ui/components/AerodromeLine.tsx
```

```ts
// Source de verite des types : scripts/observations-relay.d.mts
interface Relay {
  version: 1;
  generatedAt: number;            // secondes depuis 1970 (UTC)
  source: string;                 // 'NOAA Aviation Weather Center (aviationweather.gov), METAR'
  stations: RelayStation[];
}
interface RelayStation {
  id: string;                     // OACI, LFxx
  name: string;                   // nettoye : sans region, sans « Arpt », tirets unifies
  lat: number; lon: number;
  elev: number | null;            // m
  obsTime: number;                // secondes depuis 1970 (UTC)
  temp: number | null;            // °C
  dewp: number | null;
  wdir: number | 'VRB' | null;    // degres d'ou vient le vent
  wspd: number | null;            // noeuds
  wgst: number | null;
  altim: number | null;           // QNH, hPa
  visibM: number | null;          // m (NOAA la donne en miles terrestres), 10000 : 10 km ou plus
  wx: string | null;              // temps present, ex. '-DZ -RA'
  cover: string | null;           // FEW, SCT, BKN, OVC, OVX, CLR, SKC, NSC, NCD, CAVOK
  raw: string | null;             // le METAR tel que publie
}
```

- **Le script** (`buildRelay`) ne garde que les aérodromes `^LF[A-Z0-9]{2}$` dans la boîte de la France, les bulletins `METAR` et `SPECI` des douze dernières heures, **un seul par aérodrome, le plus récent**. Chaque champ est validé (bornes de vraisemblance ; une rafale inférieure au vent est écartée ; une valeur absente ou invalide devient `null`, jamais `0`) ; un bulletin sans aucune mesure valide est écarté.
- **Il ne publie rien** quand NOAA répond mal (réseau, 429, 204, 5xx : sortie 0, avertissement, le fichier précédent reste en place) ou quand le bulletin le plus récent a plus de 90 minutes ; il échoue (sortie 1) quand la réponse n'a pas la forme attendue ou qu'il reste moins de 20 stations : une panne ne doit pas écraser de bonnes données, et un contrat rompu doit se voir. Son agent HTTP est générique (`observations-relay/1`).
- **La publication** (`publish-observations.sh`) construit l'arbre (`README.md`, `latest.json`) avec `git hash-object`, `git mktree` et `git commit-tree`, sans toucher à la copie de travail, et pousse ce commit orphelin de force : la branche ne garde que le dernier fichier, pas d'historique à grossir. Le message porte `[skip ci]`.
- **Le workflow** (`.github/workflows/observations.yml`) : à la demande, à `7,37` de chaque heure et à chaque poussée qui touche le relais. Hors branche par défaut, c'est un essai à blanc (lecture réelle, aucune publication). Les tâches planifiées de GitHub ne tournent que depuis la branche par défaut : le relais ne vit qu'après la fusion.
- **La lecture** (`fetchObservations`) : une requête sans paramètre (la position du lieu ne quitte jamais l'appareil, le choix de l'aérodrome se fait dans `domain/aerodromes.ts`), `retries: 1`, jeu `observations` du cache générique (5 minutes, `CACHE_TTL_MS.observations`, copie périmée servie hors ligne), ligne « Observations d'aérodromes » du journal des sources. Un aérodrome illisible est écarté ; aucun lisible : échec `malformed`, la copie de l'appareil prend le relais. Le service worker n'intercepte pas l'hôte (SERVICE_WORKER.md, §7).
- **Limites** : voir BACKLOG.md, J5 (rien avant la fusion, fraîcheur réelle, arrêt des tâches planifiées après 60 jours sans activité, `raw.githubusercontent.com` n'est pas un CDN garanti, bulletins d'aérodrome et non réseau Météo-France).

### 4.10 Satellite observé (J6)

Images de Meteosat (MTG, imageur FCI) du service WMS **EUMETView** d'EUMETSAT, sans clé, avec les en-têtes CORS. Deux couches de l'espace `mtg_fd` : `ir105_hrfi` (infrarouge à 10,5 µm, une image toutes les 10 minutes, de jour comme de nuit) et `rgb_cloudtype` (Cloud Type RGB, de jour seulement).

```
https://view.eumetsat.int/geoserver/mtg_fd/<couche>/ows?service=WMS&version=1.3.0&request=GetCapabilities
    -> <Dimension name="time" default="...">debut/dernier/PT10M</Dimension>      (data/clients/eumetview.ts)
https://view.eumetsat.int/geoserver/ows?service=WMS&version=1.3.0&request=GetMap&layers=mtg_fd:<couche>
    &format=image/jpeg&crs=EPSG:3857&bbox=...&width=640&height=...&time=<instant>
```

```ts
// data/clients/satellite.ts
export interface SatelliteFrames {
  product: SatelliteProductId; area: ImageArea;
  latest: number;                       // derniere image publiee, epoch ms UTC
  frames: { time: number; imageUrl: string }[];   // les images a poser, de la plus ancienne a la plus recente
  withheld: number;                     // images ecartees faute de soleil
  sunElevation: number | null;
}
export function fetchSatelliteFrames(
  product: SatelliteProductId, center: { latitude: number; longitude: number }, signal?: AbortSignal,
): Promise<HttpResult<SatelliteFrames>>;
// repository.ts : getSatellite(product, center, signal), meme rendu, journal des sources 'satellite'
```

- **L'instant de la dernière image vient des capacités du service** (`parseLatestFrameTime`, attribut `default` de la dimension `time`), jamais de l'horloge locale : le service publie avec 20 à 30 minutes de retard, et `nearestValue` lui fait servir l'image la plus proche quand on demande un instant qu'il n'a pas (avertissement `99 Nearest value used`).
- **Pas de cache applicatif** : les images sont des adresses qu'une couche Leaflet demande directement ; le serveur dit `cache-control: max-age=604800`, le navigateur les garde sept jours. Les capacités sont relues à chaque ouverture (une requête, `retries: 1`).
- **Hors ligne** : `view.eumetsat.int` n'est ni dans `API_HOSTS` ni dans `TILE_HOSTS` du service worker : réseau seulement, sans repli (`SERVICE_WORKER.md`).
- **Plafond du service** : en-têtes `x-rate-limit-limit: 20` (par seconde) et `x-concurrent-limit-user: 8`. Une boucle demande 13 images ; l'interface écarte celles qui échouent plutôt que de les rejouer.
- **Journal des sources** : ligne « Satellite observé (EUMETSAT, satellite MTG) », source `satellite` (`data/cache/diagnostics.ts`).
- **Contrat** : `tests/contract/radar.contract.ts` appelle le vrai service pour chaque produit : pas de 10 minutes déclaré, dernière image récente et jamais future, JPEG de la taille demandée et d'au moins 8 ko.

### 4.11 Mer (J7)

Open-Meteo Marine, sans clé, avec les en-têtes CORS. Une requête par lieu du littoral (terrain `coastal`, à moins de 10 km du trait de côte), trois jours horaires.

```
https://marine-api.open-meteo.com/v1/marine?latitude=<lat>&longitude=<lon>&timezone=Europe/Paris&forecast_days=3
    &hourly=wave_height,wave_period,wave_direction,wind_wave_height,wind_wave_period,wind_wave_direction,
            swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature,sea_level_height_msl
```

```ts
// data/clients/marine.ts
export function buildMarineUrl(latitude: number, longitude: number): string;
export function mapMarine(raw: RawMarine): HttpResult<MarineHourly>;      // une serie absente devient []
export function fetchMarine(latitude: number, longitude: number, signal?: AbortSignal): Promise<HttpResult<MarineHourly>>;
// repository.ts : getMarine(place), genre 'marine', duree de vie 3 h, version de forme 2
```

- **Aucun paramètre `models`** : avec le modèle par défaut, les onze variables arrivent pour un point côtier. Un modèle de vagues seul (`meteofrance_wave`) laisse la température de l'eau vide (vérifié le 13 décembre 2026).
- **À l'intérieur des terres** (Lyon), les onze séries sont entièrement nulles (72 `null`) : `waveOutlook` rend `null` et le feuillet dit que le point est peut-être trop à l'intérieur des terres. Un lieu non côtier ne déclenche aucune requête.
- **Le service lit la case de mer la plus proche** (`cell_selection=sea`, par défaut), sur une grille de 1/12 de degré (environ 8 km) : le point lu peut être à plusieurs kilomètres du lieu (Dunkerque : 51,2083 °N pour un lieu à 51,0343 °N, soit 19 km). Sa distance n'est pas encore dite à l'écran (BACKLOG, « Idées non planifiées »).
- **Le niveau de la mer** (`sea_level_height_msl`, m) compte « la marée, l'effet de la pression, la hauteur de la surface de la mer et les variations moyennes mondiales » par rapport au niveau moyen mondial de la mer, **pas au zéro des cartes marines** ; la documentation du service le dit peu précis près des côtes et « pas adapté à la navigation côtière ». Écart sur 48 h : 0,24 m à Marseille, 4,87 m à Dunkerque.
- **Version de forme 2 du cache** (`DATASET_SCHEMA.marine`) : un document de la version 1 n'avait que les vagues ; le relire montrerait des colonnes vides au lieu de redemander.
- **Journal des sources** : ligne « Mer et houle (Open-Meteo Marine) », source `marine`.
- **Captures** : `tests/fixtures/live/marine-marseille.json` et `marine-dunkerque.json` (13 décembre 2026, l'adresse exacte que construit le client, 72 heures). Les essais de bout en bout les servent avec l'axe du temps décalé sur le jour figé de l'horloge (`tests/fixtures/marine.ts`) : seules les heures changent.
- **Contrat** : `tests/contract/openMeteoSecondary.contract.ts` appelle le vrai service : forme de la capture de Marseille (clés et types), les onze séries ont des valeurs, unités `m`, `s` et `°C`, eau entre -2 et 35 °C ; à Dunkerque, un niveau de la mer qui varie assez pour dire une marée et au moins deux pleines ou basses mers sur 48 h.

### 4.12 Probabilités de pluie annoncées (J8)

Un jeu du cache générique par lieu, `rainCalibration` (version de forme 1, pas de montée de la base : le magasin `datasets` accepte tout genre), un client pour la réanalyse et trois points d'entrée dans le dépôt.

```ts
// data/cache/rainCalibrationStore.ts
export function loadRainRecords(placeId): Promise<readonly RainRecord[]>;                  // validée par mergeRainRecords
export function recordRainAnnouncements(placeId, days, issuedAt, now): Promise<readonly RainRecord[]>;
export function settleRainFromStation(placeId, records, now): Promise<readonly RainRecord[]>;
export function pendingRainWindow(placeId, now): Promise<ReanalysisWindow | null>;
export function settleRainFromReanalysis(placeId, hourly, now): Promise<readonly RainRecord[]>;
export function loadAllRainRecords(): Promise<RainRecordsByPlace>;                         // la sauvegarde
export function restoreRainRecords(histories, now): Promise<void>;                        // fusion, jamais un écrasement
// data/clients/rainReanalysis.ts
export function buildRainReanalysisUrl(input: { latitude; longitude; window }): string;
export function mapRainReanalysis(raw): HttpResult<ReadonlyMap<LocalIsoHour, number>>;     // une heure nulle est absente
// repository.ts
export function settleRainWithReanalysis(place): Promise<HttpResult<DatasetResult<{ settled: number }>>>;
```

- **Quand on garde** : à chaque lecture de l'ensemble (`useRainCalibration`, branché dans `App.tsx` sur l'ensemble prêt), une écriture par lieu et par lecture, **seulement si le contenu change**. Les jours annoncés viennent de la même agrégation que la vue (`dailyEnsemble`), jamais d'un second calcul.
- **Quand on tranche** : (1) à chaque relevé de station lu (`getStationReport`, juste après le journal et la confiance) : `settleRainFromStation` avec les mêmes heures mesurées ; (2) une fois par lieu et par ouverture (`settleRainWithReanalysis`), **après la lecture de la station du même lieu**, réussie ou non (`stationReadFor` dans `useRainCalibration`, tiré de l'état du jeu `station` dans `App.tsx`) : la station tranche d'abord, un jour qu'elle a mesuré reste `observed` et la réanalyse, petite et rapide, ne gagne pas la course ; une seule requête pour tous les jours en attente d'au moins 6 jours, **aucune requête quand rien n'attend**. Un échec de la réanalyse laisse les jours en attente ; une réponse qui ne couvre pas encore un jour le laisse en attente.
- **`models=era5` est demandé en toutes lettres** (écart du 28 décembre, BACKLOG) : sans lui l'archive d'Open-Meteo choisit `best_match`, **un autre produit pour les jours récents** (autre maille : 45,729 °N 4,826 °E contre 45,75 °N 4,75 °E ; autres cumuls : 7,0 mm contre 12,1 mm le 19 décembre à Lyon) et rend des valeurs jusqu'au jour même. Avec ERA5, la dernière heure connue le 28 décembre était celle du 23 à minuit : un retard d'environ cinq jours, d'où les **6 jours** de `reanalysisDelayDays`. Un test de contrat (`tests/contract/openMeteoSecondary.contract.ts`) échoue si des heures d'aujourd'hui reviennent ou si le jour d'il y a 6 jours n'est pas complet.
- **Vie privée** : la requête de la réanalyse ne porte que les coordonnées du lieu et deux dates, comme la prévision. Rien ne la distingue d'une lecture de prévision.
- **Sauvegarde** (`data/cache/backup.ts`) : champ `rain`, un historique par lieu, relu avec `mergeRainRecords` ; un fichier plus ancien n'a pas ce champ (version du fichier inchangée). Restaurer fusionne avec l'appareil : une probabilité dite la veille ne se refait pas, elle ne se perd donc jamais.
- **Hors du journal** (`JournalEntry`), délibérément : le journal est écrit à la lecture de la station avec un bilan d'hier, alors qu'ici l'annonce doit être gardée **la veille**, quand aucun relevé n'existe encore, et l'issue peut venir six jours plus tard de la réanalyse. Pas de ligne dans le journal des sources non plus : la réanalyse ne se lit qu'en cas de besoin.
- **Capture** : `tests/fixtures/live/archive-rain-lyon.json` (28 décembre 2026, ERA5, 336 heures demandées dont 193 connues).

### 4.13 Mises à jour de l'application Android (J11)

L'APK n'est dans aucun magasin : elle est publiée en pré-publication `apk-latest` du dépôt (`scripts/publish-apk.sh`), et la page web qu'elle embarque ne change qu'avec une nouvelle APK. L'application propose donc elle-même la mise à jour. **Seule l'application Android le fait** (le pont natif `ReleveAndroid.appVersion` est absent d'un navigateur : aucune requête ne part).

```
page (useApkUpdate)  --appVersion()-->  Android (AppVersion.kt)   {"versionCode":14,"versionName":"0.1.14","channel":"direct"}
page                 --GET-->           api.github.com/repos/<depot>/releases/tags/apk-latest   (anonyme, sans paramètre)
page                 compare les numéros sur l'appareil ; « Télécharger » = lien fixe, ouvert dans le navigateur du téléphone
```

```ts
// data/clients/apkRelease.ts
export const APK_RELEASE_URL: string;      // l'API de GitHub, sans paramètre
export const APK_DOWNLOAD_URL: string;     // le lien direct de l'APK, FIXE : jamais lu dans la réponse
export interface ApkRelease { published: PublishedApk | null; sha256: string | null; sizeBytes: number | null; uploadedAtUtcMs: number | null }
export function mapApkRelease(raw: unknown): HttpResult<ApkRelease>;
export function fetchApkRelease(): Promise<HttpResult<ApkRelease>>;
// repository.ts
export function getApkRelease(options?: { force?: boolean }): Promise<HttpResult<DatasetResult<ApkRelease>>>;   // genre 'apkRelease' v1, TTL 6 h
// data/cache/apkUpdatePostponed.ts : clé « meteo-fr:apk-update-postponed », hors préférences et hors sauvegarde
// pwa/androidApp.ts : androidInstalledVersion(): ApkVersion | null ; androidInstallChannel(): AppChannel | null
// ui/hooks/useAndroidBars.ts : useAndroidBars(theme, direction) ; ui/hooks/pageBackground.ts : cssColorToHex(css): string | null, watchPageBackground(apply)   (J10, voir ci-dessous)
// ui/hooks/useAndroidLook.ts : useAndroidLook(theme, direction) ; ReleveAndroid.setLook?(direction: string, theme: string) : void (K20, voir ci-dessous)
```

- **Vie privée** : une seule requête GET, sans paramètre ni en-tête d'identification, vers un hôte public ; ni lieu, ni identifiant, ni version installée n'en partent (la comparaison se fait sur l'appareil). Un test du client le garde (aucun paramètre, aucun en-tête d'autorisation ni de cookie). `api.github.com` figure dans `API_HOSTS` du service worker (rien n'est gardé par lui) et dans la liste d'hôtes de la page « Sources ».
- **Limite de GitHub** : sans compte, 60 requêtes par heure et par adresse. Le jeu est gardé **6 heures** (`CACHE_TTL_MS.apkRelease`) ; « Vérifier maintenant » relit en forçant (`force`), et en cas d'échec (limite atteinte, réseau) la dernière copie est servie avec `stale: true`, dite dans les réglages. Un échec sans copie est dit, sans rien proposer.
- **L'empreinte SHA-256 est celle de GitHub** : le champ `digest` de la pièce (vérifié le 28 décembre : égal au SHA-256 du fichier réellement téléchargé), jamais une valeur écrite dans les notes. Les notes ne portent que la version et le commit.
- **Les notes sont un contrat entre deux fichiers** : `scripts/apk-notes.sh` les écrit (« Version : 0.1.<n> (code <n>) », avec le numéro d'exécution de la CI, le même que `versionCode` et `versionName` dans `android/app/build.gradle.kts`) et `parseApkNotes` les lit. `tests/apkNotes.test.ts` fait passer les notes du vrai script dans le vrai lecteur. Avant de publier, le script relit la version écrite **dans l'APK** (`aapt2 dump badging`) et **refuse de publier** si elle diffère de celle que les notes diraient : sinon l'application proposerait sans fin une mise à jour déjà installée. Sans `aapt2`, il avertit sans bloquer.
- **Pas d'installation directe** : le lien s'ouvre dans le navigateur du téléphone (`shouldOverrideUrlLoading` ouvre tout lien hors de l'application dans le navigateur) et Android demande lui-même de confirmer l'installation ; l'application n'installe jamais rien seule. L'installation directe (téléchargement dans l'application puis `PackageInstaller`) n'est pas faite.
- **Le même appareil, la même clé** : l'APK est signée par la clé de debug du dépôt (`android/app/debug.keystore`), ce qui permet d'installer une version plus récente par-dessus. Cette clé est publique : elle ne prouve pas la provenance (voir « Sources »).
- **Deux canaux de distribution** (J10) : `android/app/build.gradle.kts` définit deux variantes du même code, `direct` (l'APK de GitHub) et `play` (le paquet de Google Play), et `BuildConfig.CHANNEL` dit laquelle est construite. Le pont ajoute ce canal à la version (`"channel":"direct"`). **Seul « direct » lit GitHub et propose un fichier** : le règlement de Google Play interdit à une application de se mettre à jour par une autre voie que Google Play (relu le 28 décembre 2026). Dans la variante `play`, `useApkUpdate` ne lit rien (aucune requête vers `api.github.com`), ne rend aucune offre, et **Réglages > Application Android** dit seulement la version et que Google Play la met à jour (ni lien, ni bouton). **Refus par défaut** : un canal absent, inconnu ou mal écrit (`parseInstalledChannel` n'accepte que « direct » et « play », en minuscules, sans espace) est traité comme « pas direct » ; l'application ne propose alors rien et ne montre pas le feuillet. Le canal est la variante elle-même, pas un réglage : un paquet `play` ne peut pas oublier de le dire. Gardé par `ChannelTest` dans chaque variante (JVM), `InstalledVersionTest` (émulateur, variante `direct`), les essais du hook, du feuillet et d'`App`, et `tests/e2e/apk-update.spec.ts` (aucune requête à GitHub dans la variante `play`).
- **Barres du système (J10)** : Android 15 et plus (application visant l'API 35 ou plus) force le bord à bord, et les barres sont transparentes : la couleur qu'on voit derrière est peinte par la coque, et seule la page connaît son fond (qui suit le thème clair, sombre ou automatique). `useAndroidBars(theme, direction)` lit `getComputedStyle(document.body).backgroundColor` (`pageBackground.ts`, `cssColorToHex` : `rgb` ou `rgba` opaque entier, sinon `null`) et l'envoie par `ReleveAndroid.setBarsColor("#rrggbb")` au montage, à chaque changement de réglage de thème **ou de direction visuelle** (chaque direction a son papier, DESIGN.md 10), et quand le système change de thème (`prefers-color-scheme`). La barre du navigateur (`<meta name="theme-color">`) suit la même couleur par `useThemeColorMeta`. Absent d'un navigateur ou d'une version du pont qui n'a pas la méthode : rien ne part. Un fond translucide ou illisible n'est jamais envoyé (la coque garde la couleur précédente). Côté Kotlin, `BarsColor.parse` n'accepte que `#rrggbb` (la page est l'auteur du texte : jamais d'exception) et `BarsColor.isLight` choisit les icônes (seuil de luminance relative 0,179).
- **Le style et le thème des widgets (K20)** : les widgets sont dessinés en Kotlin, hors de la page, et ne lisent pas le CSS ; la page leur dit donc son choix. `useAndroidLook(theme, direction)` envoie `ReleveAndroid.setLook(direction, theme)` au montage et à chaque changement de l'un ou de l'autre (`direction` : `'carnet' | 'console' | 'gazette' | 'ciel' | 'lisible'`, `theme` : `'auto' | 'light' | 'dark'`, **la préférence**, pas le thème résolu : « auto » laisse le téléphone décider de jour comme de nuit, sans qu'une page ouverte à midi ne fige le clair). Absent d'un navigateur ou d'une version du pont sans la méthode (`setLook?` est facultative dans `AndroidBridge`) : rien ne part. Côté Kotlin, `WidgetLookStore.save` n'accepte que des valeurs connues (un style inconnu vaut le carnet, un thème inconnu « auto » : la page est l'auteur du texte, jamais d'exception), dit si la valeur a changé, et le pont ne redessine les widgets (`WidgetRevision.bump()` puis `WidgetStore.refreshWidgets`) **que** dans ce cas : la page redit le même choix à chaque ouverture. **Les couleurs des widgets sont générées** : `src/ui/styles/widgetLooks.ts` lit `tokens.css` et `directions.css` (mêmes blocs que les essais de contraste, `themeBlocks.ts`) et écrit `android/app/src/main/kotlin/fr/releve/meteo/WidgetLookData.kt` (quinze rôles par style et par mode) ; `tests/widgetLooks.test.ts` refuse un fichier qui n'est pas celui que le générateur écrit, et vérifie que `WidgetStyle.kt` nomme les mêmes styles, dans le même ordre, que `DESIGN_DIRECTIONS`. Le reste du style d'un widget (forme de la feuille, polices du système, courbe) est dans `WidgetStyle.kt` (DESIGN.md 10.9). Les pictogrammes sont 25 couches vectorielles (`res/drawable/wg_*.xml`) composées par `WidgetGlyphs.kt` pour les dix noms de `src/widget/icon.ts` ; `tests/widgetGlyphs.test.ts` garde qu'elles sont celles de `WeatherSymbol.tsx`.
- **Poser le bandeau** : au-dessus de la barre d'onglets, hors du flux (aucun décalage), masqué quand les réglages sont ouverts (ils disent la même chose). **Réglages > Application Android** : version installée, ce que dit la publication, dernière lecture, lien « Télécharger l'APK » quand une version est plus récente, « Vérifier maintenant », empreinte dans un élément replié.
- **Purge** : « Purger les données locales » efface aussi la version repoussée.
- **Capture** : `tests/fixtures/live/github-release-apk-latest.json` (28 décembre 2026, les seuls champs lus). Contrôle hebdomadaire : `tests/contract/apkRelease.contract.ts` (forme, empreinte, taille, lien qui sert un fichier ZIP).
- **Limites** : la première APK qui contient ce code s'installe à la main une fois (les précédentes ne savent pas se mettre à jour) ; rien n'a été essayé sur un vrai téléphone ; deux branches qui publient sur le même tag (`apk-latest`) peuvent faire publier un numéro plus petit après un plus grand : l'application ne propose alors rien à ceux qui ont le plus grand.

### 4.14 Vigilance : les bulletins officiels du bucket de Météo-France (J12)

Le jeu d'Opendatasoft qui republiait la vigilance a cessé de se mettre à jour le 17 décembre 2026 (BACKLOG.md, Écarts constatés du 2026-12-28) : l'application lit désormais **le bucket public où Météo-France dépose ses bulletins**, sans clé, CORS ouvert.

```
GET https://meteofrance.s3.sbg.io.cloud.ovh.net/?list-type=2&prefix=data/vigilance/metropole/AAAA/MM/JJ/
    jour UTC, de 2 à 11 ko ; un <Contents> par fichier : data/vigilance/metropole/AAAA/MM/JJ/HHMMSS/<fichier>
    (HHMMSS : l'heure UTC de génération du dossier ; la liste dit aussi quels fichiers il porte)
GET https://meteofrance.s3.sbg.io.cloud.ovh.net/data/vigilance/metropole/AAAA/MM/JJ/HHMMSS/CDP_CARTE_EXTERNE.json
    environ 205 ko : toute la France, 122 domaines (96 départements, 25 domaines littoraux et « FRA »)
```

```ts
// data/clients/vigilance.ts
export function dayPrefix(utcMs: number): string;        // 'data/vigilance/metropole/2026/12/28/' (jour UTC, quel que soit le fuseau)
export function buildListUrl(utcMs: number): string;
export function latestBulletinFolder(xml: string): HttpResult<string | null>;   // null : jour sans carte
export function buildBulletinUrl(folder: string): string;
export function mapVigilance(raw: unknown, department: string): HttpResult<VigilanceBulletin>;
export function fetchVigilance(department: string, nowMs?: number): Promise<HttpResult<VigilanceBulletin>>;
export const VIGILANCE_DOWNLOAD_SHARE_MS: number;       // 1 h
```

- **Quel bulletin** : le dossier de plus grand nom (HHMMSS : l'ordre du texte est l'ordre du temps) **dont `CDP_CARTE_EXTERNE.json` figure dans la liste** d'aujourd'hui ; un jour sans carte (juste après minuit UTC) retombe sur la liste d'hier ; **rien des deux est un échec** (`malformed`), jamais un bulletin plus ancien présenté comme celui du jour. Mesuré du 5 au 28 décembre 2026 : deux dossiers par jour (05 h et 15 h UTC, soit 06 h et 16 h à Paris en hiver) et jusqu'à sept les jours de changement de situation (9 décembre) ; **chaque dossier qui porte la carte est un bulletin national complet** (122 domaines, deux échéances), pas un complément. **Certains dossiers ne portent que `CDP_TEXTES_VIGILANCE.json`** (le 8 décembre à 05:01 UTC, le 9 à 06:00 et à 11:00) : prendre le dernier dossier aurait lu une carte absente (404) pendant les heures suivantes. C'est pour cela que la liste est lue **sans délimiteur** (de 2 à 11 ko au lieu de 400 octets) : elle dit quels fichiers chaque dossier porte. Elle écarte aussi le dossier dont la carte n'est pas encore téléversée (quelques secondes, deux fois par jour : le bulletin précédent est alors lu, avec sa propre heure). Une liste qui n'en est pas une (page de portail captif servie en 200) ou tronquée (`IsTruncated`) est un échec : le dernier dossier pourrait manquer. Le service worker n'a pas de `DOMParser` : la liste se lit par expression régulière.
- **Lecture** (`mapVigilance`) : `product.periods[]` (échéances J et J1) → `timelaps.domain_ids[]` → le domaine du département (`domain_id` égal au code, `2A`, `2B` compris) et son littoral (code suivi de « 10 », vagues-submersion) → `phenomenon_items[]` (`phenomenon_id` est du **texte** : « 3 ») → `timelaps_items[]`, des **tranches** `{begin_time, end_time, color_id}` dont chacune a son niveau (1 vert à 4 rouge). L'heure d'émission est `meta.product_datetime`. Une tranche illisible est écartée, jamais complétée ; un bulletin sans heure d'émission, ou sans aucune tranche lisible pour le département, est un échec. Les crues (phénomène 4) n'ont aucune tranche dans ce fichier : rien n'est affiché à leur place. **Les heures de début sont celles du bulletin** (« jaune de 15 h à 3 h ») et non plus la fenêtre entière de l'échéance du jeu d'Opendatasoft.
- **Un seul téléchargement pour plusieurs départements** : le fichier national est partagé (un emplacement, indexé par l'adresse du dossier, jusqu'à `VIGILANCE_DOWNLOAD_SHARE_MS`, y compris pendant qu'il se télécharge) ; la liste d'un jour, minuscule, est relue à chaque fois (c'est elle qui dit qu'un bulletin est paru) ; **un échec n'est jamais partagé**. La veille du service worker et le widget ont chacun leur mémoire, donc chacun son téléchargement par exécution (environ 205 ko, contre 2 à 4 ko par département avec l'ancien jeu).
- **Vie privée** : les deux requêtes ne portent que la date (le préfixe du jour) : le fichier est national, le département se lit sur l'appareil. Ni département ni position ne partent, ce que l'ancien jeu recevait (`domain_id in ("69","6910")`).
- **Cache** : inchangé, un bulletin par département dans IndexedDB (`CACHE_TTL_MS.vigilance`, 15 minutes) ; un échec réseau sert la dernière copie, dite périmée. `meteofrance.s3.sbg.io.cloud.ovh.net` est dans `API_HOSTS` du service worker (aucune copie du service worker : elle servirait un dossier périmé).
- **Aucun repli** sur l'ancien jeu : une source qui ne se met plus à jour mais répond toujours est précisément le défaut qui a motivé J12. Quand le bucket ne répond pas, la ligne dit « indisponible » et garde la copie enregistrée.
- **Fraîcheur dite** : `summarizeVigilance` écarte les périodes terminées, donc un bulletin ancien n'a plus de vigilance en cours. `VigilanceLine` ne dit **jamais « verte »** d'un bulletin de plus de `BULLETIN_STALE_HOURS` (30 h) sans vigilance en cours : « le dernier bulletin lu pour Rhône (69) date du 17 septembre à 16h, trop ancien pour dire où en est la vigilance » (`bulletinDatePhrase`, jour et mois : « vendredi 16h » ne dit pas de quelle semaine), sans pastille de niveau. Une vigilance encore en cours reste dite, avec la mention de péremption du bandeau.
- **Captures** : `tests/fixtures/live/vigilance-cdp-carte-externe.json` (le bulletin du 28 décembre 2026 à 05 h UTC, réduit à neuf domaines : FRA, 13, 1310, 29, 2910, 2A, 2A10, 69, 84 ; structure et valeurs intactes), `vigilance-cdp-orange-2026-12-09.json` (le bulletin du 9 décembre à 11 h UTC, réduit à FRA, 88, 70 et 69 : **une vigilance orange réelle**, neige-verglas orange puis jaune dans les Vosges et la Haute-Saône) et `vigilance-bucket-list.xml` (la liste du 9 décembre, jour chargé : sept dossiers dont deux ne portent que les textes). `tests/fixtures/vigilance.ts` fabrique des bulletins de cette forme pour les essais (`rhoneBulletin`, `bulletinDocument`, `bucketListing`), et un essai compare leur forme à la capture. Contrôle hebdomadaire : `tests/contract/vigilance.contract.ts` (forme, **les 96 départements lisibles**, bulletin de moins de 30 h, littoral des Bouches-du-Rhône).
- **Limites** : le rangement du bucket n'est pas une API documentée (aucune promesse de stabilité : le contrôle hebdomadaire le surveille, et un changement fait dire « indisponible », sans repli) ; aucun niveau rouge n'a été vu dans les données réelles (le sens du niveau 4 est celui de l'échelle officielle, testé sur des données fabriquées ; l'orange, lui, est lu sur le vrai bulletin du 9 décembre) ; rien n'a été essayé sur un téléphone.

### 4.15 Avalanche : le bulletin d'estimation du risque, avec la clé de l'utilisateur (K2)

Le bulletin d'estimation du risque d'avalanche (BRA) de Météo-France est un texte d'experts, par massif. Le bucket ouvert n'en a que l'archive, écrite le lendemain (BACKLOG.md, Écarts constatés du 2026-12-28) : le bulletin **en vigueur** ne vient que de l'API officielle, qui demande une clé personnelle et gratuite. Décision de l'utilisateur (28 décembre) : **la clé est saisie dans l'application**, gardée sur l'appareil (§4.6), et l'application appelle l'API directement, sans relais.

```
GET https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA?id-massif=<n>&format=xml
    en-tête : apikey: <clé de l'utilisateur>        (jamais dans l'adresse)
    200  text/xml, 12 à 15 ko, Access-Control-Allow-Origin: *
    OPTIONS (requête de contrôle du navigateur) : 200, apikey permis, GET seulement
    401  JSON {"code":"900901"|"900902","message":...}, avec l'en-tête CORS : clé refusée, expirée ou absente
    404  JSON {"detail":"no matching blob"} : aucun bulletin servi (massif inconnu, format absent ou autre que xml)
```

```ts
// data/clients/avalanche.ts
export const AVALANCHE_API_URL: string;
export function buildAvalancheUrl(massifId: number): string;                 // ?id-massif=3&format=xml
export function mapAvalanche(xml: string, massifId: number): HttpResult<AvalancheBulletin>;
export function fetchAvalanche(massifId: number, apiKey: string, options?: RequestOptions): Promise<HttpResult<AvalancheBulletin>>;
// data/clients/massifs.ts
export function loadMassifs(): Promise<HttpResult<readonly Massif[]>>;      // /data/massifs-bra.json
// data/repository.ts
export function getAvalanche(massifId: number, apiKey: string, options?: { force?: boolean }): Promise<HttpResult<DatasetResult<AvalancheBulletin>>>;
export function testAvalancheKey(apiKey: string): Promise<HttpResult<AvalancheBulletin>>;   // le Mont-Blanc (n° 3), ni copie ni journal
// ui
export function useMassifLookup(point: { latitude: number; longitude: number } | null): MassifLookup;   // outside | loading | found | unavailable
export function avalancheView(lookup: MassifLookup, hasKey: boolean, bulletin: DatasetState<AvalancheBulletin>): AvalancheView | null;
```

- **Mesuré le 28 décembre 2026 avec une vraie clé** : les 35 massifs des contours répondent 200 avec **le même XML que l'archive** (comparaison de forme `shapeOf`, aucune différence), sous le même numéro (seul « Dévoluy » perd son accent dans l'attribut `MASSIF`, que le code ne lit pas : il vérifie le numéro). Les dates du bulletin sont des heures murales de Paris sans fuseau. La clé doit être dans l'en-tête **`apikey`** : placée en `Authorization: Bearer`, elle est refusée (401, code 900902). Le contrôle hebdomadaire vérifie la porte de l'API (requête de contrôle, 401 lisible) sans clé, donc hors saison aussi.
- **Le massif vient des coordonnées, sur l'appareil** : `public/data/massifs-bra.json` (148 ko, 35 massifs, sommets arrondis à 4 décimales, datée, sourcée, SHA-1 de l'original gardé) est écrit par `scripts/generate-massifs.py`, qui refuse d'écrire si l'empreinte du fichier téléchargé n'est pas celle que data.gouv.fr publie ; le contrôle hebdomadaire compare cette empreinte à la publiée. `useMassifLookup` ne lit le fichier que pour un lieu dans une des boîtes (`mayBeInMassif`), le service worker le garde (`/data/`, cache d'abord).
- **Ce qui part vers Météo-France** : la clé (en-tête) et le **numéro du massif** (adresse), jamais la position. **Sans clé, aucune requête.** La clé n'entre ni dans une adresse, ni dans une erreur rendue, ni dans une clé de cache, ni dans le journal.
- **Lecture** (`mapAvalanche`) : un document qui n'est pas un bulletin, le bulletin d'un autre massif, un indice, une évolution ou une date illisibles sont `malformed`, **jamais un bulletin par défaut** ; un indice n'est valable que de 1 à 5 écrit en chiffre. Une ou deux tranches : `RISQUE1`/`LOC1` (sous une altitude, à l'est ou au sud) et `RISQUE2`/`LOC2` (au-dessus, à l'ouest ou au nord) ; sans `LOC`, une seule tranche pour tout le massif (7 massifs sur 35 le 28 décembre) ; une localisation inconnue est citée telle quelle (`unknown`), jamais devinée. Les textes sont gardés tels que publiés (retours à la ligne et puces compris).
- **Cache** : `CACHE_TTL_MS.avalanche` (30 minutes), **par numéro de massif** : un bulletin est public, la clé ne l'est pas. Un échec du service (réseau, 5xx, 429) rend la dernière copie, dite périmée ; **un refus (401, 403) est rendu tel quel** et n'est jamais masqué par une copie (`serveStaleOn`). Le jeu de données de l'interface s'identifie par le massif et l'empreinte de la clé (`avalanche|3|<empreinte>`) : une clé corrigée relit le bulletin.
- **Interface** : le feuillet « Bulletin d'avalanche » (`AvalanchePanel`, importé à la demande) de l'accueil (en lecture rapide aussi), et le réglage de la clé dans Réglages (`AvalancheKeyPanel`, importé à la demande, sur le champ partagé `ApiKeyField`) avec « Tester la clé » (une lecture du Mont-Blanc, sans réessai, sans copie) ; la mesure d'une station a son propre panneau, `StationObsKeyPanel` (§4.26). États : contours illisibles, pas de clé, lecture en cours, erreur (refus de clé, absence de bulletin, réseau...), bulletin périmé (dit, **jamais montré**), bulletin en vigueur. **Aucune couleur de danger, aucun résumé, aucun verdict** : l'indice est écrit avec le nom que Météo-France lui donne, les textes sont cités, l'altitude du lieu est dite à côté des tranches sans dire laquelle s'applique, et chaque valeur porte `data-provenance="forecast"` (un texte d'experts, jamais une mesure).
- **Captures** : `tests/fixtures/live/avalanche-bra-api-mont-blanc.xml` (la réponse de l'API, octet pour octet) et quatre bulletins de l'archive ouverte (`avalanche-bra-haute-bigorre.xml`, `-chartreuse.xml`, `-mont-blanc.xml`, `-belledonne.xml` : sans tranche d'altitude, deux tranches, etc.) ; `tests/fixtures/avalanche.ts` décale les dates sur le jour figé des essais.
- **Limites** : le comportement hors saison (juin à octobre) n'a pas été observé : le 404 « no matching blob » est supposé, et dit « ne publie pas de bulletin en ce moment » sans accuser la clé ; l'écran de création de la clé sur le portail n'a pas été vu (sources tierces) ; la clé proposée par défaut vaut une heure d'après l'utilisateur, d'où l'avertissement dans le réglage ; les directions `E/S/O/N` et les tranches `unknown` ne se sont jamais présentées dans les données réelles (couvertes par des essais, pas par une capture) ; l'Andorre n'a pas de massif.

### 4.16 Sol, neige et évapotranspiration (K3)

Une requête par lieu à `api.open-meteo.com/v1/forecast` (le même hôte que la prévision : aucun hôte nouveau), pour **un seul modèle imposé et nommé, ICON (DWD)**. AROME et ARPEGE ne donnent ni température du sol, ni humidité du sol, ni hauteur de neige (K0 ; page d'Open-Meteo pour les modèles de Météo-France relue le 28 décembre 2026), et le modèle retenu de l'écran change d'une heure à l'autre. **L'API gratuite de Météo-France ne les donne pas non plus sous une forme lisible sans serveur** (fichiers GRIB2 ou GeoTIFF, indice SWI mensuel en mailles de 8 km, ETP quotidienne d'observation : BACKLOG.md, Écarts constatés du 28 décembre 2026).

```
GET https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lon>&models=icon_seamless
    &hourly=soil_temperature_0cm,soil_temperature_6cm,soil_temperature_18cm,soil_temperature_54cm,
            soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,
            soil_moisture_27_to_81cm,snow_depth,et0_fao_evapotranspiration,precipitation
    &timezone=Europe/Paris&forecast_days=7
```

```ts
// data/clients/soil.ts
export const SOIL_MODEL_ID = 'icon_seamless';
export const SOIL_HOURLY_VARIABLES: readonly string[];                       // les 12 variables, dans cet ordre
export function buildSoilUrl(latitude: number, longitude: number): string;
export function mapSoil(raw: RawSoil): HttpResult<SoilHourly>;               // une serie absente ou non numerique devient []
export function fetchSoil(latitude: number, longitude: number, signal?: AbortSignal): Promise<HttpResult<SoilHourly>>;
// repository.ts : getSoil(place), genre 'soil', duree de vie 3 h (CACHE_TTL_MS.soil), version de forme 1
```

- **Un modèle, nommé** : la pluie et l'ET0 viennent du même modèle (une différence entre deux modèles n'aurait pas de propriétaire), si bien que la pluie du bilan peut différer de celle du modèle retenu ; l'écran le dit. `icon_seamless` enchaîne ICON-D2 (2,1 km), ICON-EU (6,5 km) et ICON global (13 km) : tous les lieux de métropole ont une réponse, sur 7 jours, ce que ne ferait pas ICON-D2 seul (Marseille est hors de sa zone).
- **Clés lues avec ou sans suffixe** : avec un seul modèle, Open-Meteo rend les clés telles que demandées ; `mapSoil` accepte aussi la forme `<clé>_<modèle>`, sans quoi un changement de forme du service viderait l'écran sans erreur. Il n'y a qu'une erreur de forme : un `hourly.time` qui n'est pas une liste de dates (`malformed`).
- **Ce qui part** : le point du lieu, les variables, le modèle, le fuseau. Ni nom, ni clé, ni identifiant. Une seule requête par lieu et par visite ; la réponse est gardée 3 heures dans IndexedDB (genre `soil`), servie périmée et dite telle si le service ne répond plus.
- **Journal des sources** : ligne « Sol, neige et évapotranspiration (ICON, via Open-Meteo) », source `soil`. Le texte d'erreur du feuillet est neutre (« Sol et neige indisponibles pour l'instant. ») : la cause, dont un quota atteint, se lit dans le journal des Réglages.
- **Interface** : feuillet « Sol, neige et eau » (rubrique « Jardin, terre et neige »), replié d'office, après « Mer et houle », `SoilPanel` importé à la demande. États : lecture, indisponible, valeurs (avec une phrase si la copie est périmée), et une phrase pour chaque grandeur qu'ICON ne donne pas pour ce point (tableau retiré, jamais un zéro). Trois tableaux dans des régions défilantes accessibles au clavier ; chaque case porte `data-provenance="forecast"`.
- **Aucune consigne** : ni arrosage, ni semis, ni traitement. L'humidité du sol est une part de volume sans nature de sol : elle ne dit ni sec ni détrempé, et se compare d'un jour à l'autre.
- **Une suite mesurée, à part** : avec la clé de l'utilisateur, le même feuillet ajoute, après ces prévisions, un bloc « Mesuré à une station de Météo-France » (§4.26, K3b). Ses valeurs sont **observées**, d'une autre source, et ne sont jamais mêlées à celles d'ICON.
- **FORME DE LA RÉPONSE NON VÉRIFIÉE PAR UN APPEL RÉEL** : le 28 décembre 2026, `api.open-meteo.com` répondait 429 (« Daily API request limit exceeded ») à la machine de développement comme aux serveurs de GitHub. Le client et le mapper sont écrits d'après la documentation d'Open-Meteo ; `tests/fixtures/soil.ts` est une réponse **construite à la main** (son en-tête le dit : ce n'est pas une capture). `tests/contract/soilProbe.contract.ts` (temporaire, sans aucune assertion) imprime les vraies réponses au prochain contrôle ; elles remplaceront la construction par une capture `tests/fixtures/live/soil-lyon.json`, et `tests/contract/soil.contract.ts` (séries remplies, sept jours, unités °C, m³/m³, m, mm, ordres de grandeur) y ajoutera la comparaison de forme (BACKLOG.md, Écarts constatés).

### 4.17 Actualisation automatique des prévisions (K13)

Aucune requête nouvelle, aucun hôte nouveau : ce sont les lectures de prévision déjà documentées (§ 4.1 à 4.3), refaites à un rythme. Le détail des trois contextes (écran ouvert, service worker, widgets Android) est dans SERVICE_WORKER.md § 9.

```ts
// data/forecastRepository.ts : getForecast sorti de repository.ts (re-exporte par lui), sans dependance au DOM
export async function getForecast(request: ForecastRequest): Promise<HttpResult<ForecastResult>>;
// ForecastRequest.now?: Date          l'horloge de l'appelant (veille, widget) : date la lecture et sa duree de vie
// ForecastResult.failure?: HttpFailure   pourquoi une copie PERIMEE est servie (reseau, limite d'appels, serveur)

// data/cache/refreshStore.ts : jeu de donnees `refresh`, id `state`, jamais perime
export interface RefreshState { hours: RefreshHours; last: RefreshRecord | null }
export function readRefreshState(): Promise<RefreshState>;
export function saveRefreshHours(hours: RefreshHours, now: Date): Promise<void>;       // la page ; n'ecrit qu'un changement
export function saveRefreshRecord(record: RefreshRecord, now: Date): Promise<void>;    // le service worker ou les widgets

// pwa/refreshRun.ts
export function refreshWatchedForecasts(entries: readonly WatchEntry[], now: Date, source: RefreshRecord['source']): Promise<RefreshRun>;
// pwa/watchRun.ts
export function loadEntryForecastOutcome(entry, now, options: { force: boolean }): Promise<{ forecast: EntryForecast | null; failure: HttpFailure | null }>;
```

- **Un seul chemin de lecture** : la page, la veille, les widgets et l'actualisation lisent la prévision par `getForecast` : une requête par lieu sert le cache, les widgets et les alertes. `data/forecastRepository.ts` n'importe rien qui suppose une page : le service worker ne se compile pas avec les bibliothèques du DOM (`tsconfig.sw.json`), et le journal des sources (`data/cache/diagnostics.ts`) tient sa mémoire quand le stockage local n'existe pas (cas du service worker).
- **Une copie périmée n'est jamais passée pour une lecture** : `loadEntryForecastOutcome` rend `forecast: null` et la raison quand `getForecast` a servi une copie périmée ; ni les widgets (« lieu injoignable »), ni l'actualisation ne la comptent comme réussie.
- **Réglage** : `Preferences.refresh.hours` (`localStorage`, dans la sauvegarde ; une valeur illisible vaut le défaut, 1 heure). Recopié dans IndexedDB par `useRefreshMirror` (écrit seulement un changement), dit à l'application Android par `ReleveAndroid.setRefreshHours`, et passé à la veille du navigateur par `rescheduleWatch` (seulement quand il change).
- **Ce qui est dit à l'écran** : `RefreshSettings` (Réglages) : les trois choix, ce que fait chaque plateforme, la dernière actualisation en arrière-plan (« lundi 15h27 (widgets Android), 3 lieux relus »), et le quota gratuit d'Open-Meteo. Les phrases sont pures (`ui/refreshPresentation.ts`).

### 4.18 Carte de prévision : rafales, neige et mesures d'aérodromes (K5)

**Aucun hôte nouveau, aucune requête de plus.** La requête de grille (`api.open-meteo.com/v1/forecast`, 81 points) gagne deux variables (`wind_gusts_10m`, `snowfall`), ce qui en fait huit : sous le seuil de dix qui ferait compter chaque point plusieurs fois dans le quota gratuit. Les mesures d'aérodromes sont celles du relais déjà lu par la page (`getAerodromeReports`, § 4.9), sans lecture de plus : `ForecastViewModel.aerodromeReports` les passe telles quelles à la carte (`null` tant que le relais n'est pas lu ou s'il est injoignable : la carte ne pose rien et ne dit rien de lui).

- **Unités attendues** (contrôle hebdomadaire, `tests/contract/openMeteoSecondary.contract.ts`) : `wind_gusts_10m` en `km/h`, `snowfall` en `cm`, **lues seulement quand le modèle les annonce** : un modèle qui omet une variable n'est pas un contrat rompu, la carte dit la case vide. Une autre unité annoncée (m/s, mm) fausserait chaque case : le contrôle l'attrape.
- **FORME DE LA RÉPONSE NON VÉRIFIÉE PAR UN APPEL RÉEL** pour ces deux variables : la capture `tests/fixtures/live/grid-lyon-arome.json` date d'avant (quatre variables) et le quota quotidien d'Open-Meteo était épuisé le 28 décembre 2026. Les essais de bout en bout ajoutent donc des rafales et une neige **construites à la main** (`tests/fixtures/gridExtras.ts`, dit dans le fichier) ; consigné dans « Écarts constatés ».
- **Rien de nouveau n'est écrit** : ni IndexedDB (la grille garde son genre `grid`, version de forme 3), ni les préférences, ni la sauvegarde.

### 4.19 Fiabilité : se comparer à une règle simple (K6)

**Aucun hôte nouveau, aucune requête de plus.** `VerificationReport` (§ 4.8, `verification.ts`) gagne `baselines: BaselineData` : pour chaque grandeur de référence, les résumés journaliers de la mesure (`references`) et, pour chaque modèle, les paires journalières de la prévision de la veille (`models`). `buildBaselines` les construit des **mêmes séries** que `buildVerifications` (même appariement heure par heure, `hourlyPairs` en est la partie commune) : rien n'est relu.

- **Plage de la mesure** : de la veille du premier jour de la fenêtre à sa fin, pour que le premier jour ait sa veille. La station lit un fichier annuel : la veille y est trouvée. La réanalyse ne couvre que la fenêtre : son premier jour n'a pas de veille et n'est pas compté.
- **Version de forme du cache : `DATASET_SCHEMA.verification = 6`** : un rapport de la version 5 n'a pas ces résumés ; le relire laisserait le feuillet vide au lieu de le recalculer. La première ouverture après la montée de version relit donc les prévisions passées une fois.
- **La normale n'est pas dans le rapport.** Elle vient du climat 1991-2020 déjà lu pour l'écart du jour (`getClimate`, `src/data/repository.ts`, genre `normals`, 30 jours de garde), passé au feuillet par `ForecastViewModel.climate`, et s'applique à l'affichage (`baselineTables(data, climate)`) : pas de second téléchargement, et le rapport de vérification ne dépend pas du climat.
- **Rien de nouveau n'est écrit** : ni préférences, ni sauvegarde. Le coup d'œil de Fiabilité et le bilan partageable ne disent rien de cette comparaison.
- **Valeurs vérifiées à la main** : `verification.test.ts` pose les fichiers réels de Bron (prévisions passées de sept modèles, station, réanalyse) et compare 27 jours à des valeurs recalculées **dans un autre langage, sans ce code** (voir « Écarts constatés » du BACKLOG).

### 4.20 « Quand ? » avec mes seuils (K7)

**Aucun hôte nouveau, aucune requête de plus.** Les créneaux se calculent sur la cascade de modèles déjà lue et sur l'ensemble ECMWF que l'application lit déjà pour la page « Jours » (`ensemble|<lieu>`, 51 membres, température, pluie et rafales par heure).

- **Câblage** : `ForecastViewModel` gagne `ensemble` (les membres horaires, `null` tant que l'ensemble n'est pas lu), `slots` (les seuils gardés) et `setSlots` (qui passe par `usePreferences.setSlotThresholds`). Le feuillet est `Collapsible` d'identifiant `slots`, **replié d'office**, placé juste avant les alertes personnelles (les deux sont des seuils de la personne), chargé à la demande (`lazy`), absent en lecture rapide.
- **La recherche se refait à chaque rendu** (`useMemo` sur la cascade et les seuils) : il n'y a rien à rafraîchir ni à garder. Quand la prévision se met à jour (ouverture, actualisation en arrière-plan), les créneaux se relisent sur la nouvelle cascade.
- **Les valeurs affichées** (`data-donnee="creneau-rain"`, `creneau-gust`, `creneau-temperature`) portent `data-provenance="forecast"`, comme chaque créneau : tout ce que cette liste montre est une prévision.

### 4.21 Astronomie : lune, crépuscules et nuit (K8)

**Aucun hôte nouveau, aucune requête, rien d'écrit sur l'appareil** : la lune et les crépuscules sont des formules (`astro.ts`), la nébulosité de la nuit est lue dans la cascade de modèles déjà chargée. Ni préférences, ni sauvegarde, ni cache.

- **Câblage** : le feuillet est `Collapsible` d'identifiant `astro` (« Astronomie », « Lune, crépuscules et nuit »), **replié d'office**, placé après « Les créneaux qui respectent mes seuils » et avant les alertes personnelles, chargé à la demande (`lazy`), **absent en lecture rapide**. `AstroPanel` reçoit `latitude`, `longitude`, `now` et `cascade.points` ; il calcule dans un `useMemo` (le calcul de la lune et des crépuscules se refait quand le lieu, l'instant ou les points changent) et ne lit rien d'autre.
- **Provenance** : chaque valeur de la lune et des crépuscules porte `data-donnee="astro-..."` et `data-provenance="computed"` ; la moyenne et chaque tranche de la nuit portent `data-donnee="astro-nuit-..."` et `data-provenance="forecast"`. Les titres des tableaux disent « calculé, heure de Paris ». La phrase de la nuit ne porte de provenance que quand elle dit un chiffre prévu (pas pour « Aucune valeur de nébulosité »).
- **Ce que la page ne dit pas** : le jugement de la nuit. Les tranches disent « ciel dégagé », « ciel variable » ou « ciel couvert » avec leur étendue en pourcentage ; la note rappelle que la nébulosité totale ne distingue pas un voile haut d'un plafond bas.

### 4.22 Rang et extrêmes du jour (K9)

**Aucun hôte nouveau, aucune requête de plus, rien d'écrit sur l'appareil** : le feuillet lit la série de 1991 à 2020 que l'application charge déjà pour l'écart à la normale (`vm.climate`). Ni préférences, ni sauvegarde, ni cache propre.

- **Câblage** : le feuillet est `Collapsible` d'identifiant `records` (« Climat », « Rang et extrêmes du jour, sur 30 ans »), **replié d'office**, placé après « Repères du jour » et avant « Qualité de l'air et pollens », chargé à la demande (`lazy`), **absent en lecture rapide** et **absent tant que la série n'est pas lue** (comme la ligne de normale : un échec de la réanalyse n'invente rien). `RecordsPanel` reçoit la série, la date du jour (`vm.today`), le modèle retenu et le maximum et le minimum prévus **d'aujourd'hui** (le jour de `vm.days` dont la date est `vm.today`, jamais le premier jour venu).
- **Provenance** : « AROME prévoit un maximum de 24 °C aujourd'hui » porte `data-donnee="records-max-prevu"` et `data-provenance="forecast"` (le modèle est nommé) ; le rang (`records-max-rang`) et chaque extrême (`records-max-plus-bas`, `records-max-plus-haut`, et les mêmes pour `min`) portent `data-provenance="estimated"`. Les phrases et les légendes de tableau disent « réanalyse ERA5, estimation ».
- **Mise en page** : une phrase par série dont la prévision existe, puis **un tableau par série** (légende : série, nombre de jours sur combien d'années, période, source ; lignes « Le plus bas » et « Le plus haut », date sous la valeur) côte à côte quand la place le permet, l'un sous l'autre sinon ; **jamais de zone défilante** (une première version à deux colonnes de série débordait à 380 px et `axe` le signalait : `scrollable-region-focusable`).
- **Ce que le feuillet ne dit pas** : un record de station (le mot « record » n'y figure que dans la note qui le nie, dans une phrase qui dit aussi « réanalyse »), un jugement du jour (aucun « exceptionnel », « anormal », « canicule »), un rang sur trop peu de jours (« Pas assez de jours comparables »).
- **Le rang est indicatif** : il compare une prévision à une réanalyse sur une maille d'environ 30 km, d'une autre résolution que le modèle ; la note le dit, comme elle dit que les égalités comptent pour moitié.

### 4.23 Premier lancement : trois cartes (K10)

**Aucun hôte nouveau, aucune requête.** Une seule clé nouvelle sur l'appareil : `meteo-fr:welcome-closed`, la liste des cartes **fermées** (`["observe","estime"]`), écrite par `src/data/cache/welcomeClosed.ts` (mêmes règles que `apkUpdatePostponed.ts` : repli en mémoire quand le stockage est fermé, lecture tolérante, **hors sauvegarde**, effacée par « Purger les données locales » et, en dernier recours, par le balayage du préfixe `meteo-fr:`). La liste est lue une fois, au montage, **avant le premier rendu** : les cartes ne décalent rien après coup.

- **Pourquoi une liste de cartes fermées et pas un drapeau « vu »** : fermer une carte ne ferme pas les autres, et une carte ajoutée plus tard ne se montre qu'à qui ne l'a jamais fermée. Les identifiants lus sont bornés (16 de 32 caractères au plus, sans doublon) : une valeur trafiquée ne grossit pas sans fin ; un identifiant inconnu est ignoré à l'affichage.
- **Découpage** : `src/ui/welcomePresentation.ts` (pur : les cartes, leurs phrases, leurs liens, `openCards`, `afterClosing`, `focusAfterClosing`), `src/ui/hooks/useWelcomeCards.ts` (l'état, écrit aussitôt ; deux fermetures dans le même instant s'ajoutent), `src/ui/components/WelcomeCards.tsx` (le rendu et le focus). `App.tsx` pose le composant en tête de `<main id="contenu">` quand **aucun lieu n'est ouvert ou que l'onglet est Aujourd'hui**.
- **Le focus** : un bouton qui disparaît laisse le focus à la page. `WelcomeCards` donne le focus au bouton de la carte qui prend la place (recherchée par identifiant dans le document, au rendu suivant) ; à la dernière fermeture (ou « Tout fermer »), `App.tsx` donne le focus au titre du lieu (`titleRef`) ou, sans lieu, à `<main>` (`tabindex="-1"`, `outline: none` : ce n'est pas une commande).
- **La purge** : `usePreferences.purgeLocalData` appelle `clearWelcomeClosed()`, et `App.tsx` appelle `welcome.reset()` après elle : les cartes reviennent aussitôt (l'état en mémoire est remis à zéro, pas seulement le stockage).
- **Le lien « Lire »** vise `/lire.html#observe`, `#estime`, `#prevu` et `#calcule` : les `id` des quatre `<li>` de la section « Observé, estimé, prévu » de `public/lire.html`. `tests/readingGuide.test.ts` relit la page et exige chaque ancre une fois, posée sur l'étiquette de même nom.
- **Tests de bout en bout** : `tests/e2e/fixtures.ts` ferme les cartes d'avance dans tout contexte (init script, option `firstLaunch` pour l'inverse) ; sans cela, trois cartes de plus, et des boutons dont le nom commence par « Fermer » (un sélecteur par ce nom devient ambigu avec le bouton des réglages), s'inviteraient dans des centaines d'essais qui parlent d'autre chose.

### 4.24 Export en tableau, CSV (K11)

**Aucun hôte nouveau, aucune requête, aucune clé nouvelle sur l'appareil** : le fichier est fabriqué à l'appui, avec ce que l'écran a déjà.

- **Découpage** : `src/ui/tableExport.ts` (pur : `hourlyTable(columns, context, step)`, `dailyTable(days, ensemble, context)`, `csvCell` ; le temps est un paramètre, `exportedAt`), `src/ui/hourlyColumns.ts` (les colonnes du relevé horaire, **sorties de `HourlyStrip` pour que l'écran et le fichier lisent la même liste**), `src/ui/fileName.ts` (`placeSlug`, aussi utilisé par l'image du bilan), `src/ui/fileDelivery.ts` (`deliverFile` : le pont de l'application Android d'abord, puis la feuille de partage du navigateur si l'appelant l'accepte, puis le téléchargement ; `deliverBilanImage` s'est appelée ainsi avant K11), `src/ui/components/TableExportButton.tsx` (le bouton, son annonce), `src/ui/views/exportContext.ts` (le lieu avec sa vraie altitude, `bundle.fetchedAt`, l'unité du vent).
- **Même liste que l'écran.** Le relevé horaire exporté est `hourlyColumns(bundle, cascade, 72, 1)` et celui de 3 à 10 jours `hourlyColumns(bundle, cascade, 240, 3)`, **les listes que `HourlyStrip` affiche** ; la liste des jours est `vm.days` et son ensemble `vm.ensembleDays`. Un essai de composant (`App.test.tsx`) et un essai de bout en bout comptent les lignes du fichier contre celles de l'écran.
- **La provenance suit la valeur.** Chaque colonne `provenance_*` reprend `Measure.provenance` de la valeur exportée, et reste vide quand la valeur l'est ; `modele` est le modèle retenu de la ligne (`BlendedPoint.model`) et `complete_par` liste `colonne=Modèle` pour ce que `filledFrom` attribue à un donneur, sur les seules colonnes exportées. Aucune valeur n'est lissée ni interpolée entre deux modèles.
- **Le format** : RFC 4180 (virgule, CRLF, guillemets doublés), décimale au point, UTF-8 avec BOM, une ligne d'en-tête par fait (« # »), jamais de virgule ni de guillemet dans ces lignes (même si le nom du lieu, saisi par l'utilisateur, en contient : `,` devient `;` et `"` devient `'`). Les arrondis sont ceux de l'écran (une décimale ; zéro pour une probabilité, une direction ou un code) ; `-0` s'écrit `0`.
- **Remise** : `new File([contenu], nom, { type: 'text/csv' })`, **sans charset** (l'application Android reconnaît « text/csv » tel quel ; le BOM dit l'encodage), puis `deliverFile(file, titre, browserDeliveryEnv({ webShare: false }))` : le pont `ReleveAndroid.shareFile` dans l'application, sinon un téléchargement. Côté Android, `SharedFiles.MIME_TYPES` déclare désormais `text/csv` en plus de `image/png` et `application/json` : un autre type reste `application/octet-stream`.
- **Le bouton** annonce l'issue dans une zone `role="status"` (« Tableau enregistré. », « Tableau partagé. », « Choisissez où envoyer le tableau. », « Impossible de créer le tableau sur cet appareil. ») qui se vide après 2,5 secondes ; un second appui pendant la fabrication est ignoré (une référence, pas un état, pour que deux appuis dans le même instant n'en lancent pas deux).
- **Limites** : seuls les onglets « Heure par heure » et « 15 jours » exportent (les aperçus de « Aujourd'hui » n'ont pas de bouton) ; le fichier ne reprend pas les graphiques ni les cartes.

### 4.25 Cours d'eau : les stations de Hub'Eau (K1)

Un hôte nouveau : `hubeau.eaufrance.fr` (Eaufrance, Office français de la biodiversité), **sans clé et avec des en-têtes CORS ouverts** (lu en vrai le 29 décembre 2026). Ses conditions générales d'utilisation (page lue le 29 décembre 2026) placent la réutilisation des jeux de données sous la **Licence Ouverte** (Etalab) et demandent de **filtrer** plutôt que de tout télécharger : les trois lectures ci-dessous bornent la zone, les stations, la durée et les champs.

```
GET https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations
    ?bbox=<ouest>,<sud>,<est>,<nord>&en_service=1&size=500
    &fields=code_station,code_site,libelle_station,libelle_cours_eau,libelle_commune,latitude_station,longitude_station,en_service
GET https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr
    ?code_entite=<six codes>&date_debut_obs=<maintenant - 3 h>&sort=desc&size=1000
    &fields=code_station,grandeur_hydro,date_obs,resultat_obs,code_methode_obs
GET https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr
    ?code_entite=<code>&date_debut_obs=<maintenant - 48 h>&sort=desc&size=2000
    &fields=grandeur_hydro,date_obs,resultat_obs,code_statut,code_methode_obs
```

```ts
// data/clients/river.ts
export function buildStationsUrl(point: GeoPoint): string;                         // boîte arrondie au dixième de degré
export function buildProbeUrl(codes: readonly string[], nowMs: number): string;    // 3 heures, six stations au plus
export function buildSeriesUrl(code: string, nowMs: number): string;               // 48 heures, une station
export function mapStations(raw: unknown): HttpResult<RiverStation[]>;
export function mapProbe(raw: unknown): HttpResult<RiverProbeRow[]>;
export function mapSeries(raw: unknown): HttpResult<RiverRow[]>;
export function fetchRiver(latitude, longitude, nowMs, signal?): Promise<HttpResult<RiverData>>;
// repository.ts : getRiver(place), genre 'river', durée de vie 10 min (CACHE_TTL_MS.river), version de forme 1
```

- **Trois lectures, un seul jeu.** Les stations d'une zone, puis la **lecture rapide** des six plus proches (qui a transmis dans les 3 dernières heures, et avec quelle méthode), puis la **série de 48 heures** de la station retenue ; les valeurs des stations voisines viennent de la lecture rapide (aucune requête de plus). Un échec de l'une est un échec du jeu : montrer une station sans sa courbe, ou une courbe sans savoir si la station est la bonne, serait pire qu'un « indisponible » qui garde la copie précédente. Aucune station en service dans les 20 km : `RiverData` vide, dit en une phrase.
- **Ce qui part** : une **boîte** autour du lieu arrondi au dixième de degré (jamais la position exacte), des **codes de stations** (publics), des instants UTC à la minute, des noms de champs. Ni nom, ni clé, ni identifiant, ni en-tête particulier. Chaque valeur d'une adresse est faite de chiffres, de lettres, de virgules, de points, de deux-points et de tirets (un essai le vérifie) ; un code de station qui n'est pas de huit à douze lettres et chiffres est écarté.
- **Les unités du service sont le millième** : `H` en **millimètres**, `Q` en **litres par seconde** (lu sur les vraies réponses : 2 237 pour la Saône, 446 000 pour le Rhône à Perrache) ; le client les met en mètres et en mètres cubes par seconde, et le contrôle hebdomadaire vérifie l'ordre de grandeur de deux stations de référence. Un `resultat_obs` absent ou non numérique devient `null`, jamais `0`.
- **Les codes de la donnée** : `code_statut` (0 aucun, 4 brute, 8 corrigée, 12 pré-validée, 16 validée) et `code_methode_obs` (0 mesurée, 4 reconstituée, 8 calculée, 12 interpolée) ; un autre code devient `unknown`, que l'écran dit (« méthode non précisée ») au lieu de le prendre pour une mesure, et que le contrôle hebdomadaire signale.
- **Un hôte lu seulement quand le feuillet est ouvert** : contrairement aux autres feuillets, qui lisent à l'affichage de la page, le feuillet « Cours d'eau » **ne lit rien tant qu'il est replié** : `Collapsible` accepte une fonction comme contenu, appelée avec **l'état d'ouverture de l'utilisateur** (et non celui de l'impression, qui force l'ouverture du `<details>`). Cet état est retenu par l'appareil, comme celui des autres feuillets : un feuillet laissé ouvert se lit à chaque affichage de la page. Un appareil qui n'ouvre jamais le feuillet n'envoie jamais rien à Hub'Eau. La réponse est gardée 10 minutes (genre `river`, clé `river|<identifiant du lieu>`), servie périmée et dite telle si le service ne répond plus.
- **Journal des sources** : ligne « Cours d'eau : hauteur et débit des stations (Hub'Eau, Eaufrance) », source `river`. Le texte d'erreur du feuillet est neutre (« Stations de mesure indisponibles pour l'instant. ») : la cause se lit dans le journal des Réglages.
- **Le service worker ne garde aucune copie** : `hubeau.eaufrance.fr` est dans `API_HOSTS` (SERVICE_WORKER.md, §7) ; une hauteur d'eau périmée servie sans le dire serait pire qu'une absence.
- **Interface** : feuillet « Cours d'eau » (rubrique « Rivières »), replié d'office, après « Mer et houle » et avant « Sol, neige et eau », `RiverSheet` et `RiverPanel` importés à la demande. Une carte par grandeur (hauteur, débit) : la valeur mesurée avec son heure et son âge, la tendance sur 3 heures, les extrêmes sur 48 heures, l'état de la donnée (« Donnée brute, pas encore validée »), la courbe (`RiverChart`, axe du temps linéaire, un trou reste un trou) et son tableau heure par heure. Les stations voisines (trois au plus) et leur méthode dans une liste nommée. **Aucun seuil, aucun mot de danger** : Hub'Eau n'en donne pas ; le feuillet renvoie vers la page d'accueil de Vigicrues, la vigilance officielle (les liens vers une station de Vigicrues répondent 404 : le renvoi est général).
- **Provenance** : `observed` pour une valeur dont la méthode est « mesurée », `estimated` pour une valeur calculée, reconstituée, interpolée ou de méthode inconnue (une valeur « calculée par le producteur » n'est jamais dite mesurée) ; jamais `forecast` (il n'y a aucune prévision ici). Chaque `strong[data-donnee]`, chaque ligne de tableau et chaque phrase de voisine portent `data-provenance`.
- **Limites** : la station la plus proche peut ne mesurer que le débit (Perrache, au centre de Lyon : le feuillet lit alors un débit sans hauteur, et les voisines donnent la hauteur de la Saône) ; le service publie **par lots, environ toutes les heures** : un âge de 30 à 60 minutes est normal ; les valeurs récentes sont brutes et le producteur peut les corriger ; une série peut avoir des trous de plusieurs heures (celui de la Saône, dans la capture du 29 décembre, est réel). Un contrôle hebdomadaire (`tests/contract/river.contract.ts`) lit les trois adresses avec le vrai code : forme des captures, unités, codes connus, mesures de moins de 3 heures.

### 4.26 Sol et neige mesurés : les observations des stations de Météo-France (K3b)

Même hôte que le bulletin d'avalanche (§4.15) : `public-api.meteofrance.fr`, **clé personnelle** saisie dans les Réglages **dans son propre champ** (K16 : `meteofranceObservations`, à défaut la clé du bulletin, voir `observationsApiKey` au §4.6), envoyée dans l'en-tête `apikey` et nulle part ailleurs. L'API s'appelle « **Données d'observation** » sur le portail (l'API ciblée `DPObs`, pas le « Paquet Observations » qui donne toutes les stations d'un coup) et doit être **souscrite par l'application dont la clé est saisie** (une seule application souscrite aux deux API peut n'avoir qu'une clé ; des clés distinctes sont acceptées depuis K16). **« Tester la clé » des stations** (`testStationObsKey`) lit **seulement la liste des stations** : une requête, sans réessai, sans copie gardée, sans ligne au journal, et dit le nombre de stations lues (`stationKeyTestSentence`). Le contrôle préalable CORS répond 200 avec `apikey` parmi les en-têtes permis (mesuré le 29 décembre 2026 à l'adresse sans version, origine ouverte) ; **la réponse de la liste à `/v2` porte `Access-Control-Allow-Origin: *` et `apikey` parmi les en-têtes permis** (le contrôle OPTIONS de cette adresse n'a pas été lu).

**Ce module a d'abord été écrit d'après la documentation officielle seule** (demande de l'utilisateur du 29 décembre : « Pour k3, fait à partir de la doc »). **La liste des stations, puis la mesure horaire de trois stations (Lyon-Bron, Lyon-Tête d'Or, puis Aiguilles Rouges-Nivose), ont ensuite été lues pour de vrai** (le même jour, à 10 h 37, à 11 h 05, à 12 h 56 puis à 13 h 28 UTC, avec l'accord explicite de l'utilisateur à chaque fois : une lecture chacune). **Le swagger de l'API** (fourni par l'utilisateur le même jour) donne le serveur `https://public-api.meteofrance.fr/public/DPObs/v2` : **la version fait partie de l'adresse** (le bulletin d'avalanche porte la sienne, `DPBRA/v1`). Les trois premières lectures visaient `.../public/DPObs` **sans** `/v2` et ont toutes reçu 403, code `900908` : **la lecture de la liste à `/v2` a répondu 200 avec la clé et l'abonnement des deux derniers refus : l'adresse sans version explique ces refus (les trois premiers précédaient l'abonnement : leur cause ne se démontre plus), et l'abonnement de l'application est en ordre**. Établi par le swagger : les routes (`liste-stations`, `station/horaire`, `station/infrahoraire-6m`), leurs paramètres (`id_station` de 8 chiffres `DDCCCNNN`, `date` facultative en ISO 8601 UTC, `format` = `json`, `csv` ou `geojson`) et les codes de réponse (200, 400, 404 ; **une liste vide en 200 dit « station absente ou inexistante »**). Établi par le descriptif technique (juin 2026) : les noms et unités des champs. Le swagger **ne décrit pas le contenu des réponses** : les intitulés de la liste et la forme de la réponse horaire sont maintenant **établis par quatre lectures réelles** (puces « La liste réelle », « La mesure horaire réelle », « Une station sans capteur de sol, lue pour de vrai » et « Une station de neige, lue pour de vrai » ci-dessous) ; ce qui reste **supposé** est ce que publient les autres stations, les quotas et la portée de l'unité de la neige (aucune réponse du service ne la dit : les 47 cm de Nivose, confirmés par l'utilisateur le jour même, la fixent en mètres pour cette station). Voir « Écarts constatés » du BACKLOG (2026-12-29), tâche K3c.

```
GET https://public-api.meteofrance.fr/public/DPObs/v2/liste-stations
GET https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire?id_station=<numéro à 8 chiffres>&format=json
(en-tête : apikey: <clé>)
```

```ts
// data/clients/stationObs.ts
export const OBS_API_URL: string;
export function buildStationListUrl(): string;
export function buildHourlyUrl(stationId: string): string;
export function mapStationList(csv: string): HttpResult<readonly ObsStation[]>;     // CSV tolérant
export function mapHourly(text: string): HttpResult<StationReading | null>;        // JSON tolérant ; null = la liste vide documentée
export function fetchStationList(apiKey: string, options?): Promise<HttpResult<readonly ObsStation[]>>;
export function fetchHourlyReading(stationId: string, apiKey: string, options?): Promise<HttpResult<StationReading | null>>;
export function fetchStationObs(stations, latitude, longitude, apiKey, now: Date, options?): Promise<HttpResult<StationObsData>>;
// repository.ts : getObsStations(apiKey, { force? }), genre 'obsStations', durée de vie 24 h (CACHE_TTL_MS.obsStations), clé `france`
//                 getStationObs(place, apiKey, { force? }), genre 'stationObs', durée de vie 30 min (CACHE_TTL_MS.stationObs), version de forme 1
```

- **La liste réelle** (lue le 29 décembre 2026 ; capture tronquée à 43 stations sur 2 146 : `tests/fixtures/live/meteofrance-obs-liste-stations.csv`) : HTTP 200, un fichier texte en pièce jointe (`Content-Type: text/plain; charset=ISO-8859-1`, `Content-Disposition: attachment; filename="liste-stations-obs-metropole-om.csv"`, `Cache-Control: private`), 139 551 octets, `Last-Modified` à 00 h 10 UTC le jour de la lecture (sans doute regénéré chaque nuit : une seule lecture ne le prouve pas) ; points-virgules, point décimal, fins de ligne `\n`, sans marque d'ordre des octets, en-tête **`Id_station;Id_omm;Nom_usuel;Latitude;Longitude;Altitude;Date_ouverture;Pack`** (exactement celui que le code attendait, et lu par ses synonymes sans changement) ; **2 146 stations**, métropole **et outre-mer** (192 numéros en `97`, 137 en `98` : latitude de -66,7 à 51,1, longitude de -178,1 à 168,0), numéros de 8 chiffres tous distincts (zéro de tête : `01014002`), altitude toujours un nombre (0 à 3 845 m), `Date_ouverture` en ISO ; **`Pack` vaut `ETENDU` (1 451) ou `RADOME` (695)** : son sens n'est pas documenté, **l'application ne lit pas cette colonne** et ne classe pas les stations dessus ; `Id_omm` n'existe que pour 308 stations ; 382 noms portent un souligné (`BALAN_AERO`), d'autres une apostrophe (`LYON TETE D'OR`) : **les noms sont cités tels que publiés**. Tous les noms sont en ASCII pur : le charset annoncé (ISO-8859-1) n'a aucun effet aujourd'hui, et `response.text()` lit en UTF-8 ; un nom accentué en Latin-1 deviendrait `U+FFFD`, ce que le contrôle hebdomadaire guette. Autour du centre de Lyon : **31 stations à moins de 50 km**, la plus proche est Lyon-Tête d'Or à 1,8 km (`ETENDU`), puis Saint-Genis-Laval, Lyon-Bron à 10 km (`RADOME`), Brindas et Lyon-Saint-Exupéry à 19 km (`RADOME`) : **Relevé n'en essaie que trois** : la première, Lyon-Tête d'Or, ne porte aucun capteur de sol (puce « Une station sans capteur de sol, lue pour de vrai »), la deuxième n'a pas été lue (rien ne dit qu'elle en porte) ; la troisième, Lyon-Bron, en porte (puce « La mesure horaire réelle »).

- **La mesure horaire réelle** (lue le 29 décembre 2026 à 11 h 05 UTC pour **une station qui mesure le sol**, 69029001 Lyon-Bron ; capture : `tests/fixtures/live/meteofrance-obs-horaire-lyon-bron.json`) : HTTP 200 en 0,6 s, 471 octets en ASCII, `Content-Type: application/json; charset=UTF-8`, `Content-Disposition: attachment; filename="obs-horaire_69029001_2026-12-29T11:05:03Z.json"` (le nom porte l'instant de la demande), `Cache-Control: private`, `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers` avec `apikey`, `Access-Control-Max-Age: 86400`. Le corps est **une liste d'un seul enregistrement de 32 champs**, dans cet ordre : `lat`, `lon`, `geo_id_insee` (**le numéro de la station**, pas un code de commune), `reference_time` (10 h 10 min 7 s), `insert_time` (10 h 02 min 12 s), `validity_time` (**10 h 00 UTC, l'heure pleine**, ISO 8601 avec `Z`), `t`, `td`, `tx`, `tn`, `u`, `ux`, `un`, `dd`, `ff`, `dxy`, `fxy`, `ddraf`, `raf`, `rr1`, **`t_10`, `t_20`, `t_50`, `t_100`** (281,25 / 281,55 / 282,05 / 283,05 : **des kelvins**, soit 8,1 / 8,4 / 8,9 / 9,9 °C), `vv`, **`etat_sol`** (`2.0` : sol mouillé), **`sss`** (`0` : pas de neige), `n`, `insolh`, `ray_glo01`, `pres`, `pmer` ; le service écrit `rr1`, `etat_sol` et `n` avec un `.0` (`0.0`, `2.0`, `8.0`). **`mapHourly` la lit sans changement** (4 températures, état 2, neige 0 m) : aucune correction du code de lecture n'a été nécessaire, seules la phrase d'échec et les fixtures ont changé. **Ce que cette lecture apprend** : **Lyon-Bron (pack `RADOME`) porte des capteurs de sol** (les quatre profondeurs, l'état du sol et la neige sont publiés) ; la plus récente mesure à 11 h 05 était celle de 10 h 00 (65 minutes) avec `reference_time` à 10 h 10 : **la mesure de H heures n'est sans doute publiée qu'à H h 10**, donc au plus 70 minutes d'âge avant la suivante, sous le seuil « ancienne » de 90 minutes (une seule lecture ne le prouve pas) ; le même enregistrement porte aussi la température de l'air, l'humidité, le vent, les rafales, la pluie de l'heure, la nébulosité, l'ensoleillement, le rayonnement et la pression, que l'application ne lit pas. **Pas vu** : la hauteur d'une neige non nulle (le mètre est l'unité du descriptif, qu'un zéro ne confirme pas), un état du sol autre que 2, le contrôle préalable OPTIONS de `/v2`, les quotas ; ce que publie une station **sans** capteur de sol a été lu ensuite (puce suivante).
- **Une station sans capteur de sol, lue pour de vrai** (lue le 29 décembre 2026 à 12 h 56 UTC, avec l'accord explicite de l'utilisateur : une seule lecture, la neuvième avec la clé) : **69123002 Lyon-Tête d'Or** (pack `ETENDU`, la plus proche du centre de Lyon, 170 m, sans numéro OMM, ouverte le 1961-01-01 ; capture : `tests/fixtures/live/meteofrance-obs-horaire-lyon-tete-d-or.json`). HTTP 200 en 0,5 s, 476 octets en ASCII, **les mêmes en-têtes que pour Lyon-Bron** (`Content-Disposition: attachment; filename="obs-horaire_69123002_2026-12-29T12:56:54Z.json"`). Le corps est une **liste d'un seul enregistrement des mêmes 32 champs, dans le même ordre que celui de Lyon-Bron**, la mesure de 12 h 00 UTC (`reference_time` à 12 h 10 min 9 s, `insert_time` à 12 h 02 min 12 s : à deux secondes près les décalages de Lyon-Bron ; à 12 h 56, la plus récente avait donc 57 minutes). **Seuls 10 champs sont non nuls** : `lat`, `lon`, `geo_id_insee`, les trois instants, `t` (283,35 K), `tx` (283,45 K), `tn` (283,35 K) et `rr1` (`0.0`). **Les 22 autres sont des `null` explicites, pas des champs absents** : l'humidité, le vent, les rafales, la pression, le sol (`t_10`, `t_20`, `t_50`, `t_100`), `etat_sol` et `sss`, entre autres. **`mapHourly` la lit sans changement** : aucune température du sol, aucun état du sol, aucune neige (tout est `null`, jamais 0, et la température de l'air publiée n'est pas prise pour celle du sol) ; `hasSoilOrSnow` est faux, la mesure n'est **pas utilisable**, même toute fraîche : la station est passée (`passedOver`) et la suivante est lue. **Ce que cette lecture apprend** : pour cette station, le doute « des `null` ou des champs absents ? » est levé (le lecteur lisait déjà les deux comme une absence) ; **Lyon-Tête d'Or (`ETENDU`) ne mesure pas le sol et Lyon-Bron (`RADOME`) le mesure**, ce qui est compatible avec « `RADOME` mesure, `ETENDU` non » mais ne le prouve pas (deux stations lues) : **le sens de `Pack` reste non établi et l'application ne lit toujours pas cette colonne**. **Limite** : `probeCount = 3` est juste le minimum pour Lyon (Tête d'Or `ETENDU` sans capteur, Saint-Genis-Laval `ETENDU` non lue, puis Bron `RADOME`) ; trois stations sans capteur plus proches qu'une qui mesure la cacheraient, et la fiche le dit alors (« Relevé ne lit que les 3 plus proches ») au lieu d'affirmer qu'aucune station ne mesure. **Pas vu à cette lecture** : la mesure de Saint-Genis-Laval, ce que publient les autres stations sans capteur, la hauteur d'une neige non nulle (vue ensuite : alinéa suivant), un état du sol autre que 2, le contrôle préalable OPTIONS de `/v2`, les quotas.
- **Une station de neige, lue pour de vrai** (lue le 29 décembre 2026 à 13 h 28 UTC, avec l'accord explicite de l'utilisateur : une seule lecture, la dixième avec la clé) : **74056405 Aiguilles Rouges-Nivose** (pack `ETENDU`, 2 365 m, au-dessus de Chamonix, sans numéro OMM, ouverte le 1983-01-25 ; capture : `tests/fixtures/live/meteofrance-obs-horaire-aiguilles-rouges-nivose.json`). HTTP 200 en 0,5 s, 469 octets en ASCII, les mêmes en-têtes (`Content-Disposition: attachment; filename="obs-horaire_74056405_2026-12-29T13:28:59Z.json"`). Le corps est une **liste d'un seul enregistrement des mêmes 32 champs, dans le même ordre**, la mesure de 13 h 00 UTC (`reference_time` à 13 h 10 min 6 s, `insert_time` à 13 h 02 min 8 s ; à 13 h 28 min 59 s elle avait 28 minutes). **14 champs sont non nuls** : la position, les trois instants, l'air (`t` 275,45 K, soit 2,3 °C, et `td` 255,35 K), l'humidité (`u` 21), le vent (`dd` 230, `ff` 3.0, `ddraf` 210, `raf` 6.1) et **la neige : `sss` 0.47, la première hauteur non nulle vue**. **Les 18 autres sont des `null` explicites** : le sol (`t_10` à `t_100`), `etat_sol`, `tx`, `tn`, `rr1` (pas de pluie de l'heure), la pression, la nébulosité, entre autres. **`mapHourly` la lit sans changement** : 0,47 est gardé comme 0,47 m (affiché « 47 cm »), le sol et l'état du sol restent `null` (jamais 0), `hasSoilOrSnow` est vrai par la neige seule, la mesure est utilisable (ancienne après 90 minutes, périmée après 180). **Aucune réponse du service ne dit l'unité, mais l'utilisateur l'a confirmée le jour même** (« l'enneigement de nivose est de 47cm aujourd'hui ») : 0,47 est en **mètres**, comme le dit le descriptif technique (en centimètres ce serait 4,7 mm de neige sur une station de neige). **C'est un seul point (une station, un jour)** ; **si le service publiait des centimètres, 47 dépasserait le plafond de 20 m (`snowMetresMax`) et serait écarté** (« Neige au sol : non mesurée par cette station »), jamais affiché en « 4 700 cm » (essai). Le recoupement avec la hauteur de neige du modèle d'Open-Meteo a été tenté et n'a pas pu se faire (limite quotidienne du service atteinte pour la machine, HTTP 429) : la confirmation de l'utilisateur en tient lieu. **Ce que cette lecture apprend** : une station peut publier la neige sans aucun capteur de sol ; **trois stations lues, trois profils** (Lyon-Bron `RADOME` : le sol, l'état du sol et une neige à 0 ; Lyon-Tête d'Or `ETENDU` : l'air seul ; Aiguilles Rouges-Nivose `ETENDU` : l'air, le vent et la neige), donc **le sens de `Pack` reste non établi**. **Limite** : en montagne, la station la plus proche qui mesure la neige peut être très au-dessus du lieu (ici 2 365 m, pour un lieu de la vallée de Chamonix) : la fiche écrit l'altitude de la station et dit que la mesure vaut pour son emplacement, sans correction ni règle d'altitude. **Pas vu** : l'unité dans une réponse du service (seule la confirmation de l'utilisateur pour Nivose l'établit), un état du sol autre que 2, la mesure de Saint-Genis-Laval, de Chamonix et de l'Aiguille du Midi, le contrôle préalable OPTIONS de `/v2`, les quotas.
- **Rien de la position ne part.** La **liste** est nationale (la même pour tout le monde) ; la station proche se cherche **sur l'appareil**, d'après cette liste (`nearbyStations`, §3.29) ; seul le **numéro** d'une à trois stations part, l'une après l'autre. Un numéro de station dit pourtant, à quelques dizaines de kilomètres près, la zone regardée : la page de confidentialité le dit.
- **La clé ne part que dans l'en-tête.** Jamais dans une adresse, un échec rendu, une clé de cache (le feuillet lit `stationObs|<lieu>|<empreinte de la clé>` côté interface, sans la clé), la sauvegarde, le bilan ni le journal de diagnostic (un essai le vérifie). Un 401 ou un 403 **ne ressert jamais une copie périmée** : une mesure lue avec une autre clé ne se présente pas comme celle de la clé actuelle (`keepsStaleCopy`, partagé avec le bulletin d'avalanche).
- **Lecture tolérante, échec dit** : la liste accepte une marque d'ordre des octets, le point-virgule, la virgule ou la tabulation, des guillemets, des intitulés sans casse ni accent (synonymes de `id_station`, `nom_usuel`, `latitude`, `longitude`, `altitude`), un numéro de station de **8 chiffres exactement** (un zéro de tête compte), les doublons écartés, une altitude hors de -500 à 9 000 m inconnue (`null`) ; la réponse horaire accepte un tableau d'enregistrements (**la forme que le service a rendue**), un GeoJSON (`features[].properties`), un objet qui enveloppe la liste (`data`, `results`, `observations`, `values`) ou un enregistrement seul (**des tolérances que le service n'a jamais rendues**), retient la **plus récente `validity_time`** (ISO 8601 UTC, avec `Z`) sans supposer d'ordre, et lit des nombres ou des chaînes numériques. Un champ vide ou textuel est `null`. **Tout le reste est `malformed`** avec ce qui a été vu (les intitulés, 160 caractères au plus) : jamais une liste vide qui dirait « aucune station », jamais une valeur devinée.
- **Une station après l'autre, des arrêts nets** : `fetchStationObs` lit, de la plus proche, trois stations au plus ; une station qui n'a rien publié (404), qui répond par **la liste vide que le swagger documente** (200, « station absente ou inexistante ») ou dont la réponse est illisible **passe à la suivante** ; **401, 403, 429, 5xx et réseau arrêtent tout** (les suivantes recevraient la même réponse). Si **aucune** réponse n'a été lue, l'échec est rendu (on ne dit pas « aucune mesure » quand on n'a rien pu lire) ; une liste vide, elle, est une réponse lue : si toutes les stations proches la donnent, le bloc dit qu'aucune ne publie de mesure du sol ou de la neige, sans erreur. `StationObsData.passedOver` compte les stations plus proches que la retenue qui n'ont pas servi, et l'écran le dit.
- **Deux copies, deux durées** : la liste (24 h, `obsStations`, une seule pour tous les lieux : un nouveau lieu ne la relit pas) et la mesure (30 minutes, `stationObs`, par lieu). `force` relit la mesure, pas la liste. Une copie périmée est servie quand le réseau manque (sauf 401 et 403), et l'écran le dit.
- **Un hôte lu seulement quand le feuillet est ouvert** : comme K1, `Collapsible` appelle son contenu avec l'état d'ouverture de l'utilisateur ; **replié, le feuillet ne lit pas la station** (il dit en une phrase ce qu'il lira, `STATION_OBS_CLOSED_NOTE`), et l'impression ouvre le `<details>` sans rien lire. Le client, le panneau et le feuillet sont importés à la demande ; seul `domain/stationObs.ts` entre dans le bloc initial (JavaScript initial : 181,8 ko sur 200).
- **Journal des sources** : deux lignes, « Liste des stations d'observation (API de Météo-France, avec votre clé) » (`obsStations`) et « Sol et neige mesurés à une station (API de Météo-France, avec votre clé) » (`stationObs`). Le journal ne garde que la nature de l'échec : un refus de clé y est dit « réponse illisible » (même limite que le bulletin d'avalanche), alors que le feuillet lit l'état dans le détail de l'échec et dit la vraie cause (403 : l'API n'est pas souscrite, avec son nom).
- **Le service worker ne garde aucune copie** : `public-api.meteofrance.fr` est déjà dans `API_HOSTS` (SERVICE_WORKER.md, §7).
- **Interface** : un **bloc « Mesuré à une station de Météo-France »**, en dernier dans le feuillet « Sol, neige et eau » (`StationObsSheet`, `StationObsPanel`), après les prévisions d'ICON qu'il ne mêle jamais. **Sans clé** : une phrase et le bouton « Régler la clé », aucune requête. **Avec une clé** : la station nommée avec son numéro, sa distance et son altitude (« LYON-BRON (station 69029001), à 10 km du lieu, à 202 m d'altitude (32 m plus haut que le lieu). »), l'âge (« Mesure de 14h57, il y a 30 min. »), les quatre températures du sol dans un tableau nommé, l'état du sol **avec les mots du descriptif officiel** et son code, la hauteur de neige (**une neige publiée à 0 est dite « aucune, la station publie 0 cm »** : rien ne la distingue d'un capteur absent), la note de source (licence ouverte 2.0, mesures non mêlées à ICON) et la note des kelvins. Une station plus proche passée est dite, une mesure ancienne est dite, une mesure de plus de trois heures n'est pas montrée. Les erreurs sont des phrases : **403** nomme l'API à souscrire et offre le bouton des Réglages, **401** dit la clé refusée, **429** la limite d'appels (sans le mot « quota »), une réponse inattendue **ajoute « Détail : » avec ce qui a été vu** et dit, pour **la liste**, qu'elle a été vérifiée sur une vraie réponse le 29 décembre 2026 (le service a peut-être changé), pour **la mesure horaire**, qu'elle a été vérifiée sur les vraies réponses de **deux** stations le même jour (le service a peut-être changé, ou cette station publie autrement).
- **Provenance** : `observed` pour chaque mesure (`td[data-donnee]`, paragraphes de l'état du sol et de la neige), jamais `forecast` ni `estimated` (une conversion de kelvins en degrés n'est pas une estimation).
- **Limites** : **la liste et la mesure horaire sont vérifiées sur de vraies réponses, la seconde pour trois stations** (Lyon-Bron qui mesure le sol, Lyon-Tête d'Or qui ne mesure que l'air, Aiguilles Rouges-Nivose qui mesure la neige ; restent non vus : l'unité de la neige dans une réponse du service (confirmée en mètres par l'utilisateur pour Nivose seulement), un état du sol autre que 2, ce que publient les autres stations) ; **la réponse d'un refus porte `Access-Control-Allow-Origin: *`** (mesuré le 29 décembre 2026 sur le 403 de l'adresse sans version : la page lit donc le code du refus, et le feuillet nomme l'API à souscrire au lieu de dire « Le réseau ne répond pas » ; la réponse 200 de la liste à `/v2` porte les mêmes en-têtes ; le contrôle préalable OPTIONS de l'adresse avec `/v2` n'a pas été lu) ; on ne sait pas combien de stations portent les capteurs de sol et de neige (**deux sont établies : Lyon-Bron, qui porte le sol et la neige, et Aiguilles Rouges-Nivose, qui ne porte que la neige ; Lyon-Tête d'Or n'en porte aucun**), ni quels quotas s'appliquent ; la station peut être à 50 km et à une autre altitude (les deux sont écrites, sans correction) ; une mesure d'il y a plus de 24 heures n'existe pas (rétention de 24 heures du service).

### 4.27 Fonds de carte persistants : les cartes en ligne se gardent

Demande du 29 décembre 2026 : « Fais aussi en sorte que les cartes en ligne fonctionnent de manière persistantes ». **Interprétation** (la phrase est ambiguë, consignée dans `BACKLOG.md`, « Écarts constatés ») : les cartes regardées en ligne doivent rester disponibles, hors ligne et d'un lancement à l'autre, dans le navigateur **et** dans l'application Android, au lieu de disparaître au bout de 15 minutes ou d'être chassées par le radar.

```ts
// pwa/cacheNames.ts
export const TILES_CACHE_NAME: string;        // 'meteo-fr-tiles-v1' : le fond de carte (OpenStreetMap)
export const BASE_TILE_TTL_MS: number;        // 7 jours
export const BASE_TILE_MAX_ENTRIES: number;   // 1500
export const RADAR_CACHE_NAME: string;        // 'meteo-fr-radar-v1' : les images du radar (RainViewer)
export const RADAR_TILE_TTL_MS: number;       // 15 minutes
export const RADAR_TILE_MAX_ENTRIES: number;  // 300
export const BASE_TILE_PRESSURE_ENTRIES: number; // 600 : sous pression de stockage

// pwa/tileCache.ts : sans React ni Leaflet, le fetch, l'horloge et le Cache Storage sont des parametres
export interface TilePolicy { cacheName: string; ttlMs: number; maxEntries: number }
export const BASE_TILES: TilePolicy;
export const RADAR_TILES: TilePolicy;
export function tilePolicyFor(hostname: string): TilePolicy | null;
export function cacheFirstWithExpiry(request: Request, policy: TilePolicy, env?: Partial<TileEnv>): Promise<Response>;
export function loadTileBlob(url: string, policy: TilePolicy, env?: Partial<TileEnv>): Promise<Blob>; // TileHttpError si le serveur refuse
export function trimCache(cacheName: string, maxEntries: number, cacheStorage?: CacheStorage): Promise<void>;

// ui/mapBase.ts
export class PersistentTileLayer extends L.TileLayer {}   // lit chaque tuile par tileCache.ts, repli sur l'image directe
export function addPaperBaseLayer(map: L.Map): L.TileLayer; // le seul point de choix du fond de carte
```

- **Deux voies, un seul cache.** Quand un **service worker contrôle la page**, c'est lui qui lit et garde les tuiles (règle 7 de `SERVICE_WORKER.md`) et `addPaperBaseLayer` pose le calque ordinaire de Leaflet, inchangé. **Sinon**, la page les garde elle-même, par `PersistentTileLayer`, dans le **même** cache `meteo-fr-tiles-v1`, avec la même politique et le même horodatage (`x-meteo-fr-cached-at`). C'est le cas de l'application Android : la coque est une `WebView` qui sert le site depuis ses ressources (`WebViewAssetLoader`), sans service worker (`WIDGET_ANDROID.md`), et rien ne gardait les tuiles hormis le cache HTTP de la `WebView`. C'est aussi celui de la première visite, d'un navigateur sans service worker et des essais Firefox et WebKit. Un navigateur sans Cache Storage (`caches` absent) garde le calque ordinaire.
- **Cache d'abord, fraîcheur de sept jours.** Une tuile gardée depuis moins de sept jours est rendue sans retourner au réseau (la politique d'usage des tuiles d'OpenStreetMap demande de les garder localement au moins sept jours) ; plus ancienne, elle est relue, et **la copie périmée est servie** quand le réseau manque ou que le serveur limite ou tombe (429, 5xx) : une carte déjà regardée reste lisible. Une tuile qui n'existe pas (404) est rendue telle quelle, jamais remplacée par une copie (`TileHttpError`). Une tuile jamais vue, hors ligne, reste vide (Leaflet reçoit l'erreur, `tileerror`) : on n'invente pas de fond.
- **Ce que le cache garde.** Une réponse `ok` **et** de type `image/*` : une page de portail ou d'erreur rendue en 200 resterait sept jours à la place d'une tuile. Un Cache Storage refusé (mode privé) ou plein ne fait jamais perdre la tuile : elle est montrée, simplement pas gardée. Le plafond (1 500 tuiles pour le fond de carte, de l'ordre de vingt à trente mégaoctets) retire d'abord les plus anciennes écrites (le premier entré, pas le moins lu).
- **Le radar a son cache** (`meteo-fr-radar-v1`, 15 minutes, 300 images) : une image par instant, elle ne sert plus une heure après et chassait le fond de carte dans l'ancien cache unique. Sous pression de stockage (plus de 80 % du quota), le radar est vidé et le fond de carte ramené à 600 tuiles (`storage.ts`). **La purge des données locales efface les deux** (`clearTileCache`).
- **Jamais pire qu'avant.** Quand la lecture par `fetch` elle-même échoue (hors ligne sans copie, ou une particularité de la plateforme que rien ici ne peut essayer, comme une `WebView`), le calque laisse le navigateur charger l'image tout seul, avec `crossorigin` comme le calque ordinaire : la carte de l'application Android ne peut donc pas rester vide à cause du nouveau chemin. Quand le **serveur a répondu** par une erreur (404, 429, 5xx), il n'est pas sollicité une seconde fois : la tuile reste vide et Leaflet reçoit l'erreur.
- **Rien de plus ne part.** Les adresses demandées sont celles que `<img>` aurait demandées ; la requête est `fetch(..., { mode: 'cors', credentials: 'omit' })`, sans cookie, avec le `Referer` par défaut du navigateur, comme l'image avec `crossorigin`. Aucun en-tête propre à l'application, rien de la position hors les numéros de tuile (qui disent la zone regardée, comme avant). Le cache dit quelles zones ont été regardées : c'est pourquoi la purge l'emporte et pourquoi `public/confidentialite.html` le dit.
- **Ce qui ne change pas.** Le téléchargement à l'avance de **Réglages > Cartes hors ligne** (120 tuiles au plus autour de quatre favoris au plus) reste réservé à une page contrôlée par un service worker (`tilesCanBeKept`) : la politique d'OpenStreetMap interdit le pré-téléchargement (`PLAY_STORE.md`, §7), décision du propriétaire (BACKLOG, « Fonds de carte, suite de J10 »). Les images d'EUMETView (satellite, éclairs) restent réseau seulement (règle 8) : une adresse par instant, des dizaines de ko chacune, sans valeur hors ligne.
- **Limites.** (1) **Jamais essayé dans une vraie WebView Android** : aucun émulateur ne tourne ici et le Cache Storage de la `WebView` n'est pas vérifié ; si `caches` manque ou refuse, la page retombe sur le calque ordinaire ou sur la lecture sans cache, sans erreur. (2) Contrairement à une image ordinaire, une tuile lue par `PersistentTileLayer` n'est pas abandonnée quand la carte change de niveau de zoom avant son arrivée : elle finit de se charger et se garde (Leaflet n'interrompt que les `<img>` sans réponse). (3) Premier entré, premier sorti, pas « moins lu d'abord ».

## 5. Contrat d'états de l'interface

Tout écran consommant des données expose quatre états, tous implémentés et tous testés :

| État | Condition | Rendu |
|---|---|---|
| `loading` | requête en cours, aucune donnée en cache | squelette, pas de spinner centré seul |
| `ready` | données disponibles | contenu, avec bandeau si `stale` |
| `empty` | requête réussie, zéro résultat | invitation à agir, pas un message neutre |
| `error` | `HttpResult.ok === false` et pas de cache | cause et action de reprise |

Le cas `stale` n'est pas un état séparé : c'est `ready` avec un bandeau d'horodatage. Voir `DESIGN.md`.

**Le code d'un panneau qui n'arrive pas** n'est pas une erreur de données et ne doit jamais blanchir la page. Chaque panneau importé à la demande (`lazy`) passe par `LazyBoundary` (`src/ui/components/LazyBoundary.tsx`) : `Suspense` pour l'attente, et une garde d'erreur de rendu qui remplace **ce seul panneau** par une phrase annoncée comme un statut (`role="status"`), dite par `src/ui/lazyFailure.ts` (`failureText('Ce feuillet' | 'Cet onglet' | 'Ce réglage')`). Sans garde, React démonte tout l'arbre à la première erreur de rendu non attrapée : une page blanche. La panne a été vue en bout en bout (`refresh.spec.ts`, réseau coupé juste après le premier rendu) le jour où le feuillet « Rang et extrêmes du jour » est devenu le premier panneau demandé **après** le premier rendu, parce que sa série arrive après la prévision. Trois sites : les feuillets de la vue du jour (`TodayView.tsx`), l'onglet affiché (`App.tsx`, une garde par onglet, `key={view}`, pour qu'un onglet en panne ne cache pas les autres) et le réglage de la clé (`Settings.tsx`). La garde **ne rejoue pas** la requête : elle dit la panne, et un rechargement la répare. Le service worker garde les fichiers hashés une fois installé (`SERVICE_WORKER.md`) ; la garde couvre le cas où il n'a pas encore pris la main (première visite) ou n'a pas le fichier.
