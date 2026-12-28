import type { VerificationReference } from '../data/clients/verification';
import { formatCompact, formatDayMonth, formatInteger } from './format';

/**
 * Contre quoi une grandeur est verifiee : les mesures d'une station (distance, denivele, periode) ou
 * la reanalyse ERA5, dite estimation. Partagee par le tableau des erreurs et par la comparaison aux
 * regles simples : les deux disent la meme reference de la meme maniere.
 */
export function referenceSentence(reference: VerificationReference): string {
  const period = `du ${formatDayMonth(reference.window.startDate)} au ${formatDayMonth(reference.window.endDate)}`;
  if (reference.provenance === 'observed' && reference.station !== null) {
    const { station, distanceKm, elevationDelta } = reference.station;
    const delta =
      elevationDelta === null
        ? 'altitude inconnue'
        : `${elevationDelta >= 0 ? '+' : '\u2212'}${formatInteger(Math.abs(elevationDelta))} m`;
    return `mesures de la station ${station.name} (${formatCompact(distanceKm)} km, ${delta}), ${period}`;
  }
  return `réanalyse ERA5, une estimation et non une mesure, ${period}`;
}

/**
 * Ce que la reanalyse fausse, dit chaque fois qu'elle sert de reference : ERA5 est produite par l'ECMWF
 * sur une maille lache, elle avantage donc ECMWF et penalise les modeles fins.
 */
export const REANALYSIS_CAVEAT =
  'ERA5 est produite par l’ECMWF sur une maille d’environ 30 km : elle avantage ECMWF et pénalise les modèles fins là où la ville ou le relief créent des effets locaux.';
