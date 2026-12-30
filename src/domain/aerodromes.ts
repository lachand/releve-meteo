import { nearestStation } from './stations';
import type { Station } from './stations';

/*
 * Bulletins d'observation des aerodromes (METAR), lus dans le fichier du relais
 * (scripts/observations-relay.mjs). Un bulletin ne represente un lieu que s'il en est proche a la fois
 * horizontalement et en altitude, comme la station de controle (domain/stations.ts), et il ne decrit
 * le temps de maintenant que tant qu'il est recent. La distance et le denivele sont toujours rendus :
 * ils disent jusqu'ou la mesure vaut pour le lieu.
 */

export const SKY_COVERS = [
  'FEW',
  'SCT',
  'BKN',
  'OVC',
  'OVX',
  'CLR',
  'SKC',
  'NSC',
  'NCD',
  'CAVOK',
] as const;

export type SkyCover = (typeof SKY_COVERS)[number];

/** Un bulletin METAR, aux unites du domaine (°C, km/h, hPa, m). Une valeur absente reste null. */
export interface AerodromeReport extends Station {
  /** Heure du bulletin, ms depuis 1970 (UTC). */
  readonly observedAtMs: number;
  readonly temperature: number | null;
  readonly dewPoint: number | null;
  /** Degres d'ou vient le vent ; null si variable ou inconnu. */
  readonly windDirection: number | null;
  readonly windVariable: boolean;
  readonly windSpeed: number | null;
  readonly windGust: number | null;
  /** Calage altimetrique QNH, hPa. */
  readonly pressure: number | null;
  /** m ; 10000 : dix kilometres ou plus. */
  readonly visibility: number | null;
  /** Groupes de temps present du METAR, ex. '-RA BR'. */
  readonly weather: string | null;
  readonly sky: SkyCover | null;
  /** Bulletin METAR tel que publie. */
  readonly bulletin: string | null;
}

export const AERODROME_AGE = {
  /** Au-dela, le bulletin est dit ancien : l'aerodrome n'en a pas publie de plus recent. */
  oldAfterMinutes: 90,
  /** Au-dela, il ne decrit plus le temps de maintenant. */
  usableUntilMinutes: 180,
} as const;

export interface AerodromeMatch {
  readonly report: AerodromeReport;
  readonly distanceKm: number;
  /** Altitude de l'aerodrome moins altitude du lieu, m ; null si inconnue. */
  readonly elevationDelta: number | null;
  readonly ageMinutes: number;
}

export type AerodromeObservation =
  /** Aucun aerodrome assez proche, ou le relais ne le connait pas. */
  | { readonly status: 'none' }
  /** Un aerodrome proche, mais son dernier bulletin est trop ancien pour dire le temps present. */
  | { readonly status: 'expired'; readonly match: AerodromeMatch }
  | { readonly status: 'ready'; readonly match: AerodromeMatch; readonly old: boolean };

const MINUTE_MS = 60_000;

/** Minutes ecoulees depuis le bulletin ; jamais negatif, meme si l'horloge de l'appareil retarde. */
export function reportAgeMinutes(report: AerodromeReport, now: Date): number {
  return Math.max(0, Math.round((now.getTime() - report.observedAtMs) / MINUTE_MS));
}

/**
 * Le bulletin recent de l'aerodrome le plus proche du lieu. Un aerodrome un peu plus loin et recent
 * passe avant un plus proche dont le bulletin est trop ancien.
 */
export function aerodromeObservation(input: {
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number;
  readonly reports: readonly AerodromeReport[];
  readonly now: Date;
}): AerodromeObservation {
  const { reports, now, ...place } = input;
  const matchOf = (reportsAmong: readonly AerodromeReport[]): AerodromeMatch | null => {
    const found = nearestStation({ ...place, stations: reportsAmong });
    return found === null
      ? null
      : {
          report: found.station,
          distanceKm: found.distanceKm,
          elevationDelta: found.elevationDelta,
          ageMinutes: reportAgeMinutes(found.station, now),
        };
  };
  const usable = matchOf(
    reports.filter((report) => reportAgeMinutes(report, now) <= AERODROME_AGE.usableUntilMinutes),
  );
  if (usable !== null) {
    return {
      status: 'ready',
      match: usable,
      old: usable.ageMinutes > AERODROME_AGE.oldAfterMinutes,
    };
  }
  const any = matchOf(reports);
  return any === null ? { status: 'none' } : { status: 'expired', match: any };
}
