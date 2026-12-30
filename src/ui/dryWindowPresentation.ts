import { DRY_WINDOW } from '../domain/dryWindow';
import type { DryWindow } from '../domain/dryWindow';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { formatHour } from './format';
import { MODEL_LABELS } from './modelLabels';
import { wetNoun } from './precipitationPresentation';

/*
 * Phrase du meilleur creneau sec : les heures, la duree, et le modele qui les fournit. Le seuil « sec » compte
 * l'eau tombee, neige comprise : quand la journee annonce de la neige, un melange ou une phase inconnue, le
 * texte dit « précipitations » plutot que « pluie » (la phase est celle des heures de jour qui restent).
 */

/** Le titre de la section : « Sortir sans pluie », ou « Sortir sans précipitations » quand il neige. */
export function dryWindowTitle(phase: PrecipitationPhase = 'dry'): string {
  return `Sortir sans ${wetNoun(phase)}`;
}

export function dryWindowSentence(window: DryWindow, phase: PrecipitationPhase = 'dry'): string {
  if (window.status === 'none') {
    return `Pas de créneau sec de ${DRY_WINDOW.minHours} heures d’ici ce soir : ${wetNoun(phase)} ou rafales.`;
  }
  const by = `selon ${window.models.map((model) => MODEL_LABELS[model]).join(', puis ')}`;
  const span = `de ${formatHour(window.start)} à ${formatHour(window.end)}`;
  return window.status === 'all-day'
    ? `Sec jusqu’à la nuit, ${span}, ${by}.`
    : `Meilleur créneau sec : ${span} (${window.hours} h), ${by}.`;
}
