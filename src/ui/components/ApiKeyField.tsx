import { useRef, useState } from 'react';
import { validApiKey } from '../../data/cache/preferences';
import type { HttpResult } from '../../data/clients/http';
import styles from './AvalancheKeyPanel.module.css';
import settings from './Settings.module.css';

interface ApiKeyFieldProps<T> {
  /** Le nom du champ : il dit pour quelle API est la cle, car deux champs de cle cohabitent dans les reglages. */
  readonly label: string;
  /** La cle enregistree sur cet appareil, ou `null`. */
  readonly savedKey: string | null;
  /** Enregistre la cle saisie, ou l'efface (`null`). La valeur donnee est deja nettoyee et lisible. */
  readonly onSave: (key: string | null) => void;
  /** Essaie une cle aupres de Meteo-France ; le service reel par defaut, une doublure dans les essais. */
  readonly onTest: (key: string) => Promise<HttpResult<T>>;
  /** Dit le resultat d'un essai, sans jamais citer la cle. */
  readonly testSentence: (result: HttpResult<T>) => string;
  /** Ce que la zone d'etat dit sans cle enregistree et sans message en cours (par exemple : quelle cle sert a defaut). */
  readonly emptySentence?: string;
}

const UNUSABLE_SENTENCE =
  'Cette clé n’est pas utilisable : au moins 8 caractères, sans espace ni accent. Copiez-la telle que le portail la donne.';
const TESTING_SENTENCE = 'Essai en cours…';

function savedSentence(savedKey: string | null, emptySentence: string): string {
  return savedKey === null
    ? emptySentence
    : `Une clé de ${savedKey.length} caractères est enregistrée sur cet appareil.`;
}

/**
 * Le champ d'une cle d'API de Meteo-France : saisie masquee, affichage a la demande, enregistrement, essai,
 * effacement. La cle est gardee sur cet appareil (jamais dans une sauvegarde) et envoyee a Meteo-France seul, dans
 * un en-tete. Aucun message de ce champ ne la cite : on dit sa longueur, jamais son contenu.
 */
export function ApiKeyField<T>({
  label,
  savedKey,
  onSave,
  onTest,
  testSentence,
  emptySentence = '',
}: ApiKeyFieldProps<T>) {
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
    setNote(
      emptySentence === ''
        ? 'Clé effacée de cet appareil.'
        : `Clé effacée de cet appareil. ${emptySentence}`,
    );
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
        ? `${testSentence(result)} Elle n’est pas encore enregistrée : touchez « Enregistrer ».`
        : testSentence(result),
    );
  }

  return (
    <>
      <label className={styles.field}>
        {label}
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
        {note ?? savedSentence(savedKey, emptySentence)}
      </p>
    </>
  );
}
