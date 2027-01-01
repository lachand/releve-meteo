import type { ReactNode } from 'react';
import { part } from '../parts';
import type { Sheet } from '../parts';
import styles from './Section.module.css';

interface SectionProps {
  readonly eyebrow: string;
  readonly title?: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  /** Un feuillet que les directions visuelles traitent a part (ui/parts.ts). */
  readonly sheet?: Sheet;
}

/** Feuillet du carnet : surtitre en petites capitales, titre à la plume. */
export function Section({ eyebrow, title, aside, children, className, sheet }: SectionProps) {
  return (
    <section
      className={className === undefined ? styles.sheet : `${styles.sheet} ${className}`}
      {...part('sheet')}
      data-sheet={sheet}
    >
      <header className={styles.head} {...part('sheet-head')}>
        <div>
          <p className="eyebrow">{eyebrow}</p>
          {title !== undefined && (
            <h2 className={styles.title} {...part('sheet-title')}>
              {title}
            </h2>
          )}
        </div>
        {aside !== undefined && <div className={styles.aside}>{aside}</div>}
      </header>
      {children}
    </section>
  );
}
