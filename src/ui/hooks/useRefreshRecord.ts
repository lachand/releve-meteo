import { useEffect, useState } from 'react';
import { readRefreshState } from '../../data/cache/refreshStore';
import type { RefreshRecord } from '../../domain/refresh';
import { WATCH_DONE_MESSAGE } from '../../pwa/watchTags';

/**
 * Ce que la derniere actualisation application fermee a fait (service worker ou widgets Android), relu a
 * l'ouverture, au retour de l'ecran et a chaque fin de veille : la page ne la mene pas elle-meme, un autre
 * contexte l'ecrit dans le stockage.
 */
export function useRefreshRecord(): RefreshRecord | null {
  const [last, setLast] = useState<RefreshRecord | null>(null);
  useEffect(() => {
    let cancelled = false;
    const read = () => {
      void readRefreshState().then((state) => {
        if (!cancelled) {
          setLast(state.last);
        }
      });
    };
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === WATCH_DONE_MESSAGE) {
        read();
      }
    };
    read();
    document.addEventListener('visibilitychange', read);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onMessage);
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', read);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onMessage);
      }
    };
  }, []);
  return last;
}
