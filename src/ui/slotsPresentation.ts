import type { Slot, SlotAgreement, SlotSearch } from '../domain/slots';
import { SLOTS } from '../domain/slots';
import { calendarDaysBetween } from '../domain/time';
import type { LocalIsoHour, ModelId, Preferences, SlotThresholds } from '../domain/types';
import { hoursPhrase } from './alertPresentation';
import { formatCompact, formatHour, formatInteger } from './format';
import { MODEL_LABELS } from './modelLabels';
import { waterUnit } from './precipitationPresentation';
import { whenDay, whenPhrase } from './whenPresentation';
import { convertWindSpeed, windUnitLabel } from './windUnit';

/*
 * « Quand ? » avec les seuils de l'utilisateur : les phrases. Rien n'est un verdict : on dit ce que le
 * modele nomme prevoit pour les heures qui respectent ce que l'utilisateur a ecrit, on ne dit jamais que
 * c'est bien, ideal ou conseille. Une valeur absente s'ecrit par un tiret, jamais 0.
 */

type WindUnit = Preferences['units']['wind'];

const NBSP = '\u00a0';

/** Jusqu'a deux decimales : un seuil de 0,25 mm ne devient pas 0,3. */
const upToTwoDecimals = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

function millimetres(value: number): string {
  return upToTwoDecimals.format(value);
}

/** Temperature a une decimale au plus, signe moins typographique. */
function degrees(value: number): string {
  return value < 0 ? `\u2212${formatCompact(Math.abs(value))}` : formatCompact(value);
}

/** Les seuils ecrits, en toutes lettres, tels que la recherche les lit. */
export function thresholdsSentence(thresholds: SlotThresholds, windUnit: WindUnit): string {
  const parts: string[] = [];
  if (thresholds.rainMaxMm !== null) {
    parts.push(
      thresholds.rainMaxMm === 0
        ? 'aucune pluie'
        : `pluie d’au plus ${millimetres(thresholds.rainMaxMm)}${NBSP}mm par heure`,
    );
  }
  if (thresholds.gustMaxKmh !== null) {
    parts.push(
      `rafales d’au plus ${formatInteger(convertWindSpeed(thresholds.gustMaxKmh, windUnit))}${NBSP}${windUnitLabel(windUnit)}`,
    );
  }
  const { tempMinC, tempMaxC } = thresholds;
  if (tempMinC !== null && tempMaxC !== null) {
    parts.push(`température de ${degrees(tempMinC)} à ${degrees(tempMaxC)}${NBSP}°C`);
  } else if (tempMinC !== null) {
    parts.push(`température d’au moins ${degrees(tempMinC)}${NBSP}°C`);
  } else if (tempMaxC !== null) {
    parts.push(`température d’au plus ${degrees(tempMaxC)}${NBSP}°C`);
  }
  if (parts.length === 0) {
    return 'Aucun seuil de pluie, de rafales ou de température écrit.';
  }
  if (thresholds.hours !== null) {
    parts.push(hoursPhrase(thresholds.hours));
  }
  return `Vos seuils : ${parts.join(', ')}.`;
}

/** La phrase de tete des resultats : « selon vos seuils », jamais un verdict. */
export function slotsHeadline(search: SlotSearch): string {
  if (search.status === 'unset') {
    return 'Écrivez au moins un seuil de pluie, de rafales ou de température : les créneaux apparaîtront ici.';
  }
  if (search.status === 'unavailable') {
    return 'Pas de prévision exploitable pour chercher des créneaux, pour le moment.';
  }
  const horizon = `dans les ${search.horizonHours}${NBSP}prochaines heures`;
  const count = search.slots.length;
  if (count === 0) {
    return `Selon vos seuils, aucun créneau d’au moins ${SLOTS.minHours} heures ${horizon}.`;
  }
  return count === 1
    ? `Selon vos seuils, un créneau ${horizon}.`
    : `Selon vos seuils, ${count} créneaux ${horizon}.`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** « Aujourd’hui, de 11h à 18h (7 heures) » ; sur deux jours : « Demain 22h jusqu’à après-demain 06h (8 heures) ». */
export function slotTitle(slot: Slot, nowTime: LocalIsoHour): string {
  const length = `${slot.hours}${NBSP}heures`;
  const startOffset = calendarDaysBetween(nowTime, slot.start);
  if (slot.start.slice(0, 10) === slot.last.slice(0, 10)) {
    const day = capitalised(whenDay(startOffset, slot.start));
    return `${day}, de ${formatHour(slot.start)} à ${formatHour(slot.end)} (${length})`;
  }
  const endOffset = calendarDaysBetween(nowTime, slot.end);
  return `${capitalised(whenPhrase(startOffset, slot.start))} jusqu’à ${whenPhrase(endOffset, slot.end)} (${length})`;
}

function modelList(models: readonly ModelId[]): string {
  const names = models.map((model) => MODEL_LABELS[model]);
  const last = names.at(-1);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${last}`;
}

/** Le modele de chaque morceau du creneau : une bascule se voit, avec l'heure ou elle a lieu. */
export function slotModelText(slot: Slot): string {
  const pieces = slot.segments.map((segment, index) => {
    const next = slot.segments[index + 1];
    const until = next === undefined ? slot.end : next.start;
    return slot.segments.length === 1
      ? MODEL_LABELS[segment.model]
      : `${MODEL_LABELS[segment.model]} de ${formatHour(segment.start)} à ${formatHour(until)}`;
  });
  const lead = slot.segments.length === 1 ? 'Modèle' : 'Modèles';
  const filled =
    slot.filledBy.length === 0
      ? ''
      : ` Valeurs complétées par ${modelList(slot.filledBy)} : le modèle retenu ne les donnait pas à certaines de ces heures.`;
  return `${lead} : ${pieces.join(', puis ')}.${filled}`;
}

/** Une valeur prevue du creneau, avec de quoi la retrouver (`key`) et sa provenance (toujours prevue). */
export interface SlotValueCell {
  readonly key: 'rain' | 'gust' | 'temperature';
  readonly label: string;
  readonly text: string;
}

/** Les valeurs extremes du creneau pour les grandeurs qui ont un seuil, rafales dans l'unite choisie. */
export function slotValueCells(slot: Slot, windUnit: WindUnit): readonly SlotValueCell[] {
  const { rainMaxMm, rainPhase, gustMaxKmh, tempMinC, tempMaxC } = slot.values;
  const cells: SlotValueCell[] = [];
  if (rainMaxMm !== null) {
    // Les millimetres sont de l'eau tombee, neige comprise : « pluie » et « mm » tant que le creneau n'annonce
    // que de la pluie (ou du sec), « precipitations » et « mm d'eau » des qu'il annonce de la neige ou ne le dit pas.
    const unit = waterUnit([rainPhase ?? 'dry']);
    cells.push({
      key: 'rain',
      label: unit === 'mm' ? 'Pluie prévue' : 'Précipitations prévues',
      text: `au plus ${millimetres(rainMaxMm)}${NBSP}${unit} par heure`,
    });
  }
  if (gustMaxKmh !== null) {
    cells.push({
      key: 'gust',
      label: 'Rafales prévues',
      text: `au plus ${formatInteger(convertWindSpeed(gustMaxKmh, windUnit))}${NBSP}${windUnitLabel(windUnit)}`,
    });
  }
  if (tempMinC !== null && tempMaxC !== null) {
    cells.push({
      key: 'temperature',
      label: 'Température prévue',
      text:
        degrees(tempMinC) === degrees(tempMaxC)
          ? `${degrees(tempMinC)}${NBSP}°C`
          : `de ${degrees(tempMinC)} à ${degrees(tempMaxC)}${NBSP}°C`,
    });
  }
  return cells;
}

/** Ce qu'on sait de l'ensemble ECMWF pour le creneau : sa part d'accord, ou pourquoi il n'y en a pas. */
export type EnsembleStatus = 'ready' | 'loading' | 'unavailable';

/** L'etat de lecture de l'ensemble, dit pour la phrase : une erreur n'est pas une attente. */
export function ensembleStatusOf(state: 'idle' | 'loading' | 'ready' | 'error'): EnsembleStatus {
  if (state === 'ready') {
    return 'ready';
  }
  return state === 'error' ? 'unavailable' : 'loading';
}

function membersWord(count: number): string {
  return count < 2 ? 'membre' : 'membres';
}

export function agreementText(agreement: SlotAgreement | null, ensemble: EnsembleStatus): string {
  if (agreement !== null) {
    const skipped = agreement.total - agreement.members;
    const note =
      skipped === 0
        ? ''
        : skipped === 1
          ? ' 1 membre sans toutes les valeurs n’est pas compté.'
          : ` ${skipped} membres sans toutes les valeurs ne sont pas comptés.`;
    return `Ensemble ECMWF : ${agreement.agree} ${membersWord(agreement.agree)} sur ${agreement.members} respectent aussi vos seuils sur tout le créneau.${note}`;
  }
  if (ensemble === 'loading') {
    return 'Ensemble ECMWF : lecture en cours, la part des membres d’accord viendra.';
  }
  if (ensemble === 'unavailable') {
    return 'Ensemble ECMWF indisponible : aucune part de membres d’accord n’est donnée.';
  }
  return 'Ensemble ECMWF : part non calculable pour ce créneau (trop peu de membres avec toutes les valeurs, ou heures hors de sa prévision).';
}
