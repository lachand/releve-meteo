import { useCallback, useMemo, useState } from 'react';
import {
  readQuickObservations,
  writeQuickObservations,
} from '../../data/cache/quickObservationsStore';
import { removeObservation, upsertObservation } from '../../domain/quickObservation';
import type { QuickObservation } from '../../domain/quickObservation';

export interface QuickObservationsApi {
  readonly observations: readonly QuickObservation[];
  /** Ajoute l'observation, ou remplace celle du meme lieu et de la meme heure. */
  readonly save: (observation: QuickObservation) => void;
  readonly remove: (id: string) => void;
}

/**
 * Vos observations rapides : lues une fois, ecrites a chaque changement. L'objet rendu est le MEME d'un
 * rendu a l'autre tant que la liste ne change pas : un objet neuf a chaque rendu relancerait les effets
 * qui en dependent (voir la boucle de rendu de useForecastDrift). Chaque ecriture part du magasin, pas
 * de l'etat du composant : deux ecrans qui notent ne s'ecrasent pas.
 */
export function useQuickObservations(): QuickObservationsApi {
  const [observations, setObservations] =
    useState<readonly QuickObservation[]>(readQuickObservations);
  const commit = useCallback((next: readonly QuickObservation[]) => {
    writeQuickObservations(next);
    setObservations(next);
  }, []);
  const save = useCallback(
    (observation: QuickObservation) =>
      commit(upsertObservation(readQuickObservations(), observation)),
    [commit],
  );
  const remove = useCallback(
    (id: string) => commit(removeObservation(readQuickObservations(), id)),
    [commit],
  );
  return useMemo(() => ({ observations, save, remove }), [observations, save, remove]);
}
