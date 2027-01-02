import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getAirQuality,
  getAvalanche,
  getClimate,
  getMarine,
  getSoil,
  getStationObs,
  getEnsemble,
  getNowcast,
  getAerodromeReports,
  getStationReport,
  getVigilance,
  getVerifications,
} from '../../data/repository';
import { readLastPlace, writeLastPlace } from '../../data/cache/lastPlace';
import {
  apiKeyFingerprint,
  observationsApiKey,
  readPreferences,
} from '../../data/cache/preferences';
import { evaluateAirAlerts } from '../../domain/airAlerts';
import { evaluateAlerts } from '../../domain/alerts';
import type { AlertHit } from '../../domain/alerts';
import { evaluateProbabilityAlerts } from '../../domain/probabilityAlerts';
import { evaluateSpreadAlerts } from '../../domain/spreadAlerts';
import type { AirHit } from '../../domain/airAlerts';
import type { ProbabilityHit } from '../../domain/probabilityAlerts';
import type { SpreadHit } from '../../domain/spreadAlerts';
import { temperatureConfidenceOn } from '../../domain/calibration';
import { blendDaily } from '../../domain/dailyBlend';
import type { Massif } from '../../domain/massif';
import { summarizeDays } from '../../domain/forecastDrift';
import { dailyEnsemble, rainOutlook, temperatureSpaghetti } from '../../domain/ensemble';
import { MODEL_ORDER } from '../../domain/models';
import { detectPhenomena } from '../../domain/phenomena';
import { seaLevelOutlook, waveOutlook } from '../../domain/marine';
import { dayNormal } from '../../domain/normals';
import { rainCheck } from '../../domain/rainCheck';
import { recentPlacesToShow } from '../../domain/recentPlaces';
import { aerodromeObservation } from '../../domain/aerodromes';
import { stationCheck } from '../../domain/stationCheck';
import { stationTrace } from '../../domain/stationTrace';
import { leadScores } from '../../domain/leadScores';
import { yesterdayReview } from '../../domain/yesterdayReview';
import { leadHoursFrom, localIsoFromUtc } from '../../domain/time';
import type { ForecastBundle, Place } from '../../domain/types';
import { summarizeVigilance } from '../../domain/vigilance';
import { InstallPrompt } from '../components/InstallPrompt';
import { LazyBoundary } from '../components/LazyBoundary';
import { PlaceSearch } from '../components/PlaceSearch';
import { PlaceSwitcher } from '../components/PlaceSwitcher';
import { Settings } from '../components/Settings';
import { ShareButton } from '../components/ShareButton';
import { Tabs } from '../components/Tabs';
import type { TabItem } from '../components/Tabs';
import { ApkUpdateBanner } from '../components/ApkUpdateBanner';
import { UpdateBanner } from '../components/UpdateBanner';
import { WelcomeCards } from '../components/WelcomeCards';
import { avalancheView } from '../avalancheView';
import type { StationObsAccess } from '../stationObsView';
import { forecastFailureSentence } from '../failurePresentation';
import { formatCompact, formatLongDate } from '../format';
import { failureText } from '../lazyFailure';
import { FavouriteMark, PrintIcon, SettingsMark } from '../tabIcons';
import { ActionLabel } from '../components/ActionLabel';
import { DirectionContext } from '../directionContext';
import { part } from '../parts';
import { useAppliedReading } from '../hooks/useAppliedReading';
import { useAndroidBars } from '../hooks/useAndroidBars';
import { useAndroidLook } from '../hooks/useAndroidLook';
import { useAppliedDirection } from '../hooks/useAppliedDirection';
import { useAppliedTheme } from '../hooks/useAppliedTheme';
import { useCascadeView } from '../hooks/useCascadeView';
import { useConfidenceView } from '../hooks/useConfidenceView';
import { useBackgroundWatch } from '../hooks/useBackgroundWatch';
import { DaysIcon, HoursIcon, MapIcon, ModelsIcon, ReliabilityIcon, TodayIcon } from '../tabIcons';
import { useDataset } from '../hooks/useDataset';
import { useForecast } from '../hooks/useForecast';
import { useForecastDrift } from '../hooks/useForecastDrift';
import { useRainCalibration } from '../hooks/useRainCalibration';
import { useRefreshMirror } from '../hooks/useRefreshMirror';
import { useGeolocation } from '../hooks/useGeolocation';
import { useApkUpdate } from '../hooks/useApkUpdate';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useMassifLookup } from '../hooks/useMassifLookup';
import { useModelChoice } from '../hooks/useModelChoice';
import { usePreferences } from '../hooks/usePreferences';
import { useRecentPlaces } from '../hooks/useRecentPlaces';
import { useServiceWorkerUpdate } from '../hooks/useServiceWorkerUpdate';
import { useTerrain } from '../hooks/useTerrain';
import { useThemeColorMeta } from '../hooks/useThemeColorMeta';
import { useWelcomeCards } from '../hooks/useWelcomeCards';
import { TERRAIN_KIND_LABELS } from '../modelPresentation';
import { explainSelection } from '../selectionExplanation';
import { openSection } from '../sectionNav';
import { sharedModel, sharedPlaceSearch, sharedView } from '../sharedPlace';
import { startingPlace } from '../startingPlace';
import styles from './App.module.css';
import { PHENOMENA_HORIZON_HOURS, VIEW_KEYS } from './viewModel';
import type { ForecastViewModel, ViewKey } from './viewModel';

// Aucune vue n'est dans le paquet initial (initialPath.test.ts) : l'ecran d'accueil et l'en-tete n'en ont
// pas besoin, et les feuillets de la vue « Aujourd'hui » pesaient 22 ko gzip sur le chemin de chaque ouverture.
// Les vues sont chargees a la demande (et precachees par le service worker pour le hors ligne). Celle du jour
// est demandee des que le lieu est connu (effet plus bas), en meme temps que la prevision.
const loadTodayView = () => import('./TodayView').then((m) => ({ default: m.TodayView }));
const TodayView = lazy(loadTodayView);
const HoursView = lazy(() => import('./HoursView').then((m) => ({ default: m.HoursView })));
const DaysView = lazy(() => import('./DaysView').then((m) => ({ default: m.DaysView })));
const MapView = lazy(() => import('./MapView').then((m) => ({ default: m.MapView })));
const ModelsView = lazy(() => import('./ModelsView').then((m) => ({ default: m.ModelsView })));
const ReliabilityView = lazy(() =>
  import('./ReliabilityView').then((m) => ({ default: m.ReliabilityView })),
);

/** Aucune alerte franchie : reference stable pour la veille. */
const NO_HITS: readonly AlertHit[] = [];
const NO_SPREAD_HITS: readonly SpreadHit[] = [];
const NO_AIR_HITS: readonly AirHit[] = [];
const NO_PROBABILITY_HITS: readonly ProbabilityHit[] = [];

const TABS: readonly TabItem<ViewKey>[] = [
  { key: 'jour', label: 'Aujourd’hui', short: 'Auj.', icon: <TodayIcon /> },
  { key: 'heures', label: 'Heure par heure', short: 'Heures', icon: <HoursIcon /> },
  { key: 'jours', label: '15 jours', short: '15 j', icon: <DaysIcon /> },
  { key: 'carte', label: 'Cartes', short: 'Cartes', icon: <MapIcon /> },
  { key: 'modeles', label: 'Modèles', short: 'Modèles', icon: <ModelsIcon /> },
  { key: 'fiabilite', label: 'Fiabilité', short: 'Fiab.', icon: <ReliabilityIcon /> },
];

function examplePlace(
  name: string,
  latitude: number,
  longitude: number,
  elevation: number,
  admin: string,
): Place {
  return {
    id: `${latitude.toFixed(4)}:${longitude.toFixed(4)}`,
    name,
    latitude,
    longitude,
    elevation,
    admin,
    alias: null,
  };
}

/** Lieux d'exemple de l'ecran vide : un par type de terrain, pour voir la selection varier. */
const EXAMPLE_PLACES: readonly { readonly place: Place; readonly terrain: string }[] = [
  { place: examplePlace('Paris', 48.8566, 2.3522, 35, 'Paris'), terrain: 'grande ville' },
  {
    place: examplePlace('Chamonix-Mont-Blanc', 45.9237, 6.8694, 1035, 'Haute-Savoie'),
    terrain: 'montagne',
  },
  { place: examplePlace('Brest', 48.3904, -4.4861, 52, 'Finistère'), terrain: 'côte atlantique' },
  {
    place: examplePlace('Marseille', 43.2965, 5.3698, 12, 'Bouches-du-Rhône'),
    terrain: 'Méditerranée',
  },
  {
    place: examplePlace('Strasbourg', 48.5734, 7.7521, 142, 'Bas-Rhin'),
    terrain: 'plaine d’Alsace',
  },
];

const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function formatFetchedAt(epochMs: number): string {
  return dateTimeFormatter.format(new Date(epochMs)).replace(' ', ' à ').replace(':', 'h');
}

function initialView(): ViewKey {
  const requested = sharedView(window.location.search);
  return VIEW_KEYS.find((key) => key === requested) ?? 'jour';
}

function coordinates(place: Place): string {
  const lat = `${formatCompact(Math.abs(Math.round(place.latitude * 100) / 100))}° ${place.latitude >= 0 ? 'N' : 'S'}`;
  const lon = `${formatCompact(Math.abs(Math.round(place.longitude * 100) / 100))}° ${place.longitude >= 0 ? 'E' : 'O'}`;
  return `${lat}, ${lon}`;
}

export function App() {
  // L'adresse (lien partage, clic sur un widget) d'abord, puis le dernier lieu ouvert, puis le
  // premier favori : l'application ne s'ouvre sur la recherche que quand rien n'est connu.
  const [place, setPlace] = useState<Place | null>(() =>
    startingPlace(window.location.search, readLastPlace(), readPreferences().favourites),
  );
  const [view, setView] = useState<ViewKey>(initialView);
  // Le morceau de la vue du jour part des que le lieu est connu (ouverture sur le dernier lieu, choix d'un lieu),
  // en parallele de la prevision : il est la avant elle. Un echec est sans suite ici, la vue le dira a son tour.
  useEffect(() => {
    if (place !== null && view === 'jour') {
      loadTodayView().catch(() => undefined);
    }
  }, [place, view]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { updateAvailable, applyUpdate } = useServiceWorkerUpdate();
  const { available: installAvailable, promptInstall } = useInstallPrompt();
  const apkUpdate = useApkUpdate();
  const welcome = useWelcomeCards();
  const [installDismissed, setInstallDismissed] = useState(false);
  const preferences = usePreferences();
  // Le lieu ouvert est retenu : l'application rouvrira dessus.
  useEffect(() => {
    if (place !== null) {
      writeLastPlace(place);
    }
  }, [place]);
  const [preferred, setPreferred] = useModelChoice(place?.id ?? null);
  // Le rythme d'actualisation automatique : l'ecran ouvert relit la prevision a ce rythme, et ce qui tourne
  // sans la page (service worker, widgets Android, veille du navigateur) en est prevenu.
  const refreshHours = preferences.preferences.refresh.hours;
  useRefreshMirror(refreshHours);
  const forecastState = useForecast(place, refreshHours);
  const bundle = forecastState?.status === 'ready' ? forecastState.result.bundle : null;
  // Copie perimee servie hors ligne : le releve est relu des que le reseau revient.
  const forecastStale = forecastState?.status === 'ready' && forecastState.result.stale;
  useEffect(() => {
    if (!forecastStale) {
      return;
    }
    const refresh = () => setPlace((current) => (current === null ? current : { ...current }));
    window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  }, [forecastStale]);
  // Le lieu de la prevision peut porter une altitude plus juste (terrain
  // d'Open-Meteo quand la position n'en donnait pas) : c'est lui qui sert
  // au terrain et au choix de la station de reference.
  const resolvedPlace = bundle?.place ?? place;
  // Les lieux ouverts ces derniers temps se proposent sous la recherche ; celui de la prevision (avec son
  // altitude lue) remplace le lieu tel qu'on l'a demande.
  const recentPlaces = useRecentPlaces(resolvedPlace);
  const terrain = useTerrain(resolvedPlace);
  const geolocation = useGeolocation(setPlace);

  // Un point de carte ouvert : le titre du lieu prend le focus au rendu suivant. L'ancienne carte (et
  // son bouton) disparait avec le lieu, et un lecteur d'ecran ne dirait rien d'un lieu sans nom de commune.
  // La demande passe par un etat, pas par une reference : la fonction d'ouverture part dans le modele de
  // vue, qui se lit au rendu, et une reference ne se touche qu'en evenement ou en effet.
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  // Les cartes du premier lancement se referment : le bouton qui avait le focus disparait avec elles. Il va au
  // titre du lieu ; sans lieu (l'accueil de recherche), au contenu, pour que Tab reprenne ou la page commence.
  const focusContent = useCallback(() => {
    (titleRef.current ?? contentRef.current)?.focus();
  }, []);
  const [pointRequest, setPointRequest] = useState<{
    readonly id: string;
    readonly count: number;
  } | null>(null);
  const openPoint = useCallback((point: Place) => {
    setPointRequest((previous) => ({ id: point.id, count: (previous?.count ?? 0) + 1 }));
    setPlace(point);
  }, []);
  // Chaque demande ne donne le focus qu'une fois, quand le lieu ouvert est bien celui qu'elle nomme.
  const focusedRequest = useRef(0);
  useEffect(() => {
    if (
      pointRequest !== null &&
      pointRequest.count !== focusedRequest.current &&
      place?.id === pointRequest.id
    ) {
      focusedRequest.current = pointRequest.count;
      titleRef.current?.focus();
    }
  }, [place, pointRequest]);

  // La verification attend la prevision : elle a besoin de l'altitude
  // resolue pour retenir une station representative.
  const verification = useDataset(bundle === null ? null : `verification|${bundle.place.id}`, () =>
    // `bundle` est non nul des que la cle l'est.
    getVerifications((bundle as ForecastBundle).place, MODEL_ORDER),
  );
  const ensemble = useDataset(place === null ? null : `ensemble|${place.id}`, () =>
    getEnsemble(place as Place),
  );
  const airQuality = useDataset(place === null ? null : `air|${place.id}`, () =>
    getAirQuality(place as Place),
  );
  const nowcast = useDataset(place === null ? null : `nowcast|${place.id}`, () =>
    getNowcast(place as Place),
  );
  // Meme dependance que la verification : la station depend de l'altitude resolue.
  const station = useDataset(bundle === null ? null : `station|${bundle.place.id}`, () =>
    getStationReport((bundle as ForecastBundle).place, MODEL_ORDER),
  );
  // Le fichier du relais est national et identique pour tous les lieux : une seule lecture, la cle ne
  // change pas avec le lieu. Le choix de l'aerodrome se fait ici, la position ne quitte pas l'appareil.
  const aerodromes = useDataset(place === null ? null : 'observations', () =>
    getAerodromeReports(),
  );
  // Les vagues ne concernent que le littoral.
  const coastal = terrain?.kind === 'coastal';
  const marine = useDataset(place !== null && coastal ? `marine|${place.id}` : null, () =>
    getMarine(place as Place),
  );
  // Sol, neige et evapotranspiration : un feuillet pour tous les lieux, lu une fois par lieu (gardé trois heures).
  const soil = useDataset(place === null ? null : `soil|${place.id}`, () =>
    getSoil(place as Place),
  );
  // Les normales se demandent a l'altitude du lieu que la prevision a resolu, jamais au 0 m d'un lieu
  // ouvert sans altitude (lien sans `alt`, position, point de carte) : une normale au niveau de la
  // mer, gardee un mois, fausserait l'ecart annonce (6,5 degres par kilometre).
  const climate = useDataset(
    bundle === null ? null : `normals|${bundle.place.id}|${Math.round(bundle.place.elevation)}`,
    () => getClimate((bundle as ForecastBundle).place),
  );
  const vigilance = useDataset(place === null ? null : `vigilance|${place.id}`, () =>
    getVigilance(place as Place),
  );
  // Le bulletin d'avalanche : seulement pour un lieu en massif (retrouve par ses coordonnees, sur l'appareil),
  // et seulement avec la cle de l'utilisateur. Sans cle, rien n'est demande a Meteo-France. La cle change la
  // cle du jeu (par son empreinte, jamais par elle-meme) : une cle corrigee relit le bulletin.
  const massifLookup = useMassifLookup(resolvedPlace);
  const meteoFranceKey = preferences.preferences.apiKeys.meteofrance;
  const avalancheMassif = massifLookup.status === 'found' ? massifLookup.massif : null;
  const avalancheBulletin = useDataset(
    avalancheMassif !== null && meteoFranceKey !== null
      ? `avalanche|${avalancheMassif.id}|${apiKeyFingerprint(meteoFranceKey)}`
      : null,
    // Le massif et la cle sont non nuls des que la cle du jeu l'est.
    () => getAvalanche((avalancheMassif as Massif).id, meteoFranceKey as string),
  );
  // Le sol et la neige mesures a la station de Meteo-France la plus proche (K3b) : avec la cle de l'API
  // « Donnees d'observation » (celle des stations, ou a defaut celle du bulletin), et lus par le feuillet « Sol,
  // neige et eau » seulement quand il est ouvert. La cle reste dans la fermeture : ni le modele de vue ni le nom du
  // jeu ne la portent (son empreinte suffit a relire apres une correction).
  const apiKeys = preferences.preferences.apiKeys;
  const stationsKey = observationsApiKey(apiKeys);
  const stationObsAccess = useMemo<StationObsAccess>(
    () =>
      stationsKey === null
        ? { kind: 'no-key' }
        : {
            kind: 'key',
            fingerprint: apiKeyFingerprint(stationsKey),
            load: (target) => getStationObs(target, stationsKey),
          },
    [stationsKey],
  );

  const verifications = useMemo(
    () => (verification.status === 'ready' ? verification.value.verifications : []),
    [verification],
  );
  // Notes de 1 a 12 h : les prevues enregistrees par l'application, face aux
  // mesures de la station. Elles entrent dans la selection quand il y en a assez.
  const shortLead = useMemo(
    () =>
      station.status === 'ready'
        ? leadScores({
            snapshots: station.value.snapshots,
            records: station.value.records,
            now: new Date(),
          })
        : undefined,
    [station],
  );
  const cascade = useCascadeView(bundle, {
    terrain,
    verification: verifications,
    preferred,
    shortLead,
  });
  const confidence = useConfidenceView(bundle, terrain);

  // Le theme et la direction se posent sur <html> AVANT que les deux lecteurs de couleur (barres Android,
  // barre du navigateur) relisent le fond de la page : les effets tournent dans l'ordre des appels.
  useAppliedTheme(preferences.preferences.theme);
  useAppliedDirection(preferences.preferences.direction);
  useAndroidBars(preferences.preferences.theme, preferences.preferences.direction);
  useAndroidLook(preferences.preferences.theme, preferences.preferences.direction);
  useThemeColorMeta(preferences.preferences.theme, preferences.preferences.direction);
  useAppliedReading(preferences.preferences.display.quick);

  // Raccourci « Ma position » du manifeste : `?geo=1` localise au demarrage.
  const { locate } = geolocation;
  const [geoRequested] = useState(
    () => new URLSearchParams(window.location.search).get('geo') === '1',
  );
  useEffect(() => {
    if (geoRequested && place === null) {
      locate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule tentative au demarrage.
  }, [geoRequested]);

  // Un lien partage peut porter un modele (`?modele=`) : il est applique une
  // seule fois, a l'ouverture, comme un choix manuel que l'interface affiche.
  const [linkedModel] = useState(() => sharedModel(window.location.search));
  useEffect(() => {
    if (linkedModel !== null) {
      setPreferred(linkedModel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, a l'ouverture.
  }, []);

  const searchView = view === 'jour' ? undefined : view;
  useEffect(() => {
    if (place === null) {
      return;
    }
    const search = sharedPlaceSearch(place, searchView, preferred);
    if (window.location.search !== search) {
      window.history.replaceState(null, '', search);
    }
  }, [place, searchView, preferred]);

  const openSettings = useCallback(() => setSettingsOpen(true), []);

  const navigate = useCallback((next: ViewKey, sectionId?: string) => {
    if (sectionId !== undefined) {
      // Le feuillet demande s'ouvre, prend le focus et la page defile jusqu'a lui, y compris quand
      // l'onglet se charge a la demande (voir sectionNav) : pas de retour en haut de page.
      openSection(sectionId);
      setView(next);
      return;
    }
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const ensembleValue = ensemble.status === 'ready' ? ensemble.value : null;
  const climateValue = climate.status === 'ready' ? climate.value : null;
  const marineValue = marine.status === 'ready' ? marine.value : null;
  const ensembleDays = useMemo(
    () => (ensembleValue === null ? null : dailyEnsemble(ensembleValue)),
    [ensembleValue],
  );

  const vm = useMemo((): ForecastViewModel | null => {
    if (bundle === null || cascade === null) {
      return null;
    }
    const place = bundle.place;
    const now = new Date();
    const nowIso = localIsoFromUtc(now.getTime());
    const today = nowIso.slice(0, 10);
    const horizon = cascade.points.filter((point, index) => {
      const time = bundle.timeline[index];
      if (point === null || time === undefined) {
        return false;
      }
      const lead = leadHoursFrom(now, time);
      return lead >= -1 && lead <= PHENOMENA_HORIZON_HOURS;
    });
    return {
      place,
      terrain,
      bundle,
      cascade,
      confidence,
      days: blendDaily({ bundle, context: cascade.context, now, preferred }),
      ensembleDays: ensembleDays?.filter((day) => day.date >= today) ?? null,
      rainOutlook: ensembleValue === null ? null : rainOutlook({ ensemble: ensembleValue, now }),
      ensemble: ensembleValue,
      temperatureSpaghetti:
        ensembleValue === null ? null : temperatureSpaghetti({ ensemble: ensembleValue, now }),
      marine: coastal
        ? {
            state: marine,
            outlook: marineValue === null ? null : waveOutlook({ series: marineValue, now }),
            seaLevel: marineValue === null ? null : seaLevelOutlook({ series: marineValue, now }),
          }
        : null,
      todayNormal: climateValue === null ? null : dayNormal(climateValue, today.slice(5)),
      climate: climateValue,
      ensembleMembers: ensembleValue?.temperature.length ?? 0,
      ensembleState: ensemble.status,
      verification,
      airQuality,
      nowcast,
      soil,
      stationObs: stationObsAccess,
      aerodromeReports: aerodromes.status === 'ready' ? aerodromes.value : null,
      aerodrome:
        aerodromes.status === 'ready'
          ? aerodromeObservation({
              latitude: place.latitude,
              longitude: place.longitude,
              elevation: place.elevation,
              reports: aerodromes.value,
              now,
            })
          : null,
      station,
      stationCheck:
        station.status === 'ready'
          ? stationCheck({ records: station.value.records, models: station.value.models, now })
          : null,
      stationTrace:
        station.status === 'ready'
          ? stationTrace({ records: station.value.records, models: station.value.models, now })
          : null,
      rainCheck:
        station.status === 'ready' && cascade.activeModel !== null
          ? rainCheck({
              records: station.value.records,
              model: cascade.activeModel,
              hourly: bundle.series[cascade.activeModel]?.hourly ?? [],
              now,
            })
          : null,
      leadScores: shortLead ?? null,
      yesterday:
        station.status === 'ready'
          ? yesterdayReview({
              records: station.value.records,
              forecasts: station.value.previousDay,
              now,
            })
          : null,
      vigilance,
      vigilanceSummary:
        vigilance.status === 'ready' && vigilance.value.bulletin !== null
          ? summarizeVigilance(vigilance.value.bulletin, now)
          : null,
      avalanche: avalancheView(massifLookup, meteoFranceKey !== null, avalancheBulletin),
      episodes: detectPhenomena(horizon.filter((p) => p !== null)),
      explanation: explainSelection(cascade.rankingNow, cascade.activeModel, preferred),
      windUnit: preferences.preferences.units.wind,
      peakKwp: preferences.preferences.solar.peakKwp,
      slots: preferences.preferences.slots,
      setSlots: preferences.setSlotThresholds,
      now,
      today,
      currentHour: `${nowIso.slice(0, 13)}:00`,
      preferred,
      setPreferred,
      navigate,
      openSettings,
      favourites: preferences.preferences.favourites,
      openPlace: setPlace,
      openPoint,
      quick: preferences.preferences.display.quick,
      alertRules: preferences.preferences.alerts.filter((rule) => rule.placeId === place.id),
      alertHits: evaluateAlerts({
        rules: preferences.preferences.alerts,
        placeId: place.id,
        points: cascade.points.filter((point) => point !== null),
        now,
      }),
      spreadHits: evaluateSpreadAlerts({
        rules: preferences.preferences.alerts.filter((rule) => rule.placeId === place.id),
        bundle,
        now,
      }),
      // Sans ensemble charge, une regle en probabilite ne dit rien : jamais une part inventee.
      probabilityHits:
        ensembleValue === null
          ? NO_PROBABILITY_HITS
          : evaluateProbabilityAlerts({
              rules: preferences.preferences.alerts,
              placeId: place.id,
              ensemble: ensembleValue,
              now,
            }),
      airHits:
        airQuality.status === 'ready'
          ? evaluateAirAlerts({
              rules: preferences.preferences.alerts,
              placeId: place.id,
              air: airQuality.value,
              now,
            })
          : NO_AIR_HITS,
      addAlert: preferences.addAlert,
      toggleAlert: preferences.toggleAlert,
      removeAlert: preferences.removeAlert,
      pauseAlert: preferences.pauseAlert,
    };
  }, [
    terrain,
    bundle,
    cascade,
    shortLead,
    confidence,
    ensembleDays,
    ensembleValue,
    climateValue,
    marine,
    marineValue,
    coastal,
    ensemble.status,
    verification,
    airQuality,
    nowcast,
    soil,
    stationObsAccess,
    aerodromes,
    station,
    vigilance,
    massifLookup,
    meteoFranceKey,
    avalancheBulletin,
    openSettings,
    preferences.preferences.units.wind,
    preferences.preferences.solar.peakKwp,
    preferences.preferences.slots,
    preferences.setSlotThresholds,
    preferred,
    setPreferred,
    navigate,
    openPoint,
    preferences.preferences.favourites,
    preferences.preferences.alerts,
    preferences.preferences.display.quick,
    preferences.addAlert,
    preferences.toggleAlert,
    preferences.removeAlert,
    preferences.pauseAlert,
  ]);

  // Ce que la prevision a change depuis hier : gardee sur l'appareil, jamais envoyee.
  // Chaque jour garde aussi la confiance dite pour sa temperature : elle sert a l'auditer.
  const daySummaries = useMemo(
    () =>
      vm === null
        ? null
        : summarizeDays(vm.days, (date) =>
            temperatureConfidenceOn(date, vm.bundle.timeline, vm.confidence ?? []),
          ),
    [vm],
  );
  const drift = useForecastDrift(vm?.place.id ?? null, vm?.bundle.fetchedAt ?? null, daySummaries);
  // Les probabilites de pluie que l'ensemble annonce sont gardees a chaque lecture, puis tranchees
  // d'apres la station ou la reanalyse : la revision dit au bilan de se relire. La reanalyse attend la
  // lecture de la station (reussie ou non) du meme lieu : un jour mesure ne doit pas etre estime.
  const rainRevision = useRainCalibration({
    place,
    ensemble:
      ensemble.status === 'ready' && ensembleDays !== null
        ? { fetchedAt: ensemble.fetchedAt, days: ensembleDays }
        : null,
    stationReadFor:
      bundle !== null && (station.status === 'ready' || station.status === 'error')
        ? bundle.place.id
        : null,
  });

  const watch = useBackgroundWatch({
    place: bundle?.place ?? null,
    terrain,
    verification: verifications,
    preferred,
    favourites: preferences.preferences.favourites,
    rules: preferences.preferences.alerts,
    windUnit: preferences.preferences.units.wind,
    refreshHours,
    alertHits: vm?.alertHits ?? NO_HITS,
    spreadHits: vm?.spreadHits ?? NO_SPREAD_HITS,
    airHits: vm?.airHits ?? NO_AIR_HITS,
    vigilance:
      vm !== null &&
      vm.vigilanceSummary !== null &&
      vm.vigilance.status === 'ready' &&
      vm.vigilance.value.department !== null
        ? { department: vm.vigilance.value.department.code, summary: vm.vigilanceSummary }
        : null,
  });

  const isFavourite =
    place !== null && preferences.preferences.favourites.some((f) => f.id === place.id);
  const displayName = place === null ? null : (place.alias ?? place.name);
  const metaPlace = resolvedPlace ?? place;

  return (
    <DirectionContext.Provider value={preferences.preferences.direction}>
      <div className={styles.page} {...part('page')}>
        <a className={styles.skip} href="#contenu">
          Aller au relevé
        </a>
        {updateAvailable && <UpdateBanner onRefresh={applyUpdate} />}
        {!updateAvailable && installAvailable && !installDismissed && (
          <InstallPrompt
            onInstall={() => {
              void promptInstall();
            }}
            onDismiss={() => setInstallDismissed(true)}
          />
        )}
        {!settingsOpen &&
          apkUpdate.installed !== null &&
          apkUpdate.offer?.showBanner === true &&
          apkUpdate.offer.newer !== null && (
            <ApkUpdateBanner
              installed={apkUpdate.installed}
              newer={apkUpdate.offer.newer}
              onPostpone={() => {
                apkUpdate.postpone();
                // Le bandeau disparait avec le bouton qui avait le focus : il revient en haut du contenu.
                titleRef.current?.focus();
              }}
            />
          )}

        <header className={styles.masthead} {...part('masthead')}>
          <div className={styles.brand} {...part('brand')}>
            <img src="/icons/mark.svg" alt="" width={28} height={28} className={styles.mark} />
            <p className={styles.brandName}>
              Relevé <span className={styles.brandSub}>carnet météorologique</span>
            </p>
          </div>
          <div className={styles.actions} {...part('actions')}>
            <div className={styles.searchColumn} {...part('search')}>
              <PlaceSearch
                onSelect={setPlace}
                recents={recentPlacesToShow(
                  recentPlaces.recents,
                  preferences.preferences.favourites,
                  place?.id ?? null,
                )}
                onClearRecents={recentPlaces.clear}
              />
            </div>
            <div className={styles.buttons} {...part('buttons')}>
              {place !== null && (
                <button
                  type="button"
                  className={styles.iconButton}
                  {...part('action')}
                  data-action="favori"
                  aria-pressed={isFavourite}
                  // Le lieu de la prevision, pas celui demande : un lieu ouvert sans altitude (position,
                  // lien partage, point de carte) est a 0 m jusqu'a la reponse du modele, qui lit la vraie.
                  onClick={() =>
                    isFavourite
                      ? preferences.removeFavourite(place.id)
                      : preferences.addFavourite(bundle?.place ?? place)
                  }
                  aria-label={isFavourite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                  title={isFavourite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                >
                  <FavouriteMark filled={isFavourite} />
                  <ActionLabel>Favori</ActionLabel>
                </button>
              )}
              {place !== null && (
                <ShareButton
                  className={styles.iconButton}
                  title={place.alias ?? place.name}
                  headerAction="Partager"
                  url={`${window.location.origin}${window.location.pathname}${sharedPlaceSearch(place, searchView, preferred)}`}
                />
              )}
              {place !== null && (
                <button
                  type="button"
                  className={styles.iconButton}
                  {...part('action')}
                  data-action="imprimer"
                  onClick={() => window.print()}
                  aria-label="Imprimer le relevé"
                  title="Imprimer le relevé"
                >
                  <PrintIcon />
                  <ActionLabel>Imprimer</ActionLabel>
                </button>
              )}
              <button
                type="button"
                className={styles.iconButton}
                {...part('action')}
                data-action="reglages"
                onClick={() => setSettingsOpen((open) => !open)}
                aria-label="Réglages"
                aria-expanded={settingsOpen}
                title="Réglages"
              >
                <SettingsMark />
                <ActionLabel>Réglages</ActionLabel>
              </button>
            </div>
          </div>
          {place !== null && (
            <div className={styles.placeBlock} {...part('place')}>
              <h1 ref={titleRef} tabIndex={-1} className={styles.placeName} {...part('place-name')}>
                {displayName}
              </h1>
              <p className={styles.placeMeta} {...part('place-meta')}>
                {[
                  place.admin,
                  metaPlace === null ? null : `${Math.round(metaPlace.elevation)} m`,
                  terrain !== null ? TERRAIN_KIND_LABELS[terrain.kind] : null,
                  coordinates(place),
                ]
                  .filter((value): value is string => value !== null)
                  .join(' · ')}
              </p>
              {vm !== null && (
                <p className={styles.printOnly}>
                  Feuille de registre, imprimée le {formatLongDate(vm.today)}. Les valeurs sont des
                  prévisions ou des estimations, jamais des mesures, sauf celles attribuées à une
                  station.
                </p>
              )}
              {bundle !== null && (
                <p className={styles.dateline} {...part('dateline')}>
                  Relevé du {formatLongDate(localIsoFromUtc(bundle.fetchedAt))}
                </p>
              )}
            </div>
          )}
        </header>

        {settingsOpen && (
          <Settings
            preferences={preferences.preferences}
            onSetWindUnit={preferences.setWindUnit}
            onSetTheme={preferences.setTheme}
            onSetDirection={preferences.setDirection}
            onSetQuickReading={preferences.setQuickReading}
            onSetRefreshHours={preferences.setRefreshHours}
            onRestored={() => window.location.reload()}
            onSetPeakKwp={preferences.setPeakKwp}
            onSetMeteoFranceKey={preferences.setMeteoFranceKey}
            onSetMeteoFranceObservationsKey={preferences.setMeteoFranceObservationsKey}
            onPurge={async () => {
              await preferences.purgeLocalData();
              // Comme au premier lancement : les cartes d'explication reviennent.
              welcome.reset();
            }}
            onClose={() => setSettingsOpen(false)}
            watch={watch}
            apkUpdate={apkUpdate}
          />
        )}

        {!settingsOpen && place !== null && (
          <Tabs
            items={TABS}
            active={view}
            onChange={setView}
            label="Sections du relevé"
            idPrefix="releve"
          />
        )}

        {!settingsOpen && (
          <main
            id="contenu"
            ref={contentRef}
            tabIndex={-1}
            className={styles.main}
            {...part('main')}
            // La vue montree : l'echelle agrandie de la lecture rapide ne vaut que pour l'accueil (tokens.css).
            data-vue={place === null ? 'accueil' : view}
          >
            {/* L'accueil seulement : l'accueil de recherche, ou l'onglet Aujourd'hui d'un lieu. */}
            {(place === null || view === 'jour') && (
              <WelcomeCards
                cards={welcome.cards}
                onClose={welcome.close}
                onCloseAll={welcome.closeAll}
                onAllClosed={focusContent}
              />
            )}
            {place === null && (
              <div className={styles.emptyState}>
                <p className={styles.emptyTitle}>Aucun lieu au carnet.</p>
                <p>
                  Cherchez une commune de France métropolitaine, ou utilisez votre position, pour
                  ouvrir son relevé : le meilleur modèle y est choisi automatiquement, et justifié.
                </p>
                {geolocation.isSupported && (
                  <button
                    type="button"
                    className={styles.primaryAction}
                    onClick={geolocation.locate}
                    disabled={geolocation.state.status === 'loading'}
                  >
                    Utiliser ma position
                  </button>
                )}
                {geolocation.state.status === 'error' && (
                  <p role="alert">{geolocation.state.message}</p>
                )}
                <ol className={styles.howto} aria-label="Comment lire ce carnet">
                  <li>
                    Plusieurs modèles de prévision sont comparés ; celui qui convient le mieux au
                    lieu est choisi, et le choix est justifié.
                  </li>
                  <li>
                    Chaque valeur dit d’où elle vient : prévision d’un modèle nommé, estimation, ou
                    mesure d’une station.
                  </li>
                  <li>
                    Les modèles sont notés contre les mesures des stations voisines. La veille en
                    arrière-plan, facultative, se règle dans les réglages.
                  </li>
                </ol>
                <div className={styles.examples}>
                  <p className="note">
                    Ou ouvrir un lieu d’exemple, chacun sur un terrain différent :
                  </p>
                  <ul>
                    {EXAMPLE_PLACES.map((example) => (
                      <li key={example.place.id}>
                        <button
                          type="button"
                          aria-label={`${example.place.name}, ${example.terrain}`}
                          onClick={() => setPlace(example.place)}
                        >
                          {example.place.name}
                          <span>{example.terrain}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {place !== null && forecastState?.status === 'loading' && (
              <div
                className={styles.loading}
                role="status"
                aria-busy="true"
                aria-label="Chargement de la prévision"
              >
                <div className={styles.skeleton} />
                <div className={styles.skeletonShort} />
                <p className="note">Interrogation de sept modèles de prévision…</p>
              </div>
            )}

            {place !== null && forecastState?.status === 'error' && (
              <div className={styles.errorState} role="alert">
                <p className={styles.emptyTitle}>Prévision indisponible.</p>
                <p>{forecastFailureSentence(forecastState.failure, forecastState.failedAt)}</p>
                <button type="button" onClick={() => setPlace({ ...place })}>
                  Réessayer
                </button>
              </div>
            )}

            {vm !== null && forecastState?.status === 'ready' && (
              <>
                {forecastState.result.stale && (
                  <p className={styles.staleBanner}>
                    Hors ligne · Relevé du {formatFetchedAt(vm.bundle.fetchedAt)}, se met à jour dès
                    que le réseau revient
                  </p>
                )}
                <div
                  role="tabpanel"
                  id={`releve-panel-${view}`}
                  aria-labelledby={`releve-tab-${view}`}
                  className={styles.panel}
                >
                  <LazyBoundary
                    key={view}
                    failure={failureText('Cet onglet')}
                    fallback={
                      <div
                        className={styles.loading}
                        role="status"
                        aria-busy="true"
                        aria-label="Chargement"
                      >
                        <div className={styles.skeleton} />
                      </div>
                    }
                  >
                    {view === 'jour' && <TodayView vm={vm} />}
                    {view === 'heures' && <HoursView vm={vm} />}
                    {view === 'jours' && <DaysView vm={vm} drift={drift} />}
                    {view === 'carte' && <MapView vm={vm} />}
                    {view === 'modeles' && <ModelsView vm={vm} />}
                    {view === 'fiabilite' && (
                      <ReliabilityView vm={vm} rainRevision={rainRevision} />
                    )}
                  </LazyBoundary>
                </div>
              </>
            )}
          </main>
        )}

        {!settingsOpen && (
          <PlaceSwitcher
            favourites={preferences.preferences.favourites}
            activePlaceId={place?.id ?? null}
            onSelect={setPlace}
            onReorder={preferences.reorderFavourites}
            onRemove={preferences.removeFavourite}
            onRename={preferences.setAlias}
          />
        )}

        <footer className={styles.footer} {...part('footer')}>
          <p>
            Prévisions Open-Meteo (Météo-France, DWD, ECMWF, NOAA), observations Meteostat,
            réanalyse ERA5 et qualité de l’air Copernicus, radar RainViewer, éclairs EUMETSAT, fonds
            OpenStreetMap.
          </p>
          <p>
            <a href="/lire.html">Comment lire Relevé</a>
            {' · '}
            <a href="/sources.html">Sources, licences et méthode</a>
            {' · '}
            <a href="/accessibilite.html">Accessibilité</a>
            {' · '}
            <a href="/confidentialite.html">Confidentialité</a>
          </p>
        </footer>
      </div>
    </DirectionContext.Provider>
  );
}
