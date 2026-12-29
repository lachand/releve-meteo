import { useRef, useState } from 'react';
import { validApiKey } from '../../data/cache/preferences';
import type { HttpResult } from '../../data/clients/http';
import { testAvalancheKey } from '../../data/repository';
import {
  AVALANCHE_API_NAME,
  METEOFRANCE_PORTAL_URL,
  keyTestSentence,
} from '../avalanchePresentation';
import { STATION_OBS_API_NAME } from '../stationObsView';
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

const UNUSABLE_SENTENCE =
  'Cette clé n’est pas utilisable : au moins 8 caractères, sans espace ni accent. Copiez-la telle que le portail la donne.';
const TESTING_SENTENCE = 'Essai en cours…';

function savedSentence(savedKey: string | null): string {
  return savedKey === null
    ? ''
    : `Une clé de ${savedKey.length} caractères est enregistrée sur cet appareil.`;
}

/**
 * Reglages > Montagne : la cle personnelle de l'API des bulletins d'avalanche de Meteo-France. Elle est
 * saisie par l'utilisateur, gardee sur cet appareil (jamais dans une sauvegarde) et envoyee a Meteo-France
 * seul, dans un en-tete. Aucun message de ce panneau ne la cite : on dit sa longueur, jamais son contenu.
 */
export function AvalancheKeyPanel({
  savedKey,
  onSave,
  onTest = testAvalancheKey,
}: AvalancheKeyPanelProps) {
  const [text, setText] = useState(savedKey ?? '');
  const [shown, setShown] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  // Le champ au moment ou un essai revient : un resultat qui ne concerne plus la cle saisie est ignore.
  const current = useRef(text);

  function change(value: string): void {
    current.current = value;
    setText(value);
  }

  const typed = text.trim();
  const canSave = typed !== '' && typed !== savedKey;

  function handleSave(): void {
    const key = validApiKey(text);
    if (key === null) {
      setNote(UNUSABLE_SENTENCE);
      return;
    }
    onSave(key);
    change(key);
    setNote('Clé enregistrée sur cet appareil.');
  }

  function handleErase(): void {
    onSave(null);
    change('');
    setNote('Clé effacée de cet appareil.');
  }

  async function handleTest(): Promise<void> {
    const key = validApiKey(text);
    if (key === null) {
      setNote(UNUSABLE_SENTENCE);
      return;
    }
    setTesting(true);
    setNote(TESTING_SENTENCE);
    const result = await onTest(key);
    setTesting(false);
    if (validApiKey(current.current) !== key) {
      setNote(null);
      return;
    }
    setNote(
      result.ok && key !== savedKey
        ? `${keyTestSentence(result)} Elle n’est pas encore enregistrée : touchez « Enregistrer ».`
        : keyTestSentence(result),
    );
  }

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
        faite. La même clé permet aussi de lire, dans le feuillet « Sol, neige et eau », la mesure
        de la station de Météo-France la plus proche.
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
          avec une application. Pour la mesure du sol et de la neige d’une station, souscrivez
          aussi, avec la même application, à l’API « {STATION_OBS_API_NAME} ».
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
      <label className={styles.field}>
        Clé API Météo-France
        <input
          type={shown ? 'text' : 'password'}
          value={text}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => change(event.target.value)}
        />
      </label>
      <label className={settings.checkRow}>
        <input
          type="checkbox"
          checked={shown}
          onChange={(event) => setShown(event.target.checked)}
        />
        <span>Afficher la clé</span>
      </label>
      <div className={settings.actions}>
        <button
          type="button"
          className={settings.purgeButton}
          disabled={!canSave}
          onClick={handleSave}
        >
          Enregistrer
        </button>
        <button
          type="button"
          className={settings.purgeButton}
          disabled={typed === '' || testing}
          onClick={() => {
            void handleTest();
          }}
        >
          {testing ? 'Essai en cours' : 'Tester la clé'}
        </button>
        {savedKey !== null && (
          <button type="button" className={settings.purgeButton} onClick={handleErase}>
            Effacer la clé
          </button>
        )}
      </div>
      <p className={settings.status} role="status">
        {note ?? savedSentence(savedKey)}
      </p>
    </section>
  );
}
