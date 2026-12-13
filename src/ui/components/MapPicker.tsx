import type { ReactNode } from 'react';
import styles from './MapPicker.module.css';

/*
 * Ouvrir un lieu depuis un point de la carte (I8) : le bouton « au centre de la carte » et son
 * reticule. L'appui long et le clic droit n'ont pas de commande ici : ils passent par la carte
 * (hooks/useMapPicker.ts). Le bouton existe pour ceux qui n'ont ni l'un ni l'autre : clavier,
 * lecteur d'ecran, souris sans bouton droit.
 */

interface MapFrameProps {
  /** Dessine le reticule au centre : seulement quand la carte sait ouvrir un point. */
  readonly reticle: boolean;
  readonly children: ReactNode;
}

/** Le cadre de la carte, qui porte le reticule : un viseur decoratif au centre de la carte. */
export function MapFrame({ reticle, children }: MapFrameProps) {
  return (
    <div className={styles.frame}>
      {children}
      {reticle && (
        <svg className={styles.reticle} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          {/* Un trait de papier sous le trait d'encre : lisible sur toutes les tuiles, clair ou sombre. */}
          <path className={styles.halo} d="M16 3v9M16 20v9M3 16h9M20 16h9" />
          <path className={styles.line} d="M16 3v9M16 20v9M3 16h9M20 16h9" />
        </svg>
      )}
    </div>
  );
}

interface MapPickerBarProps {
  /** Nomme la carte visee : plusieurs cartes cohabitent sur l'onglet, leurs boutons ne se confondent pas. */
  readonly label: string;
  readonly onOpenCenter: () => void;
  /** La phrase du refus (point hors de la France metropolitaine) ; vide sinon. */
  readonly message: string;
}

export function MapPickerBar({ label, onOpenCenter, message }: MapPickerBarProps) {
  return (
    <div className={styles.picker}>
      <button type="button" className={styles.button} onClick={onOpenCenter}>
        {label}
      </button>
      <p className={styles.hint}>
        Un appui long ou un clic droit sur la carte en ouvre le point. Sans souris : déplacez la
        carte avec les flèches du clavier, puis ce bouton ouvre le point sous le réticule, au
        centre.
      </p>
      {/* La zone reste dans la page, meme vide : une region vivante qui n'existe pas encore n'annonce rien. */}
      <p role="status" className={styles.message}>
        {message}
      </p>
    </div>
  );
}
