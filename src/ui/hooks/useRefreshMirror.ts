import { useEffect } from 'react';
import { readRefreshState, saveRefreshHours } from '../../data/cache/refreshStore';
import { watchIntervalMs } from '../../domain/refresh';
import type { RefreshHours } from '../../domain/refresh';
import { androidApp } from '../../pwa/androidApp';
import { rescheduleWatch } from '../../pwa/backgroundWatch';

/**
 * Recopie le rythme d'actualisation choisi pour ce qui tourne sans la page : le service worker et la page des
 * widgets le lisent dans le stockage de la page, l'application Android planifie son travail periodique, et
 * la veille du navigateur change le rythme qu'elle demande. Le rythme de la veille ne change que quand le
 * reglage change : s'inscrire de nouveau a chaque ouverture pourrait repousser le prochain reveil.
 */
export function useRefreshMirror(hours: RefreshHours): void {
  useEffect(() => {
    let cancelled = false;
    // L'application Android d'abord : son planificateur n'attend pas le stockage.
    androidApp()?.setRefreshHours?.(hours);
    void (async () => {
      const before = (await readRefreshState()).hours;
      if (cancelled) {
        return;
      }
      await saveRefreshHours(hours, new Date());
      if (before !== hours && !cancelled) {
        await rescheduleWatch(watchIntervalMs(hours));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hours]);
}
