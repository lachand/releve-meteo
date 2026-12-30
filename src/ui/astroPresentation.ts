import { ASTRO } from '../domain/astro';
import type { MoonPhaseName, MoonState, TwilightKind, TwilightTimes } from '../domain/astro';
import type { CloudLevel, NightClouds, NightRun, NightWindow } from '../domain/nightSky';
import { localIsoFromUtc } from '../domain/time';
import type { ModelId } from '../domain/types';
import { MISSING, formatDayMonth, formatHour, formatWeekday } from './format';
import { MODEL_LABELS } from './modelLabels';

/*
 * Les phrases du feuillet d'astronomie. Ce que l'application calcule (la lune, les crepuscules) et ce que les
 * modeles prevoient (la nebulosite de la nuit) restent dits a part : le premier est « calcule », le second
 * « prevu », avec le modele nomme. Aucune phrase ne juge la nuit (pas de « belle nuit pour observer »).
 */

const NBSP = '\u00a0';
const MS_PER_MINUTE = 60_000;

export const MOON_PHASE_LABEL: Readonly<Record<MoonPhaseName, string>> = {
  new: 'Nouvelle lune',
  'waxing-crescent': 'Premier croissant',
  'first-quarter': 'Premier quartier',
  'waxing-gibbous': 'Gibbeuse croissante',
  full: 'Pleine lune',
  'waning-gibbous': 'Gibbeuse décroissante',
  'last-quarter': 'Dernier quartier',
  'waning-crescent': 'Dernier croissant',
};

export const CLOUD_LEVEL_LABEL: Readonly<Record<CloudLevel, string>> = {
  clear: 'ciel dégagé',
  variable: 'ciel variable',
  overcast: 'ciel couvert',
};

const TWILIGHT_NAME: Readonly<Record<TwilightKind, string>> = {
  civil: 'Civil',
  nautical: 'Nautique',
  astronomical: 'Astronomique',
};

/** L'heure de Paris d'un instant, arrondie a la minute la plus proche (« 20h39 », « 07h » pile). */
export function clockText(ms: number): string {
  return formatHour(localIsoFromUtc(Math.round(ms / MS_PER_MINUTE) * MS_PER_MINUTE));
}

/** Le pourcentage affiche : jamais 100 sans etre pleine, jamais 0 sans etre nouvelle (l'arrondi ne contredit pas le nom). */
export function illuminationPercent(state: MoonState): number {
  const percent = Math.round(state.illumination * 100);
  if (percent >= 100 && state.phase !== 'full') {
    return 99;
  }
  if (percent <= 0 && state.phase !== 'new') {
    return 1;
  }
  return percent;
}

export function moonSentence(state: MoonState): string {
  return `${MOON_PHASE_LABEL[state.phase]}, ${illuminationPercent(state)}${NBSP}% du disque éclairé.`;
}

export function moonRiseText(ms: number | null): string {
  return ms === null ? 'pas de lever aujourd’hui' : clockText(ms);
}

export function moonSetText(ms: number | null): string {
  return ms === null ? 'pas de coucher aujourd’hui' : clockText(ms);
}

/** « samedi 3 janvier, 11h03 » ; un instant absent s'ecrit par un tiret, jamais par une date inventee. */
export function phaseDateText(ms: number | null): string {
  if (ms === null) {
    return MISSING;
  }
  const iso = localIsoFromUtc(Math.round(ms / MS_PER_MINUTE) * MS_PER_MINUTE);
  return `${formatWeekday(iso)} ${formatDayMonth(iso)}, ${formatHour(iso)}`;
}

export interface TwilightRow {
  readonly kind: TwilightKind;
  readonly label: string;
  readonly angle: string;
  readonly dawn: string;
  readonly dusk: string;
}

const NONE = 'aucun';

/** Les trois crepuscules, du plus clair au plus sombre : debut le matin, fin le soir. */
export function twilightRows(
  times: Readonly<Record<TwilightKind, TwilightTimes>>,
): readonly TwilightRow[] {
  return (Object.keys(ASTRO.twilightAngles) as TwilightKind[]).map((kind) => ({
    kind,
    label: TWILIGHT_NAME[kind],
    angle: `soleil à ${Math.abs(ASTRO.twilightAngles[kind])}° sous l’horizon`,
    dawn: times[kind].dawn === null ? NONE : clockText(times[kind].dawn),
    dusk: times[kind].dusk === null ? NONE : clockText(times[kind].dusk),
  }));
}

/** Ce que veut dire « aucun », quand il y en a un. */
export function twilightNote(times: Readonly<Record<TwilightKind, TwilightTimes>>): string | null {
  const missing = Object.values(times).some((time) => time.dawn === null || time.dusk === null);
  return missing
    ? '« aucun » : le soleil ne franchit pas ce seuil aujourd’hui, à cette latitude.'
    : null;
}

/** La nuit en une phrase : ses heures et la nebulosite moyenne prevue, ou pourquoi on ne peut pas la dire. */
export function nightHeadline(
  window: NightWindow | null,
  clouds: NightClouds | null,
  nowMs: number,
): string {
  if (window === null) {
    return `Pas de nuit ici dans les 36 prochaines heures : le soleil ne descend pas à ${Math.abs(ASTRO.twilightAngles.civil)}° sous l’horizon.`;
  }
  if (clouds === null) {
    return 'Les prévisions ne couvrent pas la nuit qui vient.';
  }
  if (clouds.meanPercent === null) {
    return 'Aucune valeur de nébulosité pour cette nuit.';
  }
  const span =
    window.from <= nowMs
      ? `Jusqu’à ${clockText(window.to)}`
      : `Cette nuit, de ${clockText(window.from)} à ${clockText(window.to)}`;
  return `${span} : nébulosité moyenne prévue de ${Math.round(clouds.meanPercent)}${NBSP}%.`;
}

/** Une tranche de la nuit : ses heures, le ciel prevu et l'etendue de la nebulosite. */
export function nightRunText(run: NightRun): string {
  const span = `De ${formatHour(run.start)} à ${formatHour(run.end)}`;
  if (run.level === null) {
    return `${span} : nébulosité absente.`;
  }
  const min = Math.round(run.minPercent);
  const max = Math.round(run.maxPercent);
  const range = min === max ? `de ${min}${NBSP}%` : `de ${min} à ${max}${NBSP}%`;
  return `${span} : ${CLOUD_LEVEL_LABEL[run.level]}, nébulosité ${range}.`;
}

/** « d'ICON-D2 », « de GFS » : l'elision devant une voyelle. */
function fromModel(model: ModelId): string {
  const label = MODEL_LABELS[model];
  return /^[AEIOUY]/i.test(label) ? `d’${label}` : `de ${label}`;
}

/** « d'ICON-D2 », « d'ICON-D2 et de GFS », « d'ICON-D2, de GFS et d'ECMWF IFS ». */
function fromModels(models: readonly ModelId[]): string {
  const names = models.map(fromModel);
  const last = names.at(-1);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${last}`;
}

/**
 * Le modele de chaque tranche de la nuit (une bascule se voit, avec son heure), puis, pour chaque modele
 * retenu qui n'avait pas la nebulosite, ceux qui l'ont donnee a sa place.
 */
export function nightModelText(clouds: NightClouds): string {
  const pieces = clouds.segments.map((segment, index) => {
    const next = clouds.segments[index + 1];
    const until = next === undefined ? clouds.end : next.start;
    return clouds.segments.length === 1
      ? MODEL_LABELS[segment.model]
      : `${MODEL_LABELS[segment.model]} de ${formatHour(segment.start)} à ${formatHour(until)}`;
  });
  const lead = clouds.segments.length === 1 ? 'Modèle' : 'Modèles';
  const retained = [...new Set(clouds.fills.map((fill) => fill.retained))];
  const fills = retained
    .map((model) => {
      const sources = clouds.fills
        .filter((fill) => fill.retained === model)
        .map((fill) => fill.source);
      return ` ${MODEL_LABELS[model]} n’a pas la nébulosité pour ces heures : elle vient ${fromModels(sources)}.`;
    })
    .join('');
  return `${lead} : ${pieces.join(', puis ')}.${fills}`;
}
