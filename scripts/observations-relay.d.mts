// Types du relais des observations (scripts/observations-relay.mjs), pour les tests TypeScript.

export interface RelayStation {
  /** Code OACI de l'aerodrome (LFxx, France metropolitaine). */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Altitude de l'aerodrome, m ; null si inconnue. */
  elev: number | null;
  /** Heure du bulletin, secondes depuis 1970 (UTC). */
  obsTime: number;
  /** Degres Celsius. */
  temp: number | null;
  dewp: number | null;
  /** Degres vrais d'ou vient le vent, 'VRB' pour un vent variable. */
  wdir: number | 'VRB' | null;
  /** Noeuds. */
  wspd: number | null;
  wgst: number | null;
  /** Calage altimetrique QNH, hPa. */
  altim: number | null;
  /** Visibilite, m (10000 : dix kilometres ou plus). */
  visibM: number | null;
  /** Groupes de temps present du METAR, ex. '-RA BR'. */
  wx: string | null;
  /** FEW, SCT, BKN, OVC, OVX, CLR, SKC, NSC, NCD ou CAVOK. */
  cover: string | null;
  /** Bulletin METAR tel que publie. */
  raw: string | null;
}

export interface Relay {
  version: 1;
  /** Instant de construction du fichier, secondes depuis 1970 (UTC). */
  generatedAt: number;
  source: string;
  stations: RelayStation[];
}

export const UPSTREAM_URL: string;
export const USER_AGENT: string;
export const SOURCE: string;
/** En dessous, le fichier n'est pas publie : une panne ne doit pas ecraser de bonnes donnees. */
export const MIN_STATIONS: number;
export const MAX_NEWEST_AGE_SECONDS: number;

export function cleanStationName(name: string): string;
export function buildRelay(upstream: unknown, nowSeconds: number): Relay;
export function assertPublishable(relay: Relay, nowSeconds: number): void;
export function main(
  argv: readonly string[],
  env?: Record<string, string | undefined>,
): Promise<number>;
