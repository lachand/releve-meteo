import { useState } from 'react';
import { OBSERVED_NATURES, makeObservation } from '../../domain/quickObservation';
import type { ObservedNature, QuickObservation } from '../../domain/quickObservation';
import type { ForecastBundle } from '../../domain/types';
import type { QuickObservationsApi } from '../hooks/useQuickObservations';
import { NATURE_BUTTONS, savedSentence } from '../quickObservationPresentation';
import styles from './QuickObservationBar.module.css';

interface QuickObservationBarProps {
  readonly bundle: ForecastBundle;
  /** Index de l'heure de « Maintenant » : celle dont on fige ce que disait chaque modele. */
  readonly nowIndex: number;
  readonly now: Date;
  readonly store: QuickObservationsApi;
}

/**
 * Un geste pour dire ce que vous voyez dehors : il pleut, sec, brouillard, neige. Ce que chaque
 * modele disait de cette heure est fige a l'instant du geste (domain/quickObservation.ts), et la
 * confirmation le dit tout de suite. « Annuler » retire le geste : on ne se trompe pas pour de bon.
 */
export function QuickObservationBar({ bundle, nowIndex, now, store }: QuickObservationBarProps) {
  const [last, setLast] = useState<QuickObservation | null>(null);

  const note = (nature: ObservedNature) => {
    const observation = makeObservation({ bundle, nowIndex, nature, now });
    if (observation === null) {
      return;
    }
    store.save(observation);
    setLast(observation);
  };

  const undo = () => {
    if (last === null) {
      return;
    }
    store.remove(last.id);
    setLast(null);
  };

  return (
    <div className={styles.bar}>
      <p className={styles.hint}>
        Notez ce que vous voyez dehors : Relevé garde ce que chaque modèle prévoyait pour cette
        heure, et s’en sert pour juger les modèles chez vous.
      </p>
      <div role="group" aria-label="Ce que vous voyez dehors" className={styles.buttons}>
        {OBSERVED_NATURES.map((nature) => (
          <button key={nature} type="button" className={styles.button} onClick={() => note(nature)}>
            {NATURE_BUTTONS[nature]}
          </button>
        ))}
      </div>
      <div className={styles.feedback}>
        <p role="status" className={styles.saved}>
          {last === null ? '' : savedSentence(last)}
        </p>
        {last !== null && (
          <button type="button" className={styles.undo} onClick={undo}>
            Annuler
          </button>
        )}
      </div>
    </div>
  );
}
