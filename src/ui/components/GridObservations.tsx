import type { ForecastGrid } from '../../domain/grid';
import type { GridObservation } from '../../domain/gridLayers';
import type { Preferences } from '../../domain/types';
import type { ForecastLayer } from '../forecastPaint';
import { observationList } from '../gridObservationPresentation';
import styles from './MapCells.module.css';

interface GridObservationsProps {
  readonly observations: readonly GridObservation[];
  readonly grid: ForecastGrid;
  readonly index: number;
  readonly layer: ForecastLayer;
  readonly windUnit: Preferences['units']['wind'];
}

/**
 * Sous la carte de prévision : les mesures des aérodromes posées sur elle, en mots, chacune avec sa
 * distance, son altitude, l'âge de son bulletin et, à côté, ce que prévoit la case qui la contient.
 * La mesure est observée, la case prévue : deux valeurs, jamais fondues. Une mesure absente du bulletin
 * est dite absente, jamais lue comme un zéro.
 */
export function GridObservations({
  observations,
  grid,
  index,
  layer,
  windUnit,
}: GridObservationsProps) {
  const list = observationList({ observations, grid, index, layer, windUnit });
  if (list === null) {
    return null;
  }
  return (
    <section className={styles.cells} aria-label="Mesures d’aérodromes de la carte">
      <div>
        <h3 className={styles.title}>{list.title}</h3>
        {list.items.length > 0 && (
          <ul className={styles.list}>
            {list.items.map((item) => (
              <li key={item.id}>
                {item.where} :{' '}
                {item.measured === null ? (
                  item.absent
                ) : (
                  <span data-donnee data-provenance="observed">
                    {item.measured}
                  </span>
                )}
                , bulletin d’il y a {item.age}
                {item.old ? ' (ancien)' : ''}. Prévu dans la case :{' '}
                {item.forecast === null ? (
                  'aucune valeur'
                ) : (
                  <span data-donnee data-provenance="forecast">
                    {item.forecast}
                  </span>
                )}
                .
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className={styles.note}>{list.note}</p>
    </section>
  );
}
