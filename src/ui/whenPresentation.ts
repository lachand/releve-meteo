import type { Briefing } from '../domain/briefing';
import type { RainOutlookHour } from '../domain/ensemble';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import type { SwitchReason } from '../domain/modelSelection';
import type { LocalIsoHour, ModelId } from '../domain/types';
import type { WhenPick } from '../domain/whenPicks';
import { briefingSentence } from './briefingPresentation';
import { formatCompact, formatDayShort, formatHour, formatPercent, formatWeekday } from './format';
import { MODEL_LABELS } from './modelLabels';
import {
  precipitationReadingLabel,
  waterUnit,
  wetNoun,
  wetPartitive,
} from './precipitationPresentation';
import { switchSentence } from './selectionExplanation';

/*
 * « Quand ? » : ce que l'on lit pour une heure choisie dans les trois jours qui viennent. La reponse
 * est la phrase du bulletin (le modele nomme, l'ecart des autres chiffre, la confiance), dite pour
 * cette heure ; la bascule de modele depuis maintenant est dite avec sa raison, jamais lissee ; et
 * quand aucun modele ne couvre l'heure, on le dit sans aucune valeur.
 */

const NBSP = ' ';

/** « demain », « jeudi » : le jour avec les mots de tous les jours. */
export function whenDay(dayOffset: number, time: LocalIsoHour): string {
  if (dayOffset === 0) {
    return 'aujourd’hui';
  }
  if (dayOffset === 1) {
    return 'demain';
  }
  if (dayOffset === 2) {
    return 'après-demain';
  }
  return formatWeekday(time.slice(0, 10));
}

/** « demain 14h », « jeudi 20h » : le jour avec les mots de tous les jours, puis l'heure du mur. */
export function whenPhrase(dayOffset: number, time: LocalIsoHour): string {
  return `${whenDay(dayOffset, time)} ${formatHour(time)}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const TODAY_WORDS: Readonly<Record<WhenPick['hour'], string>> = {
  8: 'Ce matin',
  14: 'Cet après-midi',
  20: 'Ce soir',
};

/** Libelle d'une pastille : « Ce soir 20h », « Demain 08h », « Jeudi 14h ». */
export function whenChipLabel(pick: WhenPick, time: LocalIsoHour): string {
  return pick.dayOffset === 0
    ? `${TODAY_WORDS[pick.hour]} ${formatHour(time)}`
    : capitalised(whenPhrase(pick.dayOffset, time));
}

/** Une bascule de modele entre maintenant et l'heure demandee. */
export interface WhenSwitch {
  readonly time: LocalIsoHour;
  readonly reason: SwitchReason;
}

export interface WhenAnswerInput {
  readonly time: LocalIsoHour;
  readonly dayOffset: number;
  /** La pastille qui propose cette heure, s'il y en a une : l'en-tete reprend alors ses mots. */
  readonly pick: WhenPick | null;
  /** Point de la cascade a cette heure ; null quand aucun modele ne la couvre. */
  readonly point: { readonly model: ModelId } | null;
  /** Bulletin a cette heure ; null sans point ou sans temperature du modele retenu. */
  readonly briefing: Briefing | null;
  /** Modele retenu maintenant ; null sans heure courante. */
  readonly nowModel: ModelId | null;
  /** Bascules entre maintenant et cette heure, dans l'ordre. */
  readonly switches: readonly WhenSwitch[];
  /** Pluie de l'ensemble a cette heure : undefined sans ensemble, null sans entree pour cette heure. */
  readonly rain: RainOutlookHour | null | undefined;
  /**
   * Ce que la prevision de cette heure annonce. Les scenarios de l'ensemble comptent l'eau tombee sans dire
   * sa phase : la phrase dit « pluie » tant que l'heure est de la pluie ou du sec (et sans phase donnee), et
   * « précipitations » en mm d'eau quand elle annonce de la neige, un melange ou une phase inconnue.
   */
  readonly phase?: PrecipitationPhase;
}

export interface WhenAnswer {
  /** « Demain 14h » : l'heure demandee, en tete de la reponse. */
  readonly lead: string;
  /** La phrase du bulletin, ou l'absence de couverture dite sans valeur. */
  readonly sentence: string;
  /** Faux quand il n'y a pas de prevision a cette heure. */
  readonly covered: boolean;
  /** Dite quand le modele retenu a cette heure n'est plus celui d'aujourd'hui. */
  readonly transition: { readonly headline: string; readonly steps: readonly string[] } | null;
  /** La pluie probable d'apres l'ensemble, ou null si l'ensemble n'est pas la. */
  readonly rain: string | null;
}

function rainSentence(
  rain: RainOutlookHour | null | undefined,
  phase: PrecipitationPhase,
): string | null {
  if (rain === undefined) {
    return null;
  }
  const label = precipitationReadingLabel(phase);
  const unit = waterUnit([phase]);
  // Une heure sans scenario n'est pas une heure seche : l'absence est dite, jamais comptee 0 %.
  if (rain === null || rain.probability === null || rain.memberCount === 0) {
    return `${label} : pas de scénario d’ensemble pour cette heure.`;
  }
  const members = `${rain.memberCount}${NBSP}scénarios`;
  const threshold = `(0,1${NBSP}${unit} ou plus)`;
  if (rain.probability === 0) {
    return `${label}${NBSP}: aucun des ${members} de l’ensemble n’annonce de ${wetNoun(phase)} ${threshold}.`;
  }
  const head = `${label}${NBSP}: ${formatPercent(rain.probability)} des ${members} de l’ensemble annoncent ${wetPartitive(phase)} ${threshold}`;
  return rain.p90 !== null && rain.p90 > 0
    ? `${head}, et 1 sur 10 atteint ${formatCompact(rain.p90)}${NBSP}${unit} ou plus.`
    : `${head}.`;
}

export function whenAnswer(input: WhenAnswerInput): WhenAnswer {
  const lead =
    input.pick === null
      ? capitalised(whenPhrase(input.dayOffset, input.time))
      : whenChipLabel(input.pick, input.time);
  let sentence: string;
  if (input.briefing !== null) {
    sentence = briefingSentence(input.briefing);
  } else if (input.point === null) {
    sentence = `Aucun modèle ne couvre cette heure${NBSP}: pas de prévision.`;
  } else {
    sentence = `${MODEL_LABELS[input.point.model]} n’a pas de température pour cette heure${NBSP}: pas de prévision.`;
  }
  const transition =
    input.point !== null && input.nowModel !== null && input.point.model !== input.nowModel
      ? {
          headline: `À cette heure, ce n’est plus ${MODEL_LABELS[input.nowModel]} qui est retenu, mais ${MODEL_LABELS[input.point.model]}.`,
          steps: input.switches.map(
            (step) =>
              `${formatDayShort(step.time.slice(0, 10))} ${formatHour(step.time)}${NBSP}: ${switchSentence(step.reason)}`,
          ),
        }
      : null;
  return {
    lead,
    sentence,
    covered: input.briefing !== null,
    transition,
    rain: rainSentence(input.rain, input.phase ?? 'dry'),
  };
}
