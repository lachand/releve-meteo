import type { SeaLevelOutlook, TideExtreme, WaveOutlook } from '../domain/marine';
import { waveForm } from '../domain/marine';
import {
  MISSING,
  compassPoint,
  formatDayHour,
  formatHour,
  formatOneDecimal,
  formatSignedOneDecimal,
  formatTemperature,
  formatWeekday,
} from './format';

const metres = (value: number): string => `${formatOneDecimal(value)}\u00a0m`;

/** Au centimetre : l'ecart du niveau de la mer est deja arrondi ainsi, et touche un seuil de 0,5 m. */
const twoDecimals = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** « , période 7 s », ou rien quand la période manque. */
const periodPart = (period: number | null): string =>
  period === null ? '' : `, période ${Math.round(period)}\u00a0s`;

/** « , venant du SO », ou rien quand la direction manque. */
const originPart = (direction: number | null): string =>
  direction === null ? '' : `, venant du ${compassPoint(direction)}`;

/** Une hauteur de vagues avec son unite ; un tiret quand elle manque, jamais zero. */
export function metresCell(value: number | null): string {
  return value === null ? MISSING : metres(value);
}

/** Un niveau de la mer signe avec son unite ; un tiret quand il manque. */
export function levelCell(value: number | null): string {
  return value === null ? MISSING : `${formatSignedOneDecimal(value)}\u00a0m`;
}

/** « Mer belle : vagues de 0,8 m, période 7 s, de l'ouest. » ou null sans hauteur courante. */
export function currentSeaSentence(outlook: WaveOutlook): string | null {
  const { current } = outlook;
  if (current === null) {
    return null;
  }
  return `Mer ${waveForm(current.height)} : vagues de ${metres(current.height)}${periodPart(current.period)}${originPart(current.direction)}.`;
}

/** « Pic des 48 prochaines heures : 2,1 m lundi 12h, période 9 s (mer agitée). » */
export function peakSeaSentence(outlook: WaveOutlook, hours: number): string | null {
  const { peak } = outlook;
  if (peak === null) {
    return null;
  }
  return `Pic des ${hours}\u00a0prochaines heures : ${metres(peak.height)} ${formatDayHour(peak.time)}${periodPart(peak.period)} (mer ${waveForm(peak.height)}).`;
}

/**
 * « Houle de 0,4 m, période 9 s, venant du SO ; clapot de 0,5 m, période 3 s, venant du N. »
 * pour l'heure courante. Une famille absente est dite non fournie, jamais donnee pour nulle ;
 * null quand ni l'une ni l'autre n'est connue.
 */
export function seaComponentsSentence(outlook: WaveOutlook): string | null {
  const hour = outlook.hours[0];
  if (hour === undefined) {
    return null;
  }
  const { swell, windWave } = hour;
  if (swell.height === null && windWave.height === null) {
    return null;
  }
  const swellText =
    swell.height === null
      ? 'Houle non fournie'
      : `Houle de ${metres(swell.height)}${periodPart(swell.period)}${originPart(swell.direction)}`;
  const windText =
    windWave.height === null
      ? 'clapot non fourni'
      : `clapot de ${metres(windWave.height)}${periodPart(windWave.period)}${originPart(windWave.direction)}`;
  return `${swellText} ; ${windText}.`;
}

/** « Température de l'eau en surface : 16 °C. » pour l'heure courante, ou null quand elle manque. */
export function seaTemperatureSentence(outlook: WaveOutlook): string | null {
  const temperature = outlook.hours[0]?.seaTemperature ?? null;
  return temperature === null
    ? null
    : `Température de l’eau en surface : ${formatTemperature(temperature)}\u00a0°C.`;
}

/**
 * Le niveau de la mer : « La mer monte : niveau actuel +0,4 m. », ou, quand il varie de moins du
 * seuil de marée, l'ecart reel et la fenetre. null quand le niveau actuel manque en pleine marée
 * (les pleines et basses mers restent dites par `tideExtremeText`).
 */
export function seaLevelSentence(level: SeaLevelOutlook, hours: number): string | null {
  if (!level.significant) {
    return `Le niveau de la mer ne varie que de ${twoDecimals.format(level.range)}\u00a0m sur ${hours}\u00a0heures : pas de marée sensible ici.`;
  }
  if (level.current === null) {
    return null;
  }
  const signed = levelCell(level.current);
  if (level.trend === 'rising') {
    return `La mer monte : niveau actuel ${signed}.`;
  }
  if (level.trend === 'falling') {
    return `La mer descend : niveau actuel ${signed}.`;
  }
  return `Niveau actuel de la mer : ${signed}.`;
}

/** « Pleine mer dimanche vers 15h : +2,3 m » : l'heure est celle d'une valeur horaire, d'ou « vers ». */
export function tideExtremeText(extreme: TideExtreme): string {
  const name = extreme.kind === 'high' ? 'Pleine mer' : 'Basse mer';
  return `${name} ${formatWeekday(extreme.time)} vers ${formatHour(extreme.time)} : ${levelCell(extreme.level)}`;
}

/** Ce que le service donne sur la fenetre : une quantite absente de bout en bout est dite, pas tue. */
export interface SeaProvision {
  readonly components: boolean;
  readonly temperature: boolean;
  readonly level: boolean;
}

export function seaProvision(outlook: WaveOutlook, level: SeaLevelOutlook | null): SeaProvision {
  return {
    components: outlook.hours.some(
      (hour) => hour.swell.height !== null || hour.windWave.height !== null,
    ),
    temperature: outlook.hours.some((hour) => hour.seaTemperature !== null),
    level: level !== null,
  };
}

/** « Non fourni par le service pour ce point : la houle et le clapot. » ou null quand tout l'est. */
export function missingSeaSentence(provision: SeaProvision): string | null {
  const missing = [
    ...(provision.components ? [] : ['la houle', 'le clapot']),
    ...(provision.temperature ? [] : ['la température de l’eau']),
    ...(provision.level ? [] : ['le niveau de la mer']),
  ];
  const last = missing.at(-1);
  if (last === undefined) {
    return null;
  }
  const head = missing.slice(0, -1);
  const list = head.length === 0 ? last : `${head.join(', ')} et ${last}`;
  return `Non fourni par le service pour ce point : ${list}.`;
}

export const SEA_CAVEAT =
  'Hauteur significative des vagues (la moyenne du tiers le plus haut) : des vagues isolées peuvent être près de deux fois plus hautes. Prévision d’un modèle de vagues, pas une mesure de bouée, et pas un avis de navigation : la vigilance « vagues-submersion » de Météo-France reste la référence.';

export const SEA_COMPONENTS_NOTE =
  'La houle vient de loin : ses vagues sont longues et régulières. Le clapot est levé par le vent sur place : ses vagues sont courtes et désordonnées. La hauteur totale des vagues n’est pas la somme des deux.';

export const SEA_WATER_NOTE =
  'Température de l’eau en surface d’après un modèle, sur une grille d’environ 8 km, au point de mer le plus proche : ce n’est pas la mesure d’une plage, et elle peut en différer près du bord.';

export const SEA_LEVEL_NOTE =
  'Niveau de la mer d’après un modèle global, lu au point de mer le plus proche (parfois à plusieurs kilomètres du port) : la marée et l’effet de la pression y sont compris. Il est compté à partir du niveau moyen de la mer, pas du zéro des cartes marines, et la précision est limitée près des côtes. Ne remplace pas l’annuaire des marées du SHOM et ne sert pas à naviguer.';

/** Ajoutée à la réserve du niveau quand des pleines et des basses mers sont listées. */
export const SEA_TIDE_TIMES_NOTE =
  'Les heures de pleine et de basse mer sont lues sur des valeurs horaires : à une heure près.';
