import { APK_DOWNLOAD_URL } from '../../data/clients/apkRelease';
import type { ApkVersion, PublishedApk } from '../../domain/apkUpdate';
import { bannerSentence } from '../apkUpdatePresentation';
import styles from './ApkUpdateBanner.module.css';

interface ApkUpdateBannerProps {
  readonly installed: ApkVersion;
  readonly newer: PublishedApk;
  readonly onPostpone: () => void;
}

/**
 * Une version plus recente de l'application est publiee. Le lien ouvre l'APK dans le navigateur du
 * telephone (la WebView ne telecharge rien) : Android demande lui-meme de confirmer l'installation,
 * l'application n'installe jamais rien seule. « Plus tard » ne masque que cette version.
 */
export function ApkUpdateBanner({ installed, newer, onPostpone }: ApkUpdateBannerProps) {
  return (
    <div className={styles.banner} role="status">
      <p>{bannerSentence(installed, newer)}</p>
      <div className={styles.actions}>
        <button type="button" onClick={onPostpone}>
          Plus tard
        </button>
        <a className={styles.download} href={APK_DOWNLOAD_URL} rel="noopener noreferrer">
          Télécharger
        </a>
      </div>
      <p className={styles.hint}>
        Le fichier s’ouvre dans votre navigateur. Android demande de confirmer l’installation ; vos
        lieux et vos réglages restent sur l’appareil.
      </p>
    </div>
  );
}
