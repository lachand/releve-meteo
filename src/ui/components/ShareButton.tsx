import { useEffect, useState } from 'react';
import { DIRECTION_TRAITS } from '../designDirections';
import { useDirection } from '../directionContext';
import { part } from '../parts';
import { CheckIcon, ShareIcon } from '../tabIcons';
import { ActionLabel } from './ActionLabel';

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
  /**
   * Le bouton est une action de l'en-tete : repere de structure, et son nom court (« Partager ») ecrit a cote
   * de l'icone dans les directions visuelles qui portent les noms des actions.
   */
  readonly headerAction?: string;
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
  headerAction,
}: ShareButtonProps) {
  const [outcome, setOutcome] = useState<Outcome>('idle');
  const { actionLabels } = DIRECTION_TRAITS[useDirection()];
  // Un mot visible (« Partager ») fait partie du nom du bouton : un nom qui ne le contient pas ferait
  // echouer la commande vocale « cliquer sur Partager » (WCAG 2.5.3). Le carnet, sans mot, garde son nom.
  const name =
    headerAction !== undefined && actionLabels
      ? `${headerAction} : ${label.charAt(0).toLowerCase()}${label.slice(1)}`
      : label;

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
        {...(visibleLabel === undefined ? { 'aria-label': name, title: name } : {})}
        {...(headerAction === undefined ? {} : { ...part('action'), 'data-action': 'partager' })}
      >
        {done ? <CheckIcon /> : <ShareIcon />}
        {visibleLabel}
        {headerAction !== undefined && (
          // Sans icone (la gazette), le mot porte aussi la confirmation : « Copie » remplace « Partager ».
          <ActionLabel>
            {outcome === 'copied' ? 'Copié' : outcome === 'shared' ? 'Partagé' : headerAction}
          </ActionLabel>
        )}
      </button>
      <span role="status" className="visually-hidden">
        {message(outcome, noun)}
      </span>
    </>
  );
}
