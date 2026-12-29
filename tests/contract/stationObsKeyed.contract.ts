// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { httpStatusOf } from '../../src/data/clients/http';
import { fetchHourlyReading, fetchStationList } from '../../src/data/clients/stationObs';
import { nearbyStations } from '../../src/domain/stationObs';
import type { StationReading } from '../../src/domain/stationObs';
import { LYON, UNREACHABLE, check, expectOk, note } from './support';

/*
 * Observations des stations de Meteo-France (K3b), lues avec une vraie cle : la seule facon de voir si la
 * liste des stations et la mesure horaire gardent la forme que le code attend. Elles ont ete lues pour de
 * vrai le 29 decembre 2026, avec l'accord du proprietaire de la cle : la liste (HTTP 200, 2 146 stations,
 * colonnes attendues : tests/fixtures/live/meteofrance-obs-liste-stations.csv), la mesure horaire de LYON-BRON
 * (HTTP 200, une liste d'un enregistrement : tests/fixtures/live/meteofrance-obs-horaire-lyon-bron.json) et
 * celle de LYON TETE D'OR, la plus proche de Lyon, qui ne publie aucun capteur de sol (HTTP 200, les memes 32
 * champs, le sol et la neige en `null` : tests/fixtures/live/meteofrance-obs-horaire-lyon-tete-d-or.json). Ce
 * controle veille chaque semaine sur elles ; il n'a encore jamais tourne avec la cle du depot (un secret
 * facultatif), ses seuils viennent de ces lectures. Comme celui du bulletin d'avalanche, il n'est lu QUE
 * dans la variable d'environnement METEOFRANCE_API_KEY : sans elle ce controle est ignore, et jamais rouge ; il
 * n'ecrit jamais la cle, et ne part jamais sur une PR (le quota de la cle est celui de son proprietaire). Trois
 * appels par essai : la liste, la mesure de la station la plus proche de Lyon, puis celle de LYON-BRON, la
 * station de REFERENCE : le 29 decembre 2026 elle donnait quatre temperatures du sol, un etat du sol et une
 * hauteur de neige, alors que la plus proche (Tete d'Or) n'a aucun capteur et qu'un champ renomme y passerait
 * pour une absence.
 *
 * Une station qui ne mesure ni le sol ni la neige n'est pas une rupture : le controle le dit. Il ne casse que
 * sur une forme que le code de l'application ne sait plus lire, ou si la station de reference ne donne plus
 * aucune temperature du sol lisible (un champ renomme, une unite changee, ou des capteurs arretes).
 */

const SOURCE = 'observations des stations (API de Météo-France, avec clé)';
const KEY = process.env.METEOFRANCE_API_KEY ?? '';
const ON_PULL_REQUEST = process.env.GITHUB_EVENT_NAME === 'pull_request';
/** LYON-BRON : sa mesure horaire du 29 decembre 2026 donnait le sol (8,1 a 9,9 degres, etat du sol 2, neige 0 m). */
const REFERENCE_STATION = { id: '69029001', name: 'LYON-BRON' } as const;

function refused(status: number | null): string | null {
  if (status === 401) {
    return 'la clé du dépôt est refusée (HTTP 401) : en créer une autre sur le portail, avec une longue validité';
  }
  if (status === 403) {
    return 'accès refusé (HTTP 403) : l’application de la clé n’est probablement pas souscrite à l’API « Données d’observation »';
  }
  return null;
}

interface HourlyRead {
  readonly reading: StationReading;
  readonly ageMinutes: number;
}

/** La mesure horaire d'une station, ou `null` (avec une note) quand la station n'a rien a comparer. */
async function readHourly(stationId: string, label: string): Promise<HourlyRead | null> {
  const hourly = await fetchHourlyReading(stationId, KEY.trim(), { retries: 0 });
  if (!hourly.ok) {
    const status = httpStatusOf(hourly.failure);
    const why = refused(status);
    if (why !== null) {
      throw new Error(`${UNREACHABLE} ${SOURCE} : ${why}`);
    }
    // Une station qui n'a rien publie n'est pas une rupture de format.
    if (status === 404) {
      note(`${SOURCE} : la station ${label} n’a rien publié (HTTP 404), rien à comparer.`);
      return null;
    }
  }
  const reading = expectOk(SOURCE, hourly);
  if (reading === null) {
    // La liste vide que le swagger documente (« station absente ou inexistante ») : rien a comparer.
    note(
      `${SOURCE} : la station ${label} répond par une liste vide (station absente), rien à comparer.`,
    );
    return null;
  }
  const ageMinutes = Math.round((Date.now() - reading.validityMs) / 60_000);
  check(
    SOURCE,
    ageMinutes >= 0 && ageMinutes <= 24 * 60,
    `la mesure de la station ${label} date de ${ageMinutes} minutes : la station publie sur 24 h au plus`,
  );
  return { reading, ageMinutes };
}

function summary({ reading, ageMinutes }: HourlyRead): string {
  const { cm10, cm20, cm50, cm100 } = reading.soil;
  const soil = [cm10, cm20, cm50, cm100].map((value) => (value === null ? 'nul' : String(value)));
  return `mesure vieille de ${ageMinutes} min ; sol ${soil.join(' / ')} °C, état du sol ${String(reading.groundState)}, neige ${String(reading.snowDepthMetres)} m`;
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

      const nearestRead = await readHourly(nearest.id, `${nearest.name} (${nearest.id})`);
      note(
        `${SOURCE} : ${stations.length} stations, la plus proche de Lyon est ${nearest.name} (${nearest.id}) à ${nearest.distanceKm} km${nearestRead === null ? '' : ` ; ${summary(nearestRead)}`}.`,
      );

      // La station de reference : elle donnait le sol le 29 decembre 2026, donc une mesure sans aucune
      // temperature du sol lisible (kelvins attendus) dit un champ renomme, une unite changee ou des capteurs arretes.
      const reference =
        nearest.id === REFERENCE_STATION.id
          ? nearestRead
          : await readHourly(
              REFERENCE_STATION.id,
              `${REFERENCE_STATION.name} (${REFERENCE_STATION.id})`,
            );
      if (reference === null) {
        return;
      }
      const { cm10, cm20, cm50, cm100 } = reference.reading.soil;
      check(
        SOURCE,
        [cm10, cm20, cm50, cm100].some((value) => value !== null),
        `la station de référence ${REFERENCE_STATION.name} (${REFERENCE_STATION.id}) donnait quatre températures du sol le 29 décembre 2026 et n’en donne plus aucune de lisible : un champ a changé de nom, l’unité (les kelvins) a changé, ou la station a perdu ses capteurs`,
      );
      note(`${SOURCE} : station de référence ${REFERENCE_STATION.name} : ${summary(reference)}.`);
    });
  },
);
