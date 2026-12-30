import { hasSnow } from '../domain/soil';
import type {
  SnowOutlook,
  SoilMoistureRow,
  SoilProfile,
  SoilTemperatureRow,
  WaterBalance,
} from '../domain/soil';
import {
  MISSING,
  formatDayHour,
  formatDayShort,
  formatOneDecimal,
  formatSignedOneDecimal,
} from './format';

/** Le modele de ces valeurs, nomme a l'ecran : ce n'est pas le modele retenu de la page. */
export const SOIL_MODEL_NAME = 'ICON (DWD)';

/** Profondeur de reference de la phrase d'ouverture : celle des semis. */
const HEADLINE_DEPTH_CM = 6;
/** Couche de reference de la phrase d'ouverture : la couche racinaire superficielle. */
const HEADLINE_LAYER = { fromCm: 3, toCm: 9 } as const;

const unit = (value: string, symbol: string): string => `${value}\u00a0${symbol}`;

/**
 * Une temperature au dixieme : le signe moins typographique (DESIGN.md) et l'absence de « -0,0 » (un sol a
 * -0,04 degre est a 0,0) sont ceux de `formatOneDecimal`.
 */
function oneDecimalText(value: number): string {
  return formatOneDecimal(value);
}

/** Une temperature du sol au dixieme ; un tiret quand elle manque, jamais zero. */
export function temperatureCell(value: number | null): string {
  return value === null ? MISSING : unit(oneDecimalText(value), '°C');
}

const percent = (proportion: number): string => String(Math.round(proportion * 100) + 0);

/** Une humidite du sol en part du volume (0,33 devient « 33 % ») ; un tiret quand elle manque. */
export function moistureCell(value: number | null): string {
  return value === null ? MISSING : unit(percent(value), '%');
}

/** « 12,1 à 17,6 °C » ; une valeur seule quand creux et pic s'arrondissent pareil ; un tiret sans valeur. */
export function temperatureRange(min: number | null, max: number | null): string {
  if (min === null || max === null) {
    return MISSING;
  }
  return oneDecimalText(min) === oneDecimalText(max)
    ? temperatureCell(min)
    : unit(`${oneDecimalText(min)} à ${oneDecimalText(max)}`, '°C');
}

/** « 31 à 34 % » ; une valeur seule quand creux et pic s'arrondissent pareil ; un tiret sans valeur. */
export function moistureRange(min: number | null, max: number | null): string {
  if (min === null || max === null) {
    return MISSING;
  }
  return percent(min) === percent(max)
    ? moistureCell(min)
    : unit(`${percent(min)} à ${percent(max)}`, '%');
}

/** « Surface (0 cm) », « 6 cm ». */
export function depthLabel(depthCm: number): string {
  return depthCm === 0 ? 'Surface (0\u00a0cm)' : `${depthCm}\u00a0cm`;
}

/** « 3 à 9 cm ». */
export function layerLabel(fromCm: number, toCm: number): string {
  return `${fromCm} à ${toCm}\u00a0cm`;
}

/** Des centimetres entiers, jamais « 0 cm » pour une neige que `hasSnow` reconnait. */
const centimetres = (metres: number): string => unit(String(Math.round(metres * 100)), 'cm');

/** Precipitations, ET0 et bilan d'un jour, en millimetres au dixieme. */
export function millimetresCell(value: number | null): string {
  return value === null ? MISSING : unit(formatOneDecimal(value), 'mm');
}

/** Bilan signe : un plus devant un excedent, le signe moins typographique devant un deficit. */
export function balanceCell(value: number | null): string {
  return value === null ? MISSING : unit(formatSignedOneDecimal(value), 'mm');
}

/** « lun. 28 » depuis 'AAAA-MM-JJ'. */
export function dayLabel(date: string): string {
  return formatDayShort(date);
}

/**
 * Phrase d'ouverture : le sol aux profondeurs de reference, maintenant. Null quand aucune des deux
 * n'est connue (le reste de la fiche dit alors ce qui manque).
 */
export function soilNowSentence(profile: SoilProfile): string | null {
  const temperature = profile.temperature.find((row) => row.depthCm === HEADLINE_DEPTH_CM)?.now;
  const moisture = profile.moisture.find((row) => row.fromCm === HEADLINE_LAYER.fromCm)?.now;
  const sentences = [
    temperature === null || temperature === undefined
      ? null
      : `Sol à ${depthLabel(HEADLINE_DEPTH_CM)} : ${temperatureCell(temperature)}.`,
    moisture === null || moisture === undefined
      ? null
      : `Humidité de ${layerLabel(HEADLINE_LAYER.fromCm, HEADLINE_LAYER.toCm)} : ${moistureCell(moisture)} du volume.`,
  ].filter((sentence): sentence is string => sentence !== null);
  return sentences.length === 0 ? null : sentences.join(' ');
}

/** La neige au sol : maintenant, et le plus haut des sept jours. Ne dit « pas de neige » que sur une valeur. */
export function snowSentence(outlook: SnowOutlook): string {
  const { current, peak } = outlook;
  if (peak === null) {
    return `${SOIL_MODEL_NAME} ne donne pas de hauteur de neige pour ce point.`;
  }
  const peakText = `${centimetres(peak.depth)} ${formatDayHour(peak.time)}`;
  if (current === null) {
    return hasSnow(peak.depth)
      ? `Hauteur de neige actuelle non fournie ; jusqu’à ${peakText}.`
      : 'Hauteur de neige actuelle non fournie ; pas de neige au sol annoncée sur les sept jours.';
  }
  if (!hasSnow(current)) {
    return hasSnow(peak.depth)
      ? `Pas de neige au sol maintenant ; jusqu’à ${peakText}.`
      : 'Pas de neige au sol maintenant, ni annoncée sur les sept jours.';
  }
  return peak.depth - current >= 0.01
    ? `Neige au sol : ${centimetres(current)} maintenant, jusqu’à ${peakText}.`
    : `Neige au sol : ${centimetres(current)} maintenant.`;
}

/**
 * Le bilan « precipitations moins ET0 » des sept jours, ou ce qui l'en empeche. La serie d'ICON donne de l'eau
 * tombee sans dire sa phase : le mot est « precipitations », jamais « pluie » pour une neige.
 */
export function balanceSentence(balance: WaterBalance): string {
  const { total, days } = balance;
  if (total !== null) {
    return `Précipitations moins ET0 sur 7\u00a0jours : ${balanceCell(total.balance)} (précipitations ${millimetresCell(total.precipitation)}, ET0 ${millimetresCell(total.et0)}).`;
  }
  const complete = days.filter((day) => day.balance !== null).length;
  return complete === 0
    ? `Bilan précipitations moins ET0 indisponible : ${SOIL_MODEL_NAME} ne donne pas ces valeurs pour ce point.`
    : `Bilan précipitations moins ET0 sur 7\u00a0jours incomplet : ${complete} jour${complete > 1 ? 's sur 7 ont leurs' : ' sur 7 a ses'} 24\u00a0heures.`;
}

/** Ce que le modele donne pour ce point : une quantite absente de bout en bout est dite, pas tue. */
export interface SoilProvision {
  readonly temperature: boolean;
  readonly moisture: boolean;
  readonly snow: boolean;
  readonly water: boolean;
}

export function soilProvision(
  profile: SoilProfile,
  snow: SnowOutlook,
  balance: WaterBalance,
): SoilProvision {
  return {
    temperature: profile.hasTemperature,
    moisture: profile.hasMoisture,
    snow: snow.peak !== null,
    water: balance.days.some((day) => day.precipitation !== null || day.et0 !== null),
  };
}

/** « Non fourni par ICON (DWD) pour ce point : la température du sol et la hauteur de neige. » ou null. */
export function missingSoilSentence(provision: SoilProvision): string | null {
  const missing = [
    ...(provision.temperature ? [] : ['la température du sol']),
    ...(provision.moisture ? [] : ['l’humidité du sol']),
    ...(provision.snow ? [] : ['la hauteur de neige']),
    ...(provision.water ? [] : ['les précipitations et l’évapotranspiration']),
  ];
  const last = missing.at(-1);
  if (last === undefined) {
    return null;
  }
  const head = missing.slice(0, -1);
  const list = head.length === 0 ? last : `${head.join(', ')} et ${last}`;
  return `Non fourni par ${SOIL_MODEL_NAME} pour ce point : ${list}.`;
}

/** Les lignes de la temperature, avec l'etiquette de leur profondeur. */
export function temperatureRows(profile: SoilProfile): readonly {
  readonly key: string;
  readonly label: string;
  readonly row: SoilTemperatureRow;
}[] {
  return profile.temperature.map((row) => ({
    key: `t${row.depthCm}`,
    label: depthLabel(row.depthCm),
    row,
  }));
}

/** Les lignes de l'humidite, avec l'etiquette de leur couche. */
export function moistureRows(profile: SoilProfile): readonly {
  readonly key: string;
  readonly label: string;
  readonly row: SoilMoistureRow;
}[] {
  return profile.moisture.map((row) => ({
    key: `m${row.fromCm}-${row.toCm}`,
    label: layerLabel(row.fromCm, row.toCm),
    row,
  }));
}

export const SOIL_SOURCE_NOTE =
  'Source : ICON, le modèle du service météorologique allemand (DWD), lu par Open-Meteo. Ce n’est pas le modèle retenu plus haut : AROME et ARPEGE ne donnent ni le sol ni la neige au sol. Prévisions de modèle sur une maille de plusieurs kilomètres, indicatives : le sol d’un jardin, d’un versant ou d’une vallée peut s’en écarter nettement. Rien ici n’est un conseil d’arrosage, de semis ou de traitement.';

export const SOIL_MOISTURE_NOTE =
  'Humidité : la part du volume de la couche occupée par l’eau. Sans la nature du sol (argile, sable, humus), elle ne dit pas si la terre est sèche ou détrempée : elle se compare d’un jour à l’autre, pas à un seuil.';

export const SNOW_NOTE =
  'Hauteur de neige au sol d’ICON : sur une maille de plusieurs kilomètres, elle ne rend pas le relief, et un versant et une vallée voisins peuvent différer beaucoup. En dessous d’un demi-centimètre, on dit « pas de neige au sol ».';

export const ET0_NOTE =
  'ET0 : évapotranspiration de référence (formule FAO-56 Penman-Monteith, calculée par Open-Meteo à partir d’ICON), l’eau qu’un gazon court et bien alimenté rendrait à l’air. Ce n’est ni la consommation d’une culture, ni celle de votre jardin.';

export const BALANCE_FORMULA =
  'Bilan du jour = précipitations du jour moins ET0 du jour, en millimètres, chacune arrondie au dixième. Bilan sur 7 jours = somme des 7 bilans, donné seulement si les 7 jours ont leurs 24 heures. Les précipitations sont celles d’ICON, comme l’ET0, neige comprise, en équivalent eau : ICON ne dit pas ici si c’est de la pluie ou de la neige, et elles peuvent différer de celles du modèle retenu plus haut. Un bilan négatif veut dire que l’air pourrait reprendre plus d’eau que les précipitations n’en apportent ; il ne dit rien de l’eau du sol.';

export const SOIL_STALE_NOTE =
  'Ces valeurs viennent d’une copie gardée sur l’appareil, que le service n’a pas pu renouveler.';
