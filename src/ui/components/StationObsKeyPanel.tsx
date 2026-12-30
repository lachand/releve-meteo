import type { HttpResult } from '../../data/clients/http';
import { testStationObsKey } from '../../data/repository';
import { METEOFRANCE_PORTAL_URL } from '../avalanchePresentation';
import { STATION_OBS_API_NAME } from '../stationObsView';
import { stationKeyTestSentence } from '../stationObsPresentation';
import { ApiKeyField } from './ApiKeyField';
import styles from './AvalancheKeyPanel.module.css';
import settings from './Settings.module.css';

interface StationObsKeyPanelProps {
  /** La cle propre a cette API enregistree sur cet appareil, ou `null`. */
  readonly savedKey: string | null;
  /** Vrai quand la cle du bulletin d'avalanche existe : c'est elle qui sert tant que celle-ci est vide. */
  readonly bulletinKeySaved: boolean;
  /** Enregistre la cle saisie, ou l'efface (`null`). La valeur donnee est deja nettoyee et lisible. */
  readonly onSave: (key: string | null) => void;
  /** Essaie une cle aupres de Meteo-France ; le service reel par defaut, une doublure dans les essais. */
  readonly onTest?: (key: string) => Promise<HttpResult<readonly unknown[]>>;
}

const FALLBACK_SENTENCE =
  'Pas de clé propre à cette API : la clé du bulletin d’avalanche est essayée.';

/**
 * Reglages > Mesures des stations : la cle personnelle de l'API « Donnees d'observation » de Meteo-France, qui
 * donne le sol et la neige mesures a la station la plus proche. Meteo-France delivre les cles par application :
 * celle de cette API peut etre distincte de celle du bulletin d'avalanche, d'ou ce champ a part. Vide, la cle du
 * bulletin est essayee (une seule application souscrite aux deux API n'a qu'une cle). Comme l'autre, elle reste
 * sur cet appareil, jamais dans une sauvegarde, et n'est envoyee qu'a Meteo-France, dans un en-tete.
 */
export function StationObsKeyPanel({
  savedKey,
  bulletinKeySaved,
  onSave,
  onTest = testStationObsKey,
}: StationObsKeyPanelProps) {
  return (
    <section className={settings.section} aria-labelledby="stations-cle-titre">
      <p className="eyebrow" id="stations-cle-titre">
        Mesures des stations de Météo-France (facultatif)
      </p>
      <p className={settings.explanation}>
        Météo-France mesure aussi le sol et la neige dans ses stations. Le feuillet « Sol, neige et
        eau » peut citer la mesure de la station la plus proche ; le service «{' '}
        {STATION_OBS_API_NAME}» demande lui aussi une clé personnelle et gratuite. Si le portail
        vous en a donné une distincte de celle du bulletin d’avalanche, saisissez-la ici ; sans clé
        propre à cette API, la clé du bulletin d’avalanche est essayée. La clé reste sur cet
        appareil : elle n’est ni sauvegardée, ni partagée, et n’est envoyée qu’à Météo-France, dans
        un en-tête de la demande, jamais dans une adresse. Sans clé, aucune demande n’est faite.
      </p>
      <ol className={styles.steps}>
        <li>
          Sur le{' '}
          <a href={METEOFRANCE_PORTAL_URL} target="_blank" rel="noreferrer">
            portail des API de Météo-France
          </a>
          , souscrivez à l’API « {STATION_OBS_API_NAME} » avec une application.
        </li>
        <li>
          Générez une clé de type « API Key », avec une longue durée de validité : la durée proposée
          par défaut est d’une heure, et la clé cesserait de fonctionner presque aussitôt.
        </li>
        <li>
          Collez-la ci-dessous, puis touchez « Tester la clé » (l’essai lit la liste des stations).
        </li>
      </ol>
      <ApiKeyField
        label="Clé API Météo-France pour les mesures des stations"
        savedKey={savedKey}
        onSave={onSave}
        onTest={onTest}
        testSentence={stationKeyTestSentence}
        emptySentence={bulletinKeySaved ? FALLBACK_SENTENCE : ''}
      />
    </section>
  );
}
