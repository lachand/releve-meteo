/*
 * Les reponses de l'API d'observations de Meteo-France (K3b), pour les essais.
 *
 * LA LISTE DES STATIONS est celle du service : les quatre stations de `FIXTURE_STATIONS` sont des lignes
 * REELLES de la liste lue le 29 decembre 2026 (tests/fixtures/live/meteofrance-obs-liste-stations.csv, a
 * l'adresse /v2), et `stationListCsv` les ecrit dans la forme exacte du service (en-tete, ordre des colonnes,
 * numero OMM, date d'ouverture, colonne Pack). Les nombres sont ecrits sans les zeros de queue du service
 * (43.437 pour 43.437000) : la forme exacte est dans la capture, lue par les essais du client.
 *
 * LA MESURE HORAIRE est la COPIE de trois reponses reelles, une liste d'un enregistrement de 32 champs dans
 * l'ordre du service. `REAL_HOURLY_RECORD` est celle de la station 69029001 (LYON-BRON, qui mesure le sol : lue le
 * 29 decembre 2026 a 11 h 05 UTC, mesure de 10 h UTC, tests/fixtures/live/meteofrance-obs-horaire-lyon-bron.json).
 * `REAL_NO_SENSOR_RECORD` est celle de la station 69123002 (LYON TETE D'OR, qui ne le mesure pas : lue le meme jour
 * a 12 h 56 UTC, mesure de 12 h UTC, tests/fixtures/live/meteofrance-obs-horaire-lyon-tete-d-or.json) : les champs
 * qu'elle ne publie pas sont des `null` explicites, pas des champs absents. `REAL_SNOW_RECORD` est celle de la
 * station 74056405 (AIGUILLES ROUGES-NIVOSE, 2 365 m, qui ne mesure que l'air, l'humidite, le vent et la neige : lue
 * le meme jour a 13 h 28 UTC, mesure de 13 h UTC, tests/fixtures/live/meteofrance-obs-horaire-aiguilles-rouges-
 * nivose.json), avec une hauteur de neige NON NULLE (`sss` 0.47). Les mesures des essais en sont des copies dont
 * seuls changent la station, les instants et les valeurs de sol et de neige. Aucune reponse du service ne dit
 * l'unite de `sss`, mais le proprietaire de l'application a confirme le jour meme que l'enneigement de Nivose
 * etait de 47 cm : 0.47 est en metres (le descriptif technique le dit aussi). Ce qui n'a PAS ete vu, et reste une
 * hypothese tiree du descriptif technique (« Descriptif technique des donnees d'Observations du reseau sol de
 * France », version du 30 juin 2026) : un etat du sol autre que 2, ce que publient les autres stations sans
 * capteur (trois stations sur plus de 2 000 ont ete lues), et les valeurs de `ALL_SENSORS` et `WINTER_SENSORS`,
 * plausibles mais inventees.
 */

export interface FixtureStation {
  readonly id: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitude: number;
  /** Le numero OMM (identifiant de l'OMM) des stations qui en ont un ; le service laisse la case vide sinon. */
  readonly omm: string;
  readonly opened: string;
  /** La colonne `Pack` du service : `RADOME` ou `ETENDU` (le sens exact n'est pas documente). */
  readonly pack: 'RADOME' | 'ETENDU';
}

/**
 * Quatre lignes REELLES de la liste du service : deux stations autour de Lyon (la plus proche des deux est
 * Bron, a 10 km du centre), une en montagne, une loin de tout.
 */
export const FIXTURE_STATIONS: readonly FixtureStation[] = [
  {
    id: '69029001',
    name: 'LYON-BRON',
    latitude: 45.721333,
    longitude: 4.949167,
    altitude: 202,
    omm: '07480',
    opened: '1888-01-01',
    pack: 'RADOME',
  },
  {
    id: '69299001',
    name: 'LYON-ST EXUPERY',
    latitude: 45.7265,
    longitude: 5.077833,
    altitude: 235,
    omm: '07481',
    opened: '1975-04-01',
    pack: 'RADOME',
  },
  {
    id: '74056001',
    name: 'CHAMONIX',
    latitude: 45.9295,
    longitude: 6.8775,
    altitude: 1042,
    omm: '07469',
    opened: '1876-01-01',
    pack: 'RADOME',
  },
  {
    id: '13054001',
    name: 'MARIGNANE',
    latitude: 43.437,
    longitude: 5.2115,
    altitude: 6,
    omm: '07650',
    opened: '1920-09-01',
    pack: 'RADOME',
  },
];

/** La liste des stations en CSV, comme le service la sert : points-virgules, point decimal, fins de ligne `\n`. */
export function stationListCsv(stations: readonly FixtureStation[] = FIXTURE_STATIONS): string {
  const lines = ['Id_station;Id_omm;Nom_usuel;Latitude;Longitude;Altitude;Date_ouverture;Pack'];
  for (const station of stations) {
    lines.push(
      [
        station.id,
        station.omm,
        station.name,
        station.latitude,
        station.longitude,
        station.altitude,
        station.opened,
        station.pack,
      ].join(';'),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Les valeurs de sol et de neige d'une mesure horaire, en kelvins et en metres comme le service les donne. */
export interface HourlyValues {
  readonly t10: number | null;
  readonly t20: number | null;
  readonly t50: number | null;
  readonly t100: number | null;
  readonly etatSol: number | null;
  readonly sss: number | null;
}

/**
 * L'enregistrement REEL de LYON-BRON (69029001) du 29 decembre 2026, mesure de 10 h UTC, tel que le service l'a
 * rendu (mesure lue a 11 h 05 UTC). Le service ecrit `0.0`, `2.0` et `8.0` pour `rr1`, `etat_sol` et `n` ;
 * `JSON.stringify` ecrit `0`, `2` et `8` : ce sont les memes nombres une fois lus.
 */
export const REAL_HOURLY_RECORD = {
  lat: 45.721333,
  lon: 4.949167,
  geo_id_insee: '69029001',
  reference_time: '2026-12-29T10:10:07Z',
  insert_time: '2026-12-29T10:02:12Z',
  validity_time: '2026-12-29T10:00:00Z',
  t: 281.75,
  td: 280.25,
  tx: 281.75,
  tn: 280.85,
  u: 90,
  ux: 98,
  un: 90,
  dd: 290,
  ff: 1.3,
  dxy: 40,
  fxy: 1.7,
  ddraf: 50,
  raf: 2.5,
  rr1: 0,
  t_10: 281.25,
  t_20: 281.55,
  t_50: 282.05,
  t_100: 283.05,
  vv: 60000,
  etat_sol: 2,
  sss: 0,
  n: 8,
  insolh: 0,
  ray_glo01: 257000,
  pres: 100400,
  pmer: 102870,
} as const;

/** L'instant de cette mesure reelle : 10 h 00 UTC le 29 decembre 2026 (epoch ms). */
export const REAL_HOURLY_VALIDITY_MS = Date.UTC(2026, 11, 29, 10, 0, 0);

/** Ses valeurs de sol et de neige : 8,1 / 8,4 / 8,9 / 9,9 degres, sol mouille (code 2), neige 0 m. */
export const REAL_HOURLY_VALUES: HourlyValues = {
  t10: 281.25,
  t20: 281.55,
  t50: 282.05,
  t100: 283.05,
  etatSol: 2,
  sss: 0,
};

/** Une station avec tous ses capteurs : 15,6 / 15,1 / 14,9 / 14,2 degres, sol humide, pas de neige. */
export const ALL_SENSORS: HourlyValues = {
  t10: 288.75,
  t20: 288.25,
  t50: 288.05,
  t100: 287.35,
  etatSol: 1,
  sss: 0,
};

/** Une station de montagne en hiver : sol gele, 42 cm de neige. */
export const WINTER_SENSORS: HourlyValues = {
  t10: 273.35,
  t20: 274.15,
  t50: 275.05,
  t100: 276.15,
  etatSol: 4,
  sss: 0.42,
};

/**
 * La station REELLE sans capteur de sol dont la mesure a ete lue : LYON TETE D'OR (pack ETENDU), la plus proche de
 * Lyon. La ligne est celle de la liste du service (`69123002;;LYON TETE D'OR;45.772833;4.855167;170;1961-01-01;ETENDU` :
 * pas de numero OMM). Elle n'est pas dans `FIXTURE_STATIONS`, qui reste la liste des essais d'autour de Lyon.
 */
export const REAL_NO_SENSOR_STATION: FixtureStation = {
  id: '69123002',
  name: "LYON TETE D'OR",
  latitude: 45.772833,
  longitude: 4.855167,
  altitude: 170,
  omm: '',
  opened: '1961-01-01',
  pack: 'ETENDU',
};

/**
 * L'enregistrement REEL de LYON TETE D'OR (69123002) du 29 decembre 2026, mesure de 12 h UTC, tel que le service
 * l'a rendu (mesure lue a 12 h 56 UTC). La station ne publie que la temperature de l'air (`t`, `tx`, `tn`) et la
 * pluie de l'heure (`rr1`) : tout le reste, le sol et la neige compris, est un `null` explicite, et les 32 champs
 * sont les memes que ceux d'une station qui mesure, dans le meme ordre. Le service ecrit `0.0` pour `rr1`.
 */
export const REAL_NO_SENSOR_RECORD = {
  lat: 45.772833,
  lon: 4.855167,
  geo_id_insee: '69123002',
  reference_time: '2026-12-29T12:10:09Z',
  insert_time: '2026-12-29T12:02:12Z',
  validity_time: '2026-12-29T12:00:00Z',
  t: 283.35,
  td: null,
  tx: 283.45,
  tn: 283.35,
  u: null,
  ux: null,
  un: null,
  dd: null,
  ff: null,
  dxy: null,
  fxy: null,
  ddraf: null,
  raf: null,
  rr1: 0,
  t_10: null,
  t_20: null,
  t_50: null,
  t_100: null,
  vv: null,
  etat_sol: null,
  sss: null,
  n: null,
  insolh: null,
  ray_glo01: null,
  pres: null,
  pmer: null,
} as const;

/** L'instant de cette mesure reelle : 12 h 00 UTC le 29 decembre 2026 (epoch ms). */
export const REAL_NO_SENSOR_VALIDITY_MS = Date.UTC(2026, 11, 29, 12, 0, 0);

/**
 * La station REELLE de neige dont la mesure a ete lue : AIGUILLES ROUGES-NIVOSE (pack ETENDU, 2 365 m, au-dessus de
 * Chamonix). La ligne est celle de la liste du service (`74056405;;AIGUILLES ROUGES-NIVOSE;45.986333;6.896833;2365;
 * 1983-01-25;ETENDU` : pas de numero OMM), presente dans la capture tronquee de la liste. Elle n'est pas dans
 * `FIXTURE_STATIONS`, qui reste la liste des essais d'autour de Lyon.
 */
export const REAL_SNOW_STATION: FixtureStation = {
  id: '74056405',
  name: 'AIGUILLES ROUGES-NIVOSE',
  latitude: 45.986333,
  longitude: 6.896833,
  altitude: 2365,
  omm: '',
  opened: '1983-01-25',
  pack: 'ETENDU',
};

/**
 * L'enregistrement REEL d'AIGUILLES ROUGES-NIVOSE (74056405) du 29 decembre 2026, mesure de 13 h UTC, tel que le
 * service l'a rendu (mesure lue a 13 h 28 UTC) : 14 champs renseignes sur 32 (la position, les trois instants, l'air
 * `t` et `td`, l'humidite `u`, le vent `dd`, `ff`, `ddraf`, `raf`, et la NEIGE `sss` 0.47), les 18 autres, le sol
 * (`t_10` a `t_100`) et `etat_sol` compris, sont des `null` explicites. Pas de pluie de l'heure (`rr1` `null`). Le
 * service ecrit `3.0` pour `ff`.
 */
export const REAL_SNOW_RECORD = {
  lat: 45.986333,
  lon: 6.896833,
  geo_id_insee: '74056405',
  reference_time: '2026-12-29T13:10:06Z',
  insert_time: '2026-12-29T13:02:08Z',
  validity_time: '2026-12-29T13:00:00Z',
  t: 275.45,
  td: 255.35,
  tx: null,
  tn: null,
  u: 21,
  ux: null,
  un: null,
  dd: 230,
  ff: 3,
  dxy: null,
  fxy: null,
  ddraf: 210,
  raf: 6.1,
  rr1: null,
  t_10: null,
  t_20: null,
  t_50: null,
  t_100: null,
  vv: null,
  etat_sol: null,
  sss: 0.47,
  n: null,
  insolh: null,
  ray_glo01: null,
  pres: null,
  pmer: null,
} as const;

/** L'instant de cette mesure reelle : 13 h 00 UTC le 29 decembre 2026 (epoch ms). */
export const REAL_SNOW_VALIDITY_MS = Date.UTC(2026, 11, 29, 13, 0, 0);

/**
 * Une station qui ne mesure ni le sol ni la neige : tout est `null`, comme LYON TETE D'OR le publie. Une mesure
 * construite avec ces valeurs prend la forme de son enregistrement reel (`REAL_NO_SENSOR_RECORD`) : l'air et la
 * pluie seuls, le reste `null`.
 */
export const NO_SENSORS: HourlyValues = {
  t10: null,
  t20: null,
  t50: null,
  t100: null,
  etatSol: null,
  sss: null,
};

function iso(ms: number): string {
  return new Date(ms).toISOString().replace('.000Z', 'Z');
}

function hasNoValue(values: HourlyValues): boolean {
  return Object.values(values).every((value) => value === null);
}

/**
 * Une mesure horaire : la copie d'un enregistrement reel, avec la station (le service met son numero dans
 * `geo_id_insee`), les instants et les valeurs de sol et de neige donnes. Sans aucune valeur de sol ni de neige,
 * l'enregistrement copie est celui de la station sans capteur (Tete d'Or) ; sinon, celui de la station qui mesure
 * (Bron). Les instants gardent l'ecart du modele : le service publie 2 min 12 s apres l'heure dans `insert_time`
 * et un peu plus de 10 min dans `reference_time` (10 min 7 s pour Bron, 10 min 9 s pour Tete d'Or).
 */
export function hourlyRecord(
  station: FixtureStation,
  validityMs: number,
  values: HourlyValues,
): Record<string, unknown> {
  const template = hasNoValue(values) ? REAL_NO_SENSOR_RECORD : REAL_HOURLY_RECORD;
  const base = Date.parse(template.validity_time);
  return {
    ...template,
    lat: station.latitude,
    lon: station.longitude,
    geo_id_insee: station.id,
    reference_time: iso(validityMs + (Date.parse(template.reference_time) - base)),
    insert_time: iso(validityMs + (Date.parse(template.insert_time) - base)),
    validity_time: iso(validityMs),
    t_10: values.t10,
    t_20: values.t20,
    t_50: values.t50,
    t_100: values.t100,
    etat_sol: values.etatSol,
    sss: values.sss,
  };
}

/** La reponse horaire en JSON : une liste d'une mesure, la forme que le service a rendue (le client en lit deux autres). */
export function hourlyJson(
  station: FixtureStation,
  validityMs: number,
  values: HourlyValues,
): string {
  return JSON.stringify([hourlyRecord(station, validityMs, values)]);
}

/** La meme mesure en GeoJSON, comme l'exemple de la documentation pour les mesures a six minutes (le service n'a pas rendu cette forme). */
export function hourlyGeoJson(
  station: FixtureStation,
  validityMs: number,
  values: HourlyValues,
): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [station.longitude, station.latitude] },
        properties: hourlyRecord(station, validityMs, values),
      },
    ],
  });
}
