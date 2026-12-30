import { localTrackRecord } from '../domain/divergence';
import type { Divergence, VariableDivergence } from '../domain/divergence';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { RAIN_EVENT_THRESHOLD_MM } from '../domain/reliability';
import type { ModelVerification } from '../domain/reliability';
import type { ModelId, Preferences, Provenance, WeatherVariable } from '../domain/types';
import { formatCompact, formatDayHour, formatOneDecimal } from './format';
import { MODEL_LABELS, modelResolution } from './modelPresentation';
import { waterUnit, wetPartitive } from './precipitationPresentation';
import { convertWindSpeed, windUnitLabel } from './windUnit';

/*
 * Les phrases du feuillet « Desaccord » : ou les modeles s'ecartent le plus sur les prochaines
 * heures. Chaque chiffre est dit avec son modele ; rien n'est explique par une cause que le domaine
 * ne mesure pas (la maille est donnee comme un fait, pas comme une raison). Les valeurs affichees se
 * soustraient exactement : l'ecart est calcule sur les valeurs arrondies que l'on montre.
 */

type WindUnit = Preferences['units']['wind'];

/** Ce que l'on sait de la verification locale : prete, en cours, ou indisponible. */
export type VerificationInput =
  | { readonly status: 'ready'; readonly verifications: readonly ModelVerification[] }
  | { readonly status: 'pending' }
  | { readonly status: 'unavailable' };

export interface DivergenceRow {
  readonly model: ModelId;
  readonly label: string;
  readonly mesh: string;
  readonly value: string;
}

export interface DivergenceRecord {
  readonly text: string;
  /** `observed` ou `estimated` d'apres la reference ; null : une phrase qui ne porte aucun chiffre. */
  readonly provenance: Provenance | null;
}

export interface DivergenceCard {
  readonly variable: WeatherVariable;
  readonly title: string;
  readonly headline: string;
  /** Les modeles ne se separent pas, au dixieme pres : pas de tableau, pas d'erreur passee. */
  readonly agreement: boolean;
  readonly hourLabel: string;
  /** Les valeurs de chaque modele a l'heure du plus grand ecart, de la plus haute a la plus basse. */
  readonly rows: readonly DivergenceRow[];
  readonly rain: string | null;
  readonly peak: string;
  readonly record: DivergenceRecord | null;
}

const TITLES: Readonly<Record<WeatherVariable, string>> = {
  temperature: 'Température',
  wind: 'Vent',
  precipitation: 'Précipitations',
};

const NBSP = '\u00a0';

function round1(value: number): number {
  // `+ 0` evite « -0 » pour une valeur negative arrondie a zero.
  return Math.round(value * 10) / 10 + 0;
}

/** Une decimale (signe moins typographique, `formatOneDecimal`) ; la valeur est celle que l'on montre. */
function numberText(value: number): string {
  return formatOneDecimal(round1(value));
}

/**
 * L'unite d'une grandeur. Les millimetres de la pluie sont de l'EAU tombee, neige comprise : « mm » tant que
 * les modeles n'annoncent que de la pluie, « mm d'eau » des qu'ils annoncent de la neige ou une phase inconnue.
 */
function unitOf(variable: WeatherVariable, windUnit: WindUnit, phase: PrecipitationPhase): string {
  switch (variable) {
    case 'temperature':
      return '°C';
    case 'wind':
      return windUnitLabel(windUnit);
    case 'precipitation':
      return waterUnit([phase]);
  }
}

/** Le domaine travaille en km/h ; le vent suit l'unite choisie, les autres grandeurs restent telles quelles. */
function displayed(variable: WeatherVariable, value: number, windUnit: WindUnit): number {
  return variable === 'wind' ? (convertWindSpeed(value, windUnit) ?? value) : value;
}

function valueText(
  variable: WeatherVariable,
  value: number,
  windUnit: WindUnit,
  phase: PrecipitationPhase,
): string {
  return `${numberText(displayed(variable, value, windUnit))}${NBSP}${unitOf(variable, windUnit, phase)}`;
}

/** « AROME », « AROME et GFS », « AROME, GFS et ARPEGE ». */
function joinLabels(models: readonly ModelId[]): string {
  const labels = models.map((model) => MODEL_LABELS[model]);
  const last = labels.pop();
  return labels.length === 0 ? (last ?? '') : `${labels.join(', ')} et ${last ?? ''}`;
}

function rainSentence(
  split: NonNullable<VariableDivergence['rainSplit']>,
  phase: PrecipitationPhase,
): string {
  const threshold = `${formatCompact(RAIN_EVENT_THRESHOLD_MM)}${NBSP}${waterUnit([phase])}`;
  const wetVerb = split.wet.length > 1 ? 'annoncent' : 'annonce';
  const dryVerb = split.dry.length > 1 ? 'n’en annoncent pas' : 'n’en annonce pas';
  return (
    `À cette heure, ${joinLabels(split.wet)} ${wetVerb} ${wetPartitive(phase)} (${threshold} ou plus)${NBSP}; ` +
    `${joinLabels(split.dry)} ${dryVerb}.`
  );
}

function peakSentence(
  divergence: VariableDivergence,
  hours: number,
  windUnit: WindUnit,
  phase: PrecipitationPhase,
): string {
  const { variable, peak } = divergence;
  const value = valueText(variable, peak.value, windUnit, phase);
  const by = `selon ${MODEL_LABELS[peak.model]}`;
  const span = `sur ${hours}${NBSP}h`;
  switch (variable) {
    case 'temperature':
      return `Plus haute température annoncée ${span}${NBSP}: ${value}, ${by}.`;
    case 'wind':
      return `Vent moyen le plus fort annoncé ${span}${NBSP}: ${value}, ${by}.`;
    case 'precipitation':
      return waterUnit([phase]) === 'mm'
        ? `Plus forte pluie annoncée ${span}${NBSP}: ${value} en une heure, ${by}.`
        : `Plus fortes précipitations annoncées ${span}${NBSP}: ${value} en une heure, ${by}.`;
  }
}

const RAIN_POINTER =
  'Pour la pluie, la colonne « Pluie ou sec J+1 » de la fiabilité dit ce que chaque modèle a donné ici.';

const NOT_ENOUGH_DAYS =
  'Pas encore assez de jours de vérification ici pour dire lequel de ces deux modèles s’est le moins écarté du réel.';

function recordOf(
  divergence: VariableDivergence,
  verification: VerificationInput,
  windUnit: WindUnit,
  phase: PrecipitationPhase,
): DivergenceRecord {
  const { variable } = divergence;
  if (variable === 'precipitation') {
    return { text: RAIN_POINTER, provenance: null };
  }
  if (verification.status !== 'ready') {
    const state = verification.status === 'pending' ? 'en cours' : 'indisponible';
    return {
      text: `Erreur passée de ces modèles${NBSP}: vérification locale ${state}.`,
      provenance: null,
    };
  }
  const models = [divergence.highest.model, divergence.lowest.model];
  const record = localTrackRecord(verification.verifications, variable, models);
  if (record === null) {
    return { text: NOT_ENOUGH_DAYS, provenance: null };
  }
  const errors = record.entries.map(
    (entry) =>
      `${valueText(variable, entry.mae, windUnit, phase)} pour ${MODEL_LABELS[entry.model]}`,
  );
  const against =
    record.reference === 'observed'
      ? 'les mesures de la station'
      : 'la réanalyse ERA5, une estimation et non une mesure';
  const ecmwfCaveat =
    record.reference === 'estimated' && models.includes('ecmwf')
      ? ' ERA5 vient de l’ECMWF : elle avantage ce modèle.'
      : '';
  return {
    text: `Ici, la prévision de la veille s’est écartée en moyenne de ${errors.join(' et de ')}, d’après ${against}.${ecmwfCaveat}`,
    provenance: record.reference,
  };
}

function cardOf(
  divergence: VariableDivergence,
  hours: number,
  windUnit: WindUnit,
  verification: VerificationInput,
  phase: PrecipitationPhase,
): DivergenceCard {
  const { variable, highest, lowest } = divergence;
  const unit = unitOf(variable, windUnit, phase);
  const high = round1(displayed(variable, highest.value, windUnit));
  const low = round1(displayed(variable, lowest.value, windUnit));
  const gap = round1(high - low);
  const peak = peakSentence(divergence, hours, windUnit, phase);
  const hourLabel = formatDayHour(divergence.time);

  if (gap === 0) {
    return {
      variable,
      title: TITLES[variable],
      headline: `Les modèles s’accordent à moins de 0,1${NBSP}${unit} sur ${hours}${NBSP}h.`,
      agreement: true,
      hourLabel,
      rows: [],
      rain: null,
      peak,
      record: null,
    };
  }

  return {
    variable,
    title: TITLES[variable],
    headline:
      `Plus grand écart ${hourLabel}${NBSP}: ${numberText(gap)}${NBSP}${unit} entre ` +
      `${MODEL_LABELS[highest.model]} (${valueText(variable, highest.value, windUnit, phase)}) et ` +
      `${MODEL_LABELS[lowest.model]} (${valueText(variable, lowest.value, windUnit, phase)}).`,
    agreement: false,
    hourLabel,
    rows: divergence.readings.map((reading) => ({
      model: reading.model,
      label: MODEL_LABELS[reading.model],
      mesh: modelResolution(reading.model),
      value: valueText(variable, reading.value, windUnit, phase),
    })),
    rain: divergence.rainSplit === null ? null : rainSentence(divergence.rainSplit, phase),
    peak,
    record: recordOf(divergence, verification, windUnit, phase),
  };
}

/**
 * Une carte par grandeur que deux modeles au moins donnent, dans l'ordre temperature, vent, pluie. `phase` dit ce
 * que les modeles annoncent sur la fenetre (voir `divergencePhase`) : sans elle, les mots d'avant (pluie, mm).
 */
export function divergenceCards(
  outlook: Divergence,
  options: {
    readonly windUnit: WindUnit;
    readonly verification: VerificationInput;
    readonly phase?: PrecipitationPhase;
  },
): readonly DivergenceCard[] {
  const hours = outlook.toIndex - outlook.fromIndex;
  return outlook.variables.map((divergence) =>
    cardOf(divergence, hours, options.windUnit, options.verification, options.phase ?? 'dry'),
  );
}
