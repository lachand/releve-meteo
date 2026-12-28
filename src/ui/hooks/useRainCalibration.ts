import { useEffect, useRef, useState } from 'react';
import { recordRainAnnouncements } from '../../data/cache/rainCalibrationStore';
import { settleRainWithReanalysis } from '../../data/repository';
import type { AnnouncedDay } from '../../domain/rainCalibration';
import type { Place } from '../../domain/types';

/** L'ensemble lu, tel que l'application l'a : les jours annonces et l'heure de lecture. */
export interface RainEnsemble {
  readonly fetchedAt: number;
  readonly days: readonly AnnouncedDay[];
}

/**
 * Tient le bilan des probabilites de pluie annoncees : garde sur l'appareil
 * ce que l'ensemble annonce a chaque lecture (une fois par lieu et par lecture),
 * puis demande une fois par lieu a la reanalyse de trancher les jours que la
 * station n'a pas pu trancher. Rend une revision qui change quand le contenu
 * du bilan a pu changer : le bilan deja ouvert se relit.
 *
 * `fetchedAt` est l'instant de la lecture de l'ensemble : un ensemble relu du
 * cache hors ligne garde sa vraie heure, donc ne passe pas pour une annonce neuve.
 *
 * `stationReadFor` est l'identifiant du lieu dont la station vient d'etre lue
 * (ou dont la lecture a echoue), null tant qu'elle se charge : la station
 * tranche les jours qu'elle a mesures (observe), la reanalyse seulement les
 * autres (estime). Sans cette attente, la reanalyse, petite et rapide, gagnerait
 * la course et etiqueterait « estime » un jour que la station pouvait mesurer.
 */
export function useRainCalibration(input: {
  readonly place: Place | null;
  readonly ensemble: RainEnsemble | null;
  readonly stationReadFor: string | null;
}): string {
  const [revision, setRevision] = useState(0);
  const placeId = input.place?.id ?? null;
  const stationReadFor = input.stationReadFor;
  const placeRef = useRef(input.place);
  // Le lieu dont la reanalyse a deja ete demandee : une relecture de la station ne la redemande pas.
  const askedFor = useRef<string | null>(null);
  const daysRef = useRef(input.ensemble?.days ?? null);
  const ensembleAt = input.ensemble?.fetchedAt ?? null;

  // Les jours et le lieu sont lus dans des references : l'appelant les reconstruit a chaque rendu, et
  // chaque ecriture ci-dessous change l'etat, donc relance un rendu. Dependre de leur identite bouclait
  // sans fin (voir useForecastDrift) ; seuls le lieu et l'heure de lecture identifient une annonce.
  // Declare avant les effets qui s'en servent : les effets d'un meme rendu se suivent dans l'ordre.
  useEffect(() => {
    placeRef.current = input.place;
    daysRef.current = input.ensemble?.days ?? null;
  });

  useEffect(() => {
    const days = daysRef.current;
    if (placeId === null || ensembleAt === null || days === null) {
      return;
    }
    let cancelled = false;
    void recordRainAnnouncements(placeId, days, ensembleAt, new Date()).then(() => {
      if (!cancelled) {
        setRevision((value) => value + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [placeId, ensembleAt]);

  useEffect(() => {
    const place = placeRef.current;
    if (place === null || stationReadFor !== place.id || askedFor.current === place.id) {
      return;
    }
    askedFor.current = place.id;
    void settleRainWithReanalysis(place).then((result) => {
      // La reponse d'un lieu quitte appartient a l'ancien lieu : le bilan courant n'a rien a relire.
      // Le lieu courant se lit dans la reference, pas dans une fermeture : relire la station ne doit
      // pas faire perdre une reponse encore en route.
      if (placeRef.current?.id === place.id && result.ok && result.value.value.settled > 0) {
        setRevision((value) => value + 1);
      }
    });
  }, [placeId, stationReadFor]);

  return String(revision);
}
