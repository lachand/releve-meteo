import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readPostponedApk, writePostponedApk } from '../../data/cache/apkUpdatePostponed';
import type { ApkRelease } from '../../data/clients/apkRelease';
import { getApkRelease } from '../../data/repository';
import { updateOffer } from '../../domain/apkUpdate';
import type { AppChannel, ApkVersion, UpdateOffer } from '../../domain/apkUpdate';
import { androidInstalledVersion, androidInstallChannel } from '../../pwa/androidApp';

/*
 * Les mises a jour de l'application Android, sans magasin : la version installee (le pont natif) est
 * comparee a la derniere APK publiee (domain/apkUpdate.ts). Hors de l'application, ou dans une
 * version qui ne dit pas la sienne, rien n'est lu et rien n'est propose : la PWA se met a jour seule
 * par son service worker, et aucune requete ne part vers GitHub.
 *
 * Seul le canal « direct » (l'APK de GitHub) lit la publication et propose un fichier. Dans la version
 * de Google Play, Google Play met l'application a jour et la regle du magasin interdit toute autre voie :
 * ni lecture de GitHub, ni lien, ni offre. Un canal que l'application ne dit pas, ou que ce code ne
 * connait pas, est traite comme « pas direct » : on ne propose rien dans le doute.
 */

export type ApkUpdateStatus = 'idle' | 'checking' | 'ready' | 'error';

export interface ApkUpdate {
  /** La version installee, ou null hors de l'application Android. */
  readonly installed: ApkVersion | null;
  /** « direct » (APK de GitHub) ou « play » (Google Play) ; null hors de l'application ou si inconnu. */
  readonly channel: AppChannel | null;
  readonly status: ApkUpdateStatus;
  /** Ce que la publication dit, ou null tant qu'elle n'a jamais ete lue. */
  readonly release: ApkRelease | null;
  /** Ce qu'il faut dire et montrer, ou null tant que la publication n'est pas lue. */
  readonly offer: UpdateOffer | null;
  /** La publication affichee est une copie gardee, GitHub ne repondant pas. */
  readonly stale: boolean;
  /** Heure de la derniere lecture, epoch ms. */
  readonly checkedAt: number | null;
  /** Relit la publication maintenant, sans attendre le delai du cache. */
  readonly check: () => void;
  /** « Plus tard » : masque le bandeau pour la version proposee, jusqu'a une plus recente. */
  readonly postpone: () => void;
}

interface Reading {
  readonly status: ApkUpdateStatus;
  readonly release: ApkRelease | null;
  readonly stale: boolean;
  readonly checkedAt: number | null;
}

export function useApkUpdate(): ApkUpdate {
  const [installed] = useState(androidInstalledVersion);
  const [channel] = useState(androidInstallChannel);
  // Lire la publication de GitHub n'a de sens que pour l'APK de GitHub.
  const canCheck = installed !== null && channel === 'direct';
  const [reading, setReading] = useState<Reading>({
    status: canCheck ? 'checking' : 'idle',
    release: null,
    stale: false,
    checkedAt: null,
  });
  const [postponed, setPostponed] = useState(readPostponedApk);
  const running = useRef(false);

  const read = useCallback(
    async (force: boolean) => {
      if (running.current || !canCheck) {
        return;
      }
      running.current = true;
      setReading((previous) => ({ ...previous, status: 'checking' }));
      const result = await getApkRelease({ force });
      running.current = false;
      setReading((previous) =>
        result.ok
          ? {
              status: 'ready',
              release: result.value.value,
              stale: result.value.stale,
              checkedAt: result.value.fetchedAt,
            }
          : // Ce qu'on savait reste affiche : un echec ne retire pas une mise a jour deja connue.
            { ...previous, status: 'error' },
      );
    },
    [canCheck],
  );

  useEffect(() => {
    void read(false);
  }, [read]);

  const offer = useMemo(
    () =>
      !canCheck || installed === null || reading.release === null
        ? null
        : updateOffer({
            installed,
            published: reading.release.published,
            postponedCode: postponed,
          }),
    [canCheck, installed, reading.release, postponed],
  );

  const check = useCallback(() => {
    void read(true);
  }, [read]);

  const postpone = useCallback(() => {
    const code = offer?.newer?.version.code;
    if (code === undefined) {
      return;
    }
    writePostponedApk(code);
    setPostponed(code);
  }, [offer]);

  return {
    installed,
    channel,
    status: reading.status,
    release: reading.release,
    offer,
    stale: reading.stale,
    checkedAt: reading.checkedAt,
    check,
    postpone,
  };
}
