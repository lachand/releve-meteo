import { lastSnowStart, SNOW_WINDOW_HOURS, snowTotals, windCells } from '../domain/gridLayers';
import type { ForecastGrid } from '../domain/grid';
import { PHENOMENON_THRESHOLDS } from '../domain/phenomena';
import type { Preferences } from '../domain/types';
import { formatCompact, formatDayHour, formatInteger } from './format';
import type { ForecastLayer } from './forecastPaint';
import { SNOW_MIN_CM } from './forecastPaint';
import {
  GUST_COLORS,
  GUST_THRESHOLDS,
  SNOW_COLORS,
  SNOW_THRESHOLDS_CM,
  WIND_COLORS,
  WIND_THRESHOLDS,
} from './mapScales';
import { convertWindSpeed, windUnitLabel } from './windUnit';

/*
 * Les mots des couches vent, rafales et neige de la carte de prevision : resume de l'image affichee,
 * legende, texte sous la carte. Une case sans valeur est comptee a part et dite, jamais lue comme un
 * zero ; une valeur est toujours « prevue ».
 */

type WindUnit = Preferences['units']['wind'];

const NBSP = '\u00a0';

/** Texte d'un bouton de couche ; la carte du desaccord parle d'ecarts. */
export function layerLabel(layer: ForecastLayer, isSpread: boolean): string {
  switch (layer) {
    case 'pluie':
      return isSpread ? 'Écart de pluie' : 'Pluie';
    case 'temperature':
      return isSpread ? 'Écart de température' : 'Température';
    case 'neige':
      return 'Neige';
    case 'vent':
      return 'Vent';
    case 'rafales':
      return 'Rafales';
    case 'orage':
      return 'Orage';
  }
}

/**
 * Derniere echeance que le curseur peut choisir pour une couche. La neige se cumule sur les 24 heures
 * qui suivent : son dernier depart est celui dont la fenetre finit dans la portee du modele ; faute de
 * fenetre complete, le curseur reste sur l'echeance de depart et le cumul est dit non calculable.
 */
export function lastLayerIndex(input: {
  readonly layer: ForecastLayer;
  readonly covered: number;
  readonly startIndex: number;
}): number {
  return input.layer === 'neige'
    ? Math.max(lastSnowStart(input.covered), input.startIndex)
    : input.covered;
}

function cases(count: number): string {
  return count > 1 ? 'cases' : 'case';
}

/** « 34 km/h » ou « 18 kt » depuis une vitesse en km/h. */
function speedText(kmh: number, unit: WindUnit): string {
  return `${formatInteger(convertWindSpeed(kmh, unit))}${NBSP}${windUnitLabel(unit)}`;
}

/** Les valeurs connues d'une serie a une echeance (null ecarte : ce n'est pas un zero). */
function known(values: readonly (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null);
}

/** Resume ecrit de l'image affichee pour le vent, les rafales ou la neige : la carte n'est pas le seul support. */
export function layerSummary(input: {
  readonly grid: ForecastGrid;
  readonly index: number;
  readonly layer: 'vent' | 'rafales' | 'neige';
  readonly windUnit: WindUnit;
  /** Modele dont la neige est lue, quand ce n'est pas celui de la carte : c'est lui que la phrase nomme. */
  readonly snowModelLabel?: string;
}): string {
  const { grid, index, layer, windUnit, snowModelLabel } = input;
  const total = grid.points.length;
  if (layer === 'neige') {
    const start = grid.times[index];
    const end = grid.times[index + SNOW_WINDOW_HOURS];
    if (start === undefined || end === undefined) {
      return `Cumul de neige non calculable : la grille ne couvre pas les ${SNOW_WINDOW_HOURS} heures qui suivent cette heure.`;
    }
    const totals = known(snowTotals(grid, index));
    if (totals.length === 0) {
      return `Neige non fournie par ${snowModelLabel ?? 'le modèle'} sur ces ${SNOW_WINDOW_HOURS} heures.`;
    }
    const wet = totals.filter((value) => value >= SNOW_MIN_CM);
    if (wet.length === 0) {
      return `Pas de neige marquée de ${formatDayHour(start)} à ${formatDayHour(end)} : moins de ${formatCompact(SNOW_MIN_CM)}${NBSP}cm sur les ${totals.length} cases qui ont une valeur.`;
    }
    return `Neige prévue sur ${wet.length} ${cases(wet.length)} sur ${total}, de ${formatDayHour(start)} à ${formatDayHour(end)}, jusqu’à ${formatCompact(Math.max(...wet))}${NBSP}cm.`;
  }
  const cells = windCells(grid, index);
  if (layer === 'vent') {
    const speeds = known(cells.map((cell) => cell.speed));
    if (speeds.length === 0) {
      return 'Vent non fourni par le modèle à cette heure.';
    }
    const strong = speeds.filter((speed) => speed >= WIND_THRESHOLDS[0]);
    const highest = speedText(Math.max(...speeds), windUnit);
    if (strong.length === 0) {
      return `Vent faible partout : au plus ${highest}.`;
    }
    return `Vent de ${speedText(WIND_THRESHOLDS[0], windUnit)} ou plus sur ${strong.length} ${cases(strong.length)} sur ${total}, jusqu’à ${highest}.`;
  }
  const gusts = known(cells.map((cell) => cell.gust));
  if (gusts.length === 0) {
    return 'Rafales non fournies par le modèle à cette heure : le vent moyen ne les remplace pas.';
  }
  const strong = gusts.filter((gust) => gust >= GUST_THRESHOLDS[0]);
  const highest = speedText(Math.max(...gusts), windUnit);
  if (strong.length === 0) {
    return `Pas de rafale marquée : au plus ${highest}.`;
  }
  return `Rafales de ${speedText(GUST_THRESHOLDS[0], windUnit)} ou plus sur ${strong.length} ${cases(strong.length)} sur ${total}, jusqu’à ${highest}.`;
}

export interface LayerLegend {
  readonly label: string;
  readonly items: readonly { readonly color: string; readonly text: string }[];
}

/**
 * Legende de la couche : un lavis par classe, le seuil de depart de chacune. Null pour les couches dont
 * le composant dessine sa propre legende (pluie, temperature, orage).
 */
export function layerLegend(layer: ForecastLayer, unit: WindUnit): LayerLegend | null {
  const wind = (thresholds: readonly number[], colors: readonly string[], label: string) => ({
    label: `Légende ${label}, ${windUnitLabel(unit)}`,
    items: thresholds.map((threshold, i) => {
      const value = formatInteger(convertWindSpeed(threshold, unit));
      return {
        color: colors[i] ?? '',
        text: `${i === 0 ? 'dès ' : ''}${value}${i === thresholds.length - 1 ? `${NBSP}${windUnitLabel(unit)} et plus` : ''}`,
      };
    }),
  });
  if (layer === 'vent') {
    return wind(WIND_THRESHOLDS, WIND_COLORS, 'du vent moyen');
  }
  if (layer === 'rafales') {
    return wind(GUST_THRESHOLDS, GUST_COLORS, 'des rafales');
  }
  if (layer === 'neige') {
    return {
      label: `Légende de la neige, cm cumulés en ${SNOW_WINDOW_HOURS} heures`,
      items: SNOW_THRESHOLDS_CM.map((threshold, i) => ({
        color: SNOW_COLORS[i] ?? '',
        text: `${i === 0 ? 'dès ' : ''}${formatCompact(threshold)}${i === SNOW_THRESHOLDS_CM.length - 1 ? `${NBSP}cm et plus` : ''}`,
      })),
    };
  }
  return null;
}

/**
 * Texte propre a une couche, sous la carte. Pour la pluie, une phrase qui s'ajoute au texte commun ; pour
 * le vent, les rafales et la neige, le texte entier ; null pour la temperature et l'orage, qui gardent
 * le leur.
 */
export function layerCaption(input: {
  readonly layer: ForecastLayer;
  /** Le modele dont la couche montre les valeurs. */
  readonly modelLabel: string;
  readonly resolutionKm: number;
  readonly stepKm: number;
  readonly windUnit: WindUnit;
  /**
   * Le modele des autres couches, quand la neige est lue chez un voisin parce qu'il ne la fournit pas :
   * le texte de la neige le dit, jamais en silence.
   */
  readonly mapModelLabel?: string;
}): string | null {
  const { layer, modelLabel, resolutionKm, stepKm, windUnit, mapModelLabel } = input;
  const grain = `(maille ${formatCompact(resolutionKm)}${NBSP}km), une case tous les ${formatCompact(stepKm)}${NBSP}km`;
  if (layer === 'pluie') {
    return 'La pluie compte tout ce qui tombe, neige comprise en équivalent eau : pour la neige seule, voir la couche Neige.';
  }
  if (layer === 'vent') {
    const colour =
      windUnit === 'kt'
        ? `La couleur commence à ${speedText(WIND_THRESHOLDS[0], windUnit)} ; seuils de couleur définis en km/h (${WIND_THRESHOLDS.join(', ')}), arrondis en nœuds dans la légende.`
        : `La couleur commence à ${speedText(WIND_THRESHOLDS[0], windUnit)} ; dessous, la valeur reste écrite.`;
    return `Vent moyen à 10 m prévu par ${modelLabel} ${grain} : la valeur calculée au centre de chaque case, sans lissage. La flèche pointe là où va le vent ; d’où il vient est dit dans la liste. Une case de ${formatCompact(stepKm)}${NBSP}km ne résout ni les vallées étroites ni les crêtes : le vent d’un fond de vallée, d’un col ou d’un sommet peut différer beaucoup de la case. ${colour}`;
  }
  if (layer === 'rafales') {
    const { lowGustKmh, moderateGustKmh, highGustKmh } = PHENOMENON_THRESHOLDS.strongWind;
    const alert = [lowGustKmh, moderateGustKmh, highGustKmh]
      .map((kmh) => formatInteger(convertWindSpeed(kmh, windUnit)))
      .join(', ');
    return `Rafales prévues par ${modelLabel} ${grain} : le maximum de l’heure écoulée à 10 m, valeur calculée au centre de chaque case, sans lissage. Une case pointillée n’a pas de rafale fournie : ce n’est pas une rafale nulle, et le vent moyen ne la remplace pas. Les trois derniers seuils de couleur (${alert} ${windUnitLabel(windUnit)}) sont ceux de l’alerte « vent fort ». Une case de ${formatCompact(stepKm)}${NBSP}km ne résout pas le relief.`;
  }
  if (layer === 'neige') {
    const lead =
      mapModelLabel === undefined
        ? `Neige prévue par ${modelLabel} ${grain}`
        : `Neige prévue par ${modelLabel}, et non par ${mapModelLabel} : ${mapModelLabel} ne la fournit pas, la carte la lit donc chez son voisin du même producteur ${grain}`;
    return `${lead}, cumulée sur les ${SNOW_WINDOW_HOURS} heures qui suivent l’échéance : la hauteur de neige fraîche que le modèle compte faire tomber, pas l’épaisseur qui restera au sol (elle se tasse et fond). Une case pointillée n’a pas de cumul calculable : il lui manque au moins une heure. Aucune quantité de neige observée n’est affichée : les mesures de neige ne sont pas disponibles gratuitement et sans clé sous forme de carte, et le radar plus haut dit seulement où il neige, jamais combien.`;
  }
  return null;
}

/**
 * Quand la neige est lue chez un voisin : ce que dit la couche tant qu'elle n'est pas arrivee, ou si elle ne
 * vient pas. La couche reste vide et le dit : jamais une neige a zero.
 */
export function borrowedSnowNotice(input: {
  readonly status: 'loading' | 'unavailable';
  readonly mapModelLabel: string;
  readonly donorLabel: string;
}): string {
  const { status, mapModelLabel, donorLabel } = input;
  return status === 'loading'
    ? `${mapModelLabel} ne fournit pas la neige : la carte la lit chez ${donorLabel}, elle se charge…`
    : `${mapModelLabel} ne fournit pas la neige, et ${donorLabel} ne l’a pas donnée pour l’instant : la couche reste vide.`;
}

/** Sous la carte, quand des mesures d'aerodromes y sont posees : ce qu'elles sont et comment les lire. */
export function observationCaption(stepKm: number): string {
  return `Les étiquettes à bord plein sont des mesures d’aérodromes (observé), avec leur âge : elles se comparent à la case, elles ne s’y fondent pas. La case donne la valeur calculée au centre de sa maille de ${formatCompact(stepKm)}${NBSP}km, pas à l’aérodrome.`;
}
