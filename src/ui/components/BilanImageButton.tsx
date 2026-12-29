import { useEffect, useRef, useState } from 'react';
import { renderBilanImage } from '../bilanImage';
import type { BilanContent } from '../bilanLayout';
import { browserDeliveryEnv, deliverFile } from '../fileDelivery';
import { CheckIcon, ImageIcon } from '../tabIcons';

interface BilanImageButtonProps {
  /** Ce que l'image dit : les memes lignes que le texte du bilan. */
  readonly content: BilanContent;
  /** Titre propose au partage natif (nom du lieu). */
  readonly title: string;
  /** Nom du fichier enregistre. */
  readonly fileName: string;
  readonly className?: string;
}

type Outcome = 'idle' | 'saved' | 'shared' | 'offered' | 'failed';

const CONFIRMATION_MS = 2500;

const MESSAGES: Readonly<Record<Outcome, string>> = {
  idle: '',
  saved: 'Image enregistrée.',
  shared: 'Image partagée.',
  // La feuille de partage d'Android est ouverte : ce qu'on en fait, la page ne le sait pas.
  offered: 'Choisissez où envoyer l’image.',
  failed: 'Impossible de créer l’image sur cet appareil.',
};

/**
 * « Enregistrer l'image » : le bilan dessine en une image PNG, partagee comme fichier quand le
 * navigateur sait le faire (mobile), telechargee sinon. Le texte du bilan reste disponible a cote :
 * une image ne se copie pas, ne se lit pas a voix haute et ne porte pas de lien cliquable.
 */
export function BilanImageButton({ content, title, fileName, className }: BilanImageButtonProps) {
  const [outcome, setOutcome] = useState<Outcome>('idle');
  // Un second appui pendant la fabrication ne lance pas une seconde image.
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
      const blob = await renderBilanImage(content);
      const file = new File([blob], fileName, { type: 'image/png' });
      const delivery = await deliverFile(file, title, browserDeliveryEnv());
      setOutcome(delivery === 'cancelled' ? 'idle' : delivery);
    } catch {
      setOutcome('failed');
    } finally {
      working.current = false;
    }
  };

  const done = outcome === 'saved' || outcome === 'shared';
  return (
    <>
      <button type="button" className={className} onClick={() => void save()}>
        {done ? <CheckIcon /> : <ImageIcon />}
        Enregistrer l’image
      </button>
      <span role="status" className="visually-hidden">
        {MESSAGES[outcome]}
      </span>
    </>
  );
}
