import { useCallback, useEffect, useState } from 'react';
import { readRecentPlaces, writeRecentPlaces } from '../../data/cache/recentPlaces';
import { pushRecentPlace } from '../../domain/recentPlaces';
import type { Place } from '../../domain/types';

export interface RecentPlacesApi {
  /** Du plus recent au plus ancien, favoris compris : c'est `recentPlacesToShow` qui trie ce qu'on montre. */
  readonly recents: readonly Place[];
  readonly clear: () => void;
}

interface State {
  readonly recents: readonly Place[];
  /** Le lieu ouvert deja retenu, sous forme de valeur : l'identite de l'objet ne compte pas. */
  readonly seen: string | null;
}

/**
 * Retient le lieu ouvert dans la liste des lieux recents. Le lieu change deux fois a l'ouverture :
 * tel qu'on l'a demande, puis tel que la prevision l'a resolu (avec l'altitude) ; le second remplace
 * le premier. Vider la liste ne remet pas le lieu ouvert : il n'y rentre qu'a la prochaine ouverture.
 */
export function useRecentPlaces(openPlace: Place | null): RecentPlacesApi {
  const [state, setState] = useState<State>(() => ({ recents: readRecentPlaces(), seen: null }));

  // Un lieu s'ouvre : retenu pendant le rendu (motif « state derive » de React, comme `useModelChoice`),
  // sans effet ni rendu intermediaire. Compare par valeur : un appelant qui refait l'objet a chaque rendu
  // ne relance rien.
  const key = openPlace === null ? null : JSON.stringify(openPlace);
  let current = state;
  if (state.seen !== key) {
    current = {
      recents: openPlace === null ? state.recents : pushRecentPlace(state.recents, openPlace),
      seen: key,
    };
    setState(current);
  }

  // Le stockage est un systeme exterieur : l'effet l'ecrit, il ne touche a aucun etat.
  const { recents } = current;
  useEffect(() => {
    writeRecentPlaces(recents);
  }, [recents]);

  const clear = useCallback(() => {
    setState((previous) => ({ recents: [], seen: previous.seen }));
  }, []);

  return { recents, clear };
}
