import { describe, it } from 'vitest';
import { request } from '../../src/data/clients/http';
import {
  buildProbeUrl,
  buildSeriesUrl,
  buildStationsUrl,
  mapProbe,
  mapSeries,
  mapStations,
} from '../../src/data/clients/river';
import { RIVER, nearbyStations } from '../../src/domain/river';
import { LYON, check, expectOk, expectSameShape, note } from './support';

/** Les stations de reference de Lyon : la Saone (hauteur) et le Rhone a Perrache (debit), sans seuil ni alerte. */
const SAONE = 'U472002001';
const RHONE = 'V300002002';

/*
 * Stations de mesure des cours d'eau, par Hub'Eau (Eaufrance), service ouvert et sans cle (K1). Le service
 * est interroge avec le vrai code (`buildStationsUrl`, `buildProbeUrl`, `buildSeriesUrl` et leurs mappers) :
 * ce controle verifie sur la vraie reponse ce que l'ecran suppose (formes des captures du 29 decembre 2026,
 * `H` en millimetres et `Q` en litres par seconde, codes d'etat et de methode connus, des mesures de moins de
 * trois heures) et ne depasse pas ce que l'application demande elle-meme : une zone, trois lectures.
 */
describe('Hub’Eau : stations hydrométriques autour de Lyon (hubeau.eaufrance.fr)', () => {
  it('donne les stations en service, leurs mesures récentes et la série de la plus proche, avec les unités et les codes attendus', async () => {
    const now = Date.now();
    const origin = { latitude: LYON.latitude, longitude: LYON.longitude };

    const rawStations = expectOk(
      'stations',
      await request<unknown>(buildStationsUrl(origin), { timeoutMs: 25000 }),
    );
    expectSameShape('stations', rawStations, 'hubeau-stations-lyon.json');
    const stations = expectOk('stations (lecture)', mapStations(rawStations));
    // Vingt-sept le 29 decembre 2026 : sous dix, la zone ne dirait plus un reseau.
    check(
      'stations',
      stations.length >= 10,
      `${stations.length} stations seulement autour de Lyon`,
    );
    const candidates = nearbyStations(stations, origin);
    check(
      'stations',
      candidates.length >= 3,
      `${candidates.length} stations à moins de ${RIVER.radiusKm} km`,
    );

    const rawProbe = expectOk(
      'mesures récentes',
      await request<unknown>(
        buildProbeUrl(
          candidates.map((candidate) => candidate.code),
          now,
        ),
        { timeoutMs: 25000 },
      ),
    );
    expectSameShape('mesures récentes', rawProbe, 'hubeau-probe-lyon.json');
    const probe = expectOk('mesures récentes (lecture)', mapProbe(rawProbe));
    // Le delai que l'ecran tolere : au-dela, il dit « rien transmis depuis plus de 3 h ». Aucune ligne dans
    // la fenetre veut dire que le flux presque temps reel ne vit plus.
    check(
      'mesures récentes',
      probe.some((row) => row.value !== null),
      `aucune mesure des stations proches depuis ${RIVER.probeHours} h`,
    );
    check(
      'mesures récentes',
      probe.some((row) => row.quantity === 'height') &&
        probe.some((row) => row.quantity === 'discharge'),
      'il manque la hauteur ou le débit (codes H et Q)',
    );
    // Un code de methode inconnu serait dit « methode non precisee » : on veut le voir avant l'utilisateur.
    const unknownMethod = probe.filter((row) => row.method === 'unknown');
    check(
      'mesures récentes',
      unknownMethod.length === 0,
      `code de méthode inconnu sur ${unknownMethod.length} mesure(s)`,
    );

    // Les unites : le service ne les donne pas, le code suppose le millimetre et le litre par seconde. La
    // Saone a Lyon fait de un a dix metres, le Rhone a Perrache de dix a dix mille metres cubes par seconde :
    // un autre ordre de grandeur serait une autre unite, et chaque valeur serait fausse sans erreur.
    const saone = probe.find((row) => row.code === SAONE && row.quantity === 'height');
    if (saone?.value === null || saone === undefined) {
      note(`Hub’Eau : la station de référence ${SAONE} n’a rien transmis (hauteur non contrôlée)`);
    } else {
      check(
        'unités',
        saone.value >= 0.3 && saone.value <= 12,
        `hauteur de la Saône à Lyon : ${saone.value} m (attendu entre 0,3 et 12 m)`,
      );
    }
    const rhone = probe.find((row) => row.code === RHONE && row.quantity === 'discharge');
    if (rhone?.value === null || rhone === undefined) {
      note(`Hub’Eau : la station de référence ${RHONE} n’a rien transmis (débit non contrôlé)`);
    } else {
      check(
        'unités',
        rhone.value >= 10 && rhone.value <= 10_000,
        `débit du Rhône à Lyon : ${rhone.value} m³/s (attendu entre 10 et 10 000 m³/s)`,
      );
    }

    // La serie de la station la plus proche qui a transmis : quarante-huit heures, avec etat et methode.
    const transmitting = candidates.find((candidate) =>
      probe.some((row) => row.code === candidate.code && row.value !== null),
    );
    check('série', transmitting !== undefined, 'aucune station proche n’a transmis');
    if (transmitting === undefined) {
      return;
    }
    const rawSeries = expectOk(
      'série',
      await request<unknown>(buildSeriesUrl(transmitting.code, now), { timeoutMs: 25000 }),
    );
    expectSameShape('série', rawSeries, 'hubeau-series-saone-lyon.json');
    const series = expectOk('série (lecture)', mapSeries(rawSeries));
    // Une mesure par heure au moins : sous douze en quarante-huit heures, la courbe n'aurait plus de sens.
    check(
      'série',
      series.length >= 12,
      `${series.length} mesures seulement en ${RIVER.windowHours} h`,
    );
    const unknownState = series.filter(
      (row) => row.status === 'unknown' || row.method === 'unknown',
    );
    check(
      'série',
      unknownState.length === 0,
      `code d’état ou de méthode inconnu sur ${unknownState.length} mesure(s)`,
    );
    note(
      `Hub’Eau : ${stations.length} stations, ${candidates.length} à moins de ${RIVER.radiusKm} km, ` +
        `${probe.length} mesures en ${RIVER.probeHours} h, série de ${transmitting.name} : ${series.length} mesures`,
    );
  });
});
