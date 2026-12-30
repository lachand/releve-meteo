import { AERODROME_AGE, reportAgeMinutes } from './aerodromes';
import type { AerodromeReport } from './aerodromes';
import { cellBounds } from './grid';
import type { ForecastGrid } from './grid';
import { compassOfOffset } from './markedCells';
import type { Compass } from './markedCells';
import { haversineKm } from './terrain';
import type { ModelId } from './types';

/*
 * Ce que les couches vent, rafales et neige de la carte de prevision tirent de la grille, et les
 * aerodromes que la carte pose a leur place. Pur : le temps courant est un parametre. Une valeur
 * absente reste null de bout en bout : jamais un zero, ni dans une case de vent, ni dans un cumul de
 * neige (un cumul auquel il manque une heure n'est pas calculable, il n'est pas complete).
 */

/** Le vent d'une case a une echeance. */
export interface WindCell {
  /** Vent moyen, km/h ; null si le modele ne le donne pas. */
  readonly speed: number | null;
  /** Rafale maximale de l'heure ecoulee, km/h ; null si le modele ne la donne pas. */
  readonly gust: number | null;
  /** Degres, direction d'ou vient le vent ; null si inconnue (ou vent nul). */
  readonly direction: number | null;
}

/** Une entree par point de la grille, dans l'ordre des points ; toutes vides hors de la grille. */
export function windCells(grid: ForecastGrid, index: number): readonly WindCell[] {
  const speeds = grid.windSpeed[index] ?? [];
  const gusts = grid.windGusts[index] ?? [];
  const directions = grid.windDirection[index] ?? [];
  return grid.points.map((_, point) => ({
    speed: speeds[point] ?? null,
    gust: gusts[point] ?? null,
    direction: directions[point] ?? null,
  }));
}

/**
 * Le voisin qui donne la neige a un modele qui ne la donne pas. AROME (1,3 km) renvoie `snowfall` et
 * `weather_code` entierement a null (reponse reelle d'Open-Meteo du 29 decembre 2026, 81 points sur 81) :
 * sa fiche le dit (`missingHourly`), AROME France (2,5 km, meme producteur, meme domaine) les fournit.
 * Un voisin est toujours nomme a l'ecran : la neige n'y est jamais celle du modele de la carte sans le dire.
 */
export const SNOW_DONORS: Readonly<Partial<Record<ModelId, ModelId>>> = { arome: 'arome_france' };

/** Le voisin dont lire la neige, ou null : le modele la fournit lui-meme, ou rien ne la complete. */
export function snowDonorOf(model: ModelId): ModelId | null {
  return SNOW_DONORS[model] ?? null;
}

/** Vrai quand la grille porte au moins une valeur de neige tombee : un zero est une valeur, pas une absence. */
export function hasSnowfall(grid: ForecastGrid): boolean {
  return grid.snowfall.some((row) => row.some((value) => value !== null));
}

/**
 * La grille du modele de la carte, avec la neige du voisin a la place de la sienne et le voisin nomme
 * (`snowfallFrom`). Tout le reste, temperature, pluie, vent, rafales, orage, reste celui du modele de la
 * carte. Les heures s'alignent par leur date, jamais par leur rang, et une heure que le voisin ne donne
 * pas reste null : jamais un zero. Null quand les deux grilles ne se superposent pas (autres points).
 */
export function withBorrowedSnow(main: ForecastGrid, donor: ForecastGrid): ForecastGrid | null {
  const same =
    main.points.length === donor.points.length &&
    main.points.every((point, i) => {
      const other = donor.points[i];
      return (
        other !== undefined &&
        other.latitude === point.latitude &&
        other.longitude === point.longitude
      );
    });
  if (!same) {
    return null;
  }
  const rowByTime = new Map(donor.times.map((time, row) => [time, row]));
  const none = main.points.map(() => null);
  const snowfall = main.times.map((time) => {
    const row = rowByTime.get(time);
    return (row === undefined ? undefined : donor.snowfall[row]) ?? none;
  });
  return { ...main, snowfall, snowfallFrom: donor.model };
}

/** Heures du cumul de neige : celles qui suivent l'echeance choisie. */
export const SNOW_WINDOW_HOURS = 24;

/**
 * Dernier depart (index d'echeance) dont les `SNOW_WINDOW_HOURS` heures suivantes sont toutes dans la
 * grille. `covered` est le dernier index couvert par le modele. Negatif quand la grille ne couvre pas
 * assez d'heures : aucun depart n'a alors son cumul.
 */
export function lastSnowStart(covered: number): number {
  return covered - SNOW_WINDOW_HOURS;
}

/**
 * Neige cumulee (cm) sur chaque case pendant les `SNOW_WINDOW_HOURS` heures qui suivent l'echeance
 * `start`. Chaque valeur horaire est celle de l'heure ecoulee a son echeance : les heures `start + 1` a
 * `start + 24` forment les 24 heures apres l'echeance, celle de l'echeance etant deja ecoulee. Une case
 * a laquelle il manque une heure, ou dont la fenetre depasse la grille, reste null : jamais un cumul
 * complete par des zeros. Un cumul de zero est une valeur (« pas de neige »).
 */
export function snowTotals(grid: ForecastGrid, start: number): readonly (number | null)[] {
  const complete = start >= 0 && start + SNOW_WINDOW_HOURS < grid.times.length;
  return grid.points.map((_, point) => {
    if (!complete) {
      return null;
    }
    let total = 0;
    for (let hour = start + 1; hour <= start + SNOW_WINDOW_HOURS; hour += 1) {
      const value = grid.snowfall[hour]?.[point] ?? null;
      if (value === null) {
        return null;
      }
      total += value;
    }
    // Les sommes de dixiemes derivent (0,1 + 0,2 = 0,30000000000000004) : au centieme, la precision du service.
    return Math.round(total * 100) / 100;
  });
}

/** Un aerodrome du relais pose sur la carte. */
export interface GridObservation {
  readonly report: AerodromeReport;
  /** Minutes ecoulees depuis le bulletin, jamais negatives. */
  readonly ageMinutes: number;
  /** Plus d'une heure et demie : l'aerodrome n'a pas publie de bulletin plus recent. */
  readonly old: boolean;
  /** Index, dans `grid.points`, de la case qui contient l'aerodrome. */
  readonly pointIndex: number;
  /** Distance du lieu, km. */
  readonly distanceKm: number;
  /** Direction de l'aerodrome vue du lieu ; null quand il est sur le lieu. */
  readonly direction: Compass | null;
}

/** Kilometres par degre de latitude : suffit pour choisir le huitieme de tour d'une direction. */
const KM_PER_DEGREE = 111.195;

/**
 * Les aerodromes du relais dont le bulletin est assez recent pour dire le temps de maintenant et dont
 * la position tombe dans une case de la carte. L'altitude n'est pas filtree : elle est dite a cote de
 * la mesure, car une case du modele n'a pas l'altitude de l'aerodrome. Tries par code OACI.
 */
export function gridObservations(input: {
  readonly grid: ForecastGrid;
  /** Le lieu, centre de la carte : d'ou se comptent la distance et la direction. */
  readonly origin: { readonly latitude: number; readonly longitude: number };
  readonly reports: readonly AerodromeReport[];
  readonly now: Date;
}): readonly GridObservation[] {
  const { grid, origin, reports, now } = input;
  const found: GridObservation[] = [];
  for (const report of reports) {
    const ageMinutes = reportAgeMinutes(report, now);
    if (ageMinutes > AERODROME_AGE.usableUntilMinutes) {
      continue;
    }
    const pointIndex = grid.points.findIndex((point) => {
      const bounds = cellBounds(point, grid.stepKm);
      return (
        report.latitude >= bounds.south &&
        report.latitude < bounds.north &&
        report.longitude >= bounds.west &&
        report.longitude < bounds.east
      );
    });
    if (pointIndex !== -1) {
      const northKm = (report.latitude - origin.latitude) * KM_PER_DEGREE;
      const eastKm =
        (report.longitude - origin.longitude) *
        KM_PER_DEGREE *
        Math.cos((origin.latitude * Math.PI) / 180);
      found.push({
        report,
        ageMinutes,
        old: ageMinutes > AERODROME_AGE.oldAfterMinutes,
        pointIndex,
        distanceKm: haversineKm(
          origin.latitude,
          origin.longitude,
          report.latitude,
          report.longitude,
        ),
        direction: compassOfOffset(northKm, eastKm),
      });
    }
  }
  return found.sort((a, b) => (a.report.id < b.report.id ? -1 : a.report.id > b.report.id ? 1 : 0));
}
