import { describe, expect, it } from 'vitest';
import type { HttpFailure, HttpResult } from '../data/clients/http';
import {
  AVALANCHE_ALTITUDE_NOTE,
  AVALANCHE_API_NAME,
  AVALANCHE_SOURCE_NOTE,
  MOUNTAIN_BULLETINS_URL,
  METEOFRANCE_PORTAL_URL,
  bandRows,
  expiredSentence,
  failureSentence,
  indexLabel,
  issuedSentence,
  keyTestSentence,
  nextDayHeading,
  officialBulletinUrl,
  placeAltitudeSentence,
  scopeLabel,
  slopesSentence,
  validUntilSentence,
} from './avalanchePresentation';

const NBSP = '\u00a0';
// Le jour de la capture reelle de l'API : lundi 28 decembre 2026, 15 h 40 a Paris.
const NOW = new Date('2026-12-28T14:40:58Z');

describe('liens et noms officiels', () => {
  it('nomme l’API et le portail comme Meteo-France', () => {
    expect(AVALANCHE_API_NAME).toBe('DonneesPubliquesBRA');
    expect(METEOFRANCE_PORTAL_URL).toBe('https://portail-api.meteofrance.fr');
  });

  it('renvoie la page officielle des risques d’avalanche de la zone du massif', () => {
    expect(officialBulletinUrl('Alpes du Nord')).toBe(
      'https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche',
    );
    expect(officialBulletinUrl('Alpes du Sud')).toBe(
      'https://meteofrance.com/meteo-montagne/alpes-du-sud/risques-avalanche',
    );
    expect(officialBulletinUrl('Corse')).toBe(
      'https://meteofrance.com/meteo-montagne/corse/risques-avalanche',
    );
    expect(officialBulletinUrl('Pyrénées')).toBe(
      'https://meteofrance.com/meteo-montagne/pyrenees/risques-avalanche',
    );
  });
});

describe('indices et tranches, tels que publies', () => {
  it('ecrit le nom officiel de l’indice a cote de son chiffre', () => {
    expect(indexLabel(1)).toBe('1 (faible)');
    expect(indexLabel(3)).toBe('3 (marqué)');
    expect(indexLabel(5)).toBe('5 (très fort)');
  });

  it('dit chaque tranche comme le bulletin la decrit, sans la deviner', () => {
    expect(scopeLabel({ kind: 'massif' })).toBe('Tout le massif');
    expect(scopeLabel({ kind: 'below', altitudeM: 2000 })).toBe(`Sous 2000${NBSP}m`);
    expect(scopeLabel({ kind: 'above', altitudeM: 2200 })).toBe(`Au-dessus de 2200${NBSP}m`);
    expect(scopeLabel({ kind: 'direction', side: 'E' })).toBe('Partie est du massif');
    expect(scopeLabel({ kind: 'direction', side: 'S' })).toBe('Partie sud du massif');
    expect(scopeLabel({ kind: 'direction', side: 'O' })).toBe('Partie ouest du massif');
    expect(scopeLabel({ kind: 'direction', side: 'N' })).toBe('Partie nord du massif');
    expect(scopeLabel({ kind: 'unknown', raw: '<>2000' })).toBe(
      'Zone « <>2000 » (telle que publiée)',
    );
  });

  it('range les tranches en lignes, avec l’evolution quand le bulletin en annonce une', () => {
    expect(
      bandRows([
        { scope: { kind: 'below', altitudeM: 2200 }, index: 2, evolution: 1 },
        { scope: { kind: 'above', altitudeM: 2200 }, index: 3, evolution: null },
      ]),
    ).toEqual([
      {
        key: '0',
        scope: `Sous 2200${NBSP}m`,
        risk: '2 (limité)',
        evolution: 'évoluant en 1 (faible)',
      },
      {
        key: '1',
        scope: `Au-dessus de 2200${NBSP}m`,
        risk: '3 (marqué)',
        evolution: null,
      },
    ]);
  });
});

describe('rose des pentes et altitude du lieu', () => {
  it('liste les orientations en abreviations francaises, dans l’ordre de la rose', () => {
    expect(slopesSentence(['N', 'NE', 'SW', 'NW'])).toBe('Pentes signalées : N, NE, SO, NO.');
    expect(slopesSentence(['E', 'W'])).toBe('Pentes signalées : E, O.');
  });

  it('dit toutes les orientations quand les huit sont signalees, et aucune quand il n’y en a pas', () => {
    expect(slopesSentence(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])).toBe(
      'Pentes signalées : toutes les orientations.',
    );
    expect(slopesSentence([])).toBe('Le bulletin ne désigne aucune orientation de pente.');
  });

  it('donne l’altitude du lieu sans verdict, ou dit qu’elle n’est pas lue', () => {
    expect(placeAltitudeSentence(1035)).toBe(
      `Altitude du lieu : 1035${NBSP}m (lue dans la prévision).`,
    );
    expect(placeAltitudeSentence(1034.6)).toBe(
      `Altitude du lieu : 1035${NBSP}m (lue dans la prévision).`,
    );
    expect(placeAltitudeSentence(0)).toBe('Altitude du lieu : non lue.');
    expect(placeAltitudeSentence(Number.NaN)).toBe('Altitude du lieu : non lue.');
  });
});

describe('dates du bulletin, en heure de Paris', () => {
  const issued = Date.parse('2026-12-27T15:00:00Z');
  const until = Date.parse('2026-12-28T17:00:00Z');

  it('dit l’heure d’emission comme la vigilance : hier 16h, 16h, un jour de la semaine', () => {
    expect(issuedSentence(issued, NOW)).toBe('Bulletin de hier 16h');
    expect(issuedSentence(Date.parse('2026-12-28T14:00:00Z'), NOW)).toBe('Bulletin de 15h');
    expect(issuedSentence(Date.parse('2026-12-26T15:00:00Z'), NOW)).toBe('Bulletin de samedi 16h');
  });

  it('dit jusqu’a quand il vaut', () => {
    expect(validUntilSentence(until, NOW)).toBe('valable jusqu’à aujourd’hui 18h');
    expect(validUntilSentence(Date.parse('2026-12-29T17:00:00Z'), NOW)).toBe(
      'valable jusqu’à demain 18h',
    );
    expect(validUntilSentence(Date.parse('2026-12-30T17:00:00Z'), NOW)).toBe(
      'valable jusqu’à mercredi 18h',
    );
  });

  it('dit un bulletin perime avec sa date entiere, jamais comme celui du jour', () => {
    expect(expiredSentence(until)).toBe(
      'Le dernier bulletin lu pour ce massif a pris fin le 28 décembre à 18h (heure de Paris) : il n’est plus en vigueur, Relevé ne l’affiche pas. Consultez le bulletin officiel.',
    );
  });

  it('titre la tendance du lendemain avec son jour, ou sans', () => {
    expect(nextDayHeading('2026-12-29T00:00:00')).toBe('Tendance pour le 29 décembre');
    // Le formateur de l'application ecrit « 1 janvier » : la meme mise en forme partout.
    expect(nextDayHeading('2027-01-01T00:00:00')).toBe('Tendance pour le 1 janvier');
    expect(nextDayHeading(null)).toBe('Tendance pour le lendemain');
    expect(nextDayHeading('pas une date')).toBe('Tendance pour le lendemain');
  });
});

describe('echecs de lecture du bulletin', () => {
  const http = (status: number): HttpFailure => ({ kind: 'malformed', detail: `HTTP ${status}` });

  it('dit une cle refusee ou perimee, sans jamais en citer une', () => {
    expect(failureSentence(http(401))).toBe(
      'Météo-France refuse la clé (réponse 401). Elle est peut-être expirée ou mal recopiée : une clé générée avec la durée proposée par défaut ne vaut qu’une heure. Corrigez-la dans les réglages.',
    );
  });

  it('dit une souscription manquante pour un 403', () => {
    expect(failureSentence(http(403))).toBe(
      'Météo-France refuse l’accès (réponse 403) : l’application liée à la clé n’est peut-être pas souscrite à l’API DonneesPubliquesBRA, ou sa souscription est terminée.',
    );
  });

  it('dit l’absence de bulletin, avec la saison', () => {
    expect(failureSentence(http(404))).toBe(
      'Météo-France ne publie pas de bulletin pour ce massif en ce moment (réponse 404). Les bulletins paraissent de début novembre à fin mai, chaque jour vers 16 h.',
    );
  });

  it('dit la limite de debit, la panne du service, le reseau et la reponse illisible', () => {
    expect(failureSentence({ kind: 'rate_limited', retryAfterMs: 30000 })).toBe(
      'Météo-France limite le nombre de demandes de cette clé : réessayez dans quelques minutes.',
    );
    expect(failureSentence({ kind: 'server_error', status: 503 })).toBe(
      'Le service de Météo-France ne répond pas correctement pour l’instant (erreur 503).',
    );
    expect(failureSentence({ kind: 'network' })).toBe(
      'Le réseau ne répond pas : le bulletin n’a pas pu être lu.',
    );
    expect(failureSentence({ kind: 'timeout' })).toBe(
      'Le réseau ne répond pas : le bulletin n’a pas pu être lu.',
    );
    expect(failureSentence({ kind: 'malformed', detail: 'réponse illisible (XML)' })).toBe(
      'Météo-France a répondu autrement que prévu : le bulletin n’a pas pu être lu. Consultez le bulletin officiel.',
    );
    expect(failureSentence(http(400))).toBe(
      'Météo-France a répondu par une erreur (HTTP 400) : le bulletin n’a pas pu être lu.',
    );
  });
});

describe('essai d’une cle', () => {
  const failed = (failure: HttpFailure): HttpResult<unknown> => ({ ok: false, failure });

  it('dit une cle acceptee quand le bulletin du Mont-Blanc a ete lu', () => {
    expect(keyTestSentence({ ok: true, value: {} })).toBe(
      'Clé acceptée par Météo-France : le bulletin du Mont-Blanc a été lu.',
    );
  });

  it('dit, hors saison, que le service repond sans refuser la cle', () => {
    expect(keyTestSentence(failed({ kind: 'malformed', detail: 'HTTP 404' }))).toBe(
      'Le service de Météo-France répond et ne refuse pas la clé, mais il ne publie pas de bulletin en ce moment : la saison va de début novembre à fin mai. Réessayez à ce moment-là pour la confirmer.',
    );
  });

  it('reprend les autres echecs tels que le bulletin les dit', () => {
    expect(keyTestSentence(failed({ kind: 'malformed', detail: 'HTTP 401' }))).toBe(
      failureSentence({ kind: 'malformed', detail: 'HTTP 401' }),
    );
    expect(keyTestSentence(failed({ kind: 'network' }))).toBe(failureSentence({ kind: 'network' }));
  });
});

describe('mentions fixes', () => {
  it('dit que les tranches valent pour le massif et que Relevé ne choisit pas pour le lecteur', () => {
    expect(AVALANCHE_ALTITUDE_NOTE).toContain('ensemble du massif');
    expect(AVALANCHE_ALTITUDE_NOTE).toContain('Relevé ne dit pas laquelle s’applique à votre lieu');
  });

  it('dit que le bulletin est celui des previsionnistes, cite tel que publie, sans verdict de Relevé', () => {
    expect(AVALANCHE_SOURCE_NOTE).toContain('Météo-France');
    expect(AVALANCHE_SOURCE_NOTE).toContain('Ce n’est pas un calcul de Relevé');
    expect(AVALANCHE_SOURCE_NOTE).toContain('tels que publiés');
    expect(AVALANCHE_SOURCE_NOTE).toContain('ne dit pas si une sortie est raisonnable');
  });

  it('renvoie aux bulletins de montagne de Meteo-France', () => {
    expect(MOUNTAIN_BULLETINS_URL).toBe('https://meteofrance.com/meteo-montagne');
  });
});
