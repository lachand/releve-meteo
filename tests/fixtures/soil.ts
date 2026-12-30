/*
 * Reponse d'Open-Meteo (ICON) pour le sol, la neige et l'ET0, CONSTRUITE A LA MAIN d'apres la
 * documentation du service : ce n'est PAS une capture.
 *
 * Le 28 decembre 2026, le quota quotidien du service de prevision (api.open-meteo.com) etait epuise
 * aussi bien depuis la machine de developpement que depuis les serveurs de GitHub (429), si bien que
 * la vraie forme de la reponse n'a pas pu etre lue avant d'ecrire K3. La sonde temporaire
 * `tests/contract/soilProbe.contract.ts` la lira ; cette construction sera alors remplacee par une
 * capture dans `tests/fixtures/live/` (BACKLOG.md, « Ecarts constates »).
 *
 * Valeurs d'un debut d'automne, deterministes : sept jours a partir du 28 septembre 2026 (le jour
 * fige des essais), de la pluie le troisieme jour de 14 h a 19 h et le cinquieme jour avant midi, une
 * ET0 de jour seulement, un sol dont la temperature suit le jour d'autant moins qu'il est profond.
 */

export interface SoilFixtureOptions {
  /** Premier jour, 'AAAA-MM-JJ' (par defaut le jour fige des essais). */
  readonly startDate?: string;
  /** Nombre de jours (par defaut sept). */
  readonly days?: number;
  /** Une semaine de neige : la hauteur monte de 0 a 0,18 m. Sinon, zero partout (pas de neige). */
  readonly snow?: boolean;
  /** Suffixe de modele ajoute a chaque cle (`_icon_seamless`), comme quand plusieurs modeles sont demandes. */
  readonly suffix?: string;
  /** Variables laissees de cote : ce qu'un modele qui ne les donne pas repond. */
  readonly omit?: readonly string[];
  /** Variables dont toutes les valeurs sont null : le service les connait mais n'a rien pour ce point. */
  readonly nulled?: readonly string[];
}

export interface RawSoilResponse {
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number;
  readonly utc_offset_seconds: number;
  readonly timezone: string;
  readonly hourly_units: Readonly<Record<string, string>>;
  readonly hourly: Readonly<Record<string, readonly (number | null)[] | readonly string[]>>;
}

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

/** Un cycle par jour : creux a 3 h, sommet a 15 h. */
const dayWave = (hour: number): number => Math.sin(((hour - 9) / 24) * 2 * Math.PI);

function dateAfter(startDate: string, offset: number): string {
  const [year, month, day] = startDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

const UNITS: Readonly<Record<string, string>> = {
  time: 'iso8601',
  soil_temperature_0cm: '°C',
  soil_temperature_6cm: '°C',
  soil_temperature_18cm: '°C',
  soil_temperature_54cm: '°C',
  soil_moisture_0_to_1cm: 'm³/m³',
  soil_moisture_1_to_3cm: 'm³/m³',
  soil_moisture_3_to_9cm: 'm³/m³',
  soil_moisture_9_to_27cm: 'm³/m³',
  soil_moisture_27_to_81cm: 'm³/m³',
  snow_depth: 'm',
  et0_fao_evapotranspiration: 'mm',
  precipitation: 'mm',
};

/** Les valeurs d'une variable, heure par heure ; `index` compte les heures depuis le debut. */
function valueAt(name: string, index: number, snow: boolean): number {
  const hour = index % 24;
  const day = Math.floor(index / 24);
  switch (name) {
    case 'soil_temperature_0cm':
      return round(15 + 5 * dayWave(hour), 1);
    case 'soil_temperature_6cm':
      return round(15 + 3 * dayWave(hour), 1);
    case 'soil_temperature_18cm':
      return round(15.5 + dayWave(hour), 1);
    case 'soil_temperature_54cm':
      return 16;
    case 'soil_moisture_0_to_1cm':
      return 0.31;
    case 'soil_moisture_1_to_3cm':
      return 0.32;
    case 'soil_moisture_3_to_9cm':
      return 0.33;
    case 'soil_moisture_9_to_27cm':
      return 0.34;
    case 'soil_moisture_27_to_81cm':
      return 0.36;
    case 'snow_depth':
      return snow ? round(Math.min(0.18, index * 0.002), 2) : 0;
    case 'et0_fao_evapotranspiration':
      return hour >= 6 && hour <= 19 ? round(0.3 * Math.sin(((hour - 6) / 13) * Math.PI), 2) : 0;
    case 'precipitation':
      if (day === 2 && hour >= 14 && hour <= 19) {
        return 1;
      }
      return day === 4 && hour <= 11 ? 0.2 : 0;
    default:
      throw new Error(`variable inconnue : ${name}`);
  }
}

export function soilResponse(options: SoilFixtureOptions = {}): RawSoilResponse {
  const startDate = options.startDate ?? '2026-09-28';
  const days = options.days ?? 7;
  const suffix = options.suffix === undefined ? '' : `_${options.suffix}`;
  const omitted = new Set(options.omit ?? []);
  const nulled = new Set(options.nulled ?? []);
  const time: string[] = [];
  for (let day = 0; day < days; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      time.push(`${dateAfter(startDate, day)}T${String(hour).padStart(2, '0')}:00`);
    }
  }
  const hourly: Record<string, readonly (number | null)[] | readonly string[]> = { time };
  const units: Record<string, string> = { time: 'iso8601' };
  for (const name of Object.keys(UNITS)) {
    if (name === 'time' || omitted.has(name)) {
      continue;
    }
    hourly[`${name}${suffix}`] = time.map((_, index) =>
      nulled.has(name) ? null : valueAt(name, index, options.snow === true),
    );
    units[`${name}${suffix}`] = UNITS[name] ?? '';
  }
  return {
    latitude: 45.76,
    longitude: 4.84,
    elevation: 173,
    utc_offset_seconds: 7200,
    timezone: 'Europe/Paris',
    hourly_units: units,
    hourly,
  };
}
