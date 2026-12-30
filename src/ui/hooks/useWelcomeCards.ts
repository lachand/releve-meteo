import { useCallback, useMemo, useRef, useState } from 'react';
import {
  clearWelcomeClosed,
  readWelcomeClosed,
  writeWelcomeClosed,
} from '../../data/cache/welcomeClosed';
import {
  afterClosing,
  allWelcomeIds,
  openCards,
  type WelcomeCard,
  type WelcomeCardId,
} from '../welcomePresentation';

export interface WelcomeCards {
  /** Les cartes encore ouvertes, dans l'ordre de la page ; vide une fois les trois fermees. */
  readonly cards: readonly WelcomeCard[];
  readonly close: (id: WelcomeCardId) => void;
  readonly closeAll: () => void;
  /** Remet les cartes comme au premier lancement (la purge des donnees locales). */
  readonly reset: () => void;
}

/**
 * Les cartes du premier lancement. La liste des cartes fermees se lit une fois, au montage (aucun
 * decalage de mise en page apres le premier rendu), et chaque fermeture s'ecrit aussitot sur l'appareil.
 */
export function useWelcomeCards(): WelcomeCards {
  const [closed, setClosed] = useState<readonly string[]>(readWelcomeClosed);
  // La derniere liste ecrite : deux fermetures dans le meme instant s'ajoutent, aucune n'en efface une autre.
  const latest = useRef(closed);

  const commit = useCallback((next: readonly string[]) => {
    latest.current = next;
    writeWelcomeClosed(next);
    setClosed(next);
  }, []);

  const close = useCallback(
    (id: WelcomeCardId) => {
      const next = afterClosing(latest.current, id);
      if (next !== latest.current) {
        commit(next);
      }
    },
    [commit],
  );

  const closeAll = useCallback(() => commit(allWelcomeIds()), [commit]);

  const reset = useCallback(() => {
    latest.current = [];
    clearWelcomeClosed();
    setClosed([]);
  }, []);

  const cards = useMemo(() => openCards(closed), [closed]);
  return { cards, close, closeAll, reset };
}
