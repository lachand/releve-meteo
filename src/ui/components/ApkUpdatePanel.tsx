import { APK_DOWNLOAD_URL } from '../../data/clients/apkRelease';
import { checkedSentence, statusSentence, versionLabel } from '../apkUpdatePresentation';
import type { ApkUpdate } from '../hooks/useApkUpdate';
import styles from './ApkUpdatePanel.module.css';
import settings from './Settings.module.css';

interface ApkUpdatePanelProps {
  readonly update: ApkUpdate;
}

/**
 * Reglages > Application Android : la version installee, ce que dit la publication de l'APK, et
 * de quoi verifier a la main. Montre seulement dans l'application (l'appelant ne le rend pas ailleurs).
 */
export function ApkUpdatePanel({ update }: ApkUpdatePanelProps) {
  const { installed, release, offer } = update;
  if (installed === null) {
    return null;
  }
  const checking = update.status === 'checking';
  const checked = checkedSentence(update.checkedAt, update.stale);
  const newer = offer?.newer ?? null;
  const sha256 = release?.sha256 ?? null;
  return (
    <section className={settings.section} aria-labelledby="apk-titre">
      <p className="eyebrow" id="apk-titre">
        Application Android
      </p>
      <p className={settings.status}>Version installée : {versionLabel(installed)}.</p>
      <p className={settings.status} role="status">
        {statusSentence({ status: update.status, offer, release })}
      </p>
      {checked !== null && <p className={settings.status}>{checked}</p>}
      {newer !== null && (
        <a className={styles.download} href={APK_DOWNLOAD_URL} rel="noopener noreferrer">
          Télécharger l’APK
        </a>
      )}
      <button
        type="button"
        className={settings.purgeButton}
        disabled={checking}
        onClick={update.check}
      >
        {checking ? 'Vérification en cours' : 'Vérifier maintenant'}
      </button>
      {newer !== null && sha256 !== null && (
        <details className={styles.digest}>
          <summary>Empreinte SHA-256 de l’APK</summary>
          <code>{sha256}</code>
          <p>
            Calculée par GitHub à l’envoi du fichier. Pour vérifier celui que vous avez téléchargé :
            sha256sum releve-debug.apk (sur un ordinateur), puis comparez.
          </p>
        </details>
      )}
      <p className={settings.explanation}>
        Relevé n’est pas dans un magasin d’applications : son APK de test est publiée sur GitHub.
        L’application lit la publication par une requête anonyme, sans paramètre (jamais votre
        position, ni un identifiant), au plus toutes les six heures, et compare les numéros de
        version sur l’appareil. Rien n’est téléchargé ni installé sans vous : le lien s’ouvre dans
        votre navigateur, et Android demande de confirmer l’installation.
      </p>
    </section>
  );
}
