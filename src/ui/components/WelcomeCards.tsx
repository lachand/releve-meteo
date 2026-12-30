import { useEffect, useId, useRef } from 'react';
import {
  WELCOME_CALCULATED,
  WELCOME_CLOSE_ALL,
  WELCOME_EYEBROW,
  WELCOME_READ,
  WELCOME_TITLE,
  focusAfterClosing,
} from '../welcomePresentation';
import type { WelcomeCard, WelcomeCardId } from '../welcomePresentation';
import styles from './WelcomeCards.module.css';

interface WelcomeCardsProps {
  /** Les cartes encore ouvertes ; rien ne s'affiche quand il n'y en a plus. */
  readonly cards: readonly WelcomeCard[];
  readonly onClose: (id: WelcomeCardId) => void;
  readonly onCloseAll: () => void;
  /**
   * La derniere carte vient de se fermer (ou toutes d'un coup) : le bouton qui avait le focus disparait
   * avec elle, la page redonne le focus au contenu.
   */
  readonly onAllClosed: () => void;
}

function closeButtonId(id: WelcomeCardId): string {
  return `welcome-close-${id}`;
}

/**
 * Premier lancement : trois cartes disent ce que garantit chaque etiquette de provenance (observe,
 * estime, prevu), chacune avec son lien « Lire » vers la page qui l'explique en entier. Elles sont dans le
 * flux de la page, jamais par-dessus : rien n'est bloque, et chacune se ferme sans effet sur les autres.
 */
export function WelcomeCards({ cards, onClose, onCloseAll, onAllClosed }: WelcomeCardsProps) {
  const titleId = useId();
  // La carte dont le bouton prend le focus au prochain rendu, une fois celle qu'on ferme retiree.
  const pendingFocus = useRef<WelcomeCardId | null>(null);

  useEffect(() => {
    const id = pendingFocus.current;
    if (id !== null) {
      pendingFocus.current = null;
      document.getElementById(closeButtonId(id))?.focus();
    }
  }, [cards]);

  if (cards.length === 0) {
    return null;
  }

  function closeCard(id: WelcomeCardId): void {
    const next = focusAfterClosing(cards, id);
    if (next === null) {
      onAllClosed();
    } else {
      pendingFocus.current = next;
    }
    onClose(id);
  }

  function closeEverything(): void {
    onAllClosed();
    onCloseAll();
  }

  return (
    <section className={styles.welcome} aria-labelledby={titleId}>
      <div className={styles.head}>
        <div className={styles.heading}>
          <p className="eyebrow">{WELCOME_EYEBROW}</p>
          <h2 id={titleId} className={styles.title}>
            {WELCOME_TITLE}
          </h2>
        </div>
        {cards.length > 1 && (
          <button type="button" className={styles.closeAll} onClick={closeEverything}>
            {WELCOME_CLOSE_ALL}
          </button>
        )}
      </div>
      <ul className={styles.cards}>
        {cards.map((card) => (
          <li key={card.id} className={styles.card} data-mark={card.mark}>
            <div className={styles.cardHead}>
              <h3 className={styles.label}>
                <span className={styles.mark} aria-hidden="true" />
                {card.label}
              </h3>
              <button
                type="button"
                id={closeButtonId(card.id)}
                className={styles.close}
                aria-label={card.closeName}
                onClick={() => closeCard(card.id)}
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <p className={styles.sentence}>
              {card.sentence}{' '}
              <a className={styles.read} href={card.readHref} aria-label={card.readName}>
                {WELCOME_READ}
              </a>
            </p>
          </li>
        ))}
      </ul>
      <p className={styles.calculated}>
        {WELCOME_CALCULATED.sentence}{' '}
        <a
          className={styles.read}
          href={WELCOME_CALCULATED.readHref}
          aria-label={WELCOME_CALCULATED.readName}
        >
          {WELCOME_READ}
        </a>
      </p>
    </section>
  );
}
