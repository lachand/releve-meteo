/*
 * Les reponses de l'API d'observations de Meteo-France (K3b), pour les essais.
 *
 * LA LISTE DES STATIONS est celle du service : les quatre stations de `FIXTURE_STATIONS` sont des lignes
 * REELLES de la liste lue le 29 decembre 2026 (tests/fixtures/live/meteofrance-obs-liste-stations.csv, a
 * l'adresse /v2), et `stationListCsv` les ecrit dans la forme exacte du service (en-tete, ordre des colonnes,
 * numero OMM, date d'ouverture, colonne Pack). Les nombres sont ecrits sans les zeros de queue du service
 * (43.437 pour 43.437000) : la forme exacte est dans la capture, lue par les essais du client.
 *
 * LA MESURE HORAIRE est CONSTRUITE A LA MAIN, d'apres le descriptif technique (« Descriptif technique des
 * donnees d'Observations du reseau sol de France », version du 30 juin 2026 : kelvins, hauteur de neige en
 * metres, `null` pour une valeur absente, codes de l'etat du sol de 0 a 9) et l'exemple de sa documentation.
 * Ce n'est PAS une capture : aucune mesure horaire reelle n'a encore ete lue (le swagger ne decrit aucun
 * contenu de reponse). La forme exacte, les unites et les stations qui ont des capteurs de sol sont des
 * HYPOTHESES, a remplacer par une capture des qu'une lecture horaire aura reussi (K3c).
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

/** Une station qui ne mesure ni le sol ni la neige : tout est `null`, comme le service dit une valeur absente. */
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

/** Une mesure horaire telle que le descriptif technique la decrit (les champs utiles et quelques autres). */
export function hourlyRecord(
  station: FixtureStation,
  validityMs: number,
  values: HourlyValues,
): Record<string, unknown> {
  return {
    lat: station.latitude,
    lon: station.longitude,
    geo_id_insee: station.id.slice(0, 5) + '00',
    reference_time: iso(validityMs + 10 * 60_000),
    insert_time: iso(validityMs + 8 * 60_000),
    validity_time: iso(validityMs),
    t: 288.15,
    td: 283.95,
    u: 70,
    dd: 240,
    ff: 3.1,
    rr1: 0,
    t_10: values.t10,
    t_20: values.t20,
    t_50: values.t50,
    t_100: values.t100,
    vv: 9000,
    etat_sol: values.etatSol,
    sss: values.sss,
    pres: 99500,
    pmer: 101300,
  };
}

/** La reponse horaire en JSON : une liste d'une mesure (une des trois formes que le client sait lire). */
export function hourlyJson(
  station: FixtureStation,
  validityMs: number,
  values: HourlyValues,
): string {
  return JSON.stringify([hourlyRecord(station, validityMs, values)]);
}

/** La meme mesure en GeoJSON, comme l'exemple de la documentation pour les mesures a six minutes. */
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
