import { RAIN_CALIBRATION } from '../domain/rainCalibration';
import type { RainBin, RainReliability } from '../domain/rainCalibration';
import { MISSING, formatInteger, formatLongDate, formatOneDecimal, formatPercent } from './format';

/*
 * Phrases du bilan des probabilites de pluie annoncees. Chaque chiffre dit sur
 * combien de jours il repose, d'ou vient le jour pluvieux ou sec (une mesure de
 * station, ou la reanalyse ERA5, une estimation), et rien n'est conclu avant
 * assez de jours.
 */

function days(count: number): string {
  return `${formatInteger(count)}\u00a0jour${count > 1 ? 's' : ''}`;
}

function percent(proportion: number | null): string {
  return formatPercent(proportion);
}

export const RAIN_EMPTY =
  'Le bilan commence quand Relevé a annoncé une probabilité de pluie la veille d’un jour qui s’achève : ouvrez ce lieu un jour, la pluie se vérifie ensuite. Relevé n’affirme pas ses probabilités avant de les avoir vérifiées.';

/** Le nom du tableau : court, un lecteur d'ecran le redit a chaque entree. */
export const RAIN_CAPTION = 'Probabilité de pluie annoncée la veille, face aux jours pluvieux';

/** Ce qu'est une probabilité annoncée, ce que vaut un jour pluvieux, et ce que le bilan garde. */
export const RAIN_NOTE = `Une probabilité annoncée est la part des membres de l’ensemble ECMWF qui prévoient au moins ${formatInteger(RAIN_CALIBRATION.wetDayMm)} mm sur la journée, lue vers ${formatInteger(RAIN_CALIBRATION.targetLeadHours)} h avant midi. Un jour est pluvieux à partir de ${formatInteger(RAIN_CALIBRATION.wetDayMm)} mm. Si les probabilités sont justes, la part de jours pluvieux de chaque tranche est proche de la probabilité annoncée. Gardé sur cet appareil seulement, ${RAIN_CALIBRATION.maxDays} jours au plus, effacé avec les données locales. Un jour que ni la station ni la réanalyse ne tranchent est abandonné, jamais compté sec.`;

/** « Moins de 10 % », « 30 à 50 % », « 90 % et plus » : la tranche de probabilité annoncée. */
export function rainBinLabel(bin: Pick<RainBin, 'from' | 'to'>): string {
  if (bin.from === 0) {
    return `Moins de ${percent(bin.to)}`;
  }
  if (bin.to === 1) {
    return `${percent(bin.from)} et plus`;
  }
  return `${formatInteger(bin.from * 100)} à ${percent(bin.to)}`;
}

/** La probabilité annoncée en moyenne sur les jours de la tranche : « 60 % », ou une valeur absente sans jour. */
export function rainBinAnnounced(bin: RainBin): string {
  return percent(bin.announced);
}

/** « 2 jours sur 9 (22 %) » : les jours pluvieux sur les jours annoncés ainsi. Sans jour, une valeur absente : jamais « 0 % ». */
export function rainBinObserved(bin: RainBin): string {
  if (bin.observed === null) {
    return MISSING;
  }
  return `${formatInteger(bin.wetDays)}\u00a0jour${bin.wetDays > 1 ? 's' : ''} sur ${formatInteger(bin.days)} (${percent(bin.observed)})`;
}

/** Ce que la tranche permet de dire : rien avant assez de jours, puis plus, moins ou autant de pluie qu'annoncé. */
export function rainBinReading(bin: RainBin): string {
  switch (bin.status) {
    case 'empty':
      return 'aucun jour';
    case 'collecting':
      return `en collecte : ${days(bin.days)} sur ${RAIN_CALIBRATION.minDaysPerBin}`;
    case 'consistent':
      return 'cohérent avec ce qui était annoncé';
    case 'wetter':
      return 'il a plu plus souvent qu’annoncé';
    case 'drier':
      return 'il a plu moins souvent qu’annoncé';
  }
}

/** La part observée est mesurée quand chaque jour vient de la station, estimée dès qu'un jour vient de la réanalyse. */
export function rainBinProvenance(bin: RainBin): 'observed' | 'estimated' {
  return bin.estimatedDays > 0 ? 'estimated' : 'observed';
}

export function rainHeadline(summary: RainReliability): string {
  if (summary.from === null) {
    return 'Aucun jour annoncé n’est encore vérifié sur cet appareil.';
  }
  return `Depuis le ${formatLongDate(summary.from)}, ${days(summary.days)} vérifié${summary.days > 1 ? 's' : ''} sur cet appareil : la probabilité de pluie annoncée la veille (la part des membres de l’ensemble qui prévoient au moins ${formatInteger(RAIN_CALIBRATION.wetDayMm)} mm), face au jour réellement pluvieux ou sec.`;
}

/** Les jours annoncés que rien n'a encore tranchés, ou null quand il n'y en a pas. */
export function rainPendingLine(summary: RainReliability): string | null {
  if (summary.pending === 0) {
    return null;
  }
  const subject =
    summary.pending > 1
      ? `${days(summary.pending)} annoncés attendent encore leur vérification`
      : `${days(summary.pending)} annoncé attend encore sa vérification`;
  return `${subject} : la station n’a pas assez mesuré, ou la réanalyse ERA5 ne publie un jour qu’avec environ cinq jours de retard.`;
}

/** Ce que le bilan permet de conclure : le total de jours pluvieux colle-t-il à l'annonce, ou pas encore assez de jours. */
export function rainVerdict(summary: RainReliability): string {
  if (summary.verdict === 'collecting') {
    return `Pas encore assez de jours pour juger les probabilités : il en faut ${RAIN_CALIBRATION.minDays}, dont ${RAIN_CALIBRATION.minUncertainDays} annoncés entre ${formatInteger(RAIN_CALIBRATION.binEdges[0] * 100)} et ${formatPercent(RAIN_CALIBRATION.binEdges[4])}. Il y en a ${formatInteger(summary.days)}, dont ${formatInteger(summary.uncertainDays)}.`;
  }
  const count = `Sur ${days(summary.days)}, ${formatInteger(summary.wetDays)} ont été pluvieux, pour ${formatOneDecimal(summary.expectedWetDays)} attendus d’après les probabilités annoncées`;
  switch (summary.verdict) {
    case 'consistent':
      return `${count} : le total colle à ce qui était annoncé.`;
    case 'wetter':
      return `${count} : il a plu plus souvent qu’annoncé.`;
    case 'drier':
      return `${count} : il a plu moins souvent qu’annoncé.`;
  }
}

/**
 * La provenance des chiffres de la conclusion : mesuree quand la station a tranche chaque jour, estimee
 * des qu'un jour vient de la reanalyse. Aucune tant que la phrase ne conclut pas : elle n'affirme rien.
 */
export function rainVerdictProvenance(summary: RainReliability): 'observed' | 'estimated' | null {
  if (summary.verdict === 'collecting') {
    return null;
  }
  return summary.estimatedDays > 0 ? 'estimated' : 'observed';
}

const REANALYSIS =
  'la réanalyse ERA5, une estimation sur une maille d’environ 30 km, pas une mesure';

/** D'où vient le jour pluvieux ou sec : la station, ou la réanalyse (estimée). null sans jour tranché. */
export function rainSourceLine(summary: RainReliability): string | null {
  if (summary.days === 0) {
    return null;
  }
  if (summary.estimatedDays === 0) {
    return 'Chaque jour est tranché d’après la pluie mesurée par la station.';
  }
  if (summary.estimatedDays === summary.days) {
    return `Chaque jour est tranché d’après ${REANALYSIS}.`;
  }
  const measured = summary.days - summary.estimatedDays;
  return `${days(measured)} tranché${measured > 1 ? 's' : ''} d’après la station, ${formatInteger(summary.estimatedDays)} d’après ${REANALYSIS}.`;
}
