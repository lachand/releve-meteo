import { describe, expect, it } from 'vitest';
import { REAL_SNOW_RECORD } from '../../tests/fixtures/stationObs';
import type { HttpFailure, HttpResult } from '../data/clients/http';
import type { ObsCandidate, StationObsData, StationReading } from '../domain/stationObs';
import { MISSING } from './format';
import { STATION_OBS_CLOSED_NOTE } from './stationObsView';
import {
  STATION_OBS_API_NAME,
  STATION_OBS_KELVIN_NOTE,
  STATION_OBS_LOADING,
  STATION_OBS_NO_KEY,
  STATION_OBS_SOURCE_NOTE,
  STATION_OBS_STALE_NOTE,
  STATION_OBS_TEMPERATURE_MISSING,
  STATION_OBS_TITLE,
  failureSentence,
  groundStateSentence,
  hasTemperatures,
  measuredSentence,
  noStationSentence,
  oldSentence,
  passedOverSentence,
  refusesKey,
  snowSentence,
  stationKeyTestSentence,
  stationLine,
  temperatureRows,
  tooOldSentence,
} from './stationObsPresentation';

const NOW = new Date('2026-09-28T13:27:00Z');
const MINUTE = 60_000;
const NBSP = '\u00a0';

function candidate(overrides: Partial<ObsCandidate> = {}): ObsCandidate {
  return {
    id: '69029001',
    name: 'LYON-BRON',
    latitude: 45.7278,
    longitude: 4.9442,
    altitude: 198,
    distanceKm: 9.3,
    ...overrides,
  };
}

function reading(overrides: Partial<StationReading> = {}): StationReading {
  return {
    validityMs: NOW.getTime() - 30 * MINUTE,
    soil: { cm10: 15.6, cm20: 15.1, cm50: 14.9, cm100: 14.2 },
    groundState: 1,
    snowDepthMetres: 0,
    ...overrides,
  };
}

const none = { cm10: null, cm20: null, cm50: null, cm100: null } as const;

describe('stationLine', () => {
  it('cite le nom publie, le numero, la distance et l’altitude avec l’ecart au lieu', () => {
    expect(stationLine(candidate(), 170)).toBe(
      `LYON-BRON (station 69029001), à 9,3${NBSP}km du lieu, à 198${NBSP}m d’altitude (28${NBSP}m plus haut que le lieu).`,
    );
  });

  it('dit « plus bas » quand la station est sous le lieu', () => {
    expect(stationLine(candidate({ altitude: 1035 }), 1800)).toContain(
      `(765${NBSP}m plus bas que le lieu)`,
    );
  });

  it('dit « comme le lieu » quand les altitudes s’arrondissent pareil', () => {
    expect(stationLine(candidate({ altitude: 198.4 }), 198)).toContain(
      `à 198${NBSP}m d’altitude, comme le lieu.`,
    );
  });

  it('ne calcule pas d’ecart depuis une altitude de lieu inconnue (0 m, negative ou illisible)', () => {
    for (const elevation of [0, -5, Number.NaN]) {
      const line = stationLine(candidate(), elevation);
      expect(line).toBe(
        `LYON-BRON (station 69029001), à 9,3${NBSP}km du lieu, à 198${NBSP}m d’altitude.`,
      );
    }
  });

  it('dit que l’altitude de la station n’est pas indiquee quand la liste ne la donne pas', () => {
    expect(stationLine(candidate({ altitude: null }), 170)).toBe(
      `LYON-BRON (station 69029001), à 9,3${NBSP}km du lieu, altitude non indiquée.`,
    );
  });

  it('nomme la station par son numero quand son nom manque', () => {
    expect(stationLine(candidate({ name: '' }), 170)).toMatch(/^Station 69029001, à 9,3/);
  });

  it('ecrit une distance entiere sans decimale et une distance sous le kilometre avec elle', () => {
    expect(stationLine(candidate({ distanceKm: 12 }), 170)).toContain(`à 12${NBSP}km du lieu`);
    expect(stationLine(candidate({ distanceKm: 0.4 }), 170)).toContain(`à 0,4${NBSP}km du lieu`);
  });
});

describe('age de la mesure', () => {
  it('dit l’heure locale de la mesure et son age', () => {
    expect(measuredSentence(reading(), NOW)).toBe(`Mesure de 14h57, il y a 30${NBSP}min.`);
    expect(measuredSentence(reading({ validityMs: NOW.getTime() - 135 * MINUTE }), NOW)).toBe(
      `Mesure de 13h12, il y a 2${NBSP}h${NBSP}15.`,
    );
  });

  it('dit « à l’instant » sous la minute, et pour une mesure datee du futur', () => {
    expect(measuredSentence(reading({ validityMs: NOW.getTime() - 20_000 }), NOW)).toBe(
      'Mesure de 15h26, à l’instant.',
    );
    expect(measuredSentence(reading({ validityMs: NOW.getTime() + 5 * MINUTE }), NOW)).toContain(
      'à l’instant',
    );
  });

  it('ne dit une mesure ancienne qu’au-dela d’une heure et demie', () => {
    expect(oldSentence(reading({ validityMs: NOW.getTime() - 90 * MINUTE }), NOW)).toBeNull();
    expect(oldSentence(reading({ validityMs: NOW.getTime() - 91 * MINUTE }), NOW)).toBe(
      `Mesure ancienne : la station publie une mesure par heure et n’a rien publié depuis plus de 1${NBSP}h${NBSP}30.`,
    );
  });

  it('dit pourquoi une mesure gardee de plus de trois heures n’est plus montree', () => {
    const old = reading({ validityMs: NOW.getTime() - 5 * 60 * MINUTE });
    expect(tooOldSentence(candidate(), old, NOW)).toBe(
      `La dernière mesure de LYON-BRON date de 5${NBSP}h : trop ancienne pour dire l’état du sol et de la neige maintenant, Relevé ne la montre pas.`,
    );
    expect(tooOldSentence(candidate({ name: '' }), old, NOW)).toContain(
      'de la station 69029001 date',
    );
  });
});

describe('temperatureRows', () => {
  it('range quatre profondeurs, de 10 a 100 cm, avec une decimale', () => {
    expect(temperatureRows(reading().soil)).toEqual([
      { key: 'cm10', label: `10${NBSP}cm`, text: `15,6${NBSP}°C` },
      { key: 'cm20', label: `20${NBSP}cm`, text: `15,1${NBSP}°C` },
      { key: 'cm50', label: `50${NBSP}cm`, text: `14,9${NBSP}°C` },
      { key: 'cm100', label: `100${NBSP}cm`, text: `14,2${NBSP}°C` },
    ]);
  });

  it('montre un tiret, jamais zero, pour une profondeur sans mesure, et garde un zero mesure', () => {
    const rows = temperatureRows({ cm10: 0, cm20: null, cm50: null, cm100: -1.5 });
    expect(rows.map((row) => row.text)).toEqual([
      `0,0${NBSP}°C`,
      MISSING,
      MISSING,
      `\u22121,5${NBSP}°C`,
    ]);
  });

  it('sait si une station donne au moins une temperature du sol', () => {
    expect(hasTemperatures(reading().soil)).toBe(true);
    expect(hasTemperatures({ ...none, cm100: 0 })).toBe(true);
    expect(hasTemperatures(none)).toBe(false);
  });
});

describe('groundStateSentence', () => {
  it('cite les dix libelles officiels, avec leur code', () => {
    const expected: Record<number, string> = {
      0: 'surface du sol sèche (sans fissure et sans poussière ni sable meuble en quantité appréciable)',
      1: 'surface du sol humide',
      2: 'surface du sol mouillée (eau stagnante en mares, petites ou grandes, à la surface)',
      3: 'inondé',
      4: 'surface du sol gelée',
      5: 'verglas au sol',
      6: 'poussière ou sable meuble sec ne couvrant pas complètement le sol',
      7: 'couche fine de poussière ou de sable meuble couvrant complètement le sol',
      8: 'couche épaisse ou d’épaisseur moyenne de poussière ou de sable meuble couvrant complètement le sol',
      9: 'très sec avec fissures',
    };
    for (const code of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const) {
      expect(groundStateSentence(code)).toBe(
        `État du sol : ${expected[code]} (code ${code} de Météo-France).`,
      );
    }
  });

  it('dit que l’etat n’est pas indique quand la station ne le publie pas', () => {
    expect(groundStateSentence(null)).toBe('État du sol : non indiqué par cette station.');
  });
});

describe('snowSentence', () => {
  it('cite une hauteur de neige en centimetres entiers', () => {
    expect(snowSentence(0.42)).toBe(`Neige au sol : 42${NBSP}cm.`);
    expect(snowSentence(0.005)).toBe(`Neige au sol : 0,5${NBSP}cm.`);
    expect(snowSentence(1.2)).toBe(`Neige au sol : 120${NBSP}cm.`);
    // La hauteur publiee par Aiguilles Rouges-Nivose (2 365 m) le 29 decembre 2026 a 13 h UTC (`sss` 0.47, lue
    // dans l'enregistrement reel) : le proprietaire a confirme le jour meme 47 cm de neige a cette station.
    expect(REAL_SNOW_RECORD.sss).toBe(0.47);
    expect(snowSentence(REAL_SNOW_RECORD.sss)).toBe(`Neige au sol : 47${NBSP}cm.`);
  });

  it('cite un zero publie comme tel, sans le traduire de lui-meme en mesure de « pas de neige »', () => {
    expect(snowSentence(0)).toBe(`Neige au sol : aucune, la station publie 0${NBSP}cm.`);
  });

  it('dit une trace sans neige, avec sa valeur', () => {
    expect(snowSentence(0.003)).toBe(`Neige au sol : aucune, la station publie 0,3${NBSP}cm.`);
  });

  it('dit « non mesuree » pour une absence, jamais zero', () => {
    expect(snowSentence(null)).toBe('Neige au sol : non mesurée par cette station.');
  });
});

describe('passedOverSentence et noStationSentence', () => {
  it('dit une ou plusieurs stations plus proches passees', () => {
    expect(passedOverSentence(1)).toBe(
      'Une station plus proche n’a pas de mesure récente du sol ni de la neige : celle-ci est la plus proche qui en donne.',
    );
    expect(passedOverSentence(2)).toBe(
      '2 stations plus proches n’ont pas de mesure récente du sol ni de la neige : celle-ci est la plus proche qui en donne.',
    );
  });

  function data(overrides: Partial<StationObsData>): StationObsData {
    return { radiusKm: 50, nearby: 0, passedOver: 0, found: null, ...overrides };
  }

  it('dit qu’aucune station n’est dans le rayon', () => {
    expect(noStationSentence(data({}))).toBe(
      `Aucune station du réseau de Météo-France à moins de 50${NBSP}km de ce lieu.`,
    );
  });

  it('dit que la seule station du rayon, ou toutes celles du rayon, n’ont pas de mesure', () => {
    expect(noStationSentence(data({ nearby: 1, passedOver: 1 }))).toBe(
      `La seule station du réseau de Météo-France à moins de 50${NBSP}km n’a pas de mesure récente du sol ni de la neige.`,
    );
    expect(noStationSentence(data({ nearby: 2, passedOver: 2 }))).toBe(
      `Les 2 stations du réseau de Météo-France à moins de 50${NBSP}km n’ont pas de mesure récente du sol ni de la neige.`,
    );
  });

  it('dit que Relevé ne lit que les trois plus proches quand il y en a davantage dans le rayon', () => {
    expect(noStationSentence(data({ nearby: 7, passedOver: 3 }))).toBe(
      `Les 3 stations les plus proches, sur 7 à moins de 50${NBSP}km, n’ont pas de mesure récente du sol ni de la neige. Relevé ne lit que les 3 plus proches.`,
    );
  });
});

describe('failureSentence et refusesKey', () => {
  const malformed = (detail: string): HttpFailure => ({ kind: 'malformed', detail });

  it('dit la cle refusee (401) comme pour le bulletin d’avalanche', () => {
    const sentence = failureSentence(malformed('HTTP 401'));
    expect(sentence).toContain('Météo-France refuse la clé (réponse 401)');
    expect(sentence).toContain('qu’une heure');
  });

  it('dit l’abonnement manquant (403) en nommant l’API a souscrire', () => {
    const sentence = failureSentence(malformed('HTTP 403'));
    expect(sentence).toContain('réponse 403');
    expect(sentence).toContain(`« ${STATION_OBS_API_NAME} »`);
    // Deux cles peuvent exister (bulletin, observations) : le texte ne suppose plus qu'une seule application les porte.
    expect(sentence).toContain('l’application liée à cette clé');
    expect(sentence).not.toContain('même application');
    expect(sentence).not.toContain('bulletin d’avalanche');
  });

  it('dit l’absence de mesure (404), le quota, la panne et le reseau', () => {
    expect(failureSentence(malformed('HTTP 404'))).toContain('aucune mesure');
    expect(failureSentence({ kind: 'rate_limited', retryAfterMs: 0 })).toContain(
      'limite le nombre',
    );
    expect(failureSentence({ kind: 'server_error', status: 503 })).toContain('erreur 503');
    for (const kind of ['network', 'timeout', 'aborted'] as const) {
      expect(failureSentence({ kind })).toContain('réseau ne répond pas');
    }
  });

  it('cite un autre code HTTP tel quel', () => {
    expect(failureSentence(malformed('HTTP 418'))).toContain('HTTP 418');
  });

  it('dit, pour une liste de stations inattendue, qu’elle a ete verifiee sur une vraie reponse : c’est le service qui a peut-etre change', () => {
    // Lue pour de vrai le 29 decembre 2026 (2 146 stations, colonnes attendues) : on ne dit plus « sans reponse reelle ».
    const sentence = failureSentence(malformed('liste de stations : colonnes inconnues (a | b)'));
    expect(sentence).toContain('autrement que Relevé ne l’attend');
    expect(sentence).toContain('vérifiée sur une vraie réponse le 29 décembre 2026');
    expect(sentence).toContain('le service a peut-être changé');
    expect(sentence).not.toContain('sans réponse réelle');
    expect(sentence).not.toContain('La mesure horaire');
    expect(failureSentence(malformed('liste de stations : aucune ligne lisible'))).toContain(
      'vérifiée sur une vraie réponse',
    );
  });

  it('dit, pour une mesure horaire inattendue, qu’elle a ete verifiee sur les reponses reelles de trois stations : le service, ou cette station, a peut-etre change', () => {
    // Lue pour de vrai le 29 decembre 2026 pour TROIS stations (Lyon-Bron, qui mesure le sol, Lyon Tete d'Or, qui
    // ne mesure rien d'autre que l'air, et Aiguilles Rouges-Nivose, qui ne mesure que la neige : une liste d'une
    // mesure, HTTP 200 chaque fois). On ne dit plus « sans reponse reelle », mais on ne pretend pas que toutes les
    // stations publient pareil : trois sur plus de 2 000 ont ete lues.
    const sentence = failureSentence(malformed('réponse sans mesure datée'));
    expect(sentence).toContain('autrement que Relevé ne l’attend');
    expect(sentence).toContain(
      'La mesure horaire a été vérifiée sur de vraies réponses de trois stations le 29 décembre 2026',
    );
    expect(sentence).not.toContain('de deux stations');
    expect(sentence).toContain('cette station publie autrement');
    expect(sentence).not.toContain('d’une station le 29 décembre 2026');
    expect(sentence).not.toContain('sans réponse réelle');
    expect(sentence).not.toContain('La liste des stations');
    for (const detail of ['réponse illisible (JSON)', 'réponse inattendue : ni liste de mesures']) {
      expect(failureSentence(malformed(detail))).toContain('La mesure horaire a été vérifiée');
    }
  });

  it('ajoute ce que le client a vu (les intitulés), pour qu’un signalement dise quoi corriger', () => {
    const sentence = failureSentence(malformed('liste de stations : colonnes inconnues (a | b)'));
    expect(sentence.endsWith(' Détail : liste de stations : colonnes inconnues (a | b).')).toBe(
      true,
    );
    expect(failureSentence(malformed('réponse sans mesure datée'))).toContain(
      'Détail : réponse sans mesure datée.',
    );
  });

  it('ne propose le bouton des reglages que pour une cle refusee ou une API non souscrite', () => {
    expect(refusesKey(malformed('HTTP 401'))).toBe(true);
    expect(refusesKey(malformed('HTTP 403'))).toBe(true);
    expect(refusesKey(malformed('HTTP 404'))).toBe(false);
    expect(refusesKey({ kind: 'network' })).toBe(false);
    expect(refusesKey({ kind: 'server_error', status: 500 })).toBe(false);
  });
});

describe('textes fixes', () => {
  const all = [
    STATION_OBS_TITLE,
    STATION_OBS_LOADING,
    STATION_OBS_CLOSED_NOTE,
    STATION_OBS_STALE_NOTE,
    STATION_OBS_NO_KEY,
    STATION_OBS_SOURCE_NOTE,
    STATION_OBS_KELVIN_NOTE,
    STATION_OBS_TEMPERATURE_MISSING,
  ];

  it('ne contiennent ni tiret cadratin ni demi-cadratin', () => {
    for (const text of all) {
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('disent que ce sont des mesures, la licence, la source et la conversion des kelvins', () => {
    expect(STATION_OBS_SOURCE_NOTE).toContain('Etalab 2.0');
    expect(STATION_OBS_SOURCE_NOTE).toContain('Météo-France');
    expect(STATION_OBS_SOURCE_NOTE).toContain('mesures');
    expect(STATION_OBS_KELVIN_NOTE).toContain('kelvins');
    expect(STATION_OBS_NO_KEY).toContain('Aucune demande n’est faite sans clé');
  });

  it('dit, sans clé, quelle API a une clé a saisir et que celle du bulletin est essayee a defaut', () => {
    expect(STATION_OBS_NO_KEY).toContain(`« ${STATION_OBS_API_NAME} »`);
    expect(STATION_OBS_NO_KEY).toContain('la clé du bulletin d’avalanche est essayée');
    expect(STATION_OBS_NO_KEY).not.toContain('la même que');
  });
});

describe('stationKeyTestSentence : le resultat de « Tester la clé » des stations', () => {
  const failed = (failure: HttpFailure): HttpResult<readonly unknown[]> => ({ ok: false, failure });
  const malformed = (detail: string): HttpFailure => ({ kind: 'malformed', detail });

  it('dit la liste lue, avec le nombre de stations, au singulier comme au pluriel', () => {
    const three = stationKeyTestSentence({ ok: true, value: [1, 2, 3] });
    expect(three).toContain('Clé acceptée par Météo-France');
    expect(three).toContain('(3 stations)');
    expect(stationKeyTestSentence({ ok: true, value: [1] })).toContain('(1 station)');
    expect(stationKeyTestSentence({ ok: true, value: new Array<number>(2146).fill(0) })).toMatch(
      /\(2[\s\u202f\u00a0]146 stations\)/,
    );
  });

  it('dit la cle refusee (401) et l’API non souscrite (403), comme partout', () => {
    expect(stationKeyTestSentence(failed(malformed('HTTP 401')))).toContain(
      'Météo-France refuse la clé (réponse 401)',
    );
    const refused = stationKeyTestSentence(failed(malformed('HTTP 403')));
    expect(refused).toContain('réponse 403');
    expect(refused).toContain(`« ${STATION_OBS_API_NAME} »`);
  });

  it('dit le quota et la panne comme pour la mesure', () => {
    expect(stationKeyTestSentence(failed({ kind: 'rate_limited', retryAfterMs: 0 }))).toContain(
      'limite le nombre',
    );
    expect(stationKeyTestSentence(failed({ kind: 'server_error', status: 503 }))).toContain(
      'erreur 503',
    );
  });

  it('dit que la cle n’a pas pu etre essayee quand le reseau ne repond pas, sans parler de mesure', () => {
    for (const kind of ['network', 'timeout', 'aborted'] as const) {
      const sentence = stationKeyTestSentence(failed({ kind }));
      expect(sentence, kind).toContain('réseau ne répond pas');
      expect(sentence, kind).toContain('la clé n’a pas pu être essayée');
      expect(sentence, kind).not.toContain('mesure');
    }
  });

  it('dit la liste des stations, et non la mesure, pour un autre code HTTP (404 compris)', () => {
    for (const status of [404, 418]) {
      const sentence = stationKeyTestSentence(failed(malformed(`HTTP ${status}`)));
      expect(sentence, String(status)).toContain(`(HTTP ${status})`);
      expect(sentence, String(status)).toContain('la liste des stations');
      expect(sentence, String(status)).toContain('la clé n’a pas pu être confirmée');
      expect(sentence, String(status)).not.toContain('mesure');
      expect(sentence, String(status)).not.toContain('Détail');
    }
  });

  it('cite le detail d’une reponse illisible, qui ne porte ni la cle ni la position', () => {
    const sentence = stationKeyTestSentence(
      failed(malformed('liste de stations : colonnes inconnues (a | b)')),
    );
    expect(sentence).toContain('la liste des stations');
    expect(sentence).toContain('Détail : liste de stations : colonnes inconnues (a | b).');
    expect(sentence).not.toContain('(HTTP');
  });

  it('ne parle jamais du bulletin d’avalanche et n’emploie ni tiret cadratin ni demi-cadratin', () => {
    const results: HttpResult<readonly unknown[]>[] = [
      { ok: true, value: [1] },
      failed(malformed('HTTP 401')),
      failed(malformed('HTTP 403')),
      failed(malformed('HTTP 404')),
      failed({ kind: 'rate_limited', retryAfterMs: 0 }),
      failed({ kind: 'server_error', status: 500 }),
      failed({ kind: 'network' }),
      failed(malformed('liste de stations : aucune ligne lisible')),
    ];
    for (const result of results) {
      const sentence = stationKeyTestSentence(result);
      expect(sentence).not.toMatch(/[\u2013\u2014]/);
      // Seule la phrase de refus (401) renvoie aux reglages sans nommer le bulletin.
      expect(sentence).not.toContain('Mont-Blanc');
    }
  });
});
