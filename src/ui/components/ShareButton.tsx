import { useEffect, useState } from 'react';
import { CheckIcon, ShareIcon } from '../tabIcons';

interface ShareButtonProps {
  /** Lien a partager : lieu, vue et, le cas echeant, modele choisi. */
  readonly url: string;
  /** Titre propose au partage natif (nom du lieu). */
  readonly title: string;
  readonly className?: string;
  /**
   * Texte a partager a la place du seul lien. Il porte lui-meme l'adresse, en dernier : le partage
   * natif ne recoit donc pas l'adresse a part (elle serait repetee dans le message).
   */
  readonly text?: string;
  /** Ce que l'on partage, dit dans la confirmation : « Lien copie. », « Bilan partage. ». */
  readonly noun?: 'Lien' | 'Bilan';
  /** Intitule du bouton quand il n'est qu'une icone (lecteur d'ecran et infobulle). */
  readonly label?: string;
  /** Intitule visible : le bouton n'est plus une icone seule, son nom est ce texte. */
  readonly visibleLabel?: string;
}

type Outcome = 'idle' | 'copied' | 'shared' | 'failed';

const CONFIRMATION_MS = 2500;

const FAILED = 'Copie impossible : le navigateur refuse l’accès au presse-papiers.';

function message(outcome: Outcome, noun: 'Lien' | 'Bilan'): string {
  switch (outcome) {
    case 'idle':
      return '';
    case 'copied':
      return `${noun} copié.`;
    case 'shared':
      return `${noun} partagé.`;
    case 'failed':
      return FAILED;
  }
}

/**
 * « Copier le lien » : le partage natif quand le navigateur en propose un
 * (mobile), sinon le presse-papiers. Le lien porte le modele choisi : le
 * destinataire voit alors « Choix manuel », jamais un modele impose en silence.
 * Avec `text`, c'est un texte entier qui est partage ou copie (le bilan de fiabilite).
 */
export function ShareButton({
  url,
  title,
  className,
  text,
  noun = 'Lien',
  label = 'Copier le lien de ce relevé',
  visibleLabel,
}: ShareButtonProps) {
  const [outcome, setOutcome] = useState<Outcome>('idle');

  useEffect(() => {
    if (outcome === 'idle') {
      return;
    }
    const timer = window.setTimeout(() => setOutcome('idle'), CONFIRMATION_MS);
    return () => window.clearTimeout(timer);
  }, [outcome]);

  const share = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(text === undefined ? { title, url } : { title, text });
        setOutcome('shared');
        return;
      } catch (error) {
        // Partage ferme par l'utilisateur : rien a dire, rien a copier.
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(text ?? url);
      setOutcome('copied');
    } catch {
      setOutcome('failed');
    }
  };

  const done = outcome === 'copied' || outcome === 'shared';
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => void share()}
        // Un intitule visible est le nom du bouton : le doubler d'une infobulle differente
        // ferait lire un autre nom que celui que l'on voit.
        {...(visibleLabel === undefined ? { 'aria-label': label, title: label } : {})}
      >
        {done ? <CheckIcon /> : <ShareIcon />}
        {visibleLabel}
      </button>
      <span role="status" className="visually-hidden">
        {message(outcome, noun)}
      </span>
    </>
  );
}
