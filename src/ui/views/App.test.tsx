import { climateBody } from '../../../tests/fixtures/climate';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../tests/msw';
import { deleteDbForTests } from '../../data/cache/db';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { readDiagnostics } from '../../data/cache/diagnostics';
import { resetMemoryForecastStore } from '../../data/cache/forecastStore';
import { resetMemoryGeocodingStore } from '../../data/cache/geocodingStore';
import { clearModelChoices } from '../../data/cache/modelChoice';
import {
  readLastPlace,
  resetMemoryLastPlaceForTests,
  writeLastPlace,
} from '../../data/cache/lastPlace';
import {
  defaultPreferences,
  readPreferences,
  resetMemoryPreferencesForTests,
  writePreferences,
} from '../../data/cache/preferences';
import { recordOutlook } from '../../data/cache/outlookStore';
import { loadRainRecords, recordRainAnnouncements } from '../../data/cache/rainCalibrationStore';
import { recordSnapshot } from '../../data/cache/snapshotStore';
import type { ForecastSnapshot } from '../../domain/leadScores';
import type { LocalIsoHour } from '../../domain/types';
import { resetDepartmentsForTests, resetStationsForTests } from '../../data/repository';
import departments from '../../../public/data/departements-fr.json';
import massifsJson from '../../../public/data/massifs-bra.json';
import apiMontBlancRaw from '../../../tests/fixtures/live/avalanche-bra-api-mont-blanc.xml?raw';
import airQualityRaw from '../../../tests/fixtures/live/air-quality-lyon.json?raw';
import archiveRaw from '../../../tests/fixtures/live/archive-lyon.json?raw';
import ensembleRaw from '../../../tests/fixtures/live/ensemble-lyon.json?raw';
import forecastRaw from '../../../tests/fixtures/live/forecast-lyon.json?raw';
import geocodingRaw from '../../../tests/fixtures/live/geocoding-lyon.json?raw';
import gridRaw from '../../../tests/fixtures/live/grid-lyon-arome.json?raw';
import meteostatDataUrl from '../../../tests/fixtures/live/meteostat-07480-2026.csv.gz?inline';
import nowcastRaw from '../../../tests/fixtures/live/nowcast-lyon.json?raw';
import hubeauProbeRaw from '../../../tests/fixtures/live/hubeau-probe-lyon.json?raw';
import hubeauPerracheRaw from '../../../tests/fixtures/live/hubeau-series-rhone-perrache.json?raw';
import hubeauSaoneRaw from '../../../tests/fixtures/live/hubeau-series-saone-lyon.json?raw';
import hubeauYzeronRaw from '../../../tests/fixtures/live/hubeau-series-yzeron.json?raw';
import hubeauStationsRaw from '../../../tests/fixtures/live/hubeau-stations-lyon.json?raw';
import previousRunsRaw from '../../../tests/fixtures/live/previous-runs-bron.json?raw';
import relayFrance from '../../../tests/fixtures/live/relay-france.json';
import releaseRaw from '../../../tests/fixtures/live/github-release-apk-latest.json?raw';
import { shiftedRelay } from '../../../tests/fixtures/relay';
import { withGustsAndSnow } from '../../../tests/fixtures/gridExtras';
import type { RawGridPoint } from '../../../tests/fixtures/gridExtras';
import { shiftedObservations, withoutStations } from '../../../tests/fixtures/river';
import { soilResponse } from '../../../tests/fixtures/soil';
import type { SoilFixtureOptions } from '../../../tests/fixtures/soil';
import { shiftedAvalancheXml } from '../../../tests/fixtures/avalanche';
import { rhoneBulletin } from '../../../tests/fixtures/vigilance';
import { vigilanceHandlers } from '../../../tests/vigilanceMsw';
import { stationPointPayload } from '../../../tests/fixtures/stationPoint';
import { readPostponedApk } from '../../data/cache/apkUpdatePostponed';
import { readWelcomeClosed, writeWelcomeClosed } from '../../data/cache/welcomeClosed';
import { APK_DOWNLOAD_URL, APK_RELEASE_URL } from '../../data/clients/apkRelease';
import { AVALANCHE_API_URL } from '../../data/clients/avalanche';
import { buildStationListUrl } from '../../data/clients/stationObs';
import {
  ALL_SENSORS,
  FIXTURE_STATIONS,
  hourlyJson,
  stationListCsv,
} from '../../../tests/fixtures/stationObs';
import { OBSERVATIONS_URL } from '../../data/clients/observations';
import { WELCOME_CALCULATED, WELCOME_CARDS, WELCOME_TITLE } from '../welcomePresentation';
import { App } from './App';

/*
 * Parcours complet sur de vraies reponses (Lyon, 28 septembre 2026 a
 * 13h27 UTC, tests/fixtures/live/), date systeme figee au meme instant :
 * seule la date est simulee, les minuteries restent reelles pour MSW et
 * user-event.
 */

const FIXTURE_NOW = new Date('2026-09-28T13:27:00Z');

function live(raw: string): Record<string, unknown> {
  return JSON.parse(raw) as Record<string, unknown>;
}

/** Octets du fichier gzip, importe par Vite en URL de donnees base64. */
function meteostatBytes(): ArrayBuffer {
  const base64 = meteostatDataUrl.slice(meteostatDataUrl.indexOf(',') + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer;
}

const HUBEAU_STATIONS_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations';
const HUBEAU_OBSERVATIONS_URL = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr';

/** La serie de chaque station de la capture, lue par son code (la capture de l'Yzeron est celle de Craponne). */
const HUBEAU_SERIES: Readonly<Record<string, string>> = {
  U472002001: hubeauSaoneRaw,
  V300002002: hubeauPerracheRaw,
  V301502002: hubeauYzeronRaw,
};

/** Hub'Eau (Lyon, 29 decembre 2026), dates decalees pour que la derniere mesure ait `ageMinutes` minutes. */
function hubeauHandlers(requests: string[], ageMinutes = 30, silent: readonly string[] = []) {
  const at = FIXTURE_NOW.getTime();
  return [
    http.get(HUBEAU_STATIONS_URL, ({ request }) => {
      requests.push(request.url);
      return HttpResponse.json(live(hubeauStationsRaw));
    }),
    http.get(HUBEAU_OBSERVATIONS_URL, ({ request }) => {
      requests.push(request.url);
      const code = new URL(request.url).searchParams.get('code_entite') ?? '';
      const raw = code.includes(',') ? hubeauProbeRaw : (HUBEAU_SERIES[code] ?? '{"data":[]}');
      return HttpResponse.json(
        shiftedObservations(withoutStations(live(raw), silent), at, ageMinutes),
      );
    }),
  ];
}

function liveHandlers(
  options: {
    failForecast?: boolean;
    failVerification?: boolean;
    relay?: object;
    soil?: SoilFixtureOptions | 'rate_limited';
  } = {},
) {
  return [
    http.get('https://geocoding-api.open-meteo.com/v1/search', () =>
      HttpResponse.json(live(geocodingRaw)),
    ),
    http.get('https://api.open-meteo.com/v1/forecast', ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (params.has('minutely_15')) {
        return HttpResponse.json(live(nowcastRaw));
      }
      if (params.get('latitude')?.includes(',') === true) {
        return HttpResponse.json(JSON.parse(gridRaw) as unknown[]);
      }
      // Sol, neige et ET0 d'ICON : la seule requete qui demande les profondeurs du sol.
      if (params.get('hourly')?.includes('soil_temperature') === true) {
        return options.soil === 'rate_limited'
          ? new HttpResponse(null, { status: 429 })
          : HttpResponse.json(soilResponse(options.soil));
      }
      // Modeles au point de la station (controle au dernier releve).
      if (params.has('past_hours')) {
        return HttpResponse.json(stationPointPayload());
      }
      return options.failForecast === true
        ? HttpResponse.error()
        : HttpResponse.json(live(forecastRaw));
    }),
    http.get('https://ensemble-api.open-meteo.com/v1/ensemble', () =>
      HttpResponse.json(live(ensembleRaw)),
    ),
    http.get('https://previous-runs-api.open-meteo.com/v1/forecast', () =>
      options.failVerification === true
        ? new HttpResponse(null, { status: 429 })
        : HttpResponse.json(live(previousRunsRaw)),
    ),
    http.get('https://archive-api.open-meteo.com/v1/archive', ({ request }) =>
      // Les normales demandent des series quotidiennes ; la verification, des heures.
      new URL(request.url).searchParams.has('daily')
        ? HttpResponse.json(climateBody())
        : HttpResponse.json(live(archiveRaw)),
    ),
    http.get('https://air-quality-api.open-meteo.com/v1/air-quality', () =>
      HttpResponse.json(live(airQualityRaw)),
    ),
    http.get('https://data.meteostat.net/hourly/:year/:station', () =>
      HttpResponse.arrayBuffer(meteostatBytes(), {
        headers: { 'Content-Type': 'application/gzip' },
      }),
    ),
    ...vigilanceHandlers(rhoneBulletin()),
    // Par defaut le relais des observations n'est pas publie (l'etat des lieux avant la premiere
    // publication) ; les tests de l'aerodrome lui donnent un fichier.
    http.get(OBSERVATIONS_URL, () =>
      options.relay === undefined
        ? new HttpResponse(null, { status: 404 })
        : HttpResponse.json(options.relay),
    ),
    http.get('*/data/departements-fr.json', () => HttpResponse.json(departments)),
    http.get('*/data/stations-fr.json', () =>
      HttpResponse.json([
        { id: '07480', name: 'Lyon / Bron', latitude: 45.7167, longitude: 4.95, elevation: 200 },
      ]),
    ),
  ];
}

async function openLyon() {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByLabelText('Chercher une commune'), 'Lyon');
  await user.click(await screen.findByRole('button', { name: 'Lyon, Rhône' }));
  return user;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(FIXTURE_NOW);
  await deleteDbForTests();
  resetMemoryForecastStore();
  resetMemoryGeocodingStore();
  resetMemoryDatasetStore();
  resetStationsForTests();
  resetDepartmentsForTests();
  clearModelChoices();
  localStorage.clear();
  resetMemoryPreferencesForTests();
  resetMemoryLastPlaceForTests();
  // Les cartes du premier lancement sont deja fermees : chaque essai porte sur son sujet. Le bloc « premier
  // lancement » les rouvre.
  writeWelcomeClosed(WELCOME_CARDS.map((card) => card.id));
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
});

// Parcours complets, vues chargees a la demande : delai large sous charge.
describe('App', { timeout: 30000 }, () => {
  it("invite a chercher un lieu quand aucun lieu n'est selectionne", () => {
    render(<App />);
    expect(screen.getByText('Aucun lieu au carnet.')).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('retient le lieu ouvert et le rouvre au lancement suivant, sans adresse', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    await openLyon();
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyon' })).toBeInTheDocument();
    expect(readLastPlace()?.name).toBe('Lyon');

    // L'application est relancee : plus d'adresse, plus d'etat, seul le stockage reste.
    cleanup();
    window.history.replaceState(null, '', '/');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyon' })).toBeInTheDocument();
    expect(screen.queryByText('Aucun lieu au carnet.')).not.toBeInTheDocument();
  });

  it('ouvre le premier favori quand aucun lieu n a encore ete ouvert', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    const lyon = {
      id: '45.7578:4.8320',
      name: 'Lyon',
      latitude: 45.7578,
      longitude: 4.832,
      elevation: 170,
      admin: 'Rhône',
      alias: null,
    };
    writePreferences({ ...defaultPreferences(), favourites: [lyon] });
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyon' })).toBeInTheDocument();
  });

  it('laisse l adresse l emporter sur le dernier lieu : lien partage, clic sur un widget', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    writeLastPlace({
      id: '48.8566:2.3522',
      name: 'Paris',
      latitude: 48.8566,
      longitude: 2.3522,
      elevation: 35,
      admin: 'Paris',
      alias: null,
    });
    window.history.replaceState(null, '', '/?lat=45.7578&lon=4.832&nom=Lyon&alt=170');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyon' })).toBeInTheDocument();
    // Et le lieu de l'adresse devient le dernier lieu.
    expect(readLastPlace()?.name).toBe('Lyon');
  });

  it('explique en trois lignes, avant tout lieu, d ou vient chaque valeur', () => {
    render(<App />);
    const guide = screen.getByRole('list', { name: 'Comment lire ce carnet' });
    const items = within(guide).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('celui qui convient le mieux au lieu est choisi');
    expect(items[1]).toHaveTextContent('d’où elle vient');
    expect(items[2]).toHaveTextContent('veille en arrière-plan');
  });

  it("ouvre directement le releve d'un lieu d'exemple", async () => {
    server.use(...liveHandlers());
    const user = userEvent.setup();
    render(<App />);

    const examples = ['Paris', 'Chamonix-Mont-Blanc', 'Brest', 'Marseille', 'Strasbourg'];
    for (const name of examples) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}, `) })).toBeInTheDocument();
    }

    await user.click(screen.getByRole('button', { name: 'Chamonix-Mont-Blanc, montagne' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chamonix-Mont-Blanc' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Aucun lieu au carnet.')).not.toBeInTheDocument();
  });

  it('ouvre le releve du lieu choisi, avec le modele retenu et sa justification', async () => {
    // Sans mesure locale, le choix tient a la maille seule : AROME, a coup sur.
    server.use(...liveHandlers({ failVerification: true }));
    await openLyon();

    expect(await screen.findByRole('heading', { level: 1, name: 'Lyon' })).toBeInTheDocument();
    const stamp = await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    expect(stamp.parentElement).toHaveTextContent('AROME');
    expect(screen.getByText(/AROME retenu pour ce lieu et cette échéance/)).toBeInTheDocument();
    // AROME 1,3 km ne fournit ni nebulosite ni pression : completees et nommees.
    expect(screen.getByText(/Complété, faute de donnée chez AROME/)).toBeInTheDocument();
    expect(window.location.search).toContain('nom=Lyon');
    // Meilleur creneau : les heures, et le modele qui les fournit.
    expect(
      screen.getByRole('heading', { name: 'Sortir sans pluie' }).closest('section'),
    ).toHaveTextContent(/Sec jusqu’à la nuit, de \d+h à 20h, selon AROME\./);
    // Lyon est en plaine et sans neige annoncee : pas de vue montagne.
    expect(
      screen.queryByRole('heading', { name: 'Neige et isotherme 0 °C' }),
    ).not.toBeInTheDocument();
    // Bulletin : le modele, sa valeur, l'ecart chiffre des autres et la confiance.
    // (« Quand ? » redit un bulletin pour une autre heure : on cherche celui de « Maintenant ».)
    const now = screen.getByText('Maintenant', { selector: 'p' }).closest('section');
    expect(now).not.toBeNull();
    expect(
      within(now as HTMLElement).getByText(
        /^AROME prévoit \d+\s°C\. Les \d autres modèles s’en écartent de .*\s: confiance /,
      ),
    ).toBeInTheDocument();
  });

  it('propose le bulletin à une autre heure sous « Maintenant », avec le modèle retenu à ce moment-là', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const when = screen
      .getByRole('heading', { name: 'Le bulletin à l’heure de votre choix' })
      .closest('section') as HTMLElement;
    // Les pastilles proposent les heures des trois jours qui viennent ; la premiere est deja lue.
    const chips = within(
      within(when).getByRole('group', { name: 'Heures proposées' }),
    ).getAllByRole('button');
    expect(chips.length).toBeGreaterThan(3);
    expect(chips.filter((chip) => chip.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    expect(within(when).getByRole('status')).toHaveTextContent(/AROME prévoit \d+\s°C\./);
    // Un appui sur une autre pastille change l'heure lue, sans attendre.
    const other = chips.find((chip) => chip.getAttribute('aria-pressed') === 'false');
    expect(other).toBeDefined();
    await userEvent.click(other as HTMLElement);
    expect(other).toHaveAttribute('aria-pressed', 'true');
    expect(within(when).getByRole('status')).toHaveTextContent(
      new RegExp(`^${(other as HTMLElement).textContent}`),
    );
    // Le curseur couvre les 72 prochaines heures.
    expect(within(when).getByRole('slider')).toHaveAttribute('max', '72');
  });

  it('propose de noter ce que l’on voit dehors, garde ce que les modèles prévoyaient, et se laisse annuler', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const bar = screen
      .getByRole('heading', { name: 'Qu’y a-t-il dehors ?' })
      .closest('section') as HTMLElement;
    const group = within(bar).getByRole('group', { name: 'Ce que vous voyez dehors' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Il pleut', 'Sec', 'Brouillard', 'Neige']);
    await userEvent.click(within(group).getByRole('button', { name: 'Il pleut' }));
    // La confirmation dit ce que chaque modele prevoyait pour l'heure, nomme.
    const status = within(bar).getByRole('status');
    expect(status).toHaveTextContent(/^Noté\s: il pleut\./);
    expect(status).toHaveTextContent(/AROME\s: /);
    // Le geste est garde sur l'appareil ; « Annuler » le retire.
    expect(JSON.parse(localStorage.getItem('meteo-fr:quick-observations') ?? '[]')).toHaveLength(1);
    await userEvent.click(within(bar).getByRole('button', { name: 'Annuler' }));
    expect(JSON.parse(localStorage.getItem('meteo-fr:quick-observations') ?? '[]')).toHaveLength(0);
  });

  it("affiche un etat d'erreur avec une action de reprise quand la prevision echoue", async () => {
    server.use(...liveHandlers({ failForecast: true }));
    await openLyon();

    expect(
      await screen.findByText('Prévision indisponible.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    // Une panne n'est pas un quota : rien n'est dit du quota.
    expect(screen.queryByText(/quota/)).not.toBeInTheDocument();
  });

  it('dit le quota atteint et l heure de reprise, sans parler de panne de connexion', async () => {
    server.use(
      http.get(
        'https://api.open-meteo.com/v1/forecast',
        () => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '2100' } }),
      ),
      ...liveHandlers(),
    );
    await openLyon();

    // 15 h 27 locales, plus 35 minutes annoncees par le serveur.
    expect(
      await screen.findByText(
        /Le quota gratuit d’Open-Meteo est atteint\. Réessayez vers 16h02/,
        {},
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Vérifiez la connexion/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it('rafraichit tout seul le releve hors ligne des que le reseau revient', async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    cleanup();

    // Trois jours plus tard, sans reseau : la copie perimee est servie, dite hors ligne.
    vi.setSystemTime(new Date(FIXTURE_NOW.getTime() + 3 * 24 * 60 * 60 * 1000));
    server.use(...liveHandlers({ failForecast: true }));
    render(<App />);
    expect(
      await screen.findByText(/Hors ligne · Relevé du/, {}, { timeout: 6000 }),
    ).toHaveTextContent('se met à jour dès que le réseau revient');

    // Le reseau revient : le releve est relu, sans geste de l'utilisateur.
    server.use(...liveHandlers());
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(
      () => expect(screen.queryByText(/Hors ligne · Relevé du/)).not.toBeInTheDocument(),
      {
        timeout: 6000,
      },
    );
  }, 30000);

  it('navigue entre les onglets et memorise la vue dans l URL', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: '15 jours' }));
    expect(screen.getByRole('tab', { name: '15 jours' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Ce que dit l’ensemble ECMWF')).toBeInTheDocument();
    // Cumul hebdomadaire, avec les modeles qui le donnent.
    expect(screen.getByText(/Cumul de pluie prévu, aujourd’hui compris/)).toHaveTextContent(
      /\d+(,\d)? mm sur 7 jours, selon .+\./,
    );
    expect(window.location.search).toContain('vue=jours');

    // Fleche droite : onglet suivant, motif ARIA des onglets.
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Cartes' })).toHaveAttribute('aria-selected', 'true');
  });

  it('enregistre en CSV ce que montrent les heures et les jours : mêmes lignes, attribution, provenance', async () => {
    server.use(...liveHandlers());
    // Le « téléchargement » : un lien éphémère vers le fichier, cliqué. On garde le fichier qu'il aurait écrit.
    const written: File[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (file: File) => {
        written.push(file);
        return 'blob:fichier';
      },
    });
    // Laissé défini : le lien est libéré 10 s plus tard, et cette minuterie peut tomber dans un autre essai.
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const readText = (file: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });
    /** Les lignes de données (hors commentaires et hors en-tête) d'un fichier CSV. */
    const dataRows = (text: string) =>
      text
        .split('\r\n')
        .filter((line) => line !== '' && !line.startsWith('#'))
        .slice(1);
    try {
      const user = await openLyon();
      await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

      // Les heures : deux tableaux, chacun avec son bouton.
      await user.click(screen.getByRole('tab', { name: 'Heure par heure' }));
      const strip = await screen.findByRole('region', {
        name: 'Prévision heure par heure sur 72 heures',
      });
      const shownHours = within(strip)
        .getAllByRole('columnheader')
        .filter((cell) => cell.getAttribute('scope') === 'col').length;
      expect(shownHours).toBeGreaterThan(24);
      await user.click(
        screen.getByRole('button', { name: 'Enregistrer en CSV : relevé horaire sur 72 heures' }),
      );
      await waitFor(() => expect(written).toHaveLength(1));
      const hourlyFile = written[0] as File;
      expect(hourlyFile.name).toBe('releve-horaire-lyon-2026-09-28.csv');
      expect(hourlyFile.type).toBe('text/csv');
      const hourly = await readText(hourlyFile);
      // Le fichier dit d'où viennent les données avant de les donner.
      expect(hourly.indexOf('Open-Meteo.com (https://open-meteo.com/)')).toBeGreaterThan(-1);
      expect(hourly.indexOf('Open-Meteo.com')).toBeLessThan(hourly.indexOf('heure,temps,'));
      expect(hourly).toContain('# Lieu : Lyon (');
      // Autant de lignes que de colonnes à l'écran : le fichier dit ce que l'écran montre.
      expect(dataRows(hourly)).toHaveLength(shownHours);
      // Chaque ligne nomme son modèle et la provenance de sa température.
      for (const row of dataRows(hourly)) {
        const cells = row.split(',');
        expect(cells[9]).toMatch(/^(AROME|AROME France|ARPEGE|ICON-D2|ICON-EU|ECMWF IFS|GFS)$/u);
        expect(cells[11]).toBe('forecast');
      }
      expect(click).toHaveBeenCalledTimes(1);

      // Le second tableau de l'onglet : un autre bouton, un autre fichier, au pas de 3 heures.
      await user.click(
        screen.getByRole('button', {
          name: 'Enregistrer en CSV : prévision de 3 à 10 jours, pas de 3 heures',
        }),
      );
      await waitFor(() => expect(written).toHaveLength(2));
      expect((written[1] as File).name).toBe('releve-3-heures-lyon-2026-09-28.csv');
      expect(await readText(written[1] as File)).toContain(
        "# Pluie : celle de l'heure indiquée (pas un cumul sur 3 heures)",
      );

      // Les jours : un bouton, un fichier, une ligne par jour de la liste.
      await user.click(screen.getByRole('tab', { name: '15 jours' }));
      const list = (await screen.findByText(/jours, modèle retenu chaque jour/)).closest('section');
      expect(list).not.toBeNull();
      const shownDays = within(list as HTMLElement).getAllByRole('listitem').length;
      await user.click(
        screen.getByRole('button', {
          name: `Enregistrer en CSV : prévision jour par jour sur ${shownDays} jours`,
        }),
      );
      await waitFor(() => expect(written).toHaveLength(3));
      expect((written[2] as File).name).toBe('releve-jours-lyon-2026-09-28.csv');
      const daily = await readText(written[2] as File);
      expect(dataRows(daily)).toHaveLength(shownDays);
      expect(daily).toContain('Open-Meteo.com (https://open-meteo.com/)');
    } finally {
      click.mockRestore();
    }
  });

  it('garde la prevision sur l appareil et dit qu elle compare des demain', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: '15 jours' }));
    expect(
      await screen.findByText(/la comparaison apparaîtra dès qu’une prévision aura été gardée/),
    ).toBeInTheDocument();
  });

  it('dit ce que la prevision a change depuis hier, d apres la prevision gardee', async () => {
    server.use(...liveHandlers());
    // Hier a la meme heure, Relevé annoncait un tout autre temps pour demain.
    await recordOutlook(
      '45.7485:4.8467',
      {
        issuedAt: FIXTURE_NOW.getTime() - 24 * 60 * 60 * 1000,
        days: [{ date: '2026-09-29', model: 'arome', tempMax: -20, tempMin: -30, rain: 0 }],
      },
      FIXTURE_NOW,
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: '15 jours' }));
    const section = (await screen.findByText('La prévision a bougé')).closest('section');
    expect(section).not.toBeNull();
    expect(
      await within(section as HTMLElement).findByText(
        /(a|ont) bougé depuis la prévision gardée hier/,
      ),
    ).toBeInTheDocument();
    expect(within(section as HTMLElement).getByText(/mardi : maximum/)).toBeInTheDocument();
  });

  it('ouvre les cartes : radar observe et prevision du modele retenu sur la grille', async () => {
    // Sans mesure locale, le choix tient a la maille seule : AROME, a coup sur.
    server.use(...liveHandlers({ failVerification: true }));
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Pluie, neige, température, vent et orage selon AROME, 48 heures',
      }),
    ).toBeInTheDocument();
    const slider = await screen.findByRole('slider', { name: 'Échéance de la carte' });
    // Grille reelle enregistree a 17 h : la carte commence a sa premiere heure.
    expect(slider).toHaveAttribute('aria-valuetext', 'lundi 17h, dans 2 h');
    await user.click(screen.getByRole('button', { name: 'Température' }));
    expect(screen.getByText(/^De -?\d+ à -?\d+ °C sur la zone\.$/)).toBeInTheDocument();
    expect(window.location.search).toContain('vue=carte');
  });

  it('lit la neige chez AROME France quand AROME ne la fournit pas, et seulement au choix de la couche', async () => {
    // Forme reelle du service (29 decembre 2026) : AROME HD donne ses rafales mais sa neige est toute a null ;
    // AROME France donne la neige (ici construite a la main, une neige reelle ne se capture pas en septembre).
    const asked: string[] = [];
    server.use(
      http.get('https://api.open-meteo.com/v1/forecast', ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get('latitude')?.includes(',') !== true) {
          return undefined;
        }
        const models = params.get('models') ?? '';
        asked.push(models);
        const captured = JSON.parse(gridRaw) as RawGridPoint[];
        return HttpResponse.json(
          withGustsAndSnow(captured, { snow: models === 'meteofrance_arome_france' }),
        );
      }),
      ...liveHandlers({ failVerification: true }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    await screen.findByRole('slider', { name: 'Échéance de la carte' });
    // La carte s'ouvre sur AROME seul : le voisin n'est pas demande tant que la neige n'est pas choisie.
    expect(asked).toEqual(['meteofrance_arome_france_hd']);

    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(
      await screen.findByText(
        /^Neige prévue sur 26 cases sur 81, de lundi 17h à mardi 17h, jusqu’à 7,2\scm\.$/,
        {},
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(asked).toEqual(['meteofrance_arome_france_hd', 'meteofrance_arome_france']);
    expect(
      screen.getByText(/Neige prévue par AROME France, et non par AROME :/),
    ).toBeInTheDocument();

    // Revenir a la neige ne rappelle pas le service : la grille du voisin est gardee.
    await user.click(screen.getByRole('button', { name: 'Pluie' }));
    await user.click(screen.getByRole('button', { name: 'Neige' }));
    expect(asked).toHaveLength(2);
    // Les autres couches sont toujours celles d'AROME, jamais celles du voisin.
    await user.click(screen.getByRole('button', { name: 'Rafales' }));
    expect(screen.queryByText(/et non par AROME/)).not.toBeInTheDocument();
  });

  it('place les favoris sur la carte avec la valeur du modele retenu', async () => {
    // Sans mesure locale, le choix tient a la maille seule : AROME, a coup sur.
    server.use(...liveHandlers({ failVerification: true }));
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Ajouter aux favoris' }));

    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    expect(
      await screen.findByRole('heading', { name: 'Mes lieux, en ce moment' }),
    ).toBeInTheDocument();
    const favourites = within(screen.getByRole('list', { name: 'Mes lieux, valeurs du moment' }));
    expect(await favourites.findByText(/selon AROME$/)).toBeInTheDocument();
  });

  it('enregistre en favori l altitude lue dans la prevision, pas le 0 d un lieu ouvert sans altitude', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    // Un lien sans `alt` ouvre le lieu a 0 m ; le modele repond a 161 m et c'est cette altitude
    // qui sert au terrain et au choix de la station : l'etoile doit garder la meme.
    window.history.replaceState(null, '', '/?lat=45.76&lon=4.84&nom=Lyon');
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    expect(screen.getByText(/161 m/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter aux favoris' }));
    const [saved] = readPreferences().favourites;
    expect(saved?.id).toBe('45.7600:4.8400');
    expect(saved?.elevation).toBe(161);
  });

  it('ouvre un point de la carte radar : le titre du lieu le nomme et prend le focus, le point est retenu', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    const button = await screen.findByRole('button', {
      name: 'Ouvrir le point au centre de la carte radar',
    });

    await user.click(button);
    // Le point n'a pas de nom de commune : ses coordonnees arrondies le nomment.
    const title = await screen.findByRole('heading', {
      level: 1,
      name: /^Point \d{2},\d{2}° N, \d,\d{2}° E$/,
    });
    // Le bouton disparait avec la carte : le titre prend le focus, et le lecteur d'ecran le lit.
    expect(title).toHaveFocus();
    expect(readLastPlace()?.name).toBe(title.textContent);
    // La prevision de ce point arrive : l'onglet reste sur les cartes, recentrees sur lui, et l'altitude
    // vient du modele (le point est ouvert a 0 m).
    expect(
      await screen.findByLabelText(/^Carte radar autour de Point /, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/161 m/)).toBeInTheDocument();
  });

  it('compare deux favoris dans un tableau : valeur, extremes, pluie, rafales et modele', async () => {
    // Sans mesure locale, le choix tient a la maille seule : AROME, a coup sur.
    server.use(...liveHandlers({ failVerification: true }));
    // Lyon est le lieu ouvert (meme identifiant que la geolocalisation) : deux favoris, deux lignes.
    const favourite = (name: string, latitude: number, longitude: number) => ({
      id: `${latitude.toFixed(4)}:${longitude.toFixed(4)}`,
      name,
      latitude,
      longitude,
      elevation: 170,
      admin: null,
      alias: null,
    });
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({
        version: 1,
        favourites: [
          favourite('Lyon', 45.74846, 4.84671),
          favourite('Villeurbanne', 45.7719, 4.8902),
        ],
        units: { temperature: 'C', wind: 'kmh' },
        theme: 'auto',
        solar: { peakKwp: null },
        apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
        alerts: [],
      }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    const table = await screen.findByRole(
      'table',
      { name: /Comparaison de mes lieux/ },
      { timeout: 8000 },
    );
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    // Les deux lieux recoivent la meme prevision enregistree : modele nomme, valeurs chiffrees.
    await within(table).findAllByText('AROME', {}, { timeout: 8000 });
    expect(within(rows[0] as HTMLElement).getAllByRole('cell')[1]?.textContent).toMatch(/^\d+$/);
  });

  it('ajoute a la comparaison le lieu ouvert quand il n est pas un favori, et le dit', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    // Un seul favori (Villeurbanne) ; Lyon, ouvert, n'en est pas un : la comparaison le compte quand meme.
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({
        version: 1,
        favourites: [
          {
            id: '45.7719:4.8902',
            name: 'Villeurbanne',
            latitude: 45.7719,
            longitude: 4.8902,
            elevation: 170,
            admin: null,
            alias: null,
          },
        ],
        units: { temperature: 'C', wind: 'kmh' },
        theme: 'auto',
        solar: { peakKwp: null },
        apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
        alerts: [],
      }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    const table = await screen.findByRole(
      'table',
      { name: /Comparaison de mes lieux/ },
      { timeout: 8000 },
    );

    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    // Le lieu ouvert vient en premier, marque hors favoris ; le favori suit, sans marque.
    expect(within(rows[0] as HTMLElement).getByRole('button', { name: 'Lyon' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(rows[0]).toHaveTextContent(/hors favoris/);
    expect(rows[1]).toHaveTextContent(/Villeurbanne/);
    expect(rows[1]).not.toHaveTextContent(/hors favoris/);
    // Sa ligne est celle de la cascade de la page : un modele nomme, des valeurs chiffrees.
    expect(await within(rows[0] as HTMLElement).findByText('AROME')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getAllByRole('cell')[1]?.textContent).toMatch(/^\d+$/);
    // La carte "Mes lieux, en ce moment" ne compte que les favoris.
    const marks = within(screen.getByRole('list', { name: 'Mes lieux, valeurs du moment' }));
    expect(marks.getAllByRole('listitem')).toHaveLength(1);
  });

  it('signale une alerte personnelle franchie par la prevision', async () => {
    // Sans mesure locale, le choix tient a la maille seule : AROME, a coup sur.
    server.use(...liveHandlers({ failVerification: true }));
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const form = within(screen.getByRole('form', { name: 'Nouvelle alerte' }));
    await user.selectOptions(form.getByLabelText('Sens'), 'gt');
    const threshold = form.getByLabelText('Seuil (°C)');
    await user.clear(threshold);
    await user.type(threshold, '25');
    await user.click(form.getByRole('button', { name: 'Ajouter' }));

    const banner = await screen.findByRole('region', { name: 'Votre alerte est franchie' });
    expect(banner).toHaveTextContent(/Température au-dessus de 25 °C : dès lundi 16h/);
    expect(banner).toHaveTextContent(/selon AROME/);
    expect(
      screen.getByRole('checkbox', { name: /^Température au-dessus de 25\s°C$/ }),
    ).toBeChecked();
  });

  it('dit la vigilance verte du departement, sans bandeau', async () => {
    server.use(...liveHandlers());
    await openLyon();
    expect(
      await screen.findByText(
        /Vigilance Météo-France : verte pour Rhône \(69\)/,
        {},
        { timeout: 4000 },
      ),
    ).toHaveTextContent('aujourd’hui et demain (bulletin de 16h)');
    expect(screen.queryByRole('region', { name: /^Vigilance/ })).not.toBeInTheDocument();
  });

  it('place une vigilance orange en tete du releve', async () => {
    // Le premier gestionnaire qui correspond l'emporte.
    server.use(...vigilanceHandlers(rhoneBulletin({ storms: 3 })), ...liveHandlers());
    await openLyon();
    const banner = await screen.findByRole(
      'region',
      { name: 'Vigilance orange · Rhône (69)' },
      { timeout: 4000 },
    );
    expect(banner).toHaveTextContent('Orange orages : aujourd’hui, de 16h à minuit');
    expect(banner).toHaveTextContent('Vigilance officielle de Météo-France');
  });

  it('laisse choisir un modele manuellement, puis revenir a la selection automatique', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Modèles' }));
    // Vue chargee a la demande : on attend son apparition.
    const chooser = await screen.findByRole('group', { name: 'Modèle de référence pour ce lieu' });
    await user.click(within(chooser).getByRole('radio', { name: /ARPEGE/ }));

    expect(await screen.findByText('Choix manuel')).toBeInTheDocument();
    expect(screen.getByText('ARPEGE, choisi manuellement.')).toBeInTheDocument();

    await user.click(within(chooser).getByRole('radio', { name: /Automatique/ }));
    // Les mesures de Bron enregistrees dans les fixtures donnent ICON-D2 plus juste :
    // la mesure locale l'emporte alors sur l'a priori de maille d'AROME.
    expect(
      await screen.findByText('ICON-D2 retenu pour ce lieu et cette échéance.'),
    ).toBeInTheDocument();
  });

  it('ouvre un lien partage avec son modele : choix manuel dit a l ecran, repris dans le lien', async () => {
    server.use(...liveHandlers());
    window.history.replaceState(
      null,
      '',
      '/?lat=45.7578&lon=4.832&nom=Lyon&alt=170&dep=Rh%C3%B4ne&modele=arpege',
    );
    const user = userEvent.setup();
    render(<App />);
    // Jamais impose en silence : le tampon dit « Choix manuel ».
    expect(await screen.findByText('Choix manuel', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(window.location.search).toContain('modele=arpege');

    // Le bouton copie ce meme lien, modele compris.
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    await user.click(screen.getByRole('button', { name: 'Copier le lien de ce relevé' }));
    expect(writeText).toHaveBeenCalledOnce();
    expect(String(writeText.mock.calls[0]?.[0])).toContain('modele=arpege');
  });

  it('ignore un modele inconnu dans le lien', async () => {
    server.use(...liveHandlers());
    window.history.replaceState(
      null,
      '',
      '/?lat=45.7578&lon=4.832&nom=Lyon&modele=meteo-fantaisie',
    );
    render(<App />);
    expect(await screen.findByText('Modèle retenu', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(window.location.search).not.toContain('modele=');
  });

  it('situe le maximum prevu par rapport a la normale 1991-2020, en la disant estimee', async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    const line = await screen.findByText(
      /au-dessus de la normale 1991-2020 \(18/,
      {},
      { timeout: 10000 },
    );
    expect(line.textContent).toMatch(/^[A-Z][\w -]+ prévoit un maximum de/);
    expect(line.textContent).toContain('réanalyse ERA5');
  }, 20000);

  it('demande les normales a l altitude lue dans la prevision, pas au 0 m d un lieu ouvert sans altitude', async () => {
    // Un lien sans `alt`, une position ou un point de carte ouvrent un lieu a 0 m, que la reponse du modele
    // remplace par 161 m : les normales du niveau de la mer, gardees un mois, fausseraient l'ecart annonce.
    const elevations: string[] = [];
    server.use(...liveHandlers());
    server.use(
      http.get('https://archive-api.open-meteo.com/v1/archive', ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (!params.has('daily')) {
          return HttpResponse.json(live(archiveRaw));
        }
        elevations.push(params.get('elevation') ?? 'absent');
        return HttpResponse.json(climateBody());
      }),
    );
    window.history.replaceState(null, '', '/?lat=45.76&lon=4.84&nom=Lyon');
    render(<App />);
    await screen.findByText(/au-dessus de la normale 1991-2020 \(18/, {}, { timeout: 10000 });
    expect(elevations).toEqual(['161']);
  }, 20000);

  it('montre mer et houle pour un lieu du littoral, et rien pour un lieu a l interieur', async () => {
    const hours = Array.from({ length: 72 }, (_, i) => {
      const day = 28 + Math.floor(i / 24);
      return `2026-09-${day}T${String(i % 24).padStart(2, '0')}:00`;
    });
    server.use(
      ...liveHandlers(),
      http.get('https://marine-api.open-meteo.com/v1/marine', () =>
        HttpResponse.json({
          hourly: {
            time: hours,
            wave_height: hours.map(() => 1.6),
            wave_period: hours.map(() => 9),
            wave_direction: hours.map(() => 300),
            swell_wave_height: hours.map(() => 1.2),
            swell_wave_period: hours.map(() => 12),
            swell_wave_direction: hours.map(() => 290),
            wind_wave_height: hours.map(() => 0.9),
            wind_wave_period: hours.map(() => 5),
            wind_wave_direction: hours.map(() => 310),
            sea_surface_temperature: hours.map(() => 16.4),
            // Une maree de 3 m d'amplitude qui monte a 15h (l'heure figee de l'essai) : la mer monte,
            // et ses pleines et basses mers a venir sont dites.
            sea_level_height_msl: hours.map(
              (_, i) => Math.round(Math.sin((2 * Math.PI * (i - 14.9)) / 12.4) * 300) / 100,
            ),
          },
        }),
      ),
    );
    window.history.replaceState(null, '', '/?lat=48.3904&lon=-4.4861&nom=Brest&alt=30');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Mer et houle' }, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/^Mer agitée : vagues de 1,6/, {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    // Houle, clapot, eau et niveau de la mer arrivent jusqu'a la page, marques comme previsions.
    expect(
      screen.getByText(/^Houle de 1,2 m, période 12 s, venant du O ; clapot de 0,9 m/),
    ).toHaveAttribute('data-provenance', 'forecast');
    expect(screen.getByText(/^Température de l’eau en surface : 16/)).toBeInTheDocument();
    expect(screen.getByText(/^La mer monte : niveau actuel \+0,\d m\./)).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Prochaines pleines et basses mers' })).getAllByRole(
        'listitem',
      ).length,
    ).toBeGreaterThan(0);
  }, 30000);

  it('ne montre pas de mer pour un lieu a l interieur des terres', async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    expect(screen.queryByRole('heading', { name: 'Mer et houle' })).not.toBeInTheDocument();
  }, 20000);

  it('montre le sol, la neige et l eau d ICON, nommes et marques comme previsions, dans un feuillet replie', async () => {
    server.use(...liveHandlers());
    await openLyon();
    expect(await screen.findByText(/^Sol à 6 cm : /, {}, { timeout: 10000 })).toHaveAttribute(
      'data-provenance',
      'forecast',
    );
    const sheet = screen.getByRole('heading', { name: 'Sol, neige et eau' }).closest('details');
    expect(sheet).not.toHaveAttribute('open');
    expect(
      screen.getByText('Pas de neige au sol maintenant, ni annoncée sur les sept jours.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Précipitations moins ET0 sur 7 jours : /)).toBeInTheDocument();
    // Le modele est nomme, et dit different du modele retenu : la provenance reste lisible.
    expect(
      screen.getByText(/Source : ICON, le modèle du service météorologique allemand/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ce n’est pas le modèle retenu plus haut/)).toBeInTheDocument();
    const water = screen.getByRole('region', {
      name: 'Précipitations et évapotranspiration, jour par jour',
    });
    expect(within(water).getAllByRole('row')).toHaveLength(8);
    expect(
      sheet?.querySelectorAll('td[data-donnee]:not([data-provenance="forecast"])'),
    ).toHaveLength(0);
    // Le journal de diagnostic a garde la lecture reussie du sol.
    expect((await readDiagnostics()).soil.lastSuccess).not.toBeNull();
  }, 30000);

  it('ne lit pas les stations des cours d eau tant que le feuillet est replie, puis les lit a l ouverture, mesures marquees observees', async () => {
    const requests: string[] = [];
    server.use(...liveHandlers(), ...hubeauHandlers(requests));
    const user = await openLyon();
    expect(await screen.findByText('Modèle retenu', {}, { timeout: 10000 })).toBeInTheDocument();
    // Replie : le service de Hub'Eau n'a recu aucune requete.
    const sheet = screen.getByRole('heading', { name: 'Cours d’eau' }).closest('details');
    expect(sheet).not.toHaveAttribute('open');
    expect(
      screen.getByText(/Ce feuillet lit les stations de mesure des cours d’eau/),
    ).toBeInTheDocument();
    expect(requests).toEqual([]);

    await user.click(screen.getByRole('heading', { name: 'Cours d’eau' }));
    // Le centre de Lyon est a 1,2 km de la station de Perrache, qui ne mesure que le debit du Rhone.
    expect(
      await screen.findByText(
        'Le Rhône à Lyon - Perrache-CNR, à 1,2 km du lieu (station V300002002).',
        {},
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    // Trois lectures : les stations, la lecture rapide des plus proches, la serie de celle qu'on lit.
    expect(requests).toHaveLength(3);
    const value = sheet?.querySelector('strong[data-donnee]') as HTMLElement;
    expect(value.textContent).toBe('448\u00a0m\u00b3/s');
    expect(value).toHaveAttribute('data-provenance', 'observed');
    expect(sheet?.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
    // 13 h 27 UTC moins une demi-heure : 14 h 57 a Paris, en heure d'ete.
    expect(screen.getByText('Mesure de 14h57, il y a 30 min.')).toBeInTheDocument();
    const neighbours = screen.getByRole('list', { name: 'Autres stations proches' });
    expect(within(neighbours).getAllByRole('listitem')).toHaveLength(3);
    expect((await readDiagnostics()).river.lastSuccess).not.toBeNull();

    // Replie puis rouvert : la copie de moins de dix minutes est reprise, sans nouvelle lecture.
    await user.click(screen.getByRole('heading', { name: 'Cours d’eau' }));
    await user.click(screen.getByRole('heading', { name: 'Cours d’eau' }));
    expect(await screen.findByText(/^Le Rhône à Lyon - Perrache-CNR/)).toBeInTheDocument();
    expect(requests).toHaveLength(3);
  }, 30000);

  it('annonce la neige au sol quand ICON en donne, et le jour ou elle atteint son maximum', async () => {
    server.use(...liveHandlers({ soil: { snow: true } }));
    await openLyon();
    expect(
      await screen.findByText(
        /^Neige au sol : 3 cm maintenant, jusqu’à 18 cm /,
        {},
        { timeout: 10000 },
      ),
    ).toHaveAttribute('data-provenance', 'forecast');
  }, 30000);

  it('quand le service du sol est indisponible, le dit sans le mot quota et laisse le reste de la page intact', async () => {
    server.use(...liveHandlers({ soil: 'rate_limited' }));
    await openLyon();
    expect(
      await screen.findByText('Sol et neige indisponibles pour l’instant.', {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Modèle retenu', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/quota/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Qualité de l’air et pollens' }),
    ).toBeInTheDocument();
    // Le journal garde la cause : c'est lui, dans les Reglages, qui dit « quota atteint ».
    expect((await readDiagnostics()).soil.lastFailure?.kind).toBe('rate_limited');
  }, 30000);

  it('trace la probabilite de pluie heure par heure d apres l ensemble', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Heure par heure' }));
    const heading = await screen.findByRole(
      'heading',
      { name: 'Probabilité de pluie, heure par heure' },
      { timeout: 15000 },
    );
    const section = heading.closest('section') as HTMLElement;
    expect(
      await within(section).findByRole(
        'img',
        { name: /Probabilité de pluie heure par heure/ },
        { timeout: 15000 },
      ),
    ).toBeInTheDocument();
  }, 30000);

  it('renvoie de l’onglet Modèles à l’audit du choix, qui attend ses premiers jours comparés', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Modèles' }));
    await user.click(
      await screen.findByRole('button', { name: 'Voir l’audit du choix, dans Fiabilité' }),
    );
    const heading = await screen.findByRole('heading', {
      name: 'Le choix automatique était-il le bon ?',
    });
    const section = heading.closest('section') as HTMLElement;
    // Le feuillet est replié d'office : le lien l'ouvre (il n'existait pas encore quand la demande
    // est partie : l'onglet se charge à la demande), la page y défile et son titre prend le focus.
    expect(section.querySelector('details')).toHaveAttribute('open');
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(section.querySelector('summary')).toHaveFocus();
    // Une ouverture par lien n'est pas un choix : rien n'est retenu sur l'appareil.
    expect(localStorage.getItem('meteo-fr:section:choix')).toBeNull();
    // Rien n'est gardé sur cet appareil neuf : l'audit dit ce qui lui manque, sans conclure.
    expect(
      await within(section).findByText(/L’audit commence quand un jour est à la fois au journal/),
    ).toBeInTheDocument();
  }, 30000);

  it('résume la fiabilité en cinq lignes en tête de l’onglet, chacune menant à son feuillet', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));

    const heading = await screen.findByRole('heading', { name: 'La fiabilité en un coup d’œil' });
    const glance = heading.closest('section') as HTMLElement;
    // Cinq questions, toujours présentes et dans le même ordre, avec ou sans données.
    const rows = within(glance).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.querySelector('.eyebrow')?.textContent)).toEqual([
      'Dernier relevé',
      'Qui a vu juste',
      'Hier',
      'Confiance annoncée',
      'Choix du modèle',
    ]);
    // La première ligne dit d'où vient la mesure et ce que le modèle retenu donnait au même endroit.
    expect(
      await within(rows[0]!).findByText(/Mesuré à Lyon \/ Bron/, {}, { timeout: 12000 }),
    ).toHaveTextContent(/ICON-D2 donnait 25,9\s°C au même endroit/);
    // Un appareil neuf : la confiance et l'audit attendent, et le disent en mots.
    expect(await within(rows[3]!).findByText('En collecte')).toBeInTheDocument();
    expect(within(rows[4]!).getByText('En collecte')).toBeInTheDocument();

    // « Voir le détail » ouvre le feuillet de la ligne, replié d'office, et y mène.
    const journal = screen
      .getByRole('heading', { name: 'Journal des prévisions' })
      .closest('details') as HTMLElement;
    expect(journal).not.toHaveAttribute('open');
    await user.click(
      within(rows[3]!).getByRole('button', { name: 'Voir le détail : Confiance annoncée' }),
    );
    const confidence = screen
      .getByRole('heading', { name: 'La confiance annoncée a-t-elle été juste ?' })
      .closest('details') as HTMLElement;
    expect(confidence).toHaveAttribute('open');
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(journal).not.toHaveAttribute('open');
  }, 30000);

  it('ouvre un feuillet de Fiabilité depuis le sommaire, et le ferme', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));

    const nav = await screen.findByRole('navigation', { name: 'Sections de la fiabilité' });
    await user.click(within(nav).getByText('Aller à une section'));
    await user.click(within(nav).getByRole('button', { name: 'Journal des prévisions' }));
    const journal = screen
      .getByRole('heading', { name: 'Journal des prévisions' })
      .closest('details') as HTMLElement;
    expect(journal).toHaveAttribute('open');
    expect(nav.querySelector('details')).not.toHaveAttribute('open');
    await waitFor(() => expect(scroll).toHaveBeenCalled());
  }, 30000);

  it('garde la probabilité de pluie annoncée pour demain, et la montre en attente dans Fiabilité', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    // La lecture de l'ensemble garde, sur l'appareil, ce qu'elle annonce pour demain : seul le jour
    // lu vers 24 h avant midi (a douze heures pres) est gardé, ni aujourd'hui ni après-demain.
    await waitFor(
      async () => {
        const kept = await loadRainRecords('45.7485:4.8467');
        expect(kept.map((record) => record.date)).toEqual(['2026-09-29']);
        expect(kept[0]?.outcome).toBeUndefined();
      },
      { timeout: 8000 },
    );
    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));
    const heading = await screen.findByRole('heading', {
      name: 'Les probabilités de pluie annoncées sont-elles justes ?',
    });
    const section = heading.closest('section') as HTMLElement;
    // Rien n'est encore tranché : le bilan le dit, sans tableau ni conclusion.
    expect(
      await within(section).findByText('Aucun jour annoncé n’est encore vérifié sur cet appareil.'),
    ).toBeInTheDocument();
    expect(
      within(section).getByText(/1 jour annoncé attend encore sa vérification/),
    ).toBeInTheDocument();
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
  }, 30000);

  it('attend la lecture de la station avant de demander la réanalyse de la pluie', async () => {
    // Un jour annoncé le 19 septembre attend sa vérification depuis huit jours. La station mesure : si
    // elle peut le trancher, il est observé ; la réanalyse (estimé) ne vient qu'ensuite, et ne part pas
    // avant que la station soit lue, sinon, petite et rapide, elle gagnerait la course.
    await recordRainAnnouncements(
      '45.7485:4.8467',
      [{ date: '2026-09-20', rainProbability: 0.6, memberCount: 51 }],
      Date.parse('2026-09-19T10:00:00Z'),
      new Date('2026-09-19T10:00:00Z'),
    );
    let releaseStation: () => void = () => undefined;
    const stationGate = new Promise<void>((resolve) => {
      releaseStation = resolve;
    });
    let reanalysisRequests = 0;
    server.use(...liveHandlers());
    server.use(
      http.get('https://data.meteostat.net/hourly/:year/:station', async () => {
        await stationGate;
        return HttpResponse.arrayBuffer(meteostatBytes(), {
          headers: { 'Content-Type': 'application/gzip' },
        });
      }),
      http.get('https://archive-api.open-meteo.com/v1/archive', ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get('models') === 'era5') {
          reanalysisRequests += 1;
          return HttpResponse.json({ hourly: { time: [], precipitation: [] } });
        }
        return params.has('daily')
          ? HttpResponse.json(climateBody())
          : HttpResponse.json(live(archiveRaw));
      }),
    );
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(reanalysisRequests).toBe(0);
    releaseStation();
    await waitFor(() => expect(reanalysisRequests).toBe(1), { timeout: 8000 });
  }, 30000);

  it('verifie les modeles contre la station la plus proche', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));
    // Temperature et vent : la station ; precipitations : pas de cumul horaire
    // mesure, repli sur la reanalyse.
    // (Le feuillet des regles simples repete la phrase de reference sous chacun de ses tableaux : on
    // compte ici dans le feuillet de la verification locale seulement.)
    const local = (await screen.findByRole('heading', { name: /^Qui a vu juste à/ })).closest(
      'section',
    ) as HTMLElement;
    const observed = await within(local).findAllByText(
      /mesures de la station Lyon \/ Bron/,
      {},
      { timeout: 12000 },
    );
    expect(observed).toHaveLength(2);
    expect(
      screen.getByRole('table', { name: /Erreur absolue moyenne.*Température/ }),
    ).toBeInTheDocument();
    // Biais de la prevision de la veille selon le moment de la journee.
    expect(
      await screen.findByRole('heading', { name: 'Biais selon le moment de la journée' }),
    ).toBeInTheDocument();
    // Historique : l'erreur de chaque jour, sur la fenetre de 30 jours deja lue.
    expect(
      await screen.findByRole('heading', { name: 'Historique de fiabilité' }),
    ).toBeInTheDocument();

    // Controle au dernier releve : METAR de 10 h UTC (12 h locale), 26 °C.
    // Jeu de donnees distinct de la verification : il peut arriver apres.
    const gaps = await screen.findByRole('table', { name: /face à la mesure/ }, { timeout: 8000 });
    expect(within(gaps).getAllByRole('row').length).toBeGreaterThan(2);
    expect(await screen.findByText(/Relevé de 12h, il y a 3 h 27/)).toBeInTheDocument();
  }, 20000);

  it('met l erreur de chaque modele a cote de « demain comme aujourd hui » et de la normale', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));
    const heading = await screen.findByRole('heading', {
      name: /Le modèle fait-il mieux que/,
    });
    const section = heading.closest('section') as HTMLElement;
    const region = await within(section).findByRole(
      'region',
      { name: 'Erreur du modèle et des règles simples, température maximale du jour' },
      { timeout: 12000 },
    );
    const cellsOfArome = (): (string | null)[] =>
      within(within(region).getByRole('rowheader', { name: 'AROME' }).closest('tr') as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent?.replace(/\s*\(la meilleure de la ligne\)/, '') ?? null);
    // Chiffres recalcules a la main depuis les memes fichiers (voir verification.test.ts) : 27 jours
    // comparables, AROME 0,97 °C d'erreur sur le maximum, « demain comme aujourd'hui » 2,15 °C.
    // La normale vient du climat deja lu pour l'ecart du jour : elle arrive des qu'il est charge.
    await waitFor(() => expect(cellsOfArome()[2]).toMatch(/^\d+,\d$/), { timeout: 12000 });
    const cells = cellsOfArome();
    expect(cells[0]).toBe('1,0');
    expect(cells[1]).toBe('2,1');
    expect(cells[3]).toBe('27');
    for (const figure of region.querySelectorAll('[data-donnee]')) {
      expect(figure).toHaveAttribute('data-provenance', 'observed');
    }
  }, 30000);

  it('ne rend aucun verdict d usage (velo, randonnee, linge, jardinage) : trop subjectif', async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    expect(screen.queryByText('Au quotidien')).not.toBeInTheDocument();
    expect(screen.queryByText(/Vélo|Randonnée|Linge qui sèche|Jardinage/)).not.toBeInTheDocument();
  }, 20000);

  it('estime la production solaire des que la puissance crete est saisie, et jamais avant', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    expect(
      screen.queryByRole('heading', { name: 'Production solaire sur 48 heures' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Réglages' }));
    await user.type(screen.getByLabelText('Puissance crête installée (kWc)'), '4,5');
    await user.click(screen.getByRole('button', { name: 'Fermer' }));

    // Le graphique se charge a la demande : sur une machine chargee, plus d'une seconde.
    const heading = await screen.findByRole(
      'heading',
      { name: 'Production solaire sur 48 heures' },
      { timeout: 8000 },
    );
    const section = heading.closest('section') as HTMLElement;
    // Le titre est la, le panneau non : il arrive avec son module (Chart.js compris), charge a la
    // demande. Meme delai que le titre : la seconde par defaut echouait une fois sur trois, meme seul.
    expect(
      await within(section).findByText(
        /Aujourd’hui : environ .* kWh estimés/,
        {},
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();
    expect(
      await within(section).findByText(/Estimation, pas une mesure/, {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  }, 20000);

  it('imprime le releve en feuille de registre, avec sa date et ce que les valeurs sont', async () => {
    server.use(...liveHandlers());
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    // La mention n'existe qu'une fois un lieu ouvert, et ne se voit qu'a l'impression.
    const sheet = screen.getByText(/Feuille de registre, imprimée le lundi 28 septembre 2026/);
    expect(sheet).toHaveTextContent('prévisions');
    expect(sheet).toHaveTextContent('jamais des mesures');

    await user.click(screen.getByRole('button', { name: 'Imprimer le relevé' }));
    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  }, 20000);

  it('met l essentiel en tete d Aujourd hui et replie les sections secondaires', async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const order = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    const tendance = order.indexOf('Tendance');
    expect(order.indexOf('Sortir sans pluie')).toBeLessThan(
      order.indexOf('Les 24 prochaines heures'),
    );
    expect(order.indexOf('Les 24 prochaines heures')).toBeLessThan(tendance);
    for (const secondary of [
      'Qualité de l’air et pollens',
      'Soleil, rosée, gel',
      'Sol, neige et eau',
      'Cours d’eau',
    ]) {
      expect(order.indexOf(secondary)).toBeGreaterThan(tendance);
      expect(
        screen.getByRole('heading', { name: secondary }).closest('details'),
      ).not.toHaveAttribute('open');
    }
  }, 20000);

  it('fait entrer les notes courtes dans le choix du modele, et le dit dans l onglet Modeles', async () => {
    server.use(...liveHandlers());
    // Dix relevees horaires de la matinee (2 h a 11 h), chacune avec les 12 heures
    // suivantes : AROME et ICON-D2 collent a 25 °C, ARPEGE s'en ecarte de 6 °C.
    for (let issued = 2; issued <= 11; issued += 1) {
      const timeline = Array.from(
        { length: 12 },
        (_, i) => `2026-09-28T${String(issued + 1 + i).padStart(2, '0')}:00` as LocalIsoHour,
      ).filter((time) => time < '2026-09-29');
      const snapshot: ForecastSnapshot = {
        issuedAt: `2026-09-28T${String(issued).padStart(2, '0')}:00` as LocalIsoHour,
        timeline,
        temperature: {
          arome: timeline.map(() => 25),
          icon_d2: timeline.map(() => 25),
          arpege: timeline.map(() => 31),
        },
      };
      await recordSnapshot('07480', snapshot, new Date());
    }
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Modèles' }));
    // La station arrive apres la prevision : la phrase apparait quand les notes courtes
    // existent, et nomme la mesure de la station comme source.
    const sentences = await screen.findAllByText(
      /(Plus|Moins) proche des mesures de la station que la moyenne des modèles à courte échéance/,
      {},
      { timeout: 12000 },
    );
    expect(sentences.length).toBeGreaterThan(0);
  }, 30000);

  it('annonce la collecte des echeances courtes, avec les previsions deja enregistrees', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));
    const heading = await screen.findByRole('heading', { name: 'De 1 à 12 heures avant' });
    const section = heading.closest('section') as HTMLElement;
    expect(
      await within(section).findByText(/En collecte : 1 prévision enregistrée/),
    ).toBeInTheDocument();
  }, 20000);

  it('compare hier, prevu la veille et mesure, station a station', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));
    const heading = await screen.findByRole('heading', { name: 'Hier, prévu contre réel' });
    const section = heading.closest('section') as HTMLElement;
    const table = await within(section).findByRole(
      'table',
      { name: /telle qu’il la prévoyait la veille/ },
      { timeout: 8000 },
    );
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(1);
    expect(within(section).getByText(/la station Lyon \/ Bron a mesuré de/)).toBeInTheDocument();

    // Pluie tombee : le cumul de la station, ou la raison de son absence, jamais un zero.
    const rain = (
      await screen.findByRole('heading', { name: 'Pluie réellement tombée, 24 heures' })
    ).closest('section') as HTMLElement;
    expect(
      await within(rain).findByText(
        /Mesuré à la station Lyon \/ Bron|n’a pas assez de mesures de pluie/,
        {},
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();
  }, 20000);

  it('confronte la valeur du modele retenu au dernier releve de la station', async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const line = await screen.findByText(/Mesuré à/, {}, { timeout: 12000 });
    expect(line).toHaveTextContent('Mesuré à Lyon / Bron à 12h : 26 °C (il y a 3 h 27).');
    // Station a station : la valeur du modele retenu (ICON-D2, plus juste ici que la
    // maille d'AROME) lue au point de la station (25,9 °C,
    // tests/fixtures/stationPoint.ts), pas celle du lieu.
    expect(line).toHaveTextContent(
      'ICON-D2 donnait 25,9 °C au même endroit à la même heure (écart \u22120,1 °C).',
    );
    expect(
      screen.getByRole('button', { name: 'Tous les modèles face à la mesure' }),
    ).toBeInTheDocument();
  }, 20000);

  it('se replie sur la maille et l echeance quand la verification echoue', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    await user.click(screen.getByRole('tab', { name: 'Fiabilité' }));
    // Une seule annonce : le feuillet des regles simples, qui lit la meme verification, reste muet.
    expect(await screen.findByRole('alert', {}, { timeout: 12000 })).toHaveTextContent(
      'Vérification indisponible',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText(/Comparaison indisponible/)).toBeInTheDocument();
  }, 20000);

  it("dit la mesure de l'aerodrome voisin sous Maintenant, avec sa provenance et son age", async () => {
    server.use(...liveHandlers({ relay: shiftedRelay(relayFrance, FIXTURE_NOW, 20) }));
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const line = await screen.findByText(/Mesuré à l’aérodrome de/, {}, { timeout: 12000 });
    expect(line).toHaveAttribute('data-provenance', 'observed');
    // Le bulletin est de 13 h 07 UTC, soit 15 h 07 a Paris en septembre ; Lyon/St-Exupery est le plus
    // proche aerodrome du fichier, a 18,1 km et 61 m plus haut que le lieu (173 m).
    expect(line).toHaveTextContent(/Lyon\/St-Exupéry/);
    expect(line).toHaveTextContent(/\(LFLL\) à 15h07 : 4\s°C \(il y a 20 min\)/);
    expect(screen.getByText(/18,1 km du lieu, 61 m plus haut/)).toBeInTheDocument();
    // Les deux mesures cohabitent : l'aerodrome ne remplace pas la station de controle.
    await waitFor(
      () => expect(document.body).toHaveTextContent('Mesuré à Lyon / Bron à 12h : 26 °C'),
      { timeout: 12000 },
    );
  }, 20000);

  it('pose les mesures des aerodromes du relais sur la carte de prevision, observees a cote de la case prevue', async () => {
    server.use(
      ...liveHandlers({
        failVerification: true,
        relay: shiftedRelay(relayFrance, FIXTURE_NOW, 20),
      }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    await screen.findByRole('slider', { name: 'Échéance de la carte' }, { timeout: 12000 });
    await user.click(screen.getByRole('button', { name: 'Température' }));

    const region = await screen.findByRole(
      'region',
      { name: 'Mesures d’aérodromes de la carte' },
      { timeout: 12000 },
    );
    const lyon = within(region)
      .getAllByRole('listitem')
      .find((item) => /\(LFLL\)/.test(item.textContent ?? ''));
    expect(lyon).toBeDefined();
    expect(lyon?.textContent).toContain('Lyon/St-Exupéry (LFLL)');
    // La mesure est observee, la case prevue : deux valeurs, deux provenances.
    expect(lyon?.querySelector('[data-provenance="observed"]')?.textContent).toMatch(/^4\s°C$/);
    expect(lyon?.querySelector('[data-provenance="forecast"]')?.textContent).toMatch(/°C$/);
  }, 30000);

  it('dit le vent de la carte de prevision en noeuds quand les reglages le demandent', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({
        version: 1,
        favourites: [],
        units: { temperature: 'C', wind: 'kt' },
        theme: 'auto',
        solar: { peakKwp: null },
        apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
        alerts: [],
      }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    await screen.findByRole('slider', { name: 'Échéance de la carte' }, { timeout: 12000 });
    await user.click(screen.getByRole('button', { name: 'Vent' }));

    expect(screen.getByRole('list', { name: 'Légende du vent moyen, kt' })).toBeInTheDocument();
    expect(screen.getByText(/seuils de couleur définis en km\/h/)).toBeInTheDocument();
  }, 30000);

  it("ne pose rien sur la carte de prevision tant que le relais n'est pas publie", async () => {
    server.use(...liveHandlers({ failVerification: true }));
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('tab', { name: 'Cartes' }));
    await screen.findByRole('slider', { name: 'Échéance de la carte' }, { timeout: 12000 });
    await user.click(screen.getByRole('button', { name: 'Température' }));
    await waitFor(() => expect(readDiagnostics().observations.lastFailure).not.toBeNull(), {
      timeout: 12000,
    });

    expect(screen.queryByRole('region', { name: 'Mesures d’aérodromes de la carte' })).toBeNull();
    expect(screen.queryByText(/mesures d’aérodromes/i)).toBeNull();
  }, 30000);

  it("se tait tant que le relais n'est pas publie, et le dit au journal des sources", async () => {
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await waitFor(
      () => expect(document.body).toHaveTextContent('Mesuré à Lyon / Bron à 12h : 26 °C'),
      { timeout: 12000 },
    );

    expect(screen.queryByText(/Mesuré à l’aérodrome de/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Le dernier bulletin de/)).not.toBeInTheDocument();
    expect(readDiagnostics().observations.lastFailure).toMatchObject({ kind: 'malformed' });
  }, 20000);

  it("dit qu'un bulletin trop ancien ne decrit plus le temps, sans montrer sa temperature", async () => {
    server.use(...liveHandlers({ relay: shiftedRelay(relayFrance, FIXTURE_NOW, 4 * 60) }));
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });

    const sentence = await screen.findByText(/Le dernier bulletin de/, {}, { timeout: 12000 });
    expect(sentence).toHaveTextContent(
      'Le dernier bulletin de Lyon/St-Exupéry (LFLL) date de 4 h : trop ancien pour dire le temps de maintenant.',
    );
    expect(screen.queryByText(/Mesuré à l’aérodrome de/)).not.toBeInTheDocument();
  }, 20000);
});

describe('App : mises à jour de l’application Android', { timeout: 30000 }, () => {
  /** La publication reelle du 28 decembre, dont les notes disent la version voulue. */
  function releaseSaying(code: number | null): Record<string, unknown> {
    const notes =
      code === null
        ? 'APK de debug de Relevé. Commit : 920bf07. Remplacé par chaque nouvel envoi.'
        : `APK de debug de Relevé. Commit : 920bf07. Version : 0.1.${code} (code ${code}). Remplacé par chaque nouvel envoi.`;
    return { ...live(releaseRaw), body: notes };
  }

  function installApp(code: number, channel = 'direct'): void {
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: {
        appVersion: () =>
          JSON.stringify({ versionCode: code, versionName: `0.1.${code}`, channel }),
      },
    });
  }

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).ReleveAndroid;
  });

  it('propose la version plus récente dans l’application, et « Plus tard » la masque', async () => {
    installApp(12);
    server.use(...liveHandlers());
    server.use(http.get(APK_RELEASE_URL, () => HttpResponse.json(releaseSaying(14))));
    const user = await openLyon();
    const heading = await screen.findByRole('heading', { level: 1, name: 'Lyon' });

    const banner = await screen.findByText(
      'Une nouvelle version de l’application est disponible : 0.1.14 (vous avez la 0.1.12).',
    );
    expect(screen.getByRole('link', { name: 'Télécharger' })).toHaveAttribute(
      'href',
      APK_DOWNLOAD_URL,
    );

    await user.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(banner).not.toBeInTheDocument();
    expect(readPostponedApk()).toBe(14);
    // Le bandeau disparait avec le bouton qui avait le focus : il revient au titre du lieu.
    expect(heading).toHaveFocus();
  });

  it('n’affiche pas le bandeau par-dessus les réglages, qui disent la même chose', async () => {
    installApp(12);
    server.use(...liveHandlers());
    server.use(http.get(APK_RELEASE_URL, () => HttpResponse.json(releaseSaying(14))));
    const user = await openLyon();
    await screen.findByText(/Une nouvelle version de l’application est disponible/);

    await user.click(screen.getByRole('button', { name: 'Réglages' }));
    const panel = await screen.findByRole('region', { name: 'Application Android' });
    expect(screen.queryByText(/Une nouvelle version de l’application est disponible/)).toBeNull();
    expect(within(panel).getByText(/Version plus récente publiée : 0\.1\.14/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(
      await screen.findByText(/Une nouvelle version de l’application est disponible/),
    ).toBeInTheDocument();
  });

  it('ne remontre pas au lancement suivant la version déjà repoussée', async () => {
    installApp(12);
    server.use(...liveHandlers());
    server.use(http.get(APK_RELEASE_URL, () => HttpResponse.json(releaseSaying(14))));
    const user = await openLyon();
    await user.click(await screen.findByRole('button', { name: 'Plus tard' }));

    cleanup();
    window.history.replaceState(null, '', '/');
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Lyon' });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(screen.queryByText(/Une nouvelle version de l’application/)).not.toBeInTheDocument();
  });

  it('ne propose rien quand la version installée est la dernière', async () => {
    installApp(14);
    server.use(...liveHandlers());
    server.use(http.get(APK_RELEASE_URL, () => HttpResponse.json(releaseSaying(14))));
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await waitFor(() => expect(readDiagnostics().apkRelease.lastSuccess).not.toBeNull());
    expect(screen.queryByText(/Une nouvelle version de l’application/)).not.toBeInTheDocument();
  });

  it('dit à l’application la couleur du fond de la page, pour les barres du système', async () => {
    const setBarsColor = vi.fn();
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { setBarsColor },
    });
    // jsdom n'applique pas les feuilles de style : le fond est celui qu'on pose ici.
    document.body.style.backgroundColor = 'rgb(242, 237, 226)';
    try {
      server.use(...liveHandlers());
      await openLyon();
      await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
      expect(setBarsColor).toHaveBeenCalledWith('#f2ede2');
    } finally {
      document.body.style.backgroundColor = '';
    }
  });

  it('dit à l’application le style et le thème choisis, pour les widgets', async () => {
    const setLook = vi.fn();
    Object.defineProperty(window, 'ReleveAndroid', {
      configurable: true,
      value: { setLook },
    });
    server.use(...liveHandlers());
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    // Réglages par défaut : le carnet, et le thème automatique (qui suit le téléphone).
    expect(setLook).toHaveBeenCalledWith('carnet', 'auto');
  });

  it('ne demande rien à GitHub dans un navigateur', async () => {
    let calls = 0;
    server.use(...liveHandlers());
    server.use(
      http.get(APK_RELEASE_URL, () => {
        calls += 1;
        return HttpResponse.json(releaseSaying(14));
      }),
    );
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(calls).toBe(0);
    expect(screen.queryByText(/Une nouvelle version de l’application/)).not.toBeInTheDocument();
  });

  it('dans la version de Google Play : ne demande rien à GitHub, ne propose rien, renvoie à Google Play', async () => {
    installApp(12, 'play');
    let calls = 0;
    server.use(...liveHandlers());
    server.use(
      http.get(APK_RELEASE_URL, () => {
        calls += 1;
        return HttpResponse.json(releaseSaying(14));
      }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(calls).toBe(0);
    expect(screen.queryByText(/Une nouvelle version de l’application/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Réglages' }));
    const panel = await screen.findByRole('region', { name: 'Application Android' });
    expect(within(panel).getByText(/Version installée : 0\.1\.12/)).toBeInTheDocument();
    expect(within(panel).getByText(/Google Play/)).toBeInTheDocument();
    expect(within(panel).queryByRole('button')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('link')).not.toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('dit dans les réglages ce que la publication dit, et vérifie à la demande', async () => {
    installApp(12);
    let calls = 0;
    server.use(...liveHandlers());
    server.use(
      http.get(APK_RELEASE_URL, () => {
        calls += 1;
        // Les notes ne disent pas encore la version, puis la disent : la verification relit.
        return HttpResponse.json(releaseSaying(calls === 1 ? null : 13));
      }),
    );
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Réglages' }));

    const panel = await screen.findByRole('region', { name: 'Application Android' });
    expect(
      await within(panel).findByText('La publication ne dit pas sa version : rien n’est proposé.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Une nouvelle version de l’application/)).not.toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Vérifier maintenant' }));
    expect(
      await within(panel).findByText(/Version plus récente publiée : 0\.1\.13/),
    ).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('ne montre pas le feuillet dans les réglages d’un navigateur', async () => {
    server.use(...liveHandlers());
    const user = await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Réglages' }));
    await screen.findByRole('heading', { name: 'Réglages' });
    expect(screen.queryByRole('region', { name: 'Application Android' })).not.toBeInTheDocument();
  });
});

describe('App : bulletin d’avalanche', { timeout: 30000 }, () => {
  const KEY = 'cle-meteofrance-abcdef-123456';
  const CHAMONIX_URL = '/?lat=45.9237&lon=6.8694&nom=Chamonix&alt=1035&dep=Haute-Savoie';

  /** Le bulletin du Mont-Blanc, dont les dates sont decalees au 27 et 28 septembre : l'horloge de l'essai. */
  function bulletinXml(): string {
    return shiftedAvalancheXml(apiMontBlancRaw);
  }

  function serve(options: { xml?: string; status?: number } = {}) {
    const asked: { apikey: string | null; url: string }[] = [];
    let outlines = 0;
    server.use(
      ...liveHandlers(),
      http.get('*/data/massifs-bra.json', () => {
        outlines += 1;
        return HttpResponse.json(massifsJson as never);
      }),
      http.get(AVALANCHE_API_URL, ({ request }) => {
        asked.push({ apikey: request.headers.get('apikey'), url: request.url });
        return options.status === undefined
          ? new HttpResponse(options.xml ?? bulletinXml(), {
              headers: { 'Content-Type': 'text/xml' },
            })
          : new HttpResponse(null, { status: options.status });
      }),
    );
    return { asked, outlines: () => outlines };
  }

  function withKey(): void {
    writePreferences({
      ...defaultPreferences(),
      apiKeys: { meteofrance: KEY, meteofranceObservations: null, infoclimat: null },
    });
  }

  it('lieu en massif sans clé : le feuillet le dit, ne demande rien à Météo-France, et mène aux réglages', async () => {
    const served = serve();
    window.history.replaceState(null, '', CHAMONIX_URL);
    const user = userEvent.setup();
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Bulletin d’avalanche' }, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Mont-Blanc · Alpes du Nord')).toBeInTheDocument();
    expect(screen.getByText(/aucune demande n’est faite sans elle/)).toBeInTheDocument();
    expect(served.asked).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Régler la clé' }));
    expect(await screen.findByRole('heading', { name: 'Réglages' })).toBeInTheDocument();
    expect(
      await screen.findByLabelText('Clé API Météo-France pour le bulletin d’avalanche'),
    ).toBeInTheDocument();
    expect(
      await screen.findByLabelText('Clé API Météo-France pour les mesures des stations'),
    ).toBeInTheDocument();
  });

  it('lieu en massif avec une clé : lit le bulletin avec la clé dans l’en-tête, et le cite avec sa provenance', async () => {
    withKey();
    const served = serve();
    window.history.replaceState(null, '', CHAMONIX_URL);
    render(<App />);
    expect(
      await screen.findByRole(
        'list',
        { name: 'Indice de risque par tranche d’altitude' },
        { timeout: 10000 },
      ),
    ).toHaveAttribute('data-provenance', 'forecast');
    const bands = within(
      screen.getByRole('list', { name: 'Indice de risque par tranche d’altitude' }),
    ).getAllByRole('listitem');
    expect(bands.map((band) => band.textContent)).toEqual([
      'Sous 2000\u00a0m : 1 (faible)',
      'Au-dessus de 2000\u00a0m : 2 (limité)',
    ]);
    expect(
      screen.getByText('Altitude du lieu : 1035 m (lue dans la prévision).'),
    ).toBeInTheDocument();
    expect(served.asked).toHaveLength(1);
    expect(served.asked[0]?.apikey).toBe(KEY);
    // Le numero du massif part, jamais la position ni la cle.
    const url = new URL(served.asked[0]?.url ?? '');
    expect(url.searchParams.get('id-massif')).toBe('3');
    expect(url.search).not.toContain(KEY);
    expect(url.search).not.toContain('45.92');
  });

  it('un bulletin dont l’échéance est passée se dit périmé, sans montrer ses indices', async () => {
    withKey();
    serve({ xml: shiftedAvalancheXml(apiMontBlancRaw, { expired: true }) });
    window.history.replaceState(null, '', CHAMONIX_URL);
    render(<App />);
    expect(
      await screen.findByText(/n’est plus en vigueur/, {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\(faible\)/)).not.toBeInTheDocument();
  });

  it('une clé refusée se dit, avec le moyen de la corriger, sans servir de copie ni citer la clé', async () => {
    withKey();
    serve({ status: 401 });
    window.history.replaceState(null, '', CHAMONIX_URL);
    render(<App />);
    expect(
      await screen.findByText(/Météo-France refuse la clé \(réponse 401\)/, {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Régler la clé' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(KEY);
  });

  it('la lecture rapide garde le bulletin d’avalanche réglé, et le dit une seule fois', async () => {
    writePreferences({
      ...defaultPreferences(),
      apiKeys: { meteofrance: KEY, meteofranceObservations: null, infoclimat: null },
      display: { ...defaultPreferences().display, quick: true },
    });
    serve();
    window.history.replaceState(null, '', CHAMONIX_URL);
    render(<App />);
    expect(
      await screen.findByRole(
        'list',
        { name: 'Indice de risque par tranche d’altitude' },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Bulletin d’avalanche' })).toHaveLength(1);
    // Lecture rapide : le reste de l'accueil complet n'est pas la.
    expect(
      screen.queryByRole('heading', { name: 'Les 24 prochaines heures' }),
    ).not.toBeInTheDocument();
  });

  it('lieu hors massif : aucun feuillet, aucun contour lu, rien demandé à Météo-France', async () => {
    withKey();
    const served = serve();
    server.use(...liveHandlers({ failVerification: true }));
    await openLyon();
    await screen.findByText('Modèle retenu', {}, { timeout: 4000 });
    expect(screen.queryByRole('heading', { name: 'Bulletin d’avalanche' })).not.toBeInTheDocument();
    expect(served.outlines()).toBe(0);
    expect(served.asked).toEqual([]);
  }, 20000);
});

describe('App : deux clés de Météo-France, une par API', { timeout: 30000 }, () => {
  const BULLETIN_KEY = 'cle-du-bulletin-abcdef-123456';
  const STATIONS_KEY = 'cle-des-stations-ghijkl-654321';
  const CHAMONIX_URL = '/?lat=45.9237&lon=6.8694&nom=Chamonix&alt=1035&dep=Haute-Savoie';
  const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';

  function keys(bulletin: string | null, stations: string | null): void {
    writePreferences({
      ...defaultPreferences(),
      apiKeys: { meteofrance: bulletin, meteofranceObservations: stations, infoclimat: null },
    });
  }

  /** Sert la liste et la mesure des stations de Lyon et le bulletin du Mont-Blanc ; note la cle de chaque demande. */
  function serve() {
    const seen: { api: 'stations' | 'bulletin'; apikey: string | null }[] = [];
    const bron = FIXTURE_STATIONS[0];
    if (bron === undefined) {
      throw new Error('station de reference absente');
    }
    server.use(
      ...liveHandlers(),
      http.get('*/data/massifs-bra.json', () => HttpResponse.json(massifsJson as never)),
      http.get(buildStationListUrl(), ({ request }) => {
        seen.push({ api: 'stations', apikey: request.headers.get('apikey') });
        return new HttpResponse(stationListCsv());
      }),
      http.get(HORAIRE, ({ request }) => {
        seen.push({ api: 'stations', apikey: request.headers.get('apikey') });
        return new HttpResponse(hourlyJson(bron, FIXTURE_NOW.getTime() - 30 * 60_000, ALL_SENSORS));
      }),
      http.get(AVALANCHE_API_URL, ({ request }) => {
        seen.push({ api: 'bulletin', apikey: request.headers.get('apikey') });
        return new HttpResponse(shiftedAvalancheXml(apiMontBlancRaw), {
          headers: { 'Content-Type': 'text/xml' },
        });
      }),
    );
    return seen;
  }

  async function openStationSheet(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    const heading = await screen.findByRole('heading', { name: 'Sol, neige et eau' });
    const details = heading.closest('details');
    const summary = details?.querySelector('summary');
    if (summary === null || summary === undefined) {
      throw new Error('feuillet Sol, neige et eau sans resume');
    }
    await user.click(summary);
  }

  it('lit la station avec la clé des stations quand les deux existent, jamais avec celle du bulletin', async () => {
    keys(BULLETIN_KEY, STATIONS_KEY);
    const seen = serve();
    const user = await openLyon();
    await openStationSheet(user);
    await waitFor(() => expect(seen.filter((call) => call.api === 'stations')).toHaveLength(2), {
      timeout: 10000,
    });
    expect(seen.map((call) => call.apikey)).toEqual([STATIONS_KEY, STATIONS_KEY]);
    expect(document.body.textContent).not.toContain(STATIONS_KEY);
  });

  it('retombe sur la clé du bulletin quand la clé des stations est vide', async () => {
    keys(BULLETIN_KEY, null);
    const seen = serve();
    const user = await openLyon();
    await openStationSheet(user);
    await waitFor(() => expect(seen.filter((call) => call.api === 'stations')).toHaveLength(2), {
      timeout: 10000,
    });
    expect(seen.map((call) => call.apikey)).toEqual([BULLETIN_KEY, BULLETIN_KEY]);
  });

  it('lit la station avec la seule clé des stations, sans clé de bulletin', async () => {
    keys(null, STATIONS_KEY);
    const seen = serve();
    const user = await openLyon();
    await openStationSheet(user);
    await waitFor(() => expect(seen.filter((call) => call.api === 'stations')).toHaveLength(2), {
      timeout: 10000,
    });
    expect(seen.map((call) => call.apikey)).toEqual([STATIONS_KEY, STATIONS_KEY]);
  });

  it('ne lit rien sans aucune clé, et la clé des stations seule ne sert pas au bulletin', async () => {
    keys(null, STATIONS_KEY);
    const seen = serve();
    window.history.replaceState(null, '', CHAMONIX_URL);
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Bulletin d’avalanche' }, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/aucune demande n’est faite sans elle/)).toBeInTheDocument();
    expect(seen.filter((call) => call.api === 'bulletin')).toEqual([]);
  });

  it('lit le bulletin avec la clé du bulletin, pas avec celle des stations', async () => {
    keys(BULLETIN_KEY, STATIONS_KEY);
    const seen = serve();
    window.history.replaceState(null, '', CHAMONIX_URL);
    render(<App />);
    expect(
      await screen.findByRole(
        'list',
        { name: 'Indice de risque par tranche d’altitude' },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    expect(seen.filter((call) => call.api === 'bulletin').map((call) => call.apikey)).toEqual([
      BULLETIN_KEY,
    ]);
  });
});

describe('App : premier lancement', { timeout: 30000 }, () => {
  const REGION = { name: WELCOME_TITLE } as const;

  beforeEach(() => {
    // Un appareil neuf : aucune carte n'a ete fermee.
    localStorage.removeItem('meteo-fr:welcome-closed');
  });

  it('montre les trois cartes avant tout lieu, sans rien bloquer', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    const user = userEvent.setup();
    render(<App />);
    const region = screen.getByRole('region', REGION);
    expect(
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Observé', 'Estimé', 'Prévu']);
    // La recherche, le lieu d'exemple et les reglages restent a portee : les cartes sont dans le flux.
    expect(screen.getByRole('button', { name: /^Paris, / })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Réglages' })).toBeEnabled();
    await user.type(screen.getByLabelText('Chercher une commune'), 'Lyon');
    await user.click(await screen.findByRole('button', { name: 'Lyon, Rhône' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyon' })).toBeInTheDocument();
  });

  it('les montre aussi sur l’onglet Aujourd’hui d’un lieu, au-dessus du relevé, pas sur les autres', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    window.history.replaceState(null, '', '/?lat=45.7578&lon=4.832&nom=Lyon&alt=170');
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Lyon' });
    expect(screen.getByRole('region', REGION)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Heure par heure/ }));
    expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Aujourd’hui/ }));
    expect(screen.getByRole('region', REGION)).toBeInTheDocument();
  });

  it('retient une carte fermee : au lancement suivant, elle ne revient pas, les autres oui', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Fermer l’explication « Estimé »' }));
    expect(readWelcomeClosed()).toEqual(['estime']);

    cleanup();
    render(<App />);
    const region = screen.getByRole('region', REGION);
    expect(
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Observé', 'Prévu']);
  });

  it('ne montre plus rien une fois les trois fermees, et le focus passe au contenu', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Tout fermer' }));
    expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
    expect(document.getElementById('contenu')).toHaveFocus();
    expect(readWelcomeClosed()).toEqual(['observe', 'estime', 'prevu']);

    cleanup();
    render(<App />);
    expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
  });

  it('redonne le focus au titre du lieu quand la derniere carte se ferme', async () => {
    server.use(...liveHandlers({ failVerification: true }));
    writeWelcomeClosed(['observe', 'estime']);
    window.history.replaceState(null, '', '/?lat=45.7578&lon=4.832&nom=Lyon&alt=170');
    const user = userEvent.setup();
    render(<App />);
    const title = await screen.findByRole('heading', { level: 1, name: 'Lyon' });
    await user.click(screen.getByRole('button', { name: 'Fermer l’explication « Prévu »' }));
    expect(title).toHaveFocus();
  });

  it('garde le lien « Lire » de chaque etiquette et celui de « calculé »', () => {
    render(<App />);
    for (const card of WELCOME_CARDS) {
      expect(screen.getByRole('link', { name: card.readName })).toHaveAttribute(
        'href',
        card.readHref,
      );
    }
    expect(screen.getByRole('link', { name: WELCOME_CALCULATED.readName })).toHaveAttribute(
      'href',
      '/lire.html#calcule',
    );
  });

  it('cache les cartes pendant les reglages, et les remet, comme au premier lancement, apres une purge', async () => {
    const user = userEvent.setup();
    writeWelcomeClosed(['observe', 'estime', 'prevu']);
    render(<App />);
    expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Réglages' }));
    await user.click(screen.getByRole('button', { name: 'Purger les données locales' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la purge' }));
    expect(await screen.findByText('Données locales effacées.')).toBeInTheDocument();
    expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fermer' }));

    expect(screen.getByRole('region', REGION)).toBeInTheDocument();
    expect(readWelcomeClosed()).toEqual([]);
  });
});
