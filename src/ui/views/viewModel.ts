import type { AirQualitySeries } from '../../data/clients/airQuality';
import type { VerificationReport } from '../../data/clients/verification';
import type { Nowcast } from '../../data/mappers/nowcastMapper';
import type { StationReport, VigilanceReport } from '../../data/repository';
import type { AerodromeObservation, AerodromeReport } from '../../domain/aerodromes';
import type { AlertHit } from '../../domain/alerts';
import type { AirHit } from '../../domain/airAlerts';
import type { ProbabilityHit } from '../../domain/probabilityAlerts';
import type { SpreadHit } from '../../domain/spreadAlerts';
import type { ConfidenceVerdict } from '../../domain/confidence';
import type { BlendedDay } from '../../domain/dailyBlend';
import type {
  EnsembleDay,
  EnsembleHourly,
  RainOutlookHour,
  TemperatureSpaghetti,
} from '../../domain/ensemble';
import type { PhenomenonEpisode } from '../../domain/phenomena';
import type { MarineHourly, SeaLevelOutlook, WaveOutlook } from '../../domain/marine';
import type { SoilHourly } from '../../domain/soil';
import type { ClimateDaily, DayNormal } from '../../domain/normals';
import type { RainCheck } from '../../domain/rainCheck';
import type { StationCheck } from '../../domain/stationCheck';
import type { StationTrace } from '../../domain/stationTrace';
import type { LeadScores } from '../../domain/leadScores';
import type { YesterdayReview } from '../../domain/yesterdayReview';
import type { VigilanceSummary } from '../../domain/vigilance';
import type { AvalancheView } from '../avalancheView';
import type { StationObsAccess } from '../stationObsView';
import type {
  AlertRule,
  NewAlertRule,
  ForecastBundle,
  ModelId,
  Place,
  Preferences,
  SlotThresholds,
  TerrainProfile,
} from '../../domain/types';
import type { CascadeView } from '../hooks/useCascadeView';
import type { DatasetState } from '../hooks/useDataset';
import type { SelectionExplanation } from '../selectionExplanation';

export type ViewKey = 'jour' | 'heures' | 'jours' | 'carte' | 'modeles' | 'fiabilite';

export const VIEW_KEYS: readonly ViewKey[] = [
  'jour',
  'heures',
  'jours',
  'carte',
  'modeles',
  'fiabilite',
];

/**
 * Horizon des phenomenes a surveiller, en heures : App ne garde que les episodes qui tombent dans cette fenetre, et
 * la vue « Aujourd'hui » l'annonce. Defini ici, et non dans la vue : App ne doit pas importer la vue (chargee a la
 * demande, voir initialPath.test.ts) pour lire une constante.
 */
export const PHENOMENA_HORIZON_HOURS = 72;

/** Tout ce dont les vues ont besoin, calculé une fois par l'application. */
export interface ForecastViewModel {
  readonly place: Place;
  readonly terrain: TerrainProfile | null;
  readonly bundle: ForecastBundle;
  readonly cascade: CascadeView;
  readonly confidence: readonly ConfidenceVerdict[] | null;
  readonly days: readonly BlendedDay[];
  readonly ensembleDays: readonly EnsembleDay[] | null;
  /** Pluie probable heure par heure sur 72 h, d'après l'ensemble ; null sans ensemble. */
  readonly rainOutlook: readonly RainOutlookHour[] | null;
  /** Membres horaires de l'ensemble ECMWF (temperature, pluie, rafales) ; null tant qu'il n'est pas lu. */
  readonly ensemble: EnsembleHourly | null;
  /** Trajectoires de temperature de l'ensemble sur 72 h ; null sans ensemble. */
  readonly temperatureSpaghetti: TemperatureSpaghetti | null;
  /** Normale 1991-2020 du jour (estimation ERA5) ; null tant qu'elle n'est pas lue. */
  readonly todayNormal: DayNormal | null;
  /**
   * Le climat 1991-2020 du lieu (maxima et minima quotidiens, ERA5), deja lu pour la normale du jour ;
   * null tant qu'il ne l'est pas. La comparaison de la fiabilite aux regles simples (K6) s'en sert.
   */
  readonly climate: ClimateDaily | null;
  /** Mer et houle ; null hors du littoral. */
  readonly marine: {
    readonly state: DatasetState<MarineHourly>;
    readonly outlook: WaveOutlook | null;
    /** Niveau de la mer et marée ; null sans deux niveaux connus. */
    readonly seaLevel: SeaLevelOutlook | null;
  } | null;
  readonly ensembleMembers: number;
  readonly ensembleState: DatasetState<unknown>['status'];
  readonly verification: DatasetState<VerificationReport>;
  readonly airQuality: DatasetState<AirQualitySeries>;
  readonly nowcast: DatasetState<Nowcast>;
  /**
   * Dernier bulletin de l'aerodrome voisin le plus proche (METAR, via le relais des observations) ;
   * null tant que le relais n'est pas lu ou s'il est injoignable : la page se tait alors.
   */
  readonly aerodrome: AerodromeObservation | null;
  /**
   * Tous les bulletins du relais, pour poser les mesures d'aérodromes sur la carte de prévision ; null
   * tant que le relais n'est pas lu ou s'il est injoignable : la carte n'en pose alors aucun.
   */
  readonly aerodromeReports: readonly AerodromeReport[] | null;
  /** Releves recents de la station representative du lieu. */
  readonly station: DatasetState<StationReport>;
  /** Dernier releve face aux modeles, null tant qu'il n'existe pas. */
  readonly stationCheck: StationCheck | null;
  /** Mesure et modeles heure par heure sur les dernieres heures. */
  readonly stationTrace: StationTrace | null;
  /** Pluie mesuree a la station sur 24 h face au calcul du modele retenu ; null sans assez d'heures. */
  readonly rainCheck: RainCheck | null;
  /** Hier, prevu la veille contre mesure a la station ; null sans assez de donnees. */
  readonly yesterday: YesterdayReview | null;
  /** Notes des echeances de 1 a 12 h sur les instantanes enregistres ; null hors station. */
  readonly leadScores: LeadScores | null;
  /** Vigilance Meteo-France du departement, et sa synthese a l'instant. */
  readonly vigilance: DatasetState<VigilanceReport>;
  readonly vigilanceSummary: VigilanceSummary | null;
  /** Sol, neige et évapotranspiration d'ICON, heure par heure sur sept jours (feuillet « Sol, neige et eau »). */
  readonly soil: DatasetState<SoilHourly>;
  /**
   * Comment le feuillet « Sol, neige et eau » lit la station de Météo-France la plus proche (K3b) : rien sans
   * cle ; avec elle, un chargeur qui la tient (elle n'est jamais dans le modele de vue).
   */
  readonly stationObs: StationObsAccess;
  /** Feuillet du bulletin d'avalanche ; null hors massif (et pendant la lecture des contours). */
  readonly avalanche: AvalancheView | null;
  readonly episodes: readonly PhenomenonEpisode[];
  readonly explanation: SelectionExplanation;
  readonly windUnit: Preferences['units']['wind'];
  /** Puissance crete solaire saisie, kWc ; null : pas d'estimation solaire. */
  readonly peakKwp: number | null;
  /** Seuils de « Quand ? » (les memes pour tous les lieux), et leur reglage. */
  readonly slots: SlotThresholds;
  readonly setSlots: (slots: SlotThresholds) => void;
  readonly now: Date;
  /** Date locale 'YYYY-MM-DD'. */
  readonly today: string;
  /** Heure locale pleine 'YYYY-MM-DDTHH:00'. */
  readonly currentHour: string;
  readonly preferred: ModelId | null;
  readonly setPreferred: (model: ModelId | null) => void;
  /**
   * Change d'onglet. Avec `sectionId`, ouvre ce feuillet repliable de l'onglet d'arrivee et defile
   * jusqu'a lui (au lieu de revenir en haut de page).
   */
  readonly navigate: (view: ViewKey, sectionId?: string) => void;
  /** Ouvre les reglages (la saisie de la cle du bulletin d'avalanche, par exemple). */
  readonly openSettings: () => void;
  /** Lieux favoris, dans l'ordre choisi. */
  readonly favourites: readonly Place[];
  /** Ouvre le releve d'un autre lieu, dans la vue courante. */
  readonly openPlace: (place: Place) => void;
  /**
   * Ouvre le releve d'un point de la carte (appui long, clic droit, bouton au centre). Comme
   * `openPlace`, puis le titre du lieu prend le focus : le point n'a pas de nom de commune, c'est
   * le titre qui le dit, et la carte qui portait le bouton disparait avec l'ancien lieu.
   */
  readonly openPoint: (place: Place) => void;
  /** Alertes personnelles de ce lieu, et celles que la prevision franchit. */
  /** Lecture rapide : l'accueil ne garde que l'essentiel. */
  readonly quick: boolean;
  readonly alertRules: readonly AlertRule[];
  readonly alertHits: readonly AlertHit[];
  readonly spreadHits: readonly SpreadHit[];
  /** Regles en probabilite (part des membres de l'ensemble) atteintes. */
  readonly probabilityHits: readonly ProbabilityHit[];
  /** Regles d'air, de pollens et d'UV depassees (prevision CAMS). */
  readonly airHits: readonly AirHit[];
  readonly addAlert: (rule: NewAlertRule) => void;
  readonly toggleAlert: (id: string) => void;
  readonly removeAlert: (id: string) => void;
  /** Met une regle en pause jusqu'a cet instant (epoch ms), ou la reprend (null). */
  readonly pauseAlert: (id: string, untilUtcMs: number | null) => void;
}
