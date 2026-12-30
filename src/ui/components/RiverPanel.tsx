import { Fragment, useMemo } from 'react';
import { observeRiver } from '../../domain/river';
import type { RiverData, RiverNeighbourView, RiverReading } from '../../domain/river';
import type { DatasetState } from '../hooks/useDataset';
import {
  RIVER_ERROR,
  RIVER_HEIGHT_NOTE,
  RIVER_LOADING,
  RIVER_NO_THRESHOLD_NOTE,
  RIVER_SOURCE_NOTE,
  RIVER_STALE_NOTE,
  VIGICRUES_URL,
  formatReading,
  measuredSentence,
  methodProvenance,
  neighbourHead,
  neighbourReadingText,
  noneSentence,
  oldSentence,
  quantityLabel,
  quietSentence,
  rangeSentence,
  readingProvenance,
  skippedSentence,
  stationSentence,
  statusSentence,
  trendSentence,
} from '../riverPresentation';
import { RiverChart } from './RiverChart';
import styles from './RiverPanel.module.css';

interface RiverPanelProps {
  readonly state: DatasetState<RiverData>;
  readonly now: Date;
}

const VIGICRUES_LABEL = 'Vigicrues, la vigilance officielle sur les cours d’eau';

function Footer({ stale, height }: { readonly stale: boolean; readonly height: boolean }) {
  return (
    <>
      {stale && <p className={styles.caveat}>{RIVER_STALE_NOTE}</p>}
      <p className={styles.caption}>
        {RIVER_NO_THRESHOLD_NOTE}{' '}
        <a href={VIGICRUES_URL} target="_blank" rel="noreferrer">
          {VIGICRUES_LABEL}
        </a>
        .
      </p>
      <p className={styles.caption}>{RIVER_SOURCE_NOTE}</p>
      {height && <p className={styles.caption}>{RIVER_HEIGHT_NOTE}</p>}
    </>
  );
}

function ReadingCard({
  reading,
  stationName,
}: {
  readonly reading: RiverReading;
  readonly stationName: string;
}) {
  const provenance = readingProvenance(reading);
  const old = oldSentence(reading);
  const range = rangeSentence(reading);
  return (
    <div className={styles.reading}>
      <h3 className={styles.readingTitle}>{quantityLabel(reading.quantity)}</h3>
      <p className={styles.value}>
        <strong data-donnee data-provenance={provenance}>
          {formatReading(reading.quantity, reading.value)}
        </strong>
        <span className={styles.age}>{measuredSentence(reading)}</span>
      </p>
      {old !== null && <p className={styles.caveat}>{old}</p>}
      <p data-provenance={provenance}>{trendSentence(reading)}</p>
      {range !== null && <p data-provenance={provenance}>{range}</p>}
      <p className={styles.caption}>{statusSentence(reading)}</p>
      <RiverChart reading={reading} stationName={stationName} />
    </div>
  );
}

function Neighbour({ view }: { readonly view: RiverNeighbourView }) {
  return (
    <li>
      <span className={styles.neighbourName}>{neighbourHead(view.station)}</span>{' '}
      {view.readings.map((reading, index) => (
        <Fragment key={reading.quantity}>
          {index > 0 && '\u00a0; '}
          <span data-donnee data-provenance={methodProvenance(reading.method)}>
            {neighbourReadingText(reading)}
          </span>
        </Fragment>
      ))}
      .
    </li>
  );
}

/**
 * Cours d'eau d'un lieu : la station de mesure la plus proche qui a transmis (hauteur, debit), son age,
 * sa tendance, ses extremes sur 48 h, l'etat de la donnee (brute tant que le producteur ne l'a pas
 * validee) et la maniere dont elle a ete obtenue (mesuree, ou calculee). Le service ne donne aucun
 * seuil : aucune phrase ne dit qu'un niveau est haut, bas ou dangereux, et le feuillet renvoie vers
 * Vigicrues, la vigilance officielle. Une station muette est dite, jamais remplacee par une valeur.
 */
export function RiverPanel({ state, now }: RiverPanelProps) {
  const data = state.status === 'ready' ? state.value : null;
  const observation = useMemo(
    () => (data === null ? null : observeRiver({ data, now })),
    [data, now],
  );
  if (state.status === 'idle' || state.status === 'loading') {
    return <p className={styles.muted}>{RIVER_LOADING}</p>;
  }
  if (state.status === 'error' || observation === null) {
    return <p className={styles.muted}>{RIVER_ERROR}</p>;
  }
  if (observation.status === 'none') {
    return <p className={styles.muted}>{noneSentence()}</p>;
  }
  if (observation.status === 'quiet') {
    return (
      <div className={styles.panel}>
        <p>{quietSentence(observation.nearest)}</p>
        <Footer stale={state.stale} height={false} />
      </div>
    );
  }
  const { station, skipped, readings, neighbours } = observation;
  return (
    <div className={styles.panel}>
      <p className={styles.station}>{stationSentence(station)}</p>
      {skipped !== null && <p className={styles.caveat}>{skippedSentence(skipped)}</p>}
      {readings.map((reading) => (
        <ReadingCard key={reading.quantity} reading={reading} stationName={station.name} />
      ))}
      {neighbours.length > 0 && (
        <>
          <p className={styles.tableTitle}>Autres stations proches</p>
          <ul className={styles.neighbours} aria-label="Autres stations proches">
            {neighbours.map((view) => (
              <Neighbour key={view.station.code} view={view} />
            ))}
          </ul>
        </>
      )}
      <Footer
        stale={state.stale}
        height={readings.some((reading) => reading.quantity === 'height')}
      />
    </div>
  );
}
