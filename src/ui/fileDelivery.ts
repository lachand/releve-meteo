import { appCanShareFiles, shareFileWithApp } from '../pwa/androidFiles';

/*
 * Remettre a l'utilisateur un fichier que la page vient de fabriquer (l'image du bilan, un tableau
 * CSV) : l'application Android l'offre a sa feuille de partage, un navigateur le partage ou le
 * telecharge. Un seul chemin pour tous les fichiers, donc une seule suite de tests.
 */

/**
 * `offered` : l'application Android a ouvert sa feuille de partage ; ce que l'utilisateur en fait, la
 * page ne le sait pas, elle ne dit donc ni « enregistree » ni « partagee ».
 */
export type Delivery = 'offered' | 'shared' | 'saved' | 'cancelled';

/** Ce que l'on remet au partage natif : le fichier et un titre. */
export interface FileShare {
  readonly files: File[];
  readonly title: string;
}

/** Ce que la remise demande au navigateur : injecte, pour que chaque branche se teste. */
export interface DeliveryEnv {
  /**
   * Present dans l'application Android, dont la WebView ne telecharge ni ne partage de fichier :
   * ouvre la feuille de partage d'Android. Faux quand l'application ne peut pas.
   */
  readonly app?: (file: File, title: string) => Promise<boolean>;
  /** Absent quand le navigateur ne partage pas de fichier. */
  readonly share?: (data: FileShare) => Promise<void>;
  readonly canShare?: (data: FileShare) => boolean;
  readonly download: (file: File) => void;
}

/**
 * Remet le fichier : la feuille de partage de l'application Android quand la page y tourne, sinon le
 * partage natif de fichier quand le navigateur dit pouvoir le faire (mobile), sinon un telechargement.
 * Un partage ferme par l'utilisateur n'est ni une erreur ni un telechargement force ; un partage
 * refuse pour une autre raison (geste trop ancien, cible indisponible, application qui echoue)
 * retombe sur le chemin suivant : le fichier n'est jamais perdu.
 */
export async function deliverFile(file: File, title: string, env: DeliveryEnv): Promise<Delivery> {
  if (env.app !== undefined) {
    try {
      if (await env.app(file, title)) {
        return 'offered';
      }
    } catch {
      // L'application n'a pas pu : le navigateur essaie a son tour.
    }
  }
  const data: FileShare = { files: [file], title };
  if (env.share !== undefined && env.canShare !== undefined && env.canShare(data)) {
    try {
      await env.share(data);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  env.download(file);
  return 'saved';
}

const REVOKE_DELAY_MS = 10_000;

export interface BrowserDeliveryOptions {
  /**
   * Le partage natif du navigateur (la feuille de partage d'un telephone) est-il propose ? Vrai par
   * defaut : une image se partage. Faux pour un tableau, que l'on veut ranger : application Android
   * ou telechargement, sans feuille de partage du navigateur entre les deux.
   */
  readonly webShare?: boolean;
}

export function browserDeliveryEnv(options: BrowserDeliveryOptions = {}): DeliveryEnv {
  const { webShare = true } = options;
  return {
    ...(appCanShareFiles() ? { app: shareFileWithApp } : {}),
    ...(webShare &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
      ? {
          share: (data: FileShare) => navigator.share(data),
          canShare: (data: FileShare) => navigator.canShare(data),
        }
      : {}),
    download: (file) => {
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      // Le telechargement a eu le temps de commencer : l'adresse temporaire peut disparaitre.
      window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
    },
  };
}
