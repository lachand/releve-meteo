// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { httpStatusOf } from '../../src/data/clients/http';
import { fetchHourlyReading, fetchStationList } from '../../src/data/clients/stationObs';
import { nearbyStations } from '../../src/domain/stationObs';
import { LYON, UNREACHABLE, check, expectOk, note } from './support';

/*
 * Observations des stations de Meteo-France (K3b), lues avec une vraie cle : la seule facon de voir si la
 * liste des stations et la mesure horaire ont la forme que le code attend. La LISTE a ete lue pour de vrai le
 * 29 decembre 2026 (HTTP 200, 2 146 stations, colonnes attendues : tests/fixtures/live/meteofrance-obs-liste-
 * stations.csv) ; la MESURE HORAIRE, elle, a ete ecrite d'apres la documentation, SANS reponse reelle (voir
 * « Ecarts constates » du BACKLOG, 29 decembre 2026) : ce controle est la premiere occasion de la verifier, et
 * veillera chaque semaine sur les deux. Comme celui du bulletin d'avalanche, il
 * n'est lu QUE dans la variable d'environnement METEOFRANCE_API_KEY (un secret du depot, facultatif : sans lui
 * ce controle est ignore, et jamais rouge), n'ecrit jamais la cle, et ne part jamais sur une PR (le quota de la
 * cle est celui de son proprietaire). Deux appels par essai : la liste, puis la mesure de la station la plus
 * proche de Lyon.
 *
 * Une station qui ne mesure ni le sol ni la neige n'est pas une rupture : le controle le dit. Il ne casse que
 * sur une forme que le code de l'application ne sait plus (ou ne sait pas encore) lire.
 */

const SOURCE = 'observations des stations (API de Météo-France, avec clé)';
const KEY = process.env.METEOFRANCE_API_KEY ?? '';
const ON_PULL_REQUEST = process.env.GITHUB_EVENT_NAME === 'pull_request';

function refused(status: number | null): string | null {
  if (status === 401) {
    return 'la clé du dépôt est refusée (HTTP 401) : en créer une autre sur le portail, avec une longue validité';
  }
  if (status === 403) {
    return 'accès refusé (HTTP 403) : l’application de la clé n’est probablement pas souscrite à l’API « Données d’observation »';
  }
  return null;
}

describe.skipIf(KEY.trim() === '' || ON_PULL_REQUEST)(
  'Météo-France : observations des stations, lues avec une clé',
  () => {
    it('donne une liste de stations que le code lit, avec une station proche de Lyon et une mesure horaire lisible', async () => {
      const list = await fetchStationList(KEY.trim(), { retries: 0 });
      if (!list.ok) {
        const why = refused(httpStatusOf(list.failure));
        if (why !== null) {
          throw new Error(`${UNREACHABLE} ${SOURCE} : ${why}`);
        }
      }
      const stations = expectOk(SOURCE, list);
      // 2 146 le 29 decembre 2026 (metropole et outre-mer) : moins de 1 000 dirait un fichier tronque.
      check(
        SOURCE,
        stations.length >= 1000,
        `la liste ne compte que ${stations.length} stations (2 146 le 29 décembre 2026)`,
      );
      // Le service annonce ISO-8859-1 pour un fichier qui est aujourd'hui en ASCII pur, et `response.text()` lit
      // en UTF-8 : un nom accentue en Latin-1 deviendrait U+FFFD. Mieux vaut le dire que l'afficher.
      const damaged = stations.filter((station) => station.name.includes('\uFFFD'));
      check(
        SOURCE,
        damaged.length === 0,
        `${damaged.length} noms de stations portent un caractère de remplacement (U+FFFD) : le fichier n’est plus en ASCII ni en UTF-8, ajouter la lecture en ISO-8859-1`,
      );

      const near = nearbyStations(stations, LYON.latitude, LYON.longitude);
      check(SOURCE, near.length > 0, 'aucune station à moins de 50 km de Lyon');
      const nearest = near[0];
      if (nearest === undefined) {
        return;
      }

      const hourly = await fetchHourlyReading(nearest.id, KEY.trim(), { retries: 0 });
      if (!hourly.ok) {
        const status = httpStatusOf(hourly.failure);
        const why = refused(status);
        if (why !== null) {
          throw new Error(`${UNREACHABLE} ${SOURCE} : ${why}`);
        }
        // Une station qui n'a rien publie n'est pas une rupture de format.
        if (status === 404) {
          note(`${SOURCE} : la station ${nearest.id} n’a rien publié (HTTP 404), rien à comparer.`);
          return;
        }
      }
      const reading = expectOk(SOURCE, hourly);
      if (reading === null) {
        // La liste vide que le swagger documente (« station absente ou inexistante ») : rien a comparer.
        note(
          `${SOURCE} : la station ${nearest.id} répond par une liste vide (station absente), rien à comparer.`,
        );
        return;
      }
      const ageMinutes = Math.round((Date.now() - reading.validityMs) / 60_000);
      check(
        SOURCE,
        ageMinutes >= 0 && ageMinutes <= 24 * 60,
        `la mesure date de ${ageMinutes} minutes : la station publie sur 24 h au plus`,
      );
      const { cm10, cm20, cm50, cm100 } = reading.soil;
      note(
        `${SOURCE} : ${stations.length} stations, la plus proche de Lyon est ${nearest.name} (${nearest.id}) à ${nearest.distanceKm} km ; mesure vieille de ${ageMinutes} min ; sol ${[cm10, cm20, cm50, cm100].map((value) => (value === null ? 'nul' : String(value))).join(' / ')} °C, état du sol ${String(reading.groundState)}, neige ${String(reading.snowDepthMetres)} m.`,
      );
    });
  },
);
