import { useEffect, useRef, useState } from 'react';
import { browserDeliveryEnv, deliverFile } from '../fileDelivery';
import type { TableFile } from '../tableExport';

interface TableExportButtonProps {
  /** Le texte que l'on voit : « Enregistrer en CSV ». */
  readonly label: string;
  /**
   * Ce que ce bouton enregistre, ajoute au texte visible dans son nom accessible (« releve horaire
   * sur 72 heures ») : deux boutons du meme nom se tiennent sur un meme onglet.
   */
  readonly detail: string;
  /** Titre propose a la feuille de partage d'Android (le nom du lieu). */
  readonly title: string;
  /** Fabrique le fichier au moment de l'appui, avec l'instant de l'appui (ms epoch). */
  readonly build: (exportedAt: number) => TableFile;
  readonly className?: string;
}

type Outcome = 'idle' | 'saved' | 'shared' | 'offered' | 'failed';

const CONFIRMATION_MS = 2500;

const MESSAGES: Readonly<Record<Outcome, string>> = {
  idle: '',
  saved: 'Tableau enregistré.',
  shared: 'Tableau partagé.',
  // La feuille de partage d'Android est ouverte : ce qu'on en fait, la page ne le sait pas.
  offered: 'Choisissez où envoyer le tableau.',
  failed: 'Impossible de créer le tableau sur cet appareil.',
};

/**
 * « Enregistrer en CSV » : ce que l'ecran montre, en tableau. Le fichier est fabrique sur l'appareil, a
 * l'appui, puis rendu par l'application Android (sa feuille de partage) ou par un telechargement :
 * jamais par la feuille de partage d'un navigateur, que l'on ne veut pas entre l'utilisateur et son
 * dossier. Rien n'est envoye nulle part.
 */
export function TableExportButton({
  label,
  detail,
  title,
  build,
  className,
}: TableExportButtonProps) {
  const [outcome, setOutcome] = useState<Outcome>('idle');
  // Un second appui pendant la fabrication ne lance pas un second fichier.
  const working = useRef(false);

  useEffect(() => {
    if (outcome === 'idle') {
      return;
    }
    const timer = window.setTimeout(() => setOutcome('idle'), CONFIRMATION_MS);
    return () => window.clearTimeout(timer);
  }, [outcome]);

  const save = async () => {
    if (working.current) {
      return;
    }
    working.current = true;
    try {
      const table = build(Date.now());
      // Pas de charset dans le type : l'application Android reconnait « text/csv » tel quel, et le BOM
      // du fichier dit l'encodage.
      const file = new File([table.content], table.name, { type: 'text/csv' });
      const delivery = await deliverFile(file, title, browserDeliveryEnv({ webShare: false }));
      setOutcome(delivery === 'cancelled' ? 'idle' : delivery);
    } catch {
      setOutcome('failed');
    } finally {
      working.current = false;
    }
  };

  return (
    <>
      {/* Le nom accessible COMMENCE par le texte visible (WCAG 2.5.3), puis dit lequel des tableaux c'est. */}
      <button
        type="button"
        className={className}
        aria-label={`${label} : ${detail}`}
        onClick={() => void save()}
      >
        {label}
      </button>
      <span role="status" className="visually-hidden">
        {MESSAGES[outcome]}
      </span>
    </>
  );
}
