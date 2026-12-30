import { climateBody } from '../fixtures/climate';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { NO_BULLETIN_BODY, shiftedAvalancheXml } from '../fixtures/avalanche';
import { shiftedMarine } from '../fixtures/marine';
import type { MarineCapture } from '../fixtures/marine';
import { withGustsAndSnow } from '../fixtures/gridExtras';
import type { RawGridPoint } from '../fixtures/gridExtras';
import { shiftedRelay } from '../fixtures/relay';
import { shiftedObservations, withoutStations } from '../fixtures/river';
import { withSnow } from '../fixtures/snowForecast';
import type { RawForecast } from '../fixtures/snowForecast';
import { soilResponse } from '../fixtures/soil';
import type { RelayFile } from '../fixtures/relay';
import { stationPointPayload } from '../fixtures/stationPoint';
import { ALL_SENSORS, FIXTURE_STATIONS, hourlyJson, stationListCsv } from '../fixtures/stationObs';
import type { HourlyValues } from '../fixtures/stationObs';
import { VIGILANCE_BUCKET, bucketListing, rhoneBulletin } from '../fixtures/vigilance';
import type { RhoneOptions } from '../fixtures/vigilance';
import { stubTileRequests } from './tileStub';

/*
 * Bouchon reseau des tests de bout en bout : chaque API interrogee par
 * l'application recoit une vraie reponse, enregistree le 28 septembre 2026
 * a 13h27 UTC pour Lyon (tests/fixtures/live/). L'horloge du navigateur est
 * figee au meme instant : les echeances, la cascade et la verification
 * sont ainsi celles d'un vrai releve, mais deterministes. Aucune requete
 * ne part vers Open-Meteo, Meteostat, le bucket de Meteo-France ou les serveurs de
 * tuiles.
 */

const LIVE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'live');

/** Instant d'enregistrement des fixtures. */
export const FIXTURE_NOW = new Date('2026-09-28T13:27:00Z');

function fixture(name: string): Buffer {
  return readFileSync(join(LIVE, name));
}

function json(body: Buffer) {
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body,
  };
}

export interface StubOptions {
  /**
   * `external` : l'essai conduit lui-meme l'horloge (`page.clock.install`, avant cet appel), pour faire
   * passer des heures : le bouchon ne la fige pas. Par defaut, elle est figee a l'instant des fixtures.
   */
  readonly clock?: 'fixed' | 'external';
  /** Fait echouer la prevision principale (etat d'erreur). */
  readonly failForecast?: boolean;
  /**
   * De la neige, puis un melange de pluie et de neige, dans la prevision principale : la capture reelle
   * de Lyon avec des heures et deux jours reecrits A LA MAIN (tests/fixtures/snowForecast.ts, pas une
   * capture : aucune capture versionnee ne porte de neige). Le 28 septembre de 15 h a 20 h et le 29 de
   * 6 h a 10 h.
   */
  readonly forecastSnow?: boolean;
  /** Fait echouer la verification (exercice du repli). */
  readonly failVerification?: boolean;
  /**
   * Publie le fichier du relais des observations, dont le bulletin le plus recent a cet age a
   * l'instant fige. Sans cette option le relais n'est pas publie (404, l'etat avant la premiere
   * publication) : la page reste celle des captures visuelles.
   */
  readonly relay?: { readonly ageMinutes: number };
  /**
   * Instant (ISO UTC) de la derniere image publiee du satellite. L'horloge reste figee a midi :
   * un instant de nuit simule un service dont la derniere image est de nuit.
   */
  readonly satelliteLatest?: string;
  /**
   * Bulletin de vigilance du Rhone (tests/fixtures/vigilance.ts) : par defaut tout vert, emis a 16 h
   * (14 h UTC) le jour fige. `storms: 3` : orages en orange aujourd'hui ; `issued`, `middle` et `end`
   * decalent le bulletin (un bulletin ancien).
   */
  readonly vigilance?: RhoneOptions;
  /**
   * Publie la derniere APK, dont les notes disent cette version (« Version : 0.1.N (code N) »).
   * Sans cette option la publication repond 404 : un test qui ne s'y interesse pas n'en voit rien
   * (et l'application n'interroge GitHub que dans l'application Android, que seuls les essais de
   * mise a jour simulent).
   */
  readonly apkRelease?: { readonly versionCode: number | null };
  /**
   * Bulletin d'avalanche de Meteo-France (API DonneesPubliquesBRA, `public-api.meteofrance.fr`) : la
   * capture reelle du Mont-Blanc, dates decalees sur le jour fige (tests/fixtures/avalanche.ts). Sans
   * cette option le service repond « pas de bulletin » (404), comme hors saison. `expired` : un bulletin
   * dont l'echeance est passee ; `status` : repond ce code a la place (401 pour une cle refusee).
   */
  readonly avalanche?: { readonly expired?: boolean; readonly status?: number };
  /**
   * Sol, neige et evapotranspiration d'ICON : la reponse CONSTRUITE A LA MAIN de tests/fixtures/soil.ts
   * (pas une capture, voir ce fichier), sept jours depuis le jour fige, sans neige par defaut. `snow` :
   * une semaine de neige ; `status` : repond ce code a la place (429 pour un quota epuise).
   */
  readonly soil?: { readonly snow?: boolean; readonly status?: number };
  /**
   * Grille de la carte de prevision : la capture reelle ne porte que quatre variables (sans rafales ni
   * neige). `extras` y ajoute les rafales et la neige CONSTRUITES A LA MAIN de tests/fixtures/gridExtras.ts
   * (pas une capture, voir ce fichier) ; sans elle, ces deux series manquent, comme chez un modele qui ne
   * les fournit pas. Avec `extras`, la grille a la forme que le service a donnee le 29 decembre 2026 :
   * AROME HD (le modele retenu) donne les rafales mais sa neige est toute a null, AROME France donne la
   * neige. `neighbourStatus` : AROME France repond ce code a la place (429 pour un quota epuise).
   */
  readonly grid?: { readonly extras?: boolean; readonly neighbourStatus?: number };
  /**
   * Hub'Eau (stations de mesure des cours d'eau, `hubeau.eaufrance.fr`) : les captures reelles de Lyon
   * du 29 decembre 2026, dates decalees pour que la mesure la plus recente ait `ageMinutes` minutes a
   * l'instant fige (27 par defaut : la derniere mesure tombe a 13 h UTC pile, et les mesures de dix minutes
   * restent sur les heures pleines, comme dans la reponse du service). `silent` : stations en service qui n'ont rien transmis (leurs mesures sont retirees) ;
   * `status` : repond ce code a la place (429 pour un quota epuise). Sans cette option, aucune station
   * n'est en service autour du lieu (reponse vide) : un essai qui ouvre le feuillet voit « aucune station ».
   */
  readonly river?: {
    readonly ageMinutes?: number;
    readonly silent?: readonly string[];
    readonly status?: number;
  };
  /**
   * Observations des stations de Meteo-France (API « Donnees d'observation », `public-api.meteofrance.fr/public/DPObs/v2`) :
   * la liste des stations (quatre lignes REELLES du service, servie comme il la sert : fichier texte annonce en
   * ISO-8859-1, en piece jointe) puis la mesure horaire de chacune, COPIE de l'enregistrement reel de Lyon-Bron
   * (une station qui mesure le sol) ou, sans aucune valeur de sol ni de neige, de celui de Lyon Tete d'Or (une
   * station qui ne le mesure pas : ses champs absents sont des `null`), lus le 29 decembre 2026 (tests/fixtures/
   * stationObs.ts : seuls changent la station, les instants et les valeurs de sol et de neige). `values` : les
   * valeurs de la mesure (une station qui mesure tout, par defaut) ; `ageMinutes` : l'age de la mesure a
   * l'instant fige (30 par defaut) ; `silent` : numeros de stations qui n'ont rien publie (404) ; `listStatus` et
   * `status` : repondent ce code a la place, pour la liste et pour la mesure. Sans cette option, l'API repond 403,
   * comme quand l'application liee a la cle n'est pas abonnee a cette API.
   */
  readonly stationObs?: {
    readonly values?: HourlyValues;
    readonly ageMinutes?: number;
    readonly silent?: readonly string[];
    readonly listStatus?: number;
    readonly status?: number;
  };
}

const FORBIDDEN_BODY = '{"code":"900908","message":"Resource forbidden "}';

/** L'API d'observations de Meteo-France, bouchee comme `StubOptions.stationObs` le demande. */
function fulfillStationObs(
  route: Route,
  url: URL,
  stub: StubOptions['stationObs'],
  cors: Readonly<Record<string, string>>,
) {
  const failure = (status: number) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: cors,
      body: status === 403 ? FORBIDDEN_BODY : '{"code":"900901","message":"Invalid Credentials"}',
    });
  if (stub === undefined) {
    return failure(403);
  }
  if (url.pathname.endsWith('/liste-stations')) {
    return stub.listStatus !== undefined
      ? failure(stub.listStatus)
      : route.fulfill({
          status: 200,
          // Les en-tetes reels de la reponse du 29 decembre 2026 : un fichier texte en piece jointe.
          contentType: 'text/plain; charset=ISO-8859-1',
          headers: {
            ...cors,
            'content-disposition': 'attachment; filename="liste-stations-obs-metropole-om.csv"',
          },
          body: stationListCsv(),
        });
  }
  const id = url.searchParams.get('id_station') ?? '';
  const station = FIXTURE_STATIONS.find((candidate) => candidate.id === id);
  if (stub.status !== undefined) {
    return failure(stub.status);
  }
  if (
    !url.pathname.endsWith('/station/horaire') ||
    station === undefined ||
    stub.silent?.includes(id)
  ) {
    return route.fulfill({
      status: 404,
      headers: cors,
      contentType: 'application/json',
      body: '{}',
    });
  }
  const validityMs = FIXTURE_NOW.getTime() - (stub.ageMinutes ?? 30) * 60_000;
  const requestedAt = FIXTURE_NOW.toISOString().replace('.000Z', 'Z');
  return route.fulfill({
    status: 200,
    // Les en-tetes reels de la reponse du 29 decembre 2026 : du JSON en UTF-8, en piece jointe dont le nom
    // porte le numero de la station et l'instant de la demande.
    contentType: 'application/json; charset=UTF-8',
    headers: {
      ...cors,
      'content-disposition': `attachment; filename="obs-horaire_${id}_${requestedAt}.json"`,
    },
    body: hourlyJson(station, validityMs, stub.values ?? ALL_SENSORS),
  });
}

/** La serie de chaque station des captures de Hub'Eau (celle de l'Yzeron est lue a Craponne). */
const RIVER_SERIES: Readonly<Record<string, string>> = {
  U472002001: 'hubeau-series-saone-lyon.json',
  V300002002: 'hubeau-series-rhone-perrache.json',
  V301502002: 'hubeau-series-yzeron.json',
};

export async function stubApis(page: Page, options: StubOptions = {}): Promise<void> {
  if (options.clock !== 'external') {
    await page.clock.setFixedTime(FIXTURE_NOW);
  }
  await stubTileRequests(
    page,
    options.satelliteLatest === undefined ? {} : { satelliteLatest: options.satelliteLatest },
  );

  await page.route('https://api.open-meteo.com/v1/forecast**', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('minutely_15')) {
      return route.fulfill(json(fixture('nowcast-lyon.json')));
    }
    // Carte de prevision : une grille de points en listes paralleles.
    if (url.searchParams.get('latitude')?.includes(',') === true) {
      if (options.grid?.extras === true) {
        // La forme reelle du service (29 decembre 2026) : AROME HD ne donne pas la neige, AROME France la donne.
        const gives = url.searchParams.get('models') !== 'meteofrance_arome_france_hd';
        if (gives && options.grid.neighbourStatus !== undefined) {
          return route.fulfill({
            status: options.grid.neighbourStatus,
            headers: { 'access-control-allow-origin': '*' },
          });
        }
        const captured = JSON.parse(
          fixture('grid-lyon-arome.json').toString('utf8'),
        ) as RawGridPoint[];
        return route.fulfill(
          json(Buffer.from(JSON.stringify(withGustsAndSnow(captured, { snow: gives })))),
        );
      }
      return route.fulfill(json(fixture('grid-lyon-arome.json')));
    }
    // Sol, neige et ET0 : la seule requete qui demande les profondeurs du sol.
    if (url.searchParams.get('hourly')?.includes('soil_temperature') === true) {
      const stub = options.soil;
      if (stub?.status !== undefined) {
        return route.fulfill({
          status: stub.status,
          headers: { 'access-control-allow-origin': '*' },
        });
      }
      return route.fulfill(
        json(Buffer.from(JSON.stringify(soilResponse(stub?.snow === true ? { snow: true } : {})))),
      );
    }
    // Modeles au point de la station : reponse synthetique (voir le fichier).
    if (url.searchParams.has('past_hours')) {
      return route.fulfill(json(Buffer.from(JSON.stringify(stationPointPayload()))));
    }
    if (options.failForecast === true) {
      return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } });
    }
    if (options.forecastSnow === true) {
      const body = JSON.parse(fixture('forecast-lyon.json').toString('utf-8')) as RawForecast;
      return route.fulfill(json(Buffer.from(JSON.stringify(withSnow(body)))));
    }
    return route.fulfill(json(fixture('forecast-lyon.json')));
  });
  await page.route('https://ensemble-api.open-meteo.com/**', (route) =>
    route.fulfill(json(fixture('ensemble-lyon.json'))),
  );
  await page.route('https://previous-runs-api.open-meteo.com/**', (route) =>
    options.failVerification === true
      ? route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' } })
      : route.fulfill(json(fixture('previous-runs-bron.json'))),
  );
  await page.route('https://archive-api.open-meteo.com/**', (route) =>
    new URL(route.request().url()).searchParams.has('daily')
      ? route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(climateBody()),
        })
      : route.fulfill(json(fixture('archive-lyon.json'))),
  );
  await page.route('https://air-quality-api.open-meteo.com/**', (route) =>
    route.fulfill(json(fixture('air-quality-lyon.json'))),
  );
  await page.route('https://geocoding-api.open-meteo.com/**', (route) =>
    route.fulfill(json(fixture('geocoding-lyon.json'))),
  );
  await page.route('https://data.meteostat.net/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/gzip',
      headers: { 'access-control-allow-origin': '*' },
      body: fixture('meteostat-07480-2026.csv.gz'),
    }),
  );
  // Vigilance : la liste d'un jour du bucket officiel (un dossier de bulletin, quel que soit le jour
  // demande : l'horloge est figee) puis le bulletin national, ici celui du seul Rhone.
  await page.route(`${VIGILANCE_BUCKET}/**`, (route) => {
    const url = new URL(route.request().url());
    return url.searchParams.has('list-type')
      ? route.fulfill({
          status: 200,
          contentType: 'application/xml',
          headers: { 'access-control-allow-origin': '*' },
          body: bucketListing(url.searchParams.get('prefix') ?? '', ['050004']),
        })
      : route.fulfill(json(Buffer.from(JSON.stringify(rhoneBulletin(options.vigilance)))));
  });
  // Mer : les captures reelles de Marseille (Mediterranee, sans maree sensible) et de Dunkerque
  // (mer du Nord, maree de presque 5 m), dont l'axe du temps est decale sur le jour fige de l'horloge.
  // La latitude demandee choisit la capture : le reste de la reponse est celui du service.
  await page.route('https://marine-api.open-meteo.com/**', (route) => {
    const latitude = Number(new URL(route.request().url()).searchParams.get('latitude'));
    const capture = JSON.parse(
      fixture(latitude > 50 ? 'marine-dunkerque.json' : 'marine-marseille.json').toString('utf8'),
    ) as MarineCapture;
    return route.fulfill(json(Buffer.from(JSON.stringify(shiftedMarine(capture, '2026-09-28')))));
  });
  // Cours d'eau : Hub'Eau repond avec l'en-tete CORS, erreurs comprises. Sans option, aucune station.
  await page.route('https://hubeau.eaufrance.fr/**', (route) => {
    const cors = { 'access-control-allow-origin': '*' };
    const stub = options.river;
    if (stub?.status !== undefined) {
      return route.fulfill({ status: stub.status, headers: cors });
    }
    const url = new URL(route.request().url());
    const empty = Buffer.from(JSON.stringify({ count: 0, data: [] }));
    if (url.pathname.endsWith('/referentiel/stations')) {
      return route.fulfill(json(stub === undefined ? empty : fixture('hubeau-stations-lyon.json')));
    }
    if (stub === undefined) {
      return route.fulfill(json(empty));
    }
    const code = url.searchParams.get('code_entite') ?? '';
    const file = code.includes(',') ? 'hubeau-probe-lyon.json' : RIVER_SERIES[code];
    if (file === undefined) {
      return route.fulfill(json(empty));
    }
    const capture = JSON.parse(fixture(file).toString('utf8')) as unknown;
    const shifted = shiftedObservations(
      withoutStations(capture, stub.silent ?? []),
      FIXTURE_NOW.getTime(),
      stub.ageMinutes ?? 27,
    );
    return route.fulfill(json(Buffer.from(JSON.stringify(shifted))));
  });
  // Bulletin d'avalanche et observations des stations (meme passerelle). La cle part dans l'en-tete `apikey`, ce qui declenche une requete de controle
  // (OPTIONS) que le vrai service accepte (200, `apikey` permis, toutes origines) : on la repete ici, pour
  // les navigateurs ou Playwright ne la traite pas seul. Les reponses d'erreur portent l'en-tete CORS.
  await page.route('https://public-api.meteofrance.fr/**', (route) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'apikey',
      'access-control-allow-methods': 'GET',
    };
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 200, headers: cors });
    }
    const requested = new URL(route.request().url());
    if (requested.pathname.startsWith('/public/DPObs/v2/')) {
      return fulfillStationObs(route, requested, options.stationObs, cors);
    }
    if (requested.pathname.startsWith('/public/DPObs/')) {
      // Une adresse sans la version de l'API (/v2, donnee par son swagger) : la passerelle refuse (403,
      // 900908), comme elle l'a fait le 29 decembre 2026 pour une adresse sans version. Un essai qui lit
      // une autre adresse que celle du swagger echoue donc ici, et non pas en production.
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        headers: cors,
        body: '{"code":"900908","message":"Resource forbidden ","description":"Resource forbidden "}',
      });
    }
    const stub = options.avalanche;
    if (stub === undefined || stub.status !== undefined) {
      const status = stub?.status ?? 404;
      return route.fulfill({
        status,
        contentType: 'application/json',
        headers: cors,
        body:
          status === 404 ? NO_BULLETIN_BODY : '{"code":"900901","message":"Invalid Credentials"}',
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'text/xml; charset=utf-8',
      headers: cors,
      body: shiftedAvalancheXml(fixture('avalanche-bra-api-mont-blanc.xml').toString('utf8'), {
        expired: stub.expired === true,
      }),
    });
  });
  // Publication de l'APK : api.github.com repond avec l'en-tete CORS, 404 compris. La capture reelle du
  // 28 decembre 2026, dont seules les notes changent pour dire la version voulue.
  await page.route('https://api.github.com/**', (route) => {
    if (options.apkRelease === undefined) {
      return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
    }
    const { versionCode } = options.apkRelease;
    const capture = JSON.parse(
      fixture('github-release-apk-latest.json').toString('utf8'),
    ) as Record<string, unknown>;
    const notes =
      versionCode === null
        ? 'APK de debug de Relevé. Commit : 920bf07. Remplacé par chaque nouvel envoi.'
        : `APK de debug de Relevé. Commit : 920bf07. Version : 0.1.${versionCode} (code ${versionCode}). Remplacé par chaque nouvel envoi.`;
    return route.fulfill(json(Buffer.from(JSON.stringify({ ...capture, body: notes }))));
  });
  // Relais des observations : raw.githubusercontent.com repond avec l'en-tete CORS, 404 compris.
  await page.route('https://raw.githubusercontent.com/**', (route) =>
    options.relay === undefined
      ? route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } })
      : route.fulfill(
          json(
            Buffer.from(
              JSON.stringify(
                shiftedRelay(
                  JSON.parse(fixture('relay-france.json').toString('utf8')) as RelayFile,
                  FIXTURE_NOW,
                  options.relay.ageMinutes,
                ),
              ),
            ),
          ),
        ),
  );
}

/** URL partagee de Lyon, telle que l'application la produit. */
export const LYON_URL = '/?lat=45.7578&lon=4.832&nom=Lyon&alt=170&dep=Rh%C3%B4ne';
