import { sunElevation } from './sun';

/*
 * Astronomie : la lune (phase, eclairement, lever, coucher, prochaines phases) et les crepuscules. Tout est
 * CALCULE ici, a partir de la date et du lieu : aucun modele meteo, aucune mesure. C'est pourquoi ces
 * valeurs portent leur propre etiquette, `computed` (« calcule »), jamais `observed`, `estimated` ni
 * `forecast` (decision de K8, BACKLOG.md, Ecarts constates).
 *
 * Formules : Jean Meeus, « Astronomical Algorithms », chapitre 47 (position de la lune) tronque aux trente
 * plus gros termes de la longitude et de la latitude, chapitre 15 (lever et coucher). Ecarts a PyEphem
 * 4.2.1 (bibliotheque astronomique complete), mesures sur plusieurs centaines de cas tires au hasard entre
 * 2026 et 2030 en France : eclairement 0,15 point de pourcentage, lever et coucher de la lune 0,7 minute,
 * crepuscules 0,1 a 0,4 minute, instants des phases principales 3,6 minutes. Le temps est un parametre :
 * cette couche ne lit jamais l'horloge.
 */

/** L'etiquette de ce que l'application calcule elle-meme. Reservee a l'astronomie : une grandeur meteo n'est jamais « calculee ». */
export const COMPUTED = 'computed' as const;

export const ASTRO = {
  /** Autour de la nouvelle lune, des quartiers et de la pleine lune : sous cet ecart (degres), la phase porte le nom de l'instant. */
  principalPhaseDegrees: 6,
  /** Hauteur du soleil sous l'horizon qui borne chaque crepuscule, degres (conventions civile, nautique, astronomique). */
  twilightAngles: { civil: -6, nautical: -12, astronomical: -18 },
} as const;

export type TwilightKind = keyof typeof ASTRO.twilightAngles;

const RADIANS = Math.PI / 180;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JULIAN_DAY = 2_440_587.5;
const J2000_JULIAN_DAY = 2_451_545;
const DAYS_PER_CENTURY = 36_525;
const EARTH_RADIUS_KM = 6378.14;
const MEAN_MOON_DISTANCE_KM = 385_000.56;
/** Pas du balayage, ms : une lune ou un soleil ne franchit pas un seuil deux fois en dix minutes. */
const MOON_STEP_MS = 10 * MS_PER_MINUTE;
const SUN_STEP_MS = 5 * MS_PER_MINUTE;
/** Pas de la recherche d'une phase, ms : une phase dure bien plus que trois heures. */
const PHASE_STEP_MS = 3 * MS_PER_HOUR;
/** Une lunaison dure de 29,2 a 29,9 jours : en 35 jours, chaque phase principale revient une fois. */
const PHASE_SEARCH_MS = 35 * MS_PER_DAY;
const BISECTIONS = 20;

/** Un terme de la serie : multiples de D, M, M', F, puis le coefficient (1e-6 degre pour la longitude et la latitude, 1e-3 km pour la distance). */
type Term = readonly [number, number, number, number, number];

/** Meeus, tableau 47.A, longitude : les trente plus gros termes. */
const LONGITUDE_TERMS: readonly Term[] = [
  [0, 0, 1, 0, 6288774],
  [2, 0, -1, 0, 1274027],
  [2, 0, 0, 0, 658314],
  [0, 0, 2, 0, 213618],
  [0, 1, 0, 0, -185116],
  [0, 0, 0, 2, -114332],
  [2, 0, -2, 0, 58793],
  [2, -1, -1, 0, 57066],
  [2, 0, 1, 0, 53322],
  [2, -1, 0, 0, 45758],
  [0, 1, -1, 0, -40923],
  [1, 0, 0, 0, -34720],
  [0, 1, 1, 0, -30383],
  [2, 0, 0, -2, 15327],
  [0, 0, 1, 2, -12528],
  [0, 0, 1, -2, 10980],
  [4, 0, -1, 0, 10675],
  [0, 0, 3, 0, 10034],
  [4, 0, -2, 0, 8548],
  [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766],
  [1, 0, -1, 0, -5163],
  [1, 1, 0, 0, 4987],
  [2, -1, 1, 0, 4036],
  [2, 0, 2, 0, 3994],
  [4, 0, 0, 0, 3861],
  [2, 0, -3, 0, 3665],
  [0, 1, -2, 0, -2689],
  [2, 0, -1, 2, -2602],
  [2, -1, -2, 0, 2390],
];

/** Meeus, tableau 47.A, distance : les quatre plus gros termes, assez pour la parallaxe. */
const DISTANCE_TERMS: readonly Term[] = [
  [0, 0, 1, 0, -20905355],
  [2, 0, -1, 0, -3699111],
  [2, 0, 0, 0, -2955968],
  [0, 0, 2, 0, -569925],
];

/** Meeus, tableau 47.B, latitude : les trente plus gros termes. */
const LATITUDE_TERMS: readonly Term[] = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
  [0, 1, -1, -1, -1870],
  [4, 0, -1, -1, 1828],
  [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749],
  [0, 1, -1, 1, -1565],
  [1, 0, 0, 1, -1491],
  [0, 1, 1, 1, -1475],
  [0, 1, 1, -1, -1410],
  [0, 1, 0, -1, -1344],
  [1, 0, 0, -1, -1335],
  [0, 0, 3, 1, 1107],
  [4, 0, 0, -1, 1021],
  [4, 0, -1, 1, 833],
];

function julianCenturies(atMs: number): number {
  return (atMs / MS_PER_DAY + UNIX_EPOCH_JULIAN_DAY - J2000_JULIAN_DAY) / DAYS_PER_CENTURY;
}

function positiveDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

/** Longitude apparente du soleil, degres (meme formule que `sunElevation`, qui ne l'expose pas). */
function sunLongitude(t: number): number {
  const meanLongitude = 280.46646 + t * (36000.76983 + t * 0.0003032);
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const equationOfCentre =
    Math.sin(meanAnomaly * RADIANS) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * meanAnomaly * RADIANS) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * meanAnomaly * RADIANS) * 0.000289;
  const ascendingNode = 125.04 - 1934.136 * t;
  return meanLongitude + equationOfCentre - 0.00569 - 0.00478 * Math.sin(ascendingNode * RADIANS);
}

interface MoonPosition {
  /** Longitude et latitude ecliptiques, degres. */
  readonly longitude: number;
  readonly latitude: number;
  readonly distanceKm: number;
}

/** Position geocentrique de la lune (Meeus, chapitre 47, tronque). */
function moonPosition(t: number): MoonPosition {
  const meanLongitude = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t;
  const elongation = 297.8501921 + 445267.1114034 * t - 0.0018819 * t * t;
  const sunAnomaly = 357.5291092 + 35999.0502909 * t - 0.0001536 * t * t;
  const moonAnomaly = 134.9633964 + 477198.8675055 * t + 0.0087414 * t * t;
  const latitudeArgument = 93.272095 + 483202.0175233 * t - 0.0036539 * t * t;
  // Excentricite de l'orbite terrestre : les termes qui portent M sont multiplies par E, ceux de 2M par E au carre.
  const eccentricity = 1 - 0.002516 * t - 0.0000074 * t * t;
  const venus = 119.75 + 131.849 * t;
  const jupiter = 53.09 + 479264.29 * t;
  const flattening = 313.45 + 481266.484 * t;

  const sum = (terms: readonly Term[], trigonometric: (angle: number) => number): number =>
    terms.reduce((total, [d, m, mp, f, coefficient]) => {
      const argument =
        (d * elongation + m * sunAnomaly + mp * moonAnomaly + f * latitudeArgument) * RADIANS;
      return total + coefficient * eccentricity ** Math.abs(m) * trigonometric(argument);
    }, 0);

  const longitudeSum =
    sum(LONGITUDE_TERMS, Math.sin) +
    3958 * Math.sin(venus * RADIANS) +
    1962 * Math.sin((meanLongitude - latitudeArgument) * RADIANS) +
    318 * Math.sin(jupiter * RADIANS);
  const latitudeSum =
    sum(LATITUDE_TERMS, Math.sin) -
    2235 * Math.sin(meanLongitude * RADIANS) +
    382 * Math.sin(flattening * RADIANS) +
    175 * Math.sin((venus - latitudeArgument) * RADIANS) +
    175 * Math.sin((venus + latitudeArgument) * RADIANS) +
    127 * Math.sin((meanLongitude - moonAnomaly) * RADIANS) -
    115 * Math.sin((meanLongitude + moonAnomaly) * RADIANS);
  const distanceSum = sum(DISTANCE_TERMS, Math.cos);

  return {
    longitude: positiveDegrees(meanLongitude + longitudeSum / 1e6),
    latitude: latitudeSum / 1e6,
    distanceKm: MEAN_MOON_DISTANCE_KM + distanceSum / 1000,
  };
}

/** Ecart de longitude ecliptique entre la lune et le soleil, degres dans [0, 360) : 0 a la nouvelle lune, 180 a la pleine lune. */
function moonElongation(t: number): number {
  return positiveDegrees(moonPosition(t).longitude - sunLongitude(t));
}

export type MoonPhaseName =
  | 'new'
  | 'waxing-crescent'
  | 'first-quarter'
  | 'waxing-gibbous'
  | 'full'
  | 'waning-gibbous'
  | 'last-quarter'
  | 'waning-crescent';

/** Les quatre phases dont l'instant exact se calcule. */
export type PrincipalPhase = 'new' | 'first-quarter' | 'full' | 'last-quarter';

const PRINCIPAL_ELONGATION: Readonly<Record<PrincipalPhase, number>> = {
  new: 0,
  'first-quarter': 90,
  full: 180,
  'last-quarter': 270,
};

/** Les quatre phases intermediaires, par quart de lunaison : croissante puis decroissante. */
const BETWEEN_PHASES: readonly MoonPhaseName[] = [
  'waxing-crescent',
  'waxing-gibbous',
  'waning-gibbous',
  'waning-crescent',
];

/**
 * Le nom de la phase d'apres l'ecart de longitude entre la lune et le soleil. Une phase principale ne porte son
 * nom qu'autour de son instant (6 degres, environ douze heures de part et d'autre) : la veille d'une pleine
 * lune, la lune est « gibbeuse », pas « pleine ».
 */
export function moonPhaseName(elongation: number): MoonPhaseName {
  const principal = (Object.keys(PRINCIPAL_ELONGATION) as PrincipalPhase[]).find(
    (phase) =>
      Math.abs(((elongation - PRINCIPAL_ELONGATION[phase] + 540) % 360) - 180) <=
      ASTRO.principalPhaseDegrees,
  );
  if (principal !== undefined) {
    return principal;
  }
  // Entre deux phases principales : quatre quarts de 90 degres, l'index 0 a 3 (l'ecart exact est ecarte plus haut).
  return BETWEEN_PHASES[Math.floor(elongation / 90)] as MoonPhaseName;
}

export interface MoonState {
  /** Ecart de longitude entre la lune et le soleil, degres dans [0, 360). */
  readonly elongation: number;
  /** Part du disque eclairee, de 0 a 1. */
  readonly illumination: number;
  /** La lune grossit (de la nouvelle a la pleine lune). */
  readonly waxing: boolean;
  readonly phase: MoonPhaseName;
}

/** La phase de la lune a l'instant donne (epoch ms UTC). */
export function moonState(atMs: number): MoonState {
  const t = julianCenturies(atMs);
  const position = moonPosition(t);
  const elongation = positiveDegrees(position.longitude - sunLongitude(t));
  // Angle entre les deux astres vu de la terre ; la phase est son supplement (la distance du soleil ecarte au plus 0,15 degre).
  const separation = Math.acos(
    Math.cos(position.latitude * RADIANS) * Math.cos(elongation * RADIANS),
  );
  return {
    elongation,
    illumination: (1 - Math.cos(separation)) / 2,
    waxing: elongation < 180,
    phase: moonPhaseName(elongation),
  };
}

interface Crossings {
  /** Premier passage du negatif au positif dans la fenetre, ms. */
  readonly up: number | null;
  /** Premier passage du positif au negatif dans la fenetre, ms. */
  readonly down: number | null;
}

/** L'instant ou `value` change de signe entre deux echantillons (le premier est negatif ou non selon `lowIsNegative`), par dichotomie. */
function bisect(
  value: (ms: number) => number,
  lowMs: number,
  highMs: number,
  lowIsNegative: boolean,
): number {
  let low = lowMs;
  let high = highMs;
  for (let step = 0; step < BISECTIONS; step += 1) {
    const middle = (low + high) / 2;
    const negative = value(middle) < 0;
    if (negative === lowIsNegative) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return (low + high) / 2;
}

/**
 * Le premier passage montant et le premier passage descendant de `value` par zero dans [fromMs, toMs]. Un
 * passage plus court que le pas du balayage peut echapper (un soleil qui frole a peine le seuil).
 */
function firstCrossings(
  value: (ms: number) => number,
  fromMs: number,
  toMs: number,
  stepMs: number,
): Crossings {
  let up: number | null = null;
  let down: number | null = null;
  let previousMs = fromMs;
  let previous = value(fromMs);
  while ((up === null || down === null) && previousMs < toMs) {
    const currentMs = Math.min(previousMs + stepMs, toMs);
    const current = value(currentMs);
    const wasNegative = previous < 0;
    const isNegative = current < 0;
    if (wasNegative !== isNegative) {
      // Les passages alternent : tant que la boucle tourne, celui-ci est le premier de son sens.
      if (wasNegative) {
        up = bisect(value, previousMs, currentMs, wasNegative);
      } else {
        down = bisect(value, previousMs, currentMs, wasNegative);
      }
    }
    previousMs = currentMs;
    previous = current;
  }
  return { up, down };
}

/** Le prochain instant, apres `atMs`, d'une phase principale (epoch ms), ou null hors des 35 jours cherches. */
export function nextPrincipalPhase(atMs: number, phase: PrincipalPhase): number | null {
  const target = PRINCIPAL_ELONGATION[phase];
  // Ecart signe a la cible, dans [-180, 180) : il passe du negatif au positif a l'instant de la phase.
  const signedGap = (ms: number): number =>
    ((moonElongation(julianCenturies(ms)) - target + 540) % 360) - 180;
  return firstCrossings(signedGap, atMs, atMs + PHASE_SEARCH_MS, PHASE_STEP_MS).up;
}

/**
 * Hauteur du centre de la lune au-dessus de son horizon de lever, degres : positive quand la lune est levee.
 * L'horizon de lever (Meeus, chapitre 15) est a 0,7275 fois la parallaxe moins la refraction de 34 minutes
 * d'arc, soit environ +0,125 degre pour un centre vu depuis le centre de la terre.
 */
function moonAboveHorizon(latitude: number, longitude: number, atMs: number): number {
  const t = julianCenturies(atMs);
  const position = moonPosition(t);
  const obliquity = (23.43929111 - 0.013004167 * t - 1.64e-7 * t * t) * RADIANS;
  const lambda = position.longitude * RADIANS;
  const beta = position.latitude * RADIANS;
  const rightAscension = Math.atan2(
    Math.sin(lambda) * Math.cos(obliquity) - Math.tan(beta) * Math.sin(obliquity),
    Math.cos(lambda),
  );
  const declination = Math.asin(
    Math.sin(beta) * Math.cos(obliquity) + Math.cos(beta) * Math.sin(obliquity) * Math.sin(lambda),
  );
  const days = atMs / MS_PER_DAY + UNIX_EPOCH_JULIAN_DAY - J2000_JULIAN_DAY;
  const siderealTime = positiveDegrees(280.46061837 + 360.98564736629 * days + 0.000387933 * t * t);
  const hourAngle = (siderealTime + longitude) * RADIANS - rightAscension;
  const altitude =
    Math.asin(
      Math.sin(latitude * RADIANS) * Math.sin(declination) +
        Math.cos(latitude * RADIANS) * Math.cos(declination) * Math.cos(hourAngle),
    ) / RADIANS;
  const parallax = Math.asin(EARTH_RADIUS_KM / position.distanceKm) / RADIANS;
  return altitude - (0.7275 * parallax - 0.5667);
}

export interface MoonRiseSet {
  /** Premier lever dans la fenetre, epoch ms, ou null. */
  readonly rise: number | null;
  /** Premier coucher dans la fenetre, epoch ms, ou null. */
  readonly set: number | null;
}

/**
 * Le premier lever et le premier coucher de la lune au point donne, dans [fromMs, toMs]. La lune se leve
 * et se couche environ 50 minutes plus tard chaque jour : une journee peut n'avoir ni l'un ni l'autre.
 */
export function moonRiseSet(
  latitude: number,
  longitude: number,
  fromMs: number,
  toMs: number,
): MoonRiseSet {
  const { up, down } = firstCrossings(
    (ms) => moonAboveHorizon(latitude, longitude, ms),
    fromMs,
    toMs,
    MOON_STEP_MS,
  );
  return { rise: up, set: down };
}

export interface TwilightTimes {
  /** Premiere fois que le soleil remonte au-dessus du seuil, epoch ms (le matin), ou null. */
  readonly dawn: number | null;
  /** Premiere fois que le soleil redescend sous le seuil, epoch ms (le soir), ou null. */
  readonly dusk: number | null;
}

/**
 * Le debut du crepuscule du matin et sa fin le soir, dans [fromMs, toMs] : l'instant ou le centre du
 * soleil franchit 6 (civil), 12 (nautique) ou 18 degres (astronomique) sous l'horizon, sans refraction.
 * Sous ces latitudes, en ete, le soleil peut ne jamais descendre assez bas : aucun instant.
 */
export function twilight(
  latitude: number,
  longitude: number,
  kind: TwilightKind,
  fromMs: number,
  toMs: number,
): TwilightTimes {
  const angle = ASTRO.twilightAngles[kind];
  const { up, down } = firstCrossings(
    (ms) => sunElevation(latitude, longitude, ms) - angle,
    fromMs,
    toMs,
    SUN_STEP_MS,
  );
  return { dawn: up, dusk: down };
}
