/*
 * Echelles de couleur de la carte de prevision. Une case sans valeur
 * n'a pas de couleur : elle reste transparente, jamais peinte comme zero.
 */

/** Seuils de pluie, mm sur l'heure : sous le premier, la case reste seche. */
export const RAIN_THRESHOLDS = [0.1, 0.5, 2, 5, 10] as const;

/** Lavis d'encre bleue, du crachin a l'averse forte. */
export const RAIN_COLORS = ['#b9d3e6', '#7fb0d6', '#3f84bf', '#1f5c99', '#10376b'] as const;

/**
 * Classe d'une valeur sur des seuils croissants : l'index du dernier seuil atteint, ou null sous le
 * premier (la case reste sans couleur) et pour une valeur absente (jamais lue comme zero).
 */
function scaleClass(value: number | null, thresholds: readonly number[]): number | null {
  if (value === null || value < (thresholds[0] ?? Number.POSITIVE_INFINITY)) {
    return null;
  }
  let result = 0;
  thresholds.forEach((threshold, index) => {
    if (value >= threshold) {
      result = index;
    }
  });
  return result;
}

/** Classe de pluie (0 a 4), ou null : sec (moins de 0,1 mm) ou valeur absente. */
export function rainClass(mm: number | null): number | null {
  return scaleClass(mm, RAIN_THRESHOLDS);
}

/** Couleur de pluie d'une case, ou null si la case reste sans couleur. */
export function rainColor(mm: number | null): string | null {
  const klass = rainClass(mm);
  return klass === null ? null : (RAIN_COLORS[klass] ?? null);
}

/** Du froid au chaud : bleu d'encre, gris vert, sable, ocre, rouge de marge. */
const TEMPERATURE_STOPS = [
  '#2f5f8f',
  '#7fa7c4',
  '#c9cfb8',
  '#e6c98f',
  '#d48a4f',
  '#a8392c',
] as const;

function hexToRgb(hex: string): readonly [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex(channels: readonly number[]): string {
  return `#${channels.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Couleur d'une temperature sur une echelle relative [min, max], celle
 * de toute la carte sur toute la periode : les contrastes du lieu (vallee,
 * relief, ville) ressortent, et une meme couleur garde son sens d'une heure
 * a l'autre. La legende affiche les bornes en degres.
 */
export function temperatureColor(
  celsius: number,
  range: { readonly min: number; readonly max: number },
): string {
  const span = range.max - range.min;
  const position = span <= 0 ? 0.5 : Math.min(1, Math.max(0, (celsius - range.min) / span));
  const scaled = position * (TEMPERATURE_STOPS.length - 1);
  const lower = Math.floor(scaled);
  const upper = Math.min(TEMPERATURE_STOPS.length - 1, lower + 1);
  const weight = scaled - lower;
  const from = hexToRgb(TEMPERATURE_STOPS[lower] ?? TEMPERATURE_STOPS[0]);
  const to = hexToRgb(TEMPERATURE_STOPS[upper] ?? TEMPERATURE_STOPS[0]);
  return toHex(from.map((channel, index) => channel + ((to[index] ?? channel) - channel) * weight));
}

/** Degrade CSS de la legende de temperature. */
export const TEMPERATURE_GRADIENT = `linear-gradient(to right, ${TEMPERATURE_STOPS.join(', ')})`;

/**
 * Carte du desaccord : seuils de l'ecart entre modeles. Sous le premier, les
 * modeles s'accordent et la case reste sans couleur (jamais peinte comme un
 * ecart nul quand la valeur manque : une case sans ecart calcule est
 * pointillee, comme ailleurs).
 */
export const SPREAD_THRESHOLDS = {
  /** °C. */
  temperature: [0.5, 1, 2, 3, 5],
  /** mm sur l'heure. */
  rain: [0.1, 0.5, 1, 2, 4],
} as const;

/** Lavis d'encre sepia, de l'ecart leger au desaccord franc. */
export const SPREAD_COLORS = ['#eadfc6', '#d9b98a', '#c58a52', '#a8562f', '#7a2a1d'] as const;

/** Couleur d'un ecart, ou null quand les modeles s'accordent (ou que l'ecart manque). */
export function spreadColor(value: number | null, variable: 'temperature' | 'rain'): string | null {
  if (value === null) {
    return null;
  }
  const thresholds = SPREAD_THRESHOLDS[variable];
  let klass: number | null = null;
  thresholds.forEach((threshold, index) => {
    if (value >= threshold) {
      klass = index;
    }
  });
  return klass === null ? null : (SPREAD_COLORS[klass] ?? null);
}

/** Carte d'orage : lavis violet, de l'orage possible a l'orage fort. */
export const THUNDER_COLORS = {
  low: '#d6c8e6',
  moderate: '#9a78c9',
  high: '#4a2a86',
} as const;

/** Couleur d'une case d'orage, ou null quand aucun orage n'est prevu. */
export function thunderColor(level: 'low' | 'moderate' | 'high' | null): string | null {
  return level === null ? null : THUNDER_COLORS[level];
}

/**
 * Vent moyen, km/h. Les trois premiers seuils sont ceux de la force de la fleche (WindArrow) : sous
 * 20 km/h, brise legere, la case n'est pas coloree (sa valeur et sa fleche restent ecrites).
 */
export const WIND_THRESHOLDS = [20, 40, 60, 80] as const;

/** Lavis d'encre verte, de la brise soutenue au vent tres fort. */
export const WIND_COLORS = ['#cfe3c9', '#8fc08a', '#4a9a5a', '#1e6b3a'] as const;

/** Couleur du vent moyen d'une case, ou null (brise legere ou valeur absente). */
export function windColor(kmh: number | null): string | null {
  const klass = scaleClass(kmh, WIND_THRESHOLDS);
  return klass === null ? null : (WIND_COLORS[klass] ?? null);
}

/**
 * Rafales, km/h. Les trois derniers seuils sont ceux de l'alerte « vent fort » (PHENOMENON_THRESHOLDS) :
 * la carte et l'alerte ne se contredisent pas sur ce qu'est une rafale forte.
 */
export const GUST_THRESHOLDS = [40, 60, 80, 100] as const;

/** Lavis ocre puis rouge de marge, de la rafale marquee a la rafale dangereuse. */
export const GUST_COLORS = ['#f0dfa8', '#e0b25c', '#c9742f', '#9c2f22'] as const;

/** Couleur de la rafale d'une case, ou null (rafale faible, ou valeur absente). */
export function gustColor(kmh: number | null): string | null {
  const klass = scaleClass(kmh, GUST_THRESHOLDS);
  return klass === null ? null : (GUST_COLORS[klass] ?? null);
}

/**
 * Neige cumulee sur 24 h, cm. Sous 0,5 cm, des traces : la case reste sans couleur. Le cumul est la
 * hauteur de neige fraiche que le modele compte faire tomber, pas l'epaisseur mesuree au sol : elle se
 * tasse et fond.
 */
export const SNOW_THRESHOLDS_CM = [0.5, 2, 5, 10, 20] as const;

/** Lavis d'encre turquoise, distinct du bleu de la pluie. */
export const SNOW_COLORS = ['#e3f1f3', '#bfe0e6', '#8cc7d3', '#52a4b8', '#26798f'] as const;

/** Couleur du cumul de neige d'une case, ou null (traces, ou cumul non calculable). */
export function snowColor(cm: number | null): string | null {
  const klass = scaleClass(cm, SNOW_THRESHOLDS_CM);
  return klass === null ? null : (SNOW_COLORS[klass] ?? null);
}
