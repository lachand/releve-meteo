import { useId, useMemo } from 'react';
import { OBSERVED_NATURES, summarizeObservations } from '../../domain/quickObservation';
import type { Place } from '../../domain/types';
import type { QuickObservationsApi } from '../hooks/useQuickObservations';
import { MODEL_LABELS } from '../modelLabels';
import {
  NATURE_COLUMNS,
  observationLine,
  summaryHeadline,
  tallyCell,
  verdictsLine,
} from '../quickObservationPresentation';
import styles from './QuickObservationsPanel.module.css';

interface QuickObservationsPanelProps {
  readonly place: Place;
  readonly store: QuickObservationsApi;
}

/** Observations montrees dans la liste, au plus. */
const SHOWN = 10;

/**
 * Vos observations rapides face aux modeles : « vu par vous » (observe) contre ce que chaque modele
 * prevoyait pour cette heure (prevu). Rien n'est conclu avant 8 observations ; un modele sans valeur
 * lisible ce jour-la est « non noté », compte a part.
 */
export function QuickObservationsPanel({ place, store }: QuickObservationsPanelProps) {
  const id = useId().replace(/:/g, '');
  const summary = useMemo(
    () => summarizeObservations(store.observations, place.id),
    [store.observations, place.id],
  );
  const mine = useMemo(
    () => store.observations.filter((observation) => observation.placeId === place.id),
    [store.observations, place.id],
  );
  const captionId = `${id}-legende`;

  return (
    <div className={styles.panel}>
      <p className={styles.headline}>{summaryHeadline(summary)}</p>

      {summary.models.length > 0 && (
        <>
          <p id={captionId} className={styles.caption}>
            Combien de fois chaque modèle avait raison, sur ce que vous avez vu (observé), d’après
            ce qu’il prévoyait pour cette heure (prévu).
          </p>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
          <div className={styles.scroller} role="region" aria-labelledby={captionId} tabIndex={0}>
            <table className={styles.table} aria-labelledby={captionId}>
              <thead>
                <tr>
                  <th scope="col">Modèle</th>
                  {OBSERVED_NATURES.map((nature) => (
                    <th key={nature} scope="col">
                      {NATURE_COLUMNS[nature]}
                    </th>
                  ))}
                  <th scope="col">Non noté</th>
                </tr>
              </thead>
              <tbody>
                {summary.models.map((tally) => (
                  <tr key={tally.model}>
                    <th scope="row">{MODEL_LABELS[tally.model]}</th>
                    {OBSERVED_NATURES.map((nature) => (
                      <td key={nature} data-donnee>
                        {tallyCell(tally.byNature[nature])}
                      </td>
                    ))}
                    <td data-donnee>{tally.notNoted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.muted}>
            « Non noté » : le modèle n’avait pas de valeur lisible pour cette heure, ce n’est ni
            juste ni faux. Un modèle qui annonce toujours « sec » a raison chaque fois qu’il fait
            sec : ce sont les colonnes « Pluie », « Brouillard » et « Neige » qui disent s’il voit
            venir ce qui arrive.
          </p>
        </>
      )}

      {mine.length > 0 && (
        <ul className={styles.list} aria-label="Vos dernières observations">
          {mine.slice(0, SHOWN).map((observation) => (
            <li key={observation.id} className={styles.item}>
              <div className={styles.itemText}>
                <p className={styles.itemLine}>{observationLine(observation)}</p>
                <p className={styles.itemModels}>{verdictsLine(observation)}</p>
              </div>
              <button
                type="button"
                className={styles.remove}
                onClick={() => store.remove(observation.id)}
                aria-label={`Supprimer l’observation du ${observationLine(observation)}`}
              >
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className={styles.muted}>
        Gardé sur cet appareil et dans la sauvegarde. Chaque geste fige ce que les modèles disaient
        de l’heure de « Maintenant » : cela ne se relit pas après coup. Un geste dans la même heure
        remplace le précédent.
      </p>
    </div>
  );
}
