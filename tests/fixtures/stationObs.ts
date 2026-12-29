/*
 * Les reponses de l'API d'observations de Meteo-France (K3b) CONSTRUITES A LA MAIN, d'apres son descriptif
 * technique (« Descriptif technique des donnees d'Observations du reseau sol de France », version du 30 juin
 * 2026 : kelvins, hauteur de neige en metres, `null` pour une valeur absente, codes de l'etat du sol de 0 a 9)
 * et l'exemple de sa documentation. Ce ne sont PAS des captures : aucune lecture reelle n'a pu etre faite
 * (l'API refusait la cle : 403, code 900908, a une adresse sans la version /v2 que son swagger donne ; voir
 * « Ecarts constates » du BACKLOG, 2026-12-29). Le swagger ne decrit aucun contenu de reponse : la liste des
 * stations (en-tetes du CSV), la forme exacte de la reponse horaire et les stations qui ont des capteurs de
 * sol sont des HYPOTHESES, a remplacer par des captures (K3c) des qu'une lecture a la bonne adresse aura reussi.
 * Les numeros de station sont plausibles (departement, commune), pas verifies.
 */

export interface FixtureStation {
  readonly id: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitude: number;
}

/** Deux stations autour de Lyon (la plus proche, puis une seconde), une en montagne, une loin de tout. */
export const FIXTURE_STATIONS: readonly FixtureStation[] = [
  { id: '69029001', name: 'LYON-BRON', latitude: 45.7278, longitude: 4.9442, altitude: 198 },
  { id: '69299001', name: 'LYON-ST EXUPERY', latitude: 45.7217, longitude: 5.0778, altitude: 235 },
  {
    id: '74056001',
    name: 'CHAMONIX-MONT-BLANC',
    latitude: 45.9319,
    longitude: 6.8667,
    altitude: 1042,
  },
  { id: '13054001', name: 'MARIGNANE', latitude: 43.4375, longitude: 5.2139, altitude: 9 },
];

/** La liste des stations en CSV, separateur point-virgule, comme l'API la donne (en-tetes supposes). */
export function stationListCsv(stations: readonly FixtureStation[] = FIXTURE_STATIONS): string {
  const lines = ['Id_station;Id_omm;Nom_usuel;Latitude;Longitude;Altitude;Date_ouverture;Pack'];
  for (const station of stations) {
    lines.push(
      [
        station.id,
        '07480',
        station.name,
        station.latitude,
        station.longitude,
        station.altitude,
        '1990-01-01',
        'BASE',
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
