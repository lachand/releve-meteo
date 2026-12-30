import { haversineKm } from './terrain';

/*
 * Les cours d'eau (K1) : la station hydrometrique la plus proche qui a transmis recemment, sa courbe
 * de 48 heures, l'age de sa derniere mesure et sa tendance, calculee sur les mesures et dite en mots
 * par l'ecran. Le service (Hub'Eau, Eaufrance) ne donne aucun seuil : rien ici ne dit qu'un niveau est
 * haut, bas ou dangereux, et l'ecran renvoie vers Vigicrues, la vigilance officielle. Les valeurs sont
 * en unites du SI (metres, metres cubes par seconde) ; le client convertit a la lecture. Une valeur
 * absente reste null, de bout en bout : un trou de serie est un trou de courbe, jamais un zero.
 */

export const RIVER = {
  /** Au-dela, une station n'est plus « pres » du lieu. */
  radiusKm: 20,
  /** Stations interrogees pour savoir laquelle a transmis recemment (les plus proches). */
  candidateCount: 6,
  /** Autres stations proches montrees a cote de celle qu'on lit. */
  neighbourCount: 3,
  /** Duree de la courbe, heures. */
  windowHours: 48,
  /** Fenetre de la lecture rapide « qui a transmis recemment ? », heures. */
  probeHours: 3,
  /** Au-dela, la derniere mesure est dite ancienne. */
  oldAfterMinutes: 120,
  /** Au-dela, elle ne dit plus l'etat du cours d'eau : la station est dite muette. */
  usableUntilMinutes: 180,
  /** Duree sur laquelle la tendance est calculee, heures. */
  trendHours: 3,
  /** Retard toleré sur la mesure de depart de la tendance, minutes. */
  trendToleranceMinutes: 30,
  /** La position envoyee au service est arrondie au dixieme de degre (environ 10 km). */
  snapStepsPerDegree: 10,
  /** Plus grande distance entre un lieu et le centre de sa maille arrondie (demi-diagonale, 8 km au plus en France). */
  snapMarginKm: 8,
} as const;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
/** Un degre de latitude, km, sur la sphere de rayon 6371 km de `haversineKm` : les distances s'accordent. */
const KM_PER_DEGREE = (6371 * Math.PI) / 180;
/** Un trou : plus d'une fois et demie le pas de la serie entre deux mesures. */
const GAP_RATIO = 1.5;

export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
}

export interface SearchBox {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

function snapValue(degrees: number): number {
  // « + 0 » : un zero negatif (l'arrondi de -0,03) devient un zero, que l'adresse ecrit sans signe.
  return Math.round(degrees * RIVER.snapStepsPerDegree) / RIVER.snapStepsPerDegree + 0;
}

/**
 * La position arrondie au dixieme de degre : c'est tout ce que le service des stations apprend du lieu.
 * Les distances exactes se calculent ensuite sur l'appareil.
 */
export function snapToGrid(point: GeoPoint): GeoPoint {
  return { latitude: snapValue(point.latitude), longitude: snapValue(point.longitude) };
}

/** Un bord de la boite, repousse vers l'exterieur a la quatrieme decimale (11 m) : la boite ne rogne rien. */
function outward(value: number, direction: 'down' | 'up'): number {
  const scaled = value * 10_000;
  return (direction === 'down' ? Math.floor(scaled) : Math.ceil(scaled)) / 10_000;
}

/**
 * La boite que l'on demande au service : le centre arrondi, a 20 km de rayon plus la marge de l'arrondi,
 * donc tout le cercle de 20 km autour du lieu, ou que le lieu tombe dans sa maille. Deux lieux de la
 * meme maille envoient la meme requete : elle ne dit pas ou l'on est dans la maille.
 */
export function stationSearchBox(point: GeoPoint): SearchBox {
  const centre = snapToGrid(point);
  const reachLatitude = (RIVER.radiusKm + RIVER.snapMarginKm) / KM_PER_DEGREE;
  const reachLongitude = reachLatitude / Math.cos((centre.latitude * Math.PI) / 180);
  return {
    west: outward(centre.longitude - reachLongitude, 'down'),
    south: outward(centre.latitude - reachLatitude, 'down'),
    east: outward(centre.longitude + reachLongitude, 'up'),
    north: outward(centre.latitude + reachLatitude, 'up'),
  };
}

export interface RiverStation {
  /** Code de la station (10 caracteres), celui des observations. */
  readonly code: string;
  /** Code du site (8 caracteres). */
  readonly siteCode: string;
  readonly name: string;
  readonly river: string | null;
  readonly commune: string | null;
  readonly latitude: number;
  readonly longitude: number;
}

export interface RiverCandidate extends RiverStation {
  readonly distanceKm: number;
}

function byCode(a: string, b: string): number {
  // Deux codes egaux ne se rencontrent pas : `nearbyStations` n'en garde qu'un.
  return a < b ? -1 : 1;
}

/**
 * Les stations a 20 km ou moins du lieu, de la plus proche a la plus lointaine (a distance egale, par
 * code : le choix ne change pas d'une lecture a l'autre), six au plus.
 */
export function nearbyStations(
  stations: readonly RiverStation[],
  origin: GeoPoint,
): RiverCandidate[] {
  const seen = new Set<string>();
  const found: RiverCandidate[] = [];
  for (const station of stations) {
    if (seen.has(station.code)) {
      continue;
    }
    seen.add(station.code);
    const distanceKm = haversineKm(
      origin.latitude,
      origin.longitude,
      station.latitude,
      station.longitude,
    );
    if (distanceKm <= RIVER.radiusKm) {
      found.push({ ...station, distanceKm });
    }
  }
  found.sort((a, b) => a.distanceKm - b.distanceKm || byCode(a.code, b.code));
  return found.slice(0, RIVER.candidateCount);
}

export type RiverQuantity = 'height' | 'discharge';

/** Hauteur d'abord : c'est la mesure, le debit en est souvent tire. */
export const RIVER_QUANTITIES: readonly RiverQuantity[] = ['height', 'discharge'];

/** L'etat de la donnee (`code_statut`) : brute tant que le producteur ne l'a pas corrigee ni validee. */
export type RiverStatus = 'none' | 'raw' | 'corrected' | 'prevalidated' | 'validated' | 'unknown';

/** Comment la valeur a ete obtenue (`code_methode_obs`) : mesuree, ou calculee, reconstituee, interpolee. */
export type RiverMethod = 'measured' | 'reconstituted' | 'computed' | 'interpolated' | 'unknown';

/** Une ligne de la serie d'une station, telle que le client la lit. */
export interface RiverRow {
  readonly quantity: RiverQuantity;
  readonly timeMs: number;
  readonly value: number | null;
  readonly status: RiverStatus;
  readonly method: RiverMethod;
}

export interface RiverPoint {
  /** Heure de la mesure, ms depuis 1970 (UTC). */
  readonly timeMs: number;
  readonly value: number | null;
  readonly status: RiverStatus;
  readonly method: RiverMethod;
}

export interface RiverSeries {
  readonly quantity: RiverQuantity;
  /** Du plus ancien au plus recent, un point par instant. */
  readonly points: readonly RiverPoint[];
}

/** Une ligne de la lecture rapide : la mesure d'une station et sa methode, sans son etat. */
export interface RiverProbeRow {
  readonly code: string;
  readonly quantity: RiverQuantity;
  readonly timeMs: number;
  readonly value: number | null;
  readonly method: RiverMethod;
}

/** La derniere mesure d'une station, pour une grandeur. */
export interface RiverLatest {
  readonly code: string;
  readonly quantity: RiverQuantity;
  readonly timeMs: number;
  readonly value: number;
  readonly method: RiverMethod;
}

/**
 * La derniere mesure qui ait une valeur, pour chaque station et chaque grandeur, dans l'ordre ou elles
 * apparaissent. Une ligne sans valeur n'est pas une mesure : une station qui n'a que des trous n'a rien
 * transmis.
 */
export function latestReadings(rows: readonly RiverProbeRow[]): RiverLatest[] {
  const latest = new Map<string, RiverLatest>();
  for (const row of rows) {
    if (row.value === null) {
      continue;
    }
    const key = `${row.code}|${row.quantity}`;
    const known = latest.get(key);
    if (known === undefined || row.timeMs > known.timeMs) {
      latest.set(key, {
        code: row.code,
        quantity: row.quantity,
        timeMs: row.timeMs,
        value: row.value,
        method: row.method,
      });
    }
  }
  return [...latest.values()];
}

/** Minutes ecoulees depuis la mesure ; jamais negatif, meme si l'horloge de l'appareil retarde. */
export function ageMinutes(timeMs: number, now: Date): number {
  return Math.max(0, Math.round((now.getTime() - timeMs) / MINUTE_MS));
}

function isRecent(reading: RiverLatest, now: Date): boolean {
  return ageMinutes(reading.timeMs, now) <= RIVER.usableUntilMinutes;
}

/**
 * La station la plus proche qui a transmis dans les trois dernieres heures, ou null. Une station en
 * service peut se taire des jours : elle est passee, la suivante est lue, et l'ecran le dit.
 */
export function chooseStation(
  candidates: readonly RiverCandidate[],
  latest: readonly RiverLatest[],
  now: Date,
): RiverCandidate | null {
  for (const candidate of candidates) {
    if (latest.some((reading) => reading.code === candidate.code && isRecent(reading, now))) {
      return candidate;
    }
  }
  return null;
}

/** Une autre station proche qui a transmis recemment, avec ses dernieres mesures. */
export interface RiverNeighbour {
  readonly station: RiverCandidate;
  readonly readings: readonly RiverLatest[];
}

/** Les stations proches, sauf celle qu'on lit, qui ont transmis recemment (les candidates sont deja rangees). */
export function neighbourStations(
  candidates: readonly RiverCandidate[],
  latest: readonly RiverLatest[],
  chosen: RiverCandidate | null,
  now: Date,
): RiverNeighbour[] {
  const found: RiverNeighbour[] = [];
  for (const candidate of candidates) {
    if (candidate.code === chosen?.code) {
      continue;
    }
    const readings = latest.filter(
      (reading) => reading.code === candidate.code && isRecent(reading, now),
    );
    if (readings.length > 0) {
      found.push({ station: candidate, readings });
    }
  }
  return found;
}

/** Plus la donnee est validee, plus elle compte : a un meme instant, la mieux validee reste. */
const STATUS_RANK: Readonly<Record<RiverStatus, number>> = {
  validated: 4,
  prevalidated: 3,
  corrected: 2,
  raw: 1,
  none: 0,
  unknown: 0,
};

/**
 * Les series d'une station, une par grandeur (la hauteur avant le debit), du plus ancien au plus
 * recent, un point par instant. A un meme instant, la donnee la mieux validee ; a validation egale, la
 * derniere ligne lue. Une valeur absente reste null.
 */
export function buildSeries(rows: readonly RiverRow[]): RiverSeries[] {
  const series: RiverSeries[] = [];
  for (const quantity of RIVER_QUANTITIES) {
    const byTime = new Map<number, RiverPoint>();
    for (const row of rows) {
      if (row.quantity !== quantity) {
        continue;
      }
      const kept = byTime.get(row.timeMs);
      if (kept === undefined || STATUS_RANK[row.status] >= STATUS_RANK[kept.status]) {
        byTime.set(row.timeMs, {
          timeMs: row.timeMs,
          value: row.value,
          status: row.status,
          method: row.method,
        });
      }
    }
    if (byTime.size > 0) {
      series.push({ quantity, points: [...byTime.values()].sort((a, b) => a.timeMs - b.timeMs) });
    }
  }
  return series;
}

export interface ChartPoint {
  readonly timeMs: number;
  readonly value: number | null;
}

/**
 * Le pas d'une serie : l'ecart median entre deux mesures, ms ; 0 sous deux points. Un ecart nul (deux
 * mesures au meme instant) n'est pas un pas : il ferait diviser par zero. Ce 0 est une duree, jamais
 * une mesure (AGENTS.md, regle 3) : `chartPoints` ne s'en sert que s'il existe un ecart positif, donc
 * un pas positif.
 */
function stepOf(points: readonly RiverPoint[]): number {
  const gaps: number[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const current = points[index];
    const previous = points[index - 1];
    /* v8 ignore next 3 */
    if (current === undefined || previous === undefined) {
      continue;
    }
    if (current.timeMs > previous.timeMs) {
      gaps.push(current.timeMs - previous.timeMs);
    }
  }
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] ?? 0;
}

/**
 * Les points de la courbe : ceux de la serie, avec un trou (null) a la place de chaque mesure qui manque.
 * Sans cela, la courbe relierait d'un trait deux mesures separees par des heures, et le trou
 * ressemblerait a une pente. Le pas est celui de la serie (cinq, dix ou soixante minutes selon la
 * station) ; un retard de quelques minutes n'est pas un trou.
 */
export function chartPoints(points: readonly RiverPoint[]): ChartPoint[] {
  const step = stepOf(points);
  const drawn: ChartPoint[] = [];
  let previous: RiverPoint | null = null;
  for (const current of points) {
    if (previous !== null && current.timeMs - previous.timeMs > step * GAP_RATIO) {
      const missing = Math.round((current.timeMs - previous.timeMs) / step) - 1;
      for (let slot = 1; slot <= missing; slot += 1) {
        drawn.push({ timeMs: previous.timeMs + slot * step, value: null });
      }
    }
    drawn.push({ timeMs: current.timeMs, value: current.value });
    previous = current;
  }
  return drawn;
}

/**
 * Une mesure par heure pile, de la premiere a la derniere : le tableau du feuillet. Une heure sans
 * mesure est une ligne sans valeur (null), pas une ligne qui manque. L'heure pile d'une station est
 * aussi l'heure pile a Paris : les decalages horaires sont des heures entieres.
 */
export function hourlySamples(points: readonly RiverPoint[]): RiverPoint[] {
  const onTheHour = new Map<number, RiverPoint>();
  for (const candidate of points) {
    if (candidate.timeMs % HOUR_MS === 0) {
      onTheHour.set(candidate.timeMs, candidate);
    }
  }
  if (onTheHour.size === 0) {
    return [];
  }
  const times = [...onTheHour.keys()];
  const first = Math.min(...times);
  const last = Math.max(...times);
  const samples: RiverPoint[] = [];
  for (let time = first; time <= last; time += HOUR_MS) {
    samples.push(
      onTheHour.get(time) ?? { timeMs: time, value: null, status: 'none', method: 'unknown' },
    );
  }
  return samples;
}

type ValuedPoint = RiverPoint & { readonly value: number };

function hasValue(point: RiverPoint): point is ValuedPoint {
  return point.value !== null;
}

export interface RiverTrend {
  /** Minutes qui separent vraiment les deux mesures : trois heures, ou un peu plus. */
  readonly windowMinutes: number;
  /** Derniere valeur moins la valeur de depart, en unites du SI : positif quand l'eau monte. */
  readonly delta: number;
}

/**
 * La tendance : la derniere mesure qui ait une valeur moins celle de trois heures plus tot. Le depart
 * est la mesure la plus proche d'avant ces trois heures, jusqu'a une demi-heure de plus ; au-dela, ou
 * sans mesure, il n'y a pas de tendance, et l'ecran ne l'invente pas. Le calcul part de la derniere
 * mesure, pas de l'heure actuelle. La serie est rangee du plus ancien au plus recent.
 */
export function trendOf(points: readonly RiverPoint[]): RiverTrend | null {
  const valued = points.filter(hasValue);
  const newest = valued.at(-1);
  if (newest === undefined) {
    return null;
  }
  const latestStart = newest.timeMs - RIVER.trendHours * HOUR_MS;
  const earliestStart = latestStart - RIVER.trendToleranceMinutes * MINUTE_MS;
  let start: ValuedPoint | null = null;
  for (const candidate of valued) {
    if (candidate.timeMs <= latestStart && candidate.timeMs >= earliestStart) {
      start = candidate;
    }
  }
  if (start === null) {
    return null;
  }
  return {
    windowMinutes: Math.round((newest.timeMs - start.timeMs) / MINUTE_MS),
    delta: newest.value - start.value,
  };
}

/** Ce que le fetch garde pour un lieu : la station lue, sa serie et les autres stations proches. */
export interface RiverData {
  /** La station en service la plus proche, qu'elle ait transmis ou non ; null : aucune dans le rayon. */
  readonly nearest: RiverCandidate | null;
  /** La station lue : la plus proche qui a transmis recemment ; null : aucune n'a transmis. */
  readonly station: RiverCandidate | null;
  readonly series: readonly RiverSeries[];
  readonly neighbours: readonly RiverNeighbour[];
}

export interface RiverReading {
  readonly quantity: RiverQuantity;
  readonly value: number;
  readonly timeMs: number;
  readonly ageMinutes: number;
  /** Plus de deux heures : la station a du retard. */
  readonly old: boolean;
  readonly status: RiverStatus;
  readonly method: RiverMethod;
  readonly trend: RiverTrend | null;
  /** Etendue des valeurs sur la serie. */
  readonly min: number;
  readonly max: number;
  readonly points: readonly RiverPoint[];
}

export interface RiverNeighbourReading {
  readonly quantity: RiverQuantity;
  readonly value: number;
  readonly timeMs: number;
  readonly ageMinutes: number;
  readonly method: RiverMethod;
}

export interface RiverNeighbourView {
  readonly station: RiverCandidate;
  readonly readings: readonly RiverNeighbourReading[];
}

export type RiverObservation =
  /** Aucune station en service dans le rayon. */
  | { readonly status: 'none' }
  /** Des stations proches, mais aucune n'a transmis dans les trois dernieres heures. */
  | { readonly status: 'quiet'; readonly nearest: RiverCandidate }
  | {
      readonly status: 'ready';
      readonly station: RiverCandidate;
      /** La station la plus proche, quand elle se tait et que la lue est une autre ; sinon null. */
      readonly skipped: RiverCandidate | null;
      readonly readings: readonly RiverReading[];
      readonly neighbours: readonly RiverNeighbourView[];
    };

function readingOf(series: RiverSeries, now: Date): RiverReading | null {
  const valued = series.points.filter(hasValue);
  const newest = valued.at(-1);
  if (newest === undefined) {
    return null;
  }
  const age = ageMinutes(newest.timeMs, now);
  if (age > RIVER.usableUntilMinutes) {
    return null;
  }
  const values = valued.map((item) => item.value);
  return {
    quantity: series.quantity,
    value: newest.value,
    timeMs: newest.timeMs,
    ageMinutes: age,
    old: age > RIVER.oldAfterMinutes,
    status: newest.status,
    method: newest.method,
    trend: trendOf(series.points),
    min: Math.min(...values),
    max: Math.max(...values),
    points: series.points,
  };
}

function neighbourViews(data: RiverData, now: Date): RiverNeighbourView[] {
  const views: RiverNeighbourView[] = [];
  for (const neighbour of data.neighbours) {
    const readings = RIVER_QUANTITIES.flatMap((quantity) =>
      neighbour.readings
        .filter((reading) => reading.quantity === quantity && isRecent(reading, now))
        .map((reading) => ({
          quantity,
          value: reading.value,
          timeMs: reading.timeMs,
          ageMinutes: ageMinutes(reading.timeMs, now),
          method: reading.method,
        })),
    );
    if (readings.length > 0) {
      views.push({ station: neighbour.station, readings });
    }
  }
  views.sort((a, b) => a.station.distanceKm - b.station.distanceKm);
  return views.slice(0, RIVER.neighbourCount);
}

/**
 * Ce que le feuillet dit maintenant. Tout est relu a l'heure `now` : une copie gardee vieillit, et une
 * station qui a transmis il y a une heure peut etre muette trois heures plus tard.
 */
export function observeRiver(input: {
  readonly data: RiverData;
  readonly now: Date;
}): RiverObservation {
  const { data, now } = input;
  if (data.nearest === null) {
    return { status: 'none' };
  }
  if (data.station === null) {
    return { status: 'quiet', nearest: data.nearest };
  }
  const readings: RiverReading[] = [];
  for (const quantity of RIVER_QUANTITIES) {
    const series = data.series.find((item) => item.quantity === quantity);
    const reading = series === undefined ? null : readingOf(series, now);
    if (reading !== null) {
      readings.push(reading);
    }
  }
  if (readings.length === 0) {
    return { status: 'quiet', nearest: data.nearest };
  }
  return {
    status: 'ready',
    station: data.station,
    skipped: data.nearest.code === data.station.code ? null : data.nearest,
    readings,
    neighbours: neighbourViews(data, now),
  };
}
