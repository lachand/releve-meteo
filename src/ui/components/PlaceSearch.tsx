import { useId, useState } from 'react';
import type { FocusEvent } from 'react';
import type { Place } from '../../domain/types';
import { useGeolocation } from '../hooks/useGeolocation';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import styles from './PlaceSearch.module.css';

interface PlaceSearchProps {
  readonly onSelect: (place: Place) => void;
  /** Lieux ouverts ces derniers temps, deja sans favori ni lieu ouvert, du plus recent au plus ancien. */
  readonly recents?: readonly Place[];
  readonly onClearRecents?: () => void;
}

function label(place: Place): string {
  const name = place.alias ?? place.name;
  return place.admin !== null ? `${name}, ${place.admin}` : name;
}

export function PlaceSearch({ onSelect, recents = [], onClearRecents }: PlaceSearchProps) {
  const [query, setQuery] = useState('');
  // Les lieux recents se proposent tant que le focus est dans la recherche et qu'on n'a rien tape.
  const [focused, setFocused] = useState(false);
  const recentsTitleId = useId();
  const searchState = usePlaceSearch(query);
  const geolocation = useGeolocation((place) => {
    onSelect(place);
    setQuery('');
  });

  function selectPlace(place: Place): void {
    onSelect(place);
    setQuery('');
    setFocused(false);
  }

  // Le focus qui passe d'un bouton de la liste a un autre reste dans la recherche : seul celui qui en sort la ferme.
  function leaveSearch(event: FocusEvent<HTMLDivElement>): void {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setFocused(false);
    }
  }

  const showRecents = focused && query.trim() === '' && recents.length > 0;

  return (
    <div className={styles.wrapper} onFocus={() => setFocused(true)} onBlur={leaveSearch}>
      <div className={styles.inputRow}>
        <input
          type="search"
          aria-label="Chercher une commune"
          placeholder="Chercher une commune"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className={styles.locateButton}
          onClick={geolocation.locate}
          disabled={!geolocation.isSupported || geolocation.state.status === 'loading'}
          aria-label="Utiliser ma position"
          title="Utiliser ma position"
        >
          ⌖
        </button>
      </div>

      {searchState.status === 'loading' && <p className={styles.status}>Recherche…</p>}
      {searchState.status === 'empty' && (
        <p className={styles.status}>Aucune commune trouvee pour « {query} ».</p>
      )}
      {searchState.status === 'error' && (
        <p className={styles.status} role="alert">
          La recherche a echoue. Reessayez.
        </p>
      )}
      {geolocation.state.status === 'error' && (
        <p className={styles.status} role="alert">
          {geolocation.state.message}
        </p>
      )}

      {showRecents && (
        <div className={styles.recents} role="group" aria-labelledby={recentsTitleId}>
          <p id={recentsTitleId} className={styles.recentsTitle}>
            Lieux récents
          </p>
          <ul>
            {recents.map((place) => (
              <li key={place.id}>
                <button type="button" onClick={() => selectPlace(place)}>
                  {label(place)}
                </button>
              </li>
            ))}
          </ul>
          {onClearRecents !== undefined && (
            <button type="button" className={styles.clearRecents} onClick={onClearRecents}>
              Effacer cette liste
            </button>
          )}
        </div>
      )}

      {searchState.status === 'ready' && (
        <ul className={styles.results}>
          {searchState.places.map((place) => (
            <li key={place.id}>
              <button type="button" onClick={() => selectPlace(place)}>
                {place.name}
                {place.admin !== null ? `, ${place.admin}` : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
