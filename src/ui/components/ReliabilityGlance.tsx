import type { BilanContent } from '../bilanLayout';
import { GLANCE_CAPTION } from '../glancePresentation';
import type { GlanceItem, GlanceStatus } from '../glancePresentation';
import { openSection } from '../sectionNav';
import { BilanImageButton } from './BilanImageButton';
import styles from './ReliabilityGlance.module.css';
import { ShareButton } from './ShareButton';

/** L'etat d'une ligne qui n'a pas (encore) de chiffre, dit en mots : jamais par la seule couleur. */
const STATUS_WORDS: Readonly<Record<Exclude<GlanceStatus, 'ready'>, string>> = {
  collecting: 'En collecte',
  unavailable: 'Indisponible',
};

/**
 * Le bilan a partager : un titre pour le partage natif, l'adresse du lieu, le texte qui la porte, et
 * la meme chose en image (ce qu'elle dit, le nom du fichier).
 */
export interface GlanceShare {
  readonly title: string;
  readonly url: string;
  readonly text: string;
  readonly image: {
    readonly content: BilanContent;
    readonly fileName: string;
  };
}

interface ReliabilityGlanceProps {
  readonly items: readonly GlanceItem[];
  /** null tant qu'aucune ligne ne dit rien : un bilan vide n'est pas un bilan. */
  readonly share: GlanceShare | null;
}

/**
 * Cinq questions, une phrase chacune, toujours presentes et dans le meme ordre (la page ne bouge pas
 * quand les donnees arrivent). Chaque phrase met face a face une prevision et une mesure ; le bouton
 * ouvre le feuillet qui la detaille. Pas de note globale : elle ne dirait rien que les phrases ne disent mieux.
 */
export function ReliabilityGlance({ items, share }: ReliabilityGlanceProps) {
  return (
    <div className={styles.glance}>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.key} className={styles.item} data-status={item.status}>
            <p className={styles.head}>
              <span className="eyebrow">{item.label}</span>
              {item.status !== 'ready' && (
                <span className={styles.status}>{STATUS_WORDS[item.status]}</span>
              )}
            </p>
            <p className={styles.text}>{item.text}</p>
            <button
              type="button"
              className={styles.detail}
              // Le texte visible commence le nom accessible : un lecteur d'ecran sait de quelle ligne il s'agit.
              aria-label={`Voir le détail : ${item.label}`}
              onClick={() => openSection(item.sectionId)}
            >
              Voir le détail
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.caption}>{GLANCE_CAPTION}</p>
      {share !== null && (
        <div className={styles.share}>
          <ShareButton
            className={styles.shareButton}
            url={share.url}
            title={share.title}
            text={share.text}
            noun="Bilan"
            visibleLabel="Partager ce bilan"
          />
          <BilanImageButton
            className={styles.shareButton}
            content={share.image.content}
            title={share.title}
            fileName={share.image.fileName}
          />
        </div>
      )}
    </div>
  );
}
