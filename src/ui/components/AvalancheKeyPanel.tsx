import type { HttpResult } from '../../data/clients/http';
import { testAvalancheKey } from '../../data/repository';
import {
  AVALANCHE_API_NAME,
  METEOFRANCE_PORTAL_URL,
  keyTestSentence,
} from '../avalanchePresentation';
import { ApiKeyField } from './ApiKeyField';
import styles from './AvalancheKeyPanel.module.css';
import settings from './Settings.module.css';

interface AvalancheKeyPanelProps {
  /** La cle enregistree sur cet appareil, ou `null`. */
  readonly savedKey: string | null;
  /** Enregistre la cle saisie, ou l'efface (`null`). La valeur donnee est deja nettoyee et lisible. */
  readonly onSave: (key: string | null) => void;
  /** Essaie une cle aupres de Meteo-France ; le service reel par defaut, une doublure dans les essais. */
  readonly onTest?: (key: string) => Promise<HttpResult<unknown>>;
}

/**
 * Reglages > Montagne : la cle personnelle de l'API des bulletins d'avalanche de Meteo-France. Elle est
 * saisie par l'utilisateur, gardee sur cet appareil (jamais dans une sauvegarde) et envoyee a Meteo-France
 * seul, dans un en-tete. Aucun message de ce panneau ne la cite : on dit sa longueur, jamais son contenu.
 * La mesure d'une station a sa propre cle, dans le panneau suivant.
 */
export function AvalancheKeyPanel({
  savedKey,
  onSave,
  onTest = testAvalancheKey,
}: AvalancheKeyPanelProps) {
  return (
    <section className={settings.section} aria-labelledby="avalanche-cle-titre">
      <p className="eyebrow" id="avalanche-cle-titre">
        Montagne : bulletin d’avalanche (facultatif)
      </p>
      <p className={settings.explanation}>
        Le bulletin d’estimation du risque d’avalanche est publié par Météo-France pour chaque
        massif de montagne ; son service demande une clé personnelle et gratuite. La clé reste sur
        cet appareil : elle n’est ni sauvegardée, ni partagée, et n’est envoyée qu’à Météo-France,
        dans un en-tête de la demande, jamais dans une adresse. Sans clé, aucune demande n’est
        faite. La mesure d’une station de Météo-France (feuillet « Sol, neige et eau ») se règle à
        part, dans la section suivante.
      </p>
      <ol className={styles.steps}>
        <li>
          Créez un compte gratuit sur le{' '}
          <a href={METEOFRANCE_PORTAL_URL} target="_blank" rel="noreferrer">
            portail des API de Météo-France
          </a>
          .
        </li>
        <li>
          Souscrivez à l’API « {AVALANCHE_API_NAME} » (bulletin d’estimation du risque d’avalanche)
          avec une application.
        </li>
        <li>
          Générez une clé de type « API Key », avec une longue durée de validité : la durée proposée
          par défaut est d’une heure, et la clé cesserait de fonctionner presque aussitôt.
        </li>
        <li>
          Collez-la ci-dessous, puis touchez « Tester la clé » (l’essai lit le bulletin du
          Mont-Blanc).
        </li>
      </ol>
      <ApiKeyField
        label="Clé API Météo-France pour le bulletin d’avalanche"
        savedKey={savedKey}
        onSave={onSave}
        onTest={onTest}
        testSentence={keyTestSentence}
      />
    </section>
  );
}
