import { describe, it } from 'vitest';
import departments from '../../public/data/departements-fr.json';
import { request, requestText } from '../../src/data/clients/http';
import {
  buildBulletinUrl,
  buildListUrl,
  latestBulletinFolder,
  mapVigilance,
} from '../../src/data/clients/vigilance';
import { BULLETIN_STALE_HOURS } from '../../src/domain/vigilance';
import { check, expectOk, expectSameShape } from './support';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

describe('Météo-France : vigilance (bucket public des bulletins officiels)', () => {
  it('donne un bulletin récent pour chaque département, avec la forme attendue', async () => {
    // Le dossier du dernier bulletin : celui d'aujourd'hui (jour UTC), ou d'hier juste après minuit UTC.
    const nowMs = Date.now();
    let folder: string | null = null;
    for (const day of [nowMs, nowMs - DAY_MS]) {
      const listing = expectOk('vigilance (liste)', await requestText(buildListUrl(day)));
      folder = expectOk('vigilance (liste)', latestBulletinFolder(listing));
      if (folder !== null) {
        break;
      }
    }
    check('vigilance', folder !== null, "aucun dossier de bulletin aujourd'hui ni hier");
    if (folder === null) {
      return;
    }
    const raw = expectOk('vigilance', await request<unknown>(buildBulletinUrl(folder)));
    expectSameShape('vigilance', raw, 'vigilance-cdp-carte-externe.json');

    // Le Rhône : lisible, avec des périodes cohérentes.
    const rhone = expectOk('vigilance (lecture)', mapVigilance(raw, '69'));
    check('vigilance', rhone.periods.length > 0, 'aucune période pour le Rhône');
    check(
      'vigilance',
      rhone.periods.every((period) => period.endUtcMs > period.beginUtcMs),
      'une période finit avant de commencer',
    );

    // Un bulletin qui cesse d'être renouvelé répond toujours : sans cette vérification, la vigilance
    // d'il y a dix jours passerait pour celle d'aujourd'hui (c'était le cas du jeu d'Opendatasoft).
    // Même seuil que l'application, qui dit « trop ancien » au-delà.
    const ageHours = (Date.now() - rhone.issuedUtcMs) / HOUR_MS;
    check(
      'vigilance',
      ageHours < BULLETIN_STALE_HOURS,
      `bulletin vieux de ${ageHours.toFixed(1)} h (seuil de l'application : ${BULLETIN_STALE_HOURS} h)`,
    );

    // Tous les départements que l'application sait localiser ont une ligne dans le bulletin : un code
    // renommé (2A, 2B) ferait taire la vigilance d'un département, sans autre signe.
    const unreadable = departments
      .map((department) => department.code)
      .filter((code) => !mapVigilance(raw, code).ok);
    check(
      'vigilance',
      unreadable.length === 0,
      `départements absents du bulletin : ${unreadable.join(', ')}`,
    );

    // Le littoral (code suivi de « 10 ») se lit toujours : les Bouches-du-Rhône l'ont.
    const bouches = expectOk('vigilance (lecture)', mapVigilance(raw, '13'));
    check(
      'vigilance',
      bouches.periods.some((period) => period.coastal && period.phenomenon === 'waves'),
      'aucune période littorale (vagues-submersion) pour les Bouches-du-Rhône',
    );
  });
});
