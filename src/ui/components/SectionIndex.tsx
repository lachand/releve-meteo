import { useRef } from 'react';
import { openSection } from '../sectionNav';
import styles from './SectionIndex.module.css';

interface SectionIndexProps {
  /** Nom de la navigation pour un lecteur d'ecran. */
  readonly label: string;
  /** Intitule de la declaration qui montre la liste. */
  readonly summary: string;
  readonly sections: readonly { readonly id: string; readonly title: string }[];
}

/**
 * Sommaire d'une longue page : une declaration fermee d'office (la page ne s'allonge pas), puis un
 * bouton par feuillet. Un bouton ouvre le feuillet, defile jusqu'a lui et ferme la liste.
 */
export function SectionIndex({ label, summary, sections }: SectionIndexProps) {
  const details = useRef<HTMLDetailsElement | null>(null);
  return (
    <nav aria-label={label} className={styles.index}>
      <details ref={details} className={styles.details}>
        <summary className={styles.summary}>{summary}</summary>
        <ul className={styles.list}>
          {sections.map((section) => (
            <li key={section.id}>
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  if (details.current !== null) {
                    details.current.open = false;
                  }
                  openSection(section.id);
                }}
              >
                {section.title}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}
