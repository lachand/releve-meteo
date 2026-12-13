import { useEffect, useState } from 'react';
import { loadCalibration } from '../../data/cache/calibrationStore';
import { loadJournal } from '../../data/cache/journalStore';
import type { CalibrationRecord } from '../../domain/calibration';
import type { JournalEntry } from '../../domain/journal';

/*
 * Les historiques gardes sur l'appareil, lus pour un lieu : le journal des previsions et les jours
 * de confiance verifiee. Rend null le temps de lire, jamais les donnees d'un autre lieu, et le
 * MEME objet d'un rendu a l'autre (un objet neuf a chaque rendu relancerait les effets qui en
 * dependent : voir la boucle de rendu de useForecastDrift). `refreshKey` relit sans repasser par
 * null : un nouveau bilan a pu etre enregistre, l'ancien reste affiche pendant la relecture.
 */
function useStoredList<T>(
  placeId: string,
  refreshKey: string,
  load: (placeId: string) => Promise<readonly T[]>,
): readonly T[] | null {
  const [loaded, setLoaded] = useState<{
    readonly placeId: string;
    readonly items: readonly T[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void load(placeId).then((items) => {
      if (!cancelled) {
        setLoaded({ placeId, items });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [placeId, refreshKey, load]);

  return loaded !== null && loaded.placeId === placeId ? loaded.items : null;
}

export function useJournal(placeId: string, refreshKey: string): readonly JournalEntry[] | null {
  return useStoredList(placeId, refreshKey, loadJournal);
}

export function useCalibration(
  placeId: string,
  refreshKey: string,
): readonly CalibrationRecord[] | null {
  return useStoredList(placeId, refreshKey, loadCalibration);
}
