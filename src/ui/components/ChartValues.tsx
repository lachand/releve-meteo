import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './ChartValues.module.css';

interface ChartValuesProps {
  /** Nom du graphique : le bouton le dit, pour qu'une liste de boutons reste intelligible. */
  readonly label: string;
  /** Le tableau des valeurs (une légende, des en-têtes, « – » pour une valeur absente) ; rendu seulement ouvert. */
  readonly children: ReactNode;
}

/**
 * « Voir les valeurs » : sous chaque graphique, le tableau de ce qu'il dessine, pour qui ne lit
 * pas un tracé (lecteur d'écran, basse vision, daltonisme) ou veut simplement les chiffres. Le
 * tableau n'est rendu qu'ouvert : l'onglet Heures compte déjà des milliers de nœuds. Une valeur
 * absente s'y lit « – », jamais zéro.
 */
export function ChartValues({ label, children }: ChartValuesProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={styles.values} data-chart-values>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Masquer les valeurs' : 'Voir les valeurs'}{' '}
        <span className="visually-hidden">du graphique « {label} »</span>
      </button>
      <div
        id={panelId}
        className={styles.panel}
        role="region"
        aria-label={`Valeurs du graphique « ${label} »`}
        // Défilable : atteignable au clavier (axe, scrollable-region-focusable).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        hidden={!open}
      >
        {open && children}
      </div>
    </div>
  );
}
