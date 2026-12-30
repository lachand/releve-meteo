import { VERIFICATION_WINDOW_DAYS } from '../data/clients/verification';
import type { VerificationReport } from '../data/clients/verification';
import type { StationReport } from '../data/repository';
import type { CalibrationSummary } from '../domain/calibration';
import { MODEL_ORDER } from '../domain/models';
import type { SelectionAudit } from '../domain/selectionAudit';
import type { StationCheck } from '../domain/stationCheck';
import type { ModelId } from '../domain/types';
import type { YesterdayReview } from '../domain/yesterdayReview';
import type { BilanContent } from './bilanLayout';
import { calibrationVerdict } from './calibrationPresentation';
import {
  formatCompact,
  formatDuration,
  formatHour,
  formatInteger,
  formatOneDecimal,
  formatSignedOneDecimal,
} from './format';
import type { DatasetState } from './hooks/useDataset';
import { MODEL_LABELS } from './modelLabels';
import { AUDIT_EMPTY_SENTENCE, auditVerdict } from './selectionAuditPresentation';
import {
  STATION_ERROR,
  STATION_LOADING,
  STATION_STALE_CAVEAT,
  noReadingSentence,
  noStationSentence,
} from './stationSentences';
import { yesterdayHeadline } from './yesterdayPresentation';

/*
 * « La fiabilite en un coup d'oeil » : cinq phrases, une par question que l'on se pose sur un lieu.
 * Chacune met face a face une prevision et une mesure, dans ses mots (« mesure », « prevu »,
 * « annonce », « estimee ») : la provenance se lit, elle ne se devine pas. Aucune note globale :
 * additionner des choses qui ne se mesurent pas pareil donnerait un chiffre qui ne dit rien.
 * Une ligne sans donnees dit pourquoi, et ne dit jamais « tout va bien ».
 */

const NBSP = '\u00a0';

export type GlanceKey = 'station' | 'verification' | 'yesterday' | 'confidence' | 'selection';

/** `ready` : la ligne dit quelque chose ; `collecting` : elle attend des donnees ; `unavailable` : elle n'en aura pas. */
export type GlanceStatus = 'ready' | 'collecting' | 'unavailable';

export interface GlanceItem {
  readonly key: GlanceKey;
  /** Intitule court de la ligne. */
  readonly label: string;
  readonly status: GlanceStatus;
  readonly text: string;
  /** Feuillet de Fiabilite qui detaille la ligne (voir `reliabilitySections` et `sectionNav`). */
  readonly sectionId: string;
}

export interface GlanceInput {
  readonly station: {
    readonly state: DatasetState<StationReport>;
    readonly check: StationCheck | null;
    readonly activeModel: ModelId | null;
  };
  readonly verification: DatasetState<VerificationReport>;
  readonly yesterday: YesterdayReview | null;
  /** undefined : en lecture ; null : aucun jour verifie sur cet appareil. */
  readonly calibration: CalibrationSummary | null | undefined;
  /** undefined : en lecture ; null : aucun jour commun au journal et a la confiance verifiee. */
  readonly audit: SelectionAudit | null | undefined;
}

/** Ce que chaque ligne met face a face : dit sous le coup d'oeil, repris dans le bilan partage. */
export const GLANCE_CAPTION =
  'Chaque ligne met face à face ce que les modèles avaient prévu et ce que la station a mesuré.';

function collecting(base: Omit<GlanceItem, 'status' | 'text'>, text: string): GlanceItem {
  return { ...base, status: 'collecting', text };
}

function stationItem({ state, check, activeModel }: GlanceInput['station']): GlanceItem {
  const base = { key: 'station', label: 'Dernier relevé', sectionId: 'controle' } as const;
  switch (state.status) {
    case 'idle':
    case 'loading':
      return collecting(base, STATION_LOADING);
    case 'error':
      return { ...base, status: 'unavailable', text: STATION_ERROR };
    case 'ready': {
      const { match } = state.value;
      if (match === null) {
        return { ...base, status: 'unavailable', text: noStationSentence() };
      }
      if (check === null) {
        return collecting(base, noReadingSentence(match.station.name));
      }
      const measured = `Mesuré à ${match.station.name} à ${formatHour(check.latest.time)} : ${formatCompact(check.latest.temperature.value)}${NBSP}°C (il y a ${formatDuration(check.ageMinutes)}).`;
      const gap = check.gaps.find((candidate) => candidate.model === activeModel);
      let comparison: string;
      if (activeModel === null) {
        comparison = 'Aucun modèle n’est retenu à cette heure : pas d’écart.';
      } else if (gap !== undefined && gap.temperature !== null && gap.gap !== null) {
        // Meme verbe que la ligne de « Maintenant » : la valeur du modele est sa derniere sortie pour
        // cette heure, pas une prevision emise la veille.
        comparison = `${MODEL_LABELS[activeModel]} donnait ${formatOneDecimal(gap.temperature)}${NBSP}°C au même endroit à la même heure (écart ${formatSignedOneDecimal(gap.gap)}${NBSP}°C).`;
      } else {
        comparison = 'Le modèle retenu n’a pas de valeur au point de la station à cette heure.';
      }
      const caveat = check.stale ? ` ${STATION_STALE_CAVEAT}` : '';
      return { ...base, status: 'ready', text: `${measured} ${comparison}${caveat}` };
    }
  }
}

function verificationItem(state: DatasetState<VerificationReport>): GlanceItem {
  const base = {
    key: 'verification',
    label: 'Qui a vu juste',
    sectionId: 'qui-a-vu-juste',
  } as const;
  switch (state.status) {
    case 'idle':
    case 'loading':
      return collecting(base, 'Lecture de la vérification locale…');
    case 'error':
      return { ...base, status: 'unavailable', text: 'Vérification indisponible pour l’instant.' };
    case 'ready': {
      // La temperature prevue la veille : la seule grandeur que le coup d'oeil classe.
      const scored = state.value.verifications.flatMap((verification) =>
        verification.variable === 'temperature' &&
        verification.leadDays === 1 &&
        verification.status === 'ready' &&
        verification.stats !== null
          ? [
              {
                model: verification.model,
                mae: verification.stats.mae,
                reference: verification.reference,
              },
            ]
          : [],
      );
      const best = scored.reduce<(typeof scored)[number] | null>(
        (leader, candidate) =>
          leader === null ||
          candidate.mae < leader.mae ||
          (candidate.mae === leader.mae &&
            MODEL_ORDER.indexOf(candidate.model) < MODEL_ORDER.indexOf(leader.model))
            ? candidate
            : leader,
        null,
      );
      if (best === null) {
        return collecting(
          base,
          'Pas encore assez de mesures appariées pour classer les modèles sur la température prévue la veille.',
        );
      }
      // Deux erreurs ne se comparent que face a la meme reference : mesure, ou reanalyse estimee.
      const peers = scored
        .filter((candidate) => candidate.reference === best.reference && candidate !== best)
        .sort(
          (a, b) => a.mae - b.mae || MODEL_ORDER.indexOf(a.model) - MODEL_ORDER.indexOf(b.model),
        );
      const runnerUp = peers[0];
      const verdict = runnerUp === undefined ? 'a été le seul modèle noté' : 'a été le plus juste';
      const against =
        best.reference === 'observed'
          ? 'face aux mesures de la station'
          : 'face à la réanalyse ERA5 (estimée, pas une mesure)';
      const ahead =
        runnerUp === undefined
          ? ''
          : `, devant ${MODEL_LABELS[runnerUp.model]} (${formatOneDecimal(runnerUp.mae)}${NBSP}°C)`;
      return {
        ...base,
        status: 'ready',
        text: `Sur les ${VERIFICATION_WINDOW_DAYS} derniers jours, ${MODEL_LABELS[best.model]} ${verdict} pour la température prévue la veille : ${formatOneDecimal(best.mae)}${NBSP}°C d’erreur moyenne ${against}${ahead}.`,
      };
    }
  }
}

function yesterdayItem(
  review: YesterdayReview | null,
  station: DatasetState<StationReport>,
): GlanceItem {
  const base = { key: 'yesterday', label: 'Hier', sectionId: 'hier' } as const;
  if (review === null) {
    const waiting = station.status === 'idle' || station.status === 'loading';
    return collecting(
      base,
      waiting
        ? 'Lecture du bilan d’hier…'
        : 'Pas encore de bilan d’hier : il faut les mesures de la station et la prévision gardée la veille.',
    );
  }
  const name = station.status === 'ready' ? station.value.match?.station.name : undefined;
  // L'intitule de la ligne dit deja « Hier » : la phrase ne le repete pas (« Hier : Hier, dimanche... »).
  const text = yesterdayHeadline(review, name ?? 'la station').replace(
    /^Hier, (.)/u,
    (_, first: string) => first.toUpperCase(),
  );
  return { ...base, status: 'ready', text };
}

function confidenceItem(summary: CalibrationSummary | null | undefined): GlanceItem {
  const base = { key: 'confidence', label: 'Confiance annoncée', sectionId: 'confiance' } as const;
  if (summary === undefined) {
    return collecting(base, 'Lecture de la confiance vérifiée…');
  }
  if (summary === null) {
    return collecting(
      base,
      'Pas encore de jour vérifié : ouvrez ce lieu un jour, une station mesure le lendemain.',
    );
  }
  const days = `${formatInteger(summary.days)}${NBSP}${summary.days > 1 ? 'jours vérifiés' : 'jour vérifié'}`;
  return {
    ...base,
    // Pas de conclusion avant assez de jours : la ligne attend, elle n'est ni donnee pour acquise ni partagee.
    status: summary.graded === null ? 'collecting' : 'ready',
    text: `${days} (annoncé la veille, mesuré par la station) : ${calibrationVerdict(summary)}`,
  };
}

function selectionItem(audit: SelectionAudit | null | undefined): GlanceItem {
  const base = { key: 'selection', label: 'Choix du modèle', sectionId: 'choix' } as const;
  if (audit === undefined) {
    return collecting(base, 'Lecture de l’audit du choix…');
  }
  if (audit === null) {
    return collecting(base, AUDIT_EMPTY_SENTENCE);
  }
  if (!audit.conclusive) {
    return collecting(base, auditVerdict(audit));
  }
  return {
    ...base,
    status: 'ready',
    text: `Le modèle retenu a été le plus proche de la mesure ${formatInteger(audit.closest)}${NBSP}jours sur ${formatInteger(audit.compared)} (écart moyen avec le meilleur après coup : ${formatOneDecimal(audit.meanGap)}${NBSP}°C).`,
  };
}

/** Les cinq lignes, toujours dans le meme ordre et toujours presentes : la mise en page ne bouge pas. */
export function glanceItems(input: GlanceInput): readonly GlanceItem[] {
  return [
    stationItem(input.station),
    verificationItem(input.verification),
    yesterdayItem(input.yesterday, input.station.state),
    confidenceItem(input.calibration),
    selectionItem(input.audit),
  ];
}

interface GlanceShareInput {
  readonly placeName: string;
  readonly dateLabel: string;
  readonly items: readonly GlanceItem[];
  readonly url: string;
}

/** Une ligne en attente n'est pas partagee : elle ne dit rien. Le texte et l'image gardent les memes. */
function sayingItems(items: readonly GlanceItem[]): readonly GlanceItem[] {
  return items.filter((item) => item.status === 'ready');
}

/**
 * Le bilan en texte, a partager : le lieu, le jour, les lignes qui disent quelque chose (une ligne
 * en attente n'est pas partagee : elle ne dit rien) et l'adresse pour ouvrir le meme lieu.
 */
export function glanceShareText(input: GlanceShareInput): string {
  const lines = sayingItems(input.items).map((item) => `${item.label} : ${item.text}`);
  return [
    `Fiabilité à ${input.placeName}, ${input.dateLabel} (Relevé)`,
    '',
    ...lines,
    '',
    GLANCE_CAPTION,
    '',
    input.url,
  ].join('\n');
}

/**
 * Le bilan pour l'image : les memes lignes que le texte partage et la meme legende. La provenance
 * est deja dans les mots de chaque phrase (« mesure », « donnait », « annonce ») : l'image ne la perd pas.
 */
export function glanceBilanContent(input: GlanceShareInput): BilanContent {
  return {
    brand: 'Relevé',
    heading: `Fiabilité à ${input.placeName}`,
    dateLabel: input.dateLabel,
    items: sayingItems(input.items).map((item) => ({ label: item.label, text: item.text })),
    caption: GLANCE_CAPTION,
    url: input.url,
  };
}
