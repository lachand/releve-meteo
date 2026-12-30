import { leadHoursFrom } from './time';
import type { LocalIsoHour } from './types';

/*
 * Mer et houle pour les lieux du littoral : hauteur significative des
 * vagues, periode et direction, la houle (vagues venues de loin) et le
 * clapot (vagues du vent local) a part, la temperature de l'eau et le
 * niveau de la mer, d'apres les modeles d'Open-Meteo Marine. Prevision :
 * jamais une mesure de bouee, de maregraphe ou de plage. Une valeur absente
 * reste null, jamais une mer plate, une eau a 0 degre ou un niveau de zero.
 */

/** Series horaires de la mer ; la case i de chaque serie va avec `timeline[i]`. */
export interface MarineHourly {
  readonly timeline: readonly LocalIsoHour[];
  /** Hauteur significative des vagues, m. */
  readonly waveHeight: readonly (number | null)[];
  /** Periode des vagues, s. */
  readonly wavePeriod: readonly (number | null)[];
  /** Direction d'ou viennent les vagues, degres. */
  readonly waveDirection: readonly (number | null)[];
  /** Houle : vagues venues de loin, longues et regulieres. Hauteur, m. */
  readonly swellHeight: readonly (number | null)[];
  readonly swellPeriod: readonly (number | null)[];
  readonly swellDirection: readonly (number | null)[];
  /** Clapot : vagues levees par le vent sur place, courtes et desordonnees. Hauteur, m. */
  readonly windWaveHeight: readonly (number | null)[];
  readonly windWavePeriod: readonly (number | null)[];
  readonly windWaveDirection: readonly (number | null)[];
  /** Temperature de l'eau en surface, degres Celsius. */
  readonly seaTemperature: readonly (number | null)[];
  /** Niveau de la mer, maree et effet de la pression compris, m au-dessus du niveau moyen. */
  readonly seaLevel: readonly (number | null)[];
}

export const WAVE_OUTLOOK_HOURS = 48;

/** Une des deux familles de vagues, la houle ou le clapot. */
export interface WaveComponent {
  readonly height: number | null;
  readonly period: number | null;
  readonly direction: number | null;
}

export interface WaveHour {
  readonly time: LocalIsoHour;
  readonly height: number | null;
  readonly period: number | null;
  readonly direction: number | null;
  readonly swell: WaveComponent;
  readonly windWave: WaveComponent;
  /** Temperature de l'eau en surface, degres Celsius. */
  readonly seaTemperature: number | null;
  /** Niveau de la mer, m au-dessus du niveau moyen. */
  readonly seaLevel: number | null;
}

export interface WaveOutlook {
  /** L'heure courante, ou null quand sa hauteur manque. */
  readonly current: (WaveHour & { readonly height: number }) | null;
  /** Hauteur maximale des prochaines heures. */
  readonly peak: {
    readonly time: LocalIsoHour;
    readonly height: number;
    readonly period: number | null;
  } | null;
  readonly hours: readonly WaveHour[];
}

function component(
  heights: readonly (number | null)[],
  periods: readonly (number | null)[],
  directions: readonly (number | null)[],
  index: number,
): WaveComponent {
  return {
    height: heights[index] ?? null,
    period: periods[index] ?? null,
    direction: directions[index] ?? null,
  };
}

/** Heures de la fenetre, et leur creux et pic ; null sans aucune hauteur connue. */
export function waveOutlook(input: {
  readonly series: MarineHourly;
  readonly now: Date;
  readonly hours?: number;
}): WaveOutlook | null {
  const { series } = input;
  const horizon = input.hours ?? WAVE_OUTLOOK_HOURS;
  const hours = series.timeline.flatMap((time, index): WaveHour[] => {
    const lead = leadHoursFrom(input.now, time);
    if (lead < -1 || lead > horizon) {
      return [];
    }
    return [
      {
        time,
        height: series.waveHeight[index] ?? null,
        period: series.wavePeriod[index] ?? null,
        direction: series.waveDirection[index] ?? null,
        swell: component(series.swellHeight, series.swellPeriod, series.swellDirection, index),
        windWave: component(
          series.windWaveHeight,
          series.windWavePeriod,
          series.windWaveDirection,
          index,
        ),
        seaTemperature: series.seaTemperature[index] ?? null,
        seaLevel: series.seaLevel[index] ?? null,
      },
    ];
  });
  const known = hours.filter(
    (hour): hour is WaveHour & { readonly height: number } => hour.height !== null,
  );
  const [first] = known;
  if (first === undefined) {
    return null;
  }
  const peak = known.reduce((best, hour) => (hour.height > best.height ? hour : best), first);
  const now = hours[0];
  return {
    current: now !== undefined && now.height !== null ? { ...now, height: now.height } : null,
    peak: { time: peak.time, height: peak.height, period: peak.period },
    hours,
  };
}

/** Echelle de Douglas : etat de la mer d'apres la hauteur des vagues, m. */
export const WAVE_FORMS = [
  { upTo: 0.1, label: 'calme' },
  { upTo: 0.5, label: 'ridée' },
  { upTo: 1.25, label: 'belle' },
  { upTo: 2.5, label: 'agitée' },
  { upTo: 4, label: 'forte' },
  { upTo: 6, label: 'très forte' },
  { upTo: 9, label: 'grosse' },
] as const;

export function waveForm(heightM: number): string {
  return WAVE_FORMS.find((form) => heightM < form.upTo)?.label ?? 'énorme';
}

/** Seuils du niveau de la mer : des choix de prudence, pas des valeurs de la source. */
export const SEA_LEVEL = {
  /**
   * Ecart (m) entre le plus haut et le plus bas niveau de la fenetre a partir duquel on parle de
   * maree. En dessous (la Mediterranee : 0,24 m sur deux jours a Marseille), le niveau suit surtout
   * la pression et les bruits du modele, et une « pleine mer » de deux centimetres n'en serait pas une.
   */
  significantRange: 0.5,
  /** Une pleine ou une basse mer est le plus haut ou le plus bas niveau de ces heures de part et d'autre. */
  extremeRadiusHours: 3,
} as const;

export type TideKind = 'high' | 'low';

export interface TideExtreme {
  readonly kind: TideKind;
  readonly time: LocalIsoHour;
  /** Niveau de la mer, m au-dessus du niveau moyen. */
  readonly level: number;
}

export interface SeaLevelOutlook {
  /** Niveau de l'heure courante, m ; null quand il manque. */
  readonly current: number | null;
  /** Le niveau monte ou descend d'apres l'heure suivante ; null sans maree sensible ou sans valeur. */
  readonly trend: 'rising' | 'falling' | null;
  /** Ecart entre le plus haut et le plus bas niveau de la fenetre, m, au centimetre. */
  readonly range: number;
  /** Le niveau varie d'au moins `SEA_LEVEL.significantRange` : il y a une maree a dire. */
  readonly significant: boolean;
  /** Pleines et basses mers a venir, dans l'ordre du temps ; vide quand la maree est faible. */
  readonly extremes: readonly TideExtreme[];
}

/**
 * Le niveau de la mer sur la fenetre : son ecart, sa tendance, et les pleines et basses mers a venir.
 * null sans au moins deux niveaux connus. Un extremum n'est annonce que confirme des deux cotes par
 * des niveaux connus (jamais une extremite de serie ni une case manquante), et un palier de deux
 * niveaux egaux ne compte qu'une fois, a son debut.
 */
export function seaLevelOutlook(input: {
  readonly series: MarineHourly;
  readonly now: Date;
  readonly hours?: number;
}): SeaLevelOutlook | null {
  const { series, now } = input;
  const horizon = input.hours ?? WAVE_OUTLOOK_HOURS;
  const levelAt = (index: number): number | null =>
    index < 0 ? null : (series.seaLevel[index] ?? null);

  const window = series.timeline.flatMap((time, index) => {
    const lead = leadHoursFrom(now, time);
    return lead < -1 || lead > horizon ? [] : [{ index, time, lead }];
  });
  const levels = window.map(({ index }) => levelAt(index));
  const known = levels.filter((level): level is number => level !== null);
  if (known.length < 2) {
    return null;
  }
  const range = Math.round((Math.max(...known) - Math.min(...known)) * 100) / 100;
  const significant = range >= SEA_LEVEL.significantRange;

  const current = levels[0] ?? null;
  const next = levels[1] ?? null;
  const trend =
    significant && current !== null && next !== null && next !== current
      ? next > current
        ? 'rising'
        : 'falling'
      : null;

  const extremeAt = (index: number, level: number): TideKind | null => {
    let high = true;
    let low = true;
    for (
      let offset = -SEA_LEVEL.extremeRadiusHours;
      offset <= SEA_LEVEL.extremeRadiusHours;
      offset++
    ) {
      if (offset === 0) {
        continue;
      }
      const other = levelAt(index + offset);
      if (other === null) {
        return null;
      }
      high = high && (offset < 0 ? level > other : level >= other);
      low = low && (offset < 0 ? level < other : level <= other);
    }
    return high ? 'high' : low ? 'low' : null;
  };
  const extremes = significant
    ? window.flatMap(({ index, time, lead }): TideExtreme[] => {
        const level = levelAt(index);
        if (lead < 0 || level === null) {
          return [];
        }
        const kind = extremeAt(index, level);
        return kind === null ? [] : [{ kind, time, level }];
      })
    : [];

  return { current, trend, range, significant, extremes };
}
