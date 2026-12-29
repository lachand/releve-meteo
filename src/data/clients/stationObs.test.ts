import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  hasSoilOrSnow,
  isOld,
  isUsable,
  nearbyStations,
  readingAgeMinutes,
} from '../../domain/stationObs';
import type { ObsStation } from '../../domain/stationObs';
import {
  ALL_SENSORS,
  FIXTURE_STATIONS,
  NO_SENSORS,
  REAL_HOURLY_RECORD,
  REAL_HOURLY_VALIDITY_MS,
  REAL_HOURLY_VALUES,
  REAL_NO_SENSOR_RECORD,
  REAL_NO_SENSOR_STATION,
  REAL_NO_SENSOR_VALIDITY_MS,
  REAL_SNOW_RECORD,
  REAL_SNOW_STATION,
  REAL_SNOW_VALIDITY_MS,
  WINTER_SENSORS,
  hourlyGeoJson,
  hourlyJson,
  hourlyRecord,
  stationListCsv,
} from '../../../tests/fixtures/stationObs';
import hourlyRaw from '../../../tests/fixtures/live/meteofrance-obs-horaire-lyon-bron.json?raw';
import snowRaw from '../../../tests/fixtures/live/meteofrance-obs-horaire-aiguilles-rouges-nivose.json?raw';
import noSensorRaw from '../../../tests/fixtures/live/meteofrance-obs-horaire-lyon-tete-d-or.json?raw';
import stationListRaw from '../../../tests/fixtures/live/meteofrance-obs-liste-stations.csv?raw';
import { server } from '../../../tests/msw';
import { httpStatusOf } from './http';
import {
  OBS_API_URL,
  buildHourlyUrl,
  buildStationListUrl,
  fetchHourlyReading,
  fetchStationList,
  fetchStationObs,
  mapHourly,
  mapStationList,
} from './stationObs';

/*
 * LA LISTE DES STATIONS est lue sur une VRAIE capture (tests/fixtures/live/meteofrance-obs-liste-stations.csv,
 * lue le 29 decembre 2026 a 10 h 37 UTC a l'adresse /v2, tronquee a 43 stations sur 2 146). LA MESURE HORAIRE
 * l'est aussi, pour TROIS stations : LYON-BRON, qui mesure le sol (tests/fixtures/live/meteofrance-obs-horaire-
 * lyon-bron.json, lue a 11 h 05 UTC), LYON TETE D'OR, qui ne le mesure pas (tests/fixtures/live/meteofrance-
 * obs-horaire-lyon-tete-d-or.json, lue a 12 h 56 UTC, ses champs absents sont des `null` explicites), et
 * AIGUILLES ROUGES-NIVOSE, qui ne mesure que l'air, le vent et la neige (tests/fixtures/live/meteofrance-obs-
 * horaire-aiguilles-rouges-nivose.json, lue a 13 h 28 UTC, une hauteur de neige de 0.47) ; chacune est une
 * liste d'un enregistrement. Les autres mesures des essais sont des copies de l'un de ces enregistrements
 * dont seuls changent la station, les instants et les valeurs (tests/fixtures/stationObs.ts). Ces essais disent
 * ce que le client comprend, pas ce que le service repond, sauf ceux des captures reelles, qui disent ce que le
 * service a repondu. Un champ absent (au lieu d'un `null`) est lu de la meme facon : les essais l'ecrivent aussi.
 */

const KEY = 'cle-de-test-meteofrance-123456';
const NOW = new Date('2026-09-28T13:27:00Z');
const MINUTE = 60_000;
const LYON = { latitude: 45.7578, longitude: 4.832 };
const [BRON, EXUPERY, CHAMONIX, MARIGNANE] = FIXTURE_STATIONS as readonly [
  (typeof FIXTURE_STATIONS)[number],
  (typeof FIXTURE_STATIONS)[number],
  (typeof FIXTURE_STATIONS)[number],
  (typeof FIXTURE_STATIONS)[number],
];

function stations(csv: string): readonly ObsStation[] {
  const result = mapStationList(csv);
  if (!result.ok) {
    throw new Error(`liste refusee : ${JSON.stringify(result.failure)}`);
  }
  return result.value;
}

function reading(text: string) {
  const result = mapHourly(text);
  if (!result.ok || result.value === null) {
    throw new Error(`mesure refusee : ${JSON.stringify(result)}`);
  }
  return result.value;
}

describe('adresses', () => {
  it('porte la version de l’API donnee par son swagger : sans /v2, la passerelle refuse (403, 900908)', () => {
    // Le serveur du swagger de Meteo-France (« Donnees d'observation ») est .../public/DPObs/v2. Les trois
    // premieres lectures du 29 decembre 2026 visaient .../public/DPObs, sans version, et ont toutes recu 403.
    expect(OBS_API_URL).toMatch(/\/public\/DPObs\/v2$/);
    expect(buildStationListUrl().startsWith(`${OBS_API_URL}/`)).toBe(true);
    expect(buildHourlyUrl('69029001').startsWith(`${OBS_API_URL}/`)).toBe(true);
  });

  it('lit la liste et la mesure horaire sur l’API d’observations, sans jamais mettre la cle dans l’adresse', () => {
    expect(OBS_API_URL).toBe('https://public-api.meteofrance.fr/public/DPObs/v2');
    expect(buildStationListUrl()).toBe(
      'https://public-api.meteofrance.fr/public/DPObs/v2/liste-stations',
    );
    expect(buildHourlyUrl('69029001')).toBe(
      'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire?id_station=69029001&format=json',
    );
    expect(buildHourlyUrl('69029001')).not.toContain(KEY);
  });
});

describe('mapStationList : la liste telle que les fixtures la construisent', () => {
  it('lit les quatre stations (des lignes reelles du service) avec leurs coordonnees et leur altitude', () => {
    const list = stations(stationListCsv());
    expect(list).toHaveLength(4);
    expect(list[0]).toEqual({
      id: '69029001',
      name: 'LYON-BRON',
      latitude: 45.721333,
      longitude: 4.949167,
      altitude: 202,
    });
    expect(list[2]?.name).toBe('CHAMONIX');
  });

  it('ecrit la liste dans la forme du service : meme en-tete, meme ordre, meme lecture que la capture reelle', () => {
    // Les quatre stations des fixtures sont des lignes de la capture : le fichier qu'on en tire se lit comme elle.
    const header = stationListRaw.split('\n')[0];
    expect(stationListCsv().split('\n')[0]).toBe(header);
    const real = new Map(stations(stationListRaw).map((station) => [station.id, station]));
    for (const station of stations(stationListCsv())) {
      expect(station).toEqual(real.get(station.id));
    }
  });
});

describe('mapStationList : la liste reelle du service (capture du 29 decembre 2026)', () => {
  const list = stations(stationListRaw);
  const byId = (id: string) => list.find((station) => station.id === id);

  it('lit les 43 stations de la capture avec les colonnes que le service publie', () => {
    // En-tete reel : Id_station;Id_omm;Nom_usuel;Latitude;Longitude;Altitude;Date_ouverture;Pack, separe par
    // des points-virgules, point decimal, fins de ligne `\n`, sans BOM, numeros de station de huit chiffres.
    expect(
      stationListRaw.startsWith(
        'Id_station;Id_omm;Nom_usuel;Latitude;Longitude;Altitude;Date_ouverture;Pack\n',
      ),
    ).toBe(true);
    expect(list).toHaveLength(43);
    expect(new Set(list.map((station) => station.id)).size).toBe(43);
    expect(byId('69029001')).toEqual({
      id: '69029001',
      name: 'LYON-BRON',
      latitude: 45.721333,
      longitude: 4.949167,
      altitude: 202,
    });
  });

  it('garde les noms tels que le service les publie : apostrophe, tiret, souligne', () => {
    expect(byId('69123002')?.name).toBe("LYON TETE D'OR");
    expect(byId('97415550')?.name).toBe("L'ERMITAGE - CIRAD");
    expect(byId('01027003')?.name).toBe('BALAN_AERO');
    expect(byId('69204002')?.name).toBe('ST-GENIS-LAVAL');
  });

  it('garde le signe des coordonnees : ouest du meridien de Greenwich, hemisphere sud, ouest de 180 degres', () => {
    expect(byId('14047002')).toMatchObject({ latitude: 49.274833, longitude: -0.712333 });
    expect(byId('98833002')).toMatchObject({
      latitude: -21.4555,
      longitude: 165.767333,
      altitude: 571,
    });
    expect(byId('98611001')).toMatchObject({ latitude: -14.307833, longitude: -178.121 });
  });

  it('lit une station de haute montagne sans l’ecarter (3 845 m) et une station au niveau de la mer', () => {
    expect(byId('74056006')).toMatchObject({ name: 'AIGUILLE DU MIDI', altitude: 3845 });
    expect(byId('13054001')).toMatchObject({ name: 'MARIGNANE', altitude: 6 });
  });

  it('trouve autour de Lyon 31 stations a moins de 50 km, dont les deux plus proches sont du pack ETENDU', () => {
    const near = nearbyStations(list, 45.764, 4.8357);
    expect(near).toHaveLength(31);
    expect(near.slice(0, 3).map((station) => station.name)).toEqual([
      "LYON TETE D'OR",
      'ST-GENIS-LAVAL',
      'LYON-BRON',
    ]);
    // La colonne Pack (RADOME ou ETENDU) n'est pas lue par l'application : on ne sait pas encore laquelle porte
    // des capteurs de sol (il faudrait une mesure horaire reelle de chaque), donc on ne trie pas dessus.
    const packs = new Map(
      stationListRaw
        .split('\n')
        .slice(1)
        .filter((line) => line !== '')
        .map((line) => [line.split(';')[0] ?? '', line.split(';')[7] ?? ''] as const),
    );
    expect(near.slice(0, 3).map((station) => packs.get(station.id))).toEqual([
      'ETENDU',
      'ETENDU',
      'RADOME',
    ]);
  });
});

describe('mapStationList : formes de fichier tolerees', () => {
  const HEADER = 'Id_station;Nom_usuel;Latitude;Longitude;Altitude';

  it('lit une virgule decimale, des fins de ligne Windows et un BOM', () => {
    const csv = `\uFEFF${HEADER}\r\n69029001;LYON-BRON;45,7278;4,9442;198\r\n`;
    expect(stations(csv)).toEqual([
      { id: '69029001', name: 'LYON-BRON', latitude: 45.7278, longitude: 4.9442, altitude: 198 },
    ]);
  });

  it('lit un fichier separe par des virgules, des champs entre guillemets et des guillemets doubles', () => {
    const csv = [
      'Id_station,Nom_usuel,Latitude,Longitude,Altitude',
      '69029001,"LYON, BRON ""AERO""",45.7278,4.9442,198',
    ].join('\n');
    expect(stations(csv)[0]?.name).toBe('LYON, BRON "AERO"');
  });

  it('prend le point-virgule quand l’en-tete compte autant de points-virgules que de virgules', () => {
    // Le service publie avec des points-virgules : a egalite, c'est lui qui l'emporte, pas la virgule.
    const csv = 'Id_station;Latitude;Longitude;Nom,a,b,c\n69029001;45.7278;4.9442;LYON';
    expect(stations(csv)[0]).toMatchObject({
      id: '69029001',
      latitude: 45.7278,
      longitude: 4.9442,
    });
  });

  it('lit un fichier separe par des tabulations', () => {
    const csv = 'Id_station\tNom_usuel\tLatitude\tLongitude\n69029001\tLYON-BRON\t45.7278\t4.9442';
    expect(stations(csv)[0]).toMatchObject({ id: '69029001', altitude: null });
  });

  it('reconnait les en-tetes sous d’autres ecritures (majuscules, espaces, accents, alias)', () => {
    const csv = 'NUM_POSTE;NOM;LAT;LONG;ÉLÉVATION\n69029001;Lyon-Bron;45.7278;4.9442;198';
    expect(stations(csv)[0]).toEqual({
      id: '69029001',
      name: 'Lyon-Bron',
      latitude: 45.7278,
      longitude: 4.9442,
      altitude: 198,
    });
  });

  it('prefere le numero de station au numero OMM quand le fichier a les deux', () => {
    const csv = 'Id_omm;Id_station;Latitude;Longitude\n07480;69029001;45.7278;4.9442';
    expect(stations(csv)[0]?.id).toBe('69029001');
  });

  it('accepte un fichier sans nom ni altitude : nom vide, altitude inconnue', () => {
    const csv = 'Id_station;Latitude;Longitude\n69029001;45.7278;4.9442';
    expect(stations(csv)[0]).toEqual({
      id: '69029001',
      name: '',
      latitude: 45.7278,
      longitude: 4.9442,
      altitude: null,
    });
  });

  it('ecarte une altitude absente ou absurde sans ecarter la station', () => {
    const csv = [
      HEADER,
      '69029001;A;45.7;4.9;',
      '69029002;B;45.8;4.9;-999',
      '69029003;C;45.9;4.9;12000',
      '69029004;D;46.0;4.9;abc',
    ].join('\n');
    expect(stations(csv).map((station) => station.altitude)).toEqual([null, null, null, null]);
  });

  it('ecarte les lignes illisibles, hors du globe, sans numero a huit chiffres ou en double, et garde les autres', () => {
    const csv = [
      HEADER,
      '69029001;BRON;45.7278;4.9442;198',
      '6902900;COURT;45.7;4.9;10',
      '690290011;LONG;45.7;4.9;10',
      '69029002;SANS LATITUDE;;4.9;10',
      '69029003;SANS LONGITUDE;45.7;;10',
      '69029004;HORS GLOBE;95;4.9;10',
      '69029005;HORS GLOBE;45;190;10',
      '69029001;DOUBLON;45.0;4.0;10',
      '',
      '69029006;BON;45.5;4.5;300',
    ].join('\n');
    expect(stations(csv).map((station) => station.id)).toEqual(['69029001', '69029006']);
    expect(stations(csv)[0]?.name).toBe('BRON');
  });

  it('garde un zero de tete dans le numero (departements 01 a 09)', () => {
    const csv = `${HEADER}\n01014002;ARBENT;46.2788;5.6677;534`;
    expect(stations(csv)[0]?.id).toBe('01014002');
  });

  it('lit une derniere ligne sans fin de ligne', () => {
    const csv = `${HEADER}\n69029001;BRON;45.7278;4.9442;198`;
    expect(stations(csv)).toHaveLength(1);
  });
});

describe('mapStationList : ce qui n’est pas une liste lisible n’en est pas une', () => {
  function failureDetail(csv: string): string {
    const result = mapStationList(csv);
    if (result.ok || result.failure.kind !== 'malformed') {
      throw new Error('une liste lisible etait attendue refusee');
    }
    return result.failure.detail;
  }

  it('refuse des colonnes inconnues en disant celles qui ont ete vues', () => {
    const detail = failureDetail('foo;bar;baz\n1;2;3');
    expect(detail).toContain('colonnes inconnues');
    expect(detail).toContain('foo | bar | baz');
  });

  it('refuse un fichier sans numero de station, sans latitude ou sans longitude', () => {
    expect(failureDetail('Nom;Latitude;Longitude\nA;45;4')).toContain('colonnes inconnues');
    expect(failureDetail('Id_station;Longitude\n69029001;4')).toContain('colonnes inconnues');
    expect(failureDetail('Id_station;Latitude\n69029001;45')).toContain('colonnes inconnues');
  });

  it('refuse un fichier sans une seule ligne lisible : une liste vide ne dit pas « aucune station »', () => {
    expect(failureDetail('Id_station;Latitude;Longitude\n')).toContain('aucune ligne lisible');
    expect(failureDetail('Id_station;Latitude;Longitude\nabc;45;4')).toContain(
      'aucune ligne lisible',
    );
  });

  it('refuse un texte vide ou une page web', () => {
    expect(failureDetail('')).toContain('colonnes inconnues');
    expect(failureDetail('<html><body>Portail</body></html>')).toContain('colonnes inconnues');
  });

  it('borne les en-tetes cites, pour qu’un fichier enorme ne remplisse pas un journal', () => {
    const wide = Array.from({ length: 80 }, (_, index) => `colonne${index}`).join(';');
    expect(failureDetail(`${wide}\n1`).length).toBeLessThan(220);
  });
});

describe('mapHourly : la mesure horaire', () => {
  const validityMs = NOW.getTime() - 30 * MINUTE;

  it('lit une liste d’une mesure : kelvins en degres, neige en metres, etat du sol en code', () => {
    expect(reading(hourlyJson(BRON, validityMs, ALL_SENSORS))).toEqual({
      validityMs,
      soil: { cm10: 15.6, cm20: 15.1, cm50: 14.9, cm100: 14.2 },
      groundState: 1,
      snowDepthMetres: 0,
    });
  });

  it('lit la meme mesure en GeoJSON (la forme de l’exemple de la documentation)', () => {
    expect(reading(hourlyGeoJson(CHAMONIX, validityMs, WINTER_SENSORS))).toEqual({
      validityMs,
      soil: { cm10: 0.2, cm20: 1, cm50: 1.9, cm100: 3 },
      groundState: 4,
      snowDepthMetres: 0.42,
    });
  });

  it('lit une mesure seule, et une liste rangee sous une cle usuelle', () => {
    const record = hourlyRecord(BRON, validityMs, ALL_SENSORS);
    expect(reading(JSON.stringify(record)).soil.cm10).toBe(15.6);
    for (const key of ['data', 'results', 'observations', 'values']) {
      expect(reading(JSON.stringify({ [key]: [record] })).soil.cm10).toBe(15.6);
    }
  });

  it('garde la mesure la plus recente d’une liste, dans n’importe quel ordre', () => {
    const older = hourlyRecord(BRON, validityMs - 60 * MINUTE, { ...ALL_SENSORS, t10: 280 });
    const newer = hourlyRecord(BRON, validityMs, ALL_SENSORS);
    expect(reading(JSON.stringify([older, newer])).soil.cm10).toBe(15.6);
    expect(reading(JSON.stringify([newer, older])).soil.cm10).toBe(15.6);
  });

  it('garde chaque valeur absente a null : jamais zero, et zero de neige reste une mesure', () => {
    const none = reading(hourlyJson(BRON, validityMs, NO_SENSORS));
    expect(none.soil).toEqual({ cm10: null, cm20: null, cm50: null, cm100: null });
    expect(none.groundState).toBeNull();
    expect(none.snowDepthMetres).toBeNull();

    const noSnowMeasured = reading(hourlyJson(BRON, validityMs, { ...NO_SENSORS, sss: 0 }));
    expect(noSnowMeasured.snowDepthMetres).toBe(0);
    expect(noSnowMeasured.soil.cm10).toBeNull();
  });

  it('lit un champ absent comme une valeur absente', () => {
    const record = { validity_time: '2026-09-28T12:57:00Z', t_10: 288.75 };
    const result = reading(JSON.stringify([record]));
    expect(result.soil).toEqual({ cm10: 15.6, cm20: null, cm50: null, cm100: null });
    expect(result.snowDepthMetres).toBeNull();
  });

  it('accepte des nombres ecrits en texte, et prend le vide ou le texte libre pour une absence', () => {
    const record = {
      validity_time: '2026-09-28T12:57:00Z',
      t_10: '288.75',
      t_20: '',
      t_50: 'mq',
      t_100: null,
      etat_sol: '4',
      sss: ' 0.3 ',
    };
    const result = reading(JSON.stringify([record]));
    expect(result.soil).toEqual({ cm10: 15.6, cm20: null, cm50: null, cm100: null });
    expect(result.groundState).toBe(4);
    expect(result.snowDepthMetres).toBe(0.3);
  });

  it('ecarte les valeurs implausibles, par exemple des degres Celsius pris pour des kelvins', () => {
    const result = reading(
      hourlyJson(BRON, validityMs, { ...ALL_SENSORS, t10: 15.6, etatSol: 12, sss: -9999 }),
    );
    expect(result.soil.cm10).toBeNull();
    expect(result.groundState).toBeNull();
    expect(result.snowDepthMetres).toBeNull();
    expect(result.soil.cm20).toBe(15.1);
  });

  it('refuse un texte qui n’est pas du JSON', () => {
    const result = mapHourly('<html>Portail</html>');
    expect(result).toEqual({
      ok: false,
      failure: { kind: 'malformed', detail: 'réponse illisible (JSON)' },
    });
  });

  it('refuse une reponse qui n’est ni une liste de mesures ni un GeoJSON (le JSON d’erreur du portail, par exemple)', () => {
    for (const body of [
      '{"code":"900908","message":"Resource forbidden"}',
      '"texte"',
      '42',
      'null',
    ]) {
      const result = mapHourly(body);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.failure.kind === 'malformed' && result.failure.detail).toContain(
        'ni liste de mesures',
      );
    }
  });

  it('refuse une reponse sans mesure datee : liste vide, element qui n’est pas un objet, heure sans fuseau ou illisible', () => {
    const noDate = (record: unknown) => mapHourly(JSON.stringify([record]));
    for (const result of [
      mapHourly('[1, "a", null]'),
      noDate({ t_10: 288.75 }),
      noDate({ validity_time: '2026-09-28T12:57:00', t_10: 288.75 }),
      noDate({ validity_time: '2026-09-28 12:57:00Z', t_10: 288.75 }),
      noDate({ validity_time: '2026-13-45T12:57:00Z', t_10: 288.75 }),
      noDate({ validity_time: 1790000000, t_10: 288.75 }),
    ]) {
      expect(result).toEqual({
        ok: false,
        failure: { kind: 'malformed', detail: 'réponse sans mesure datée' },
      });
    }
  });

  it('lit une liste vide comme la reponse documentee « station absente ou inexistante » : ni une mesure, ni une erreur', () => {
    // Swagger, GET /station/horaire, reponse 200 : « Si une liste vide est renvoyee : station absente ou
    // inexistante ». Ce n'est pas une reponse illisible : le service a repondu qu'il n'a rien pour cette station.
    expect(mapHourly('[]')).toEqual({ ok: true, value: null });
    expect(mapHourly(' [ ] \n')).toEqual({ ok: true, value: null });
    // Un objet vide ou une liste de vides n'est pas cette reponse : on ne devine pas.
    expect(mapHourly('{}').ok).toBe(false);
    expect(mapHourly('[{}]').ok).toBe(false);
  });

  it('ignore les elements sans date d’une liste qui en contient une', () => {
    const good = hourlyRecord(BRON, validityMs, ALL_SENSORS);
    const result = reading(JSON.stringify([{ t_10: 1 }, good, 'x']));
    expect(result.validityMs).toBe(validityMs);
  });
});

describe('mapHourly : la mesure horaire reelle du service (capture du 29 decembre 2026)', () => {
  // Lue a 11 h 05 UTC pour la station 69029001 (LYON-BRON) a l'adresse /v2, avec l'accord du proprietaire de la
  // cle : HTTP 200, 471 octets en ASCII, une liste d'un enregistrement, la mesure de 10 h UTC (l'age de 65 minutes).
  const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';
  const captured: unknown = JSON.parse(hourlyRaw);
  const EXPECTED = {
    validityMs: Date.parse('2026-12-29T10:00:00Z'),
    soil: { cm10: 8.1, cm20: 8.4, cm50: 8.9, cm100: 9.9 },
    groundState: 2,
    snowDepthMetres: 0,
  };

  it('est une liste d’un seul enregistrement, avec les champs que le client lit', () => {
    expect(Array.isArray(captured)).toBe(true);
    const records = captured as readonly Record<string, unknown>[];
    expect(records).toHaveLength(1);
    const record = records[0];
    expect(record?.geo_id_insee).toBe('69029001');
    expect(record?.validity_time).toBe('2026-12-29T10:00:00Z');
    for (const key of ['t_10', 't_20', 't_50', 't_100', 'etat_sol', 'sss']) {
      expect(typeof record?.[key], key).toBe('number');
    }
  });

  it('se lit sans changement : kelvins en degres, etat du sol en code, neige en metres', () => {
    // 281,25 K = 8,1 C ; 281,55 K = 8,4 C ; 282,05 K = 8,9 C ; 283,05 K = 9,9 C. Etat du sol 2 : mouille. Neige 0.
    expect(reading(hourlyRaw)).toEqual(EXPECTED);
  });

  it('est reproduite champ pour champ par la fixture des essais (les memes nombres une fois lus)', () => {
    expect(captured).toEqual([REAL_HOURLY_RECORD]);
    expect(REAL_HOURLY_VALIDITY_MS).toBe(EXPECTED.validityMs);
    expect(JSON.parse(hourlyJson(BRON, REAL_HOURLY_VALIDITY_MS, REAL_HOURLY_VALUES))).toEqual(
      captured,
    );
    // Une autre station et une autre heure ne changent que la station, les instants et les valeurs.
    const other = hourlyRecord(EXUPERY, REAL_HOURLY_VALIDITY_MS + 3_600_000, ALL_SENSORS);
    expect(other.geo_id_insee).toBe('69299001');
    expect(other.validity_time).toBe('2026-12-29T11:00:00Z');
    expect(other.reference_time).toBe('2026-12-29T11:10:07Z');
    expect(Object.keys(other)).toEqual(Object.keys(REAL_HOURLY_RECORD));
  });

  it('arrive par le reseau avec les en-tetes reels : du JSON en UTF-8, en piece jointe', async () => {
    server.use(
      http.get(
        HORAIRE,
        () =>
          new HttpResponse(hourlyRaw, {
            headers: {
              'content-type': 'application/json; charset=UTF-8',
              'content-disposition':
                'attachment; filename="obs-horaire_69029001_2026-12-29T11:05:03Z.json"',
            },
          }),
      ),
    );
    expect(await fetchHourlyReading('69029001', KEY, { retries: 0 })).toEqual({
      ok: true,
      value: EXPECTED,
    });
  });

  it('n’est pas dite ancienne avant la publication de la suivante : au pire 70 minutes, sous le seuil de 90', () => {
    // A 11 h 05 UTC, la plus recente etait celle de 10 h (`reference_time` 10 h 10 min 7 s) : la mesure de 11 h
    // n'est sans doute publiee qu'a 11 h 10 (une seule lecture ne le prouve pas). Une mesure a donc au plus 70
    // minutes quand la suivante arrive ; le seuil « ancienne » de 90 minutes laisse 20 minutes de marge.
    const measured = reading(hourlyRaw);
    expect(readingAgeMinutes(measured, new Date('2026-12-29T11:05:03Z'))).toBe(65);
    const beforeNext = new Date(measured.validityMs + 70 * MINUTE);
    expect(isOld(measured, beforeNext)).toBe(false);
    expect(isUsable(measured, beforeNext)).toBe(true);
  });

  it('donne a Lyon, avec la vraie liste, la mesure de Bron quand les deux stations plus proches n’ont aucun capteur : trois lectures, pas moins', async () => {
    // Tete d'Or (pack ETENDU) est servie par sa VRAIE reponse : aucun capteur de sol. Saint-Genis-Laval (ETENDU
    // aussi) n'a pas ete lue : sa mesure est SUPPOSEE sans capteur. Dans ce cas, STATION_OBS.probeCount = 3 est
    // le minimum qui donne a Lyon une mesure du sol.
    const realList = stations(stationListRaw);
    const near = nearbyStations(realList, LYON.latitude, LYON.longitude);
    expect(near.slice(0, 3).map((station) => station.id)).toEqual([
      '69123002',
      '69204002',
      '69029001',
    ]);
    const read: string[] = [];
    const bodyOf = (id: string): string => {
      if (id === '69029001') {
        return hourlyRaw;
      }
      if (id === '69123002') {
        return noSensorRaw;
      }
      return hourlyJson({ ...BRON, id }, REAL_HOURLY_VALIDITY_MS, NO_SENSORS);
    };
    server.use(
      http.get(HORAIRE, ({ request }) => {
        const id = new URL(request.url).searchParams.get('id_station') ?? '';
        read.push(id);
        return new HttpResponse(bodyOf(id));
      }),
    );
    const result = await fetchStationObs(
      realList,
      LYON.latitude,
      LYON.longitude,
      KEY,
      new Date('2026-12-29T11:05:03Z'),
      { retries: 0 },
    );
    expect(read).toEqual(['69123002', '69204002', '69029001']);
    expect(result).toEqual({
      ok: true,
      value: {
        radiusKm: 50,
        nearby: near.length,
        passedOver: 2,
        found: {
          station: {
            id: '69029001',
            name: 'LYON-BRON',
            latitude: 45.721333,
            longitude: 4.949167,
            altitude: 202,
            distanceKm: 10,
          },
          reading: EXPECTED,
        },
      },
    });
  });
});

describe('mapHourly : la mesure horaire reelle d’une station sans capteur de sol (capture du 29 decembre 2026)', () => {
  // Lue a 12 h 56 min 54 s UTC pour la station 69123002 (LYON TETE D'OR, pack ETENDU) a l'adresse /v2, avec
  // l'accord du proprietaire de la cle : HTTP 200, 476 octets en ASCII, une liste d'un enregistrement des memes 32
  // champs que celui de Bron, la mesure de 12 h UTC. La station ne publie que l'air (t, tx, tn) et la pluie de
  // l'heure (rr1) ; tout le reste, le sol et la neige compris, est un `null` explicite, pas un champ absent.
  const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';
  const SOIL_KEYS = ['t_10', 't_20', 't_50', 't_100', 'etat_sol', 'sss'];
  const captured: unknown = JSON.parse(noSensorRaw);
  const EMPTY = {
    validityMs: Date.parse('2026-12-29T12:00:00Z'),
    soil: { cm10: null, cm20: null, cm50: null, cm100: null },
    groundState: null,
    snowDepthMetres: null,
  };

  it('est une liste d’un seul enregistrement, des memes champs que celui d’une station qui mesure, avec des null explicites pour le sol et la neige', () => {
    expect(Array.isArray(captured)).toBe(true);
    const records = captured as readonly Record<string, unknown>[];
    expect(records).toHaveLength(1);
    const record = records[0];
    const measuring = (JSON.parse(hourlyRaw) as readonly Record<string, unknown>[])[0];
    expect(record?.geo_id_insee).toBe('69123002');
    expect(record?.validity_time).toBe('2026-12-29T12:00:00Z');
    expect(Object.keys(record ?? {})).toEqual(Object.keys(measuring ?? {}));
    for (const key of SOIL_KEYS) {
      expect(record, key).toHaveProperty(key, null);
    }
    // Ce que la station publie : la temperature de l'air et la pluie de l'heure.
    for (const key of ['t', 'tx', 'tn', 'rr1']) {
      expect(typeof record?.[key], key).toBe('number');
    }
  });

  it('se lit sans capteur : chaque valeur reste null, jamais un zero, et la temperature de l’air publiee ne devient pas celle du sol', () => {
    const measured = reading(noSensorRaw);
    expect(measured).toEqual(EMPTY);
    expect(measured.soil.cm10).toBeNull();
  });

  it('lit de la meme facon un champ absent et un null : retirer les six champs de la capture ne change rien', () => {
    const [record] = captured as readonly Record<string, unknown>[];
    const withoutSoil = Object.fromEntries(
      Object.entries(record ?? {}).filter(([key]) => !SOIL_KEYS.includes(key)),
    );
    expect(Object.keys(withoutSoil)).toHaveLength(26);
    expect(reading(JSON.stringify([withoutSoil]))).toEqual(EMPTY);
  });

  it('n’est pas utilisable, meme toute fraiche : la station est passee, pas montree avec des valeurs nulles', () => {
    const measured = reading(noSensorRaw);
    const readAt = new Date('2026-12-29T12:56:54Z');
    expect(readingAgeMinutes(measured, readAt)).toBe(56);
    expect(isOld(measured, readAt)).toBe(false);
    expect(isUsable(measured, readAt)).toBe(false);
  });

  it('est reproduite champ pour champ par la fixture des essais, qui copie sa forme pour toute station sans valeur', () => {
    expect(captured).toEqual([REAL_NO_SENSOR_RECORD]);
    expect(REAL_NO_SENSOR_VALIDITY_MS).toBe(EMPTY.validityMs);
    expect(
      JSON.parse(hourlyJson(REAL_NO_SENSOR_STATION, REAL_NO_SENSOR_VALIDITY_MS, NO_SENSORS)),
    ).toEqual(captured);
    // Une autre station sans valeur, une heure plus tard : seuls la station et les instants changent.
    const other = hourlyRecord(EXUPERY, REAL_NO_SENSOR_VALIDITY_MS + 3_600_000, NO_SENSORS);
    expect(other.geo_id_insee).toBe('69299001');
    expect(other.validity_time).toBe('2026-12-29T13:00:00Z');
    expect(other.reference_time).toBe('2026-12-29T13:10:09Z');
    expect(other.insert_time).toBe('2026-12-29T13:02:12Z');
    expect(other.t).toBe(283.35);
    expect(other.td).toBeNull();
    // Une station qui mesure garde la forme de celle de Bron, avec son decalage de publication.
    const measuring = hourlyRecord(EXUPERY, REAL_NO_SENSOR_VALIDITY_MS, ALL_SENSORS);
    expect(measuring.td).toBe(REAL_HOURLY_RECORD.td);
    expect(measuring.reference_time).toBe('2026-12-29T12:10:07Z');
  });

  it('arrive par le reseau avec les en-tetes reels : du JSON en UTF-8, en piece jointe', async () => {
    server.use(
      http.get(
        HORAIRE,
        () =>
          new HttpResponse(noSensorRaw, {
            headers: {
              'content-type': 'application/json; charset=UTF-8',
              'content-disposition':
                'attachment; filename="obs-horaire_69123002_2026-12-29T12:56:54Z.json"',
            },
          }),
      ),
    );
    expect(await fetchHourlyReading('69123002', KEY, { retries: 0 })).toEqual({
      ok: true,
      value: EMPTY,
    });
  });
});

describe('mapHourly : la mesure horaire reelle d’une station de neige en altitude (capture du 29 decembre 2026)', () => {
  // Lue a 13 h 28 min 59 s UTC pour la station 74056405 (AIGUILLES ROUGES-NIVOSE, pack ETENDU, 2 365 m) a l'adresse
  // /v2, avec l'accord du proprietaire de la cle : HTTP 200 en une demi-seconde, 469 octets en ASCII, une liste d'un
  // enregistrement des memes 32 champs que celui de Bron, la mesure de 13 h UTC. La station publie l'air (`t`, `td`),
  // l'humidite (`u`), le vent (`dd`, `ff`, `ddraf`, `raf`) et la NEIGE (`sss` 0.47), la premiere hauteur non nulle
  // vue ; le sol (`t_10` a `t_100`) et `etat_sol` sont des `null` explicites. Aucune reponse du service ne dit
  // l'unite, mais le proprietaire de l'application a confirme le meme jour que l'enneigement de Nivose etait de
  // 47 cm : 0.47 est en metres, comme le dit le descriptif technique (en centimetres ce serait 4,7 mm de neige).
  const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';
  const SOIL_KEYS = ['t_10', 't_20', 't_50', 't_100', 'etat_sol'];
  const captured: unknown = JSON.parse(snowRaw);
  const [record] = captured as readonly Record<string, unknown>[];
  const SNOW = {
    validityMs: Date.parse('2026-12-29T13:00:00Z'),
    soil: { cm10: null, cm20: null, cm50: null, cm100: null },
    groundState: null,
    snowDepthMetres: 0.47,
  };
  const CHAMONIX_TOWN = { latitude: 45.9237, longitude: 6.8694 };

  it('est une liste d’un seul enregistrement, des memes champs que celui d’une station qui mesure, avec une hauteur de neige non nulle et des null explicites pour le sol', () => {
    expect(Array.isArray(captured)).toBe(true);
    expect(captured as readonly unknown[]).toHaveLength(1);
    const measuring = (JSON.parse(hourlyRaw) as readonly Record<string, unknown>[])[0];
    expect(record?.geo_id_insee).toBe('74056405');
    expect(record?.validity_time).toBe('2026-12-29T13:00:00Z');
    expect(Object.keys(record ?? {})).toEqual(Object.keys(measuring ?? {}));
    for (const key of SOIL_KEYS) {
      expect(record, key).toHaveProperty(key, null);
    }
    expect(record?.sss).toBe(0.47);
    // Pas de pluie de l'heure ici, et 14 champs renseignes sur 32 : tout le reste est un `null` explicite.
    expect(record?.rr1).toBeNull();
    expect(Object.values(record ?? {}).filter((value) => value !== null)).toHaveLength(14);
  });

  it('se lit en metres, comme la station le publie : la neige est gardee telle quelle, le sol reste null, jamais un zero', () => {
    const measured = reading(snowRaw);
    expect(measured).toEqual(SNOW);
    expect(measured.snowDepthMetres).toBe(0.47);
    // L'air de la station (275,45 K) n'est pas la temperature de son sol.
    expect(measured.soil.cm10).toBeNull();
    expect(measured.groundState).toBeNull();
  });

  it('suffit par la neige seule : utilisable tant qu’elle est recente, ancienne apres 90 minutes, perimee apres 180', () => {
    const measured = reading(snowRaw);
    expect(hasSoilOrSnow(measured)).toBe(true);
    const readAt = new Date('2026-12-29T13:28:59Z');
    expect(readingAgeMinutes(measured, readAt)).toBe(28);
    expect(isOld(measured, readAt)).toBe(false);
    expect(isUsable(measured, readAt)).toBe(true);
    const late = new Date('2026-12-29T14:31:00Z');
    expect(isOld(measured, late)).toBe(true);
    expect(isUsable(measured, late)).toBe(true);
    expect(isUsable(measured, new Date('2026-12-29T16:01:00Z'))).toBe(false);
  });

  it('lit de la meme facon un champ absent et un null : retirer les 18 champs null de la capture ne change rien', () => {
    const present = Object.fromEntries(
      Object.entries(record ?? {}).filter(([, value]) => value !== null),
    );
    expect(Object.keys(present)).toHaveLength(14);
    expect(reading(JSON.stringify([present]))).toEqual(SNOW);
  });

  it('n’affiche pas une hauteur absurde : 47 publie a la place de 0.47 (des centimetres lus comme des metres) depasse 20 m et est ecarte', () => {
    // Si le service publiait des centimetres, la hauteur reelle serait ecrite 47 : lue en metres elle depasse ce
    // qu'un manteau peut etre (STATION_OBS.snowMetresMax), donc elle n'est pas montree, au lieu de s'afficher en
    // « 4 700 cm ». La station passe alors pour sans mesure, ce que corrigerait la lecture de l'unite du service.
    const asCentimetres = reading(JSON.stringify([{ ...record, sss: 47 }]));
    expect(asCentimetres.snowDepthMetres).toBeNull();
    expect(hasSoilOrSnow(asCentimetres)).toBe(false);
    expect(isUsable(asCentimetres, new Date('2026-12-29T13:28:59Z'))).toBe(false);
  });

  it('est reproduite champ pour champ par la fixture des essais, et sa station est celle de la liste reelle', () => {
    expect(captured).toEqual([REAL_SNOW_RECORD]);
    expect(REAL_SNOW_VALIDITY_MS).toBe(SNOW.validityMs);
    const listed = stations(stationListRaw).find((station) => station.id === REAL_SNOW_STATION.id);
    expect(listed).toMatchObject({
      id: REAL_SNOW_RECORD.geo_id_insee,
      name: 'AIGUILLES ROUGES-NIVOSE',
      latitude: REAL_SNOW_RECORD.lat,
      longitude: REAL_SNOW_RECORD.lon,
      altitude: 2365,
    });
  });

  it('arrive par le reseau avec les en-tetes reels : du JSON en UTF-8, en piece jointe', async () => {
    server.use(
      http.get(
        HORAIRE,
        () =>
          new HttpResponse(snowRaw, {
            headers: {
              'content-type': 'application/json; charset=UTF-8',
              'content-disposition':
                'attachment; filename="obs-horaire_74056405_2026-12-29T13:28:59Z.json"',
            },
          }),
      ),
    );
    expect(await fetchHourlyReading('74056405', KEY, { retries: 0 })).toEqual({
      ok: true,
      value: SNOW,
    });
  });

  it('donne a Chamonix, avec la vraie liste, la neige d’Aiguilles Rouges-Nivose quand les deux stations plus proches ne publient rien', async () => {
    // Chamonix (RADOME) et l'Aiguille du Midi (ETENDU) n'ont PAS ete lues : leur mesure est SUPPOSEE sans capteur,
    // l'essai dit ce que fait le client, pas ce que ces stations publient. Nivose est servie par sa VRAIE reponse.
    const realList = stations(stationListRaw);
    const near = nearbyStations(realList, CHAMONIX_TOWN.latitude, CHAMONIX_TOWN.longitude);
    expect(near.slice(0, 3).map((station) => station.id)).toEqual([
      '74056001',
      '74056006',
      '74056405',
    ]);
    const read: string[] = [];
    const bodyOf = (id: string): string =>
      id === '74056405'
        ? snowRaw
        : hourlyJson({ ...CHAMONIX, id }, REAL_SNOW_VALIDITY_MS, NO_SENSORS);
    server.use(
      http.get(HORAIRE, ({ request }) => {
        const id = new URL(request.url).searchParams.get('id_station') ?? '';
        read.push(id);
        return new HttpResponse(bodyOf(id));
      }),
    );
    const result = await fetchStationObs(
      realList,
      CHAMONIX_TOWN.latitude,
      CHAMONIX_TOWN.longitude,
      KEY,
      new Date('2026-12-29T13:28:59Z'),
      { retries: 0 },
    );
    expect(read).toEqual(['74056001', '74056006', '74056405']);
    expect(result).toMatchObject({
      ok: true,
      value: {
        radiusKm: 50,
        nearby: near.length,
        passedOver: 2,
        found: {
          station: { id: '74056405', name: 'AIGUILLES ROUGES-NIVOSE', altitude: 2365 },
          reading: SNOW,
        },
      },
    });
  });
});

describe('fetchStationList et fetchHourlyReading', () => {
  it('envoient la cle dans l’en-tete apikey et nulle part ailleurs', async () => {
    const seen: { readonly url: string; readonly apikey: string | null }[] = [];
    server.use(
      http.get(buildStationListUrl(), ({ request }) => {
        seen.push({ url: request.url, apikey: request.headers.get('apikey') });
        return new HttpResponse(stationListCsv());
      }),
      http.get(
        'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire',
        ({ request }) => {
          seen.push({ url: request.url, apikey: request.headers.get('apikey') });
          return new HttpResponse(hourlyJson(BRON, NOW.getTime() - 30 * MINUTE, ALL_SENSORS));
        },
      ),
    );
    expect((await fetchStationList(KEY)).ok).toBe(true);
    expect((await fetchHourlyReading('69029001', KEY)).ok).toBe(true);
    expect(seen).toHaveLength(2);
    for (const request of seen) {
      expect(request.apikey).toBe(KEY);
      expect(request.url).not.toContain(KEY);
    }
    expect(seen[1]?.url).toContain('id_station=69029001');
  });

  it('lisent la liste telle que le service la sert : un fichier texte en piece jointe, annonce en ISO-8859-1', async () => {
    // En-tetes reels de la reponse du 29 decembre 2026 : Content-Type: text/plain; charset=ISO-8859-1 et
    // Content-Disposition: attachment; filename="liste-stations-obs-metropole-om.csv". Les noms de la liste
    // sont tous en ASCII (2 146 sur 2 146) : lire le corps en UTF-8 donne les memes lettres.
    server.use(
      http.get(
        buildStationListUrl(),
        () =>
          new HttpResponse(stationListRaw, {
            headers: {
              'content-type': 'text/plain; charset=ISO-8859-1',
              'content-disposition': 'attachment; filename="liste-stations-obs-metropole-om.csv"',
            },
          }),
      ),
    );
    const result = await fetchStationList(KEY, { retries: 0 });
    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toHaveLength(43);
    expect(result.ok && result.value.find((station) => station.id === '69029001')?.name).toBe(
      'LYON-BRON',
    );
  });

  it('disent le code d’un refus de cle (401), d’un abonnement absent (403), d’une station muette (404)', async () => {
    for (const status of [401, 403, 404]) {
      server.use(
        http.get(buildStationListUrl(), () => new HttpResponse('{"code":"900908"}', { status })),
      );
      const result = await fetchStationList(KEY, { retries: 0 });
      expect(result.ok).toBe(false);
      expect(!result.ok && httpStatusOf(result.failure)).toBe(status);
    }
  });

  it('rendent un quota epuise, une panne et un reseau coupe comme des echecs, sans exception', async () => {
    server.use(http.get(buildStationListUrl(), () => new HttpResponse(null, { status: 429 })));
    const limited = await fetchStationList(KEY, { retries: 0 });
    expect(!limited.ok && limited.failure.kind).toBe('rate_limited');

    server.use(http.get(buildStationListUrl(), () => new HttpResponse(null, { status: 503 })));
    const down = await fetchStationList(KEY, { retries: 0 });
    expect(!down.ok && httpStatusOf(down.failure)).toBe(503);

    server.use(http.get(buildStationListUrl(), () => HttpResponse.error()));
    const offline = await fetchStationList(KEY, { retries: 0 });
    expect(!offline.ok && offline.failure.kind).toBe('network');
  });

  it('refusent une liste ou une mesure illisibles en l’annoncant', async () => {
    server.use(http.get(buildStationListUrl(), () => new HttpResponse('<html>Portail</html>')));
    const list = await fetchStationList(KEY, { retries: 0 });
    expect(!list.ok && list.failure.kind).toBe('malformed');

    server.use(
      http.get(
        'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire',
        () => new HttpResponse('{"code":"900908"}'),
      ),
    );
    const hourly = await fetchHourlyReading('69029001', KEY, { retries: 0 });
    expect(!hourly.ok && hourly.failure.kind).toBe('malformed');
  });
});

describe('fetchStationObs : la station la plus proche qui mesure le sol ou la neige', () => {
  const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';
  const list = stations(stationListCsv());
  const recent = NOW.getTime() - 30 * MINUTE;

  /** Repond a chaque station par ce qu'on a prepare, et note l'ordre des lectures. */
  function serve(byStation: Readonly<Record<string, string | number | 'error'>>): {
    readonly read: string[];
  } {
    const read: string[] = [];
    server.use(
      http.get(HORAIRE, ({ request }) => {
        const id = new URL(request.url).searchParams.get('id_station') ?? '';
        read.push(id);
        const answer = byStation[id];
        if (answer === 'error') {
          return HttpResponse.error();
        }
        if (typeof answer === 'number') {
          return new HttpResponse('{"code":"x"}', { status: answer });
        }
        return new HttpResponse(answer ?? '[]');
      }),
    );
    return { read };
  }

  function observe(stationList = list, place = LYON) {
    return fetchStationObs(stationList, place.latitude, place.longitude, KEY, NOW, { retries: 0 });
  }

  it('retient la plus proche quand elle a des capteurs, sans lire les autres', async () => {
    const calls = serve({ '69029001': hourlyJson(BRON, recent, ALL_SENSORS) });
    const result = await observe();
    expect(result.ok && result.value.found?.station.id).toBe('69029001');
    expect(result.ok && result.value.found?.station.distanceKm).toBe(10);
    expect(result.ok && result.value.found?.reading.soil.cm10).toBe(15.6);
    expect(result.ok && result.value).toMatchObject({ radiusKm: 50, nearby: 2, passedOver: 0 });
    expect(calls.read).toEqual(['69029001']);
  });

  it('passe a la suivante quand la plus proche ne mesure ni le sol ni la neige', async () => {
    const calls = serve({
      '69029001': hourlyJson(BRON, recent, NO_SENSORS),
      '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS),
    });
    const result = await observe();
    expect(result.ok && result.value.found?.station.id).toBe('69299001');
    expect(result.ok && result.value.passedOver).toBe(1);
    expect(calls.read).toEqual(['69029001', '69299001']);
  });

  it('ecarte une mesure de plus de trois heures et passe a la suivante', async () => {
    serve({
      '69029001': hourlyJson(BRON, NOW.getTime() - 181 * MINUTE, ALL_SENSORS),
      '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS),
    });
    const result = await observe();
    expect(result.ok && result.value.found?.station.id).toBe('69299001');
  });

  it('dit qu’aucune station ne convient, apres avoir lu celles qui sont dans le rayon', async () => {
    const calls = serve({
      '69029001': hourlyJson(BRON, recent, NO_SENSORS),
      '69299001': hourlyJson(EXUPERY, recent, NO_SENSORS),
    });
    const result = await observe();
    expect(result.ok && result.value).toEqual({
      radiusKm: 50,
      nearby: 2,
      passedOver: 2,
      found: null,
    });
    expect(calls.read).toEqual(['69029001', '69299001']);
  });

  it('ne lit jamais plus de trois stations, meme s’il y en a davantage dans le rayon', async () => {
    const many: ObsStation[] = Array.from({ length: 6 }, (_, index) => ({
      id: `6902900${index}`,
      name: `S${index}`,
      latitude: LYON.latitude + index * 0.01,
      longitude: LYON.longitude,
      altitude: 100,
    }));
    const calls = serve(
      Object.fromEntries(many.map((station) => [station.id, hourlyJson(BRON, recent, NO_SENSORS)])),
    );
    const result = await observe(many);
    expect(calls.read).toHaveLength(3);
    expect(result.ok && result.value).toMatchObject({ nearby: 6, passedOver: 3, found: null });
  });

  it('ne lit rien quand aucune station n’est dans le rayon', async () => {
    const calls = serve({});
    const result = await observe(list, { latitude: 48.8566, longitude: 2.3522 });
    expect(result.ok && result.value).toEqual({
      radiusKm: 50,
      nearby: 0,
      passedOver: 0,
      found: null,
    });
    expect(calls.read).toEqual([]);
  });

  it('retient une station de montagne avec sa neige', async () => {
    serve({ '74056001': hourlyJson(CHAMONIX, recent, WINTER_SENSORS) });
    const result = await observe(list, { latitude: 45.9237, longitude: 6.8694 });
    expect(result.ok && result.value.found?.reading.snowDepthMetres).toBe(0.42);
    expect(result.ok && result.value.found?.reading.groundState).toBe(4);
  });

  it('passe a la suivante quand une station n’a rien publie (404), puis retient la bonne', async () => {
    const calls = serve({ '69029001': 404, '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS) });
    const result = await observe();
    expect(result.ok && result.value.found?.station.id).toBe('69299001');
    // La station muette compte parmi celles qu'on a passees : on ne dit pas qu'elle a ete lue.
    expect(result.ok && result.value.passedOver).toBe(1);
    expect(calls.read).toEqual(['69029001', '69299001']);
  });

  it('passe a la suivante quand la reponse d’une station est illisible', async () => {
    serve({
      '69029001': '<html>Portail</html>',
      '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS),
    });
    const result = await observe();
    expect(result.ok && result.value.found?.station.id).toBe('69299001');
  });

  it('passe a la suivante quand une station repond par la liste vide documentee (station absente ou inexistante)', async () => {
    const calls = serve({ '69029001': '[]', '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS) });
    const result = await observe();
    expect(result.ok && result.value.found?.station.id).toBe('69299001');
    expect(result.ok && result.value.passedOver).toBe(1);
    expect(calls.read).toEqual(['69029001', '69299001']);
  });

  it('dit « aucune mesure » (et non une erreur) quand toutes les stations proches repondent par la liste vide', async () => {
    const calls = serve({ '69029001': '[]', '69299001': '[]' });
    const result = await observe();
    // Le service a repondu, deux fois, qu'il n'a rien pour ces stations : c'est une reponse lue.
    expect(result).toEqual({
      ok: true,
      value: { radiusKm: 50, nearby: 2, passedOver: 2, found: null },
    });
    expect(calls.read).toEqual(['69029001', '69299001']);
  });

  it('rend l’echec quand aucune reponse n’a pu etre lue : on ne dit pas « aucune mesure » sans rien avoir lu', async () => {
    serve({ '69029001': 404, '69299001': 404 });
    const result = await observe();
    expect(result.ok).toBe(false);
    expect(!result.ok && httpStatusOf(result.failure)).toBe(404);

    serve({ '69029001': '<html>Portail</html>', '69299001': 'pas du json' });
    const unreadable = await observe();
    expect(!unreadable.ok && unreadable.failure.kind).toBe('malformed');
  });

  it('une seule reponse lue (liste vide) suffit a dire « aucune mesure », meme si l’autre station est illisible', async () => {
    serve({ '69029001': '[]', '69299001': 'pas du json' });
    const result = await observe();
    expect(result.ok && result.value.found).toBeNull();
  });

  it('s’arrete a une cle refusee, a un abonnement absent, a un quota, a une panne ou a un reseau coupe', async () => {
    for (const answer of [401, 403, 429, 500, 'error'] as const) {
      const calls = serve({
        '69029001': answer,
        '69299001': hourlyJson(EXUPERY, recent, ALL_SENSORS),
      });
      const result = await observe();
      expect(result.ok, String(answer)).toBe(false);
      // Les stations suivantes recevraient la meme reponse : on ne les lit pas.
      expect(calls.read, String(answer)).toEqual(['69029001']);
    }
  });

  it('envoie la cle dans l’en-tete et jamais dans l’adresse, sans position', async () => {
    const seen: { readonly url: string; readonly apikey: string | null }[] = [];
    server.use(
      http.get(HORAIRE, ({ request }) => {
        seen.push({ url: request.url, apikey: request.headers.get('apikey') });
        return new HttpResponse(hourlyJson(BRON, recent, ALL_SENSORS));
      }),
    );
    await observe();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.apikey).toBe(KEY);
    expect(seen[0]?.url).not.toContain(KEY);
    expect(seen[0]?.url).not.toMatch(/4\.83|45\.75|lat|lon/);
  });

  it('une station lointaine de la liste ne change rien (Marignane est a plus de 250 km)', async () => {
    const calls = serve({ '69029001': hourlyJson(BRON, recent, ALL_SENSORS) });
    await observe();
    expect(calls.read).not.toContain(MARIGNANE.id);
  });
});
