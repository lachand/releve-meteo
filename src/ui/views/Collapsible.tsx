import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  OPEN_SECTION_EVENT,
  peekPendingSection,
  sectionAnchor,
  takePendingSection,
} from '../sectionNav';
import styles from './Section.module.css';

interface CollapsibleProps {
  /** Identifiant stable : le choix d'ouvrir ou de replier est retenu sur cet appareil. */
  readonly id: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
}

const STORAGE_PREFIX = 'meteo-fr:section:';

function readOpen(id: string, fallback: boolean): boolean {
  try {
    const stored = localStorage.getItem(`${STORAGE_PREFIX}${id}`);
    return stored === null ? fallback : stored === 'open';
  } catch {
    return fallback;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function writeOpen(id: string, open: boolean): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${id}`, open ? 'open' : 'closed');
  } catch {
    // Stockage indisponible : le choix vaut pour cette visite seulement.
  }
}

/**
 * Feuillet secondaire, repliable : le titre reste un intitule de section
 * (h2 dans le sommaire) et le contenu est dans le document meme replie. Le
 * choix est un confort par appareil, jamais une donnee.
 */
export function Collapsible({
  id,
  eyebrow,
  title,
  defaultOpen = false,
  children,
}: CollapsibleProps) {
  // Une demande partie avant que ce feuillet existe (un autre onglet se chargeait) l'ouvre des le premier rendu.
  const [open, setOpen] = useState(() => readOpen(id, defaultOpen) || peekPendingSection(id));
  const [printing, setPrinting] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const summaryRef = useRef<HTMLElement | null>(null);

  // Un lien de la page (le coup d'oeil, le sommaire) ou d'un autre onglet demande ce feuillet : il
  // s'ouvre, la page defile jusqu'a lui et son titre prend le focus. Ce n'est pas un choix de
  // l'utilisateur : rien n'est retenu. Le defilement part apres le rendu suivant (le contenu doit
  // exister) ; il n'est pas annule au demontage, car en developpement React monte puis demonte une
  // premiere fois : la demande est deja servie, la reference nulle suffit a ne rien faire a tort.
  const scrollToSheet = useCallback(() => {
    window.setTimeout(() => {
      const section = sectionRef.current;
      if (section !== null && typeof section.scrollIntoView === 'function') {
        section.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        });
      }
      summaryRef.current?.focus();
    }, 0);
  }, []);

  useEffect(() => {
    const onRequest = (event: Event) => {
      if ((event as CustomEvent<{ readonly id?: unknown }>).detail?.id !== id) {
        return;
      }
      // Servie ici : la copie gardee pour un feuillet pas encore monte ne doit pas rouvrir celui-ci plus tard.
      takePendingSection(id);
      setOpen(true);
      scrollToSheet();
    };
    window.addEventListener(OPEN_SECTION_EVENT, onRequest);
    // La demande d'avant le montage a deja ouvert le feuillet (etat initial) : reste a y aller.
    if (takePendingSection(id)) {
      scrollToSheet();
    }
    return () => window.removeEventListener(OPEN_SECTION_EVENT, onRequest);
  }, [id, scrollToSheet]);

  // Une feuille de registre ne cache rien : tout s'ouvre pendant l'impression,
  // puis chaque feuillet revient a l'etat choisi. L'etat « impression » est
  // distinct du choix de l'utilisateur, qui n'est jamais modifie.
  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => flushSync(() => setPrinting(false));
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, []);

  function onSummaryClick(event: MouseEvent<HTMLElement>): void {
    // Etat entierement controle : le clic natif ne bascule rien tout seul.
    event.preventDefault();
    setOpen(!open);
    writeOpen(id, !open);
  }

  return (
    <section id={sectionAnchor(id)} ref={sectionRef} className={styles.sheet}>
      <details className={styles.collapsible} open={open || printing}>
        <summary ref={summaryRef} className={styles.summary} onClick={onSummaryClick}>
          <span className={styles.summaryText}>
            <span className="eyebrow">{eyebrow}</span>
            <h2 className={styles.title}>{title}</h2>
          </span>
          <span className={styles.chevron} aria-hidden="true" />
        </summary>
        <div className={styles.body}>{children}</div>
      </details>
    </section>
  );
}
