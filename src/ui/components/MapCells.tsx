import type { ForecastGrid } from '../../domain/grid';
import type { Preferences } from '../../domain/types';
import { mapCellsLists } from '../mapCellsPresentation';
import type { MapCellsLayer } from '../mapCellsPresentation';
import styles from './MapCells.module.css';

interface MapCellsProps {
  readonly grid: ForecastGrid;
  readonly index: number;
  readonly layer: MapCellsLayer;
  /** Carte du désaccord : la grille porte des écarts entre modèles, pas des valeurs. */
  readonly isSpread: boolean;
  /** Seuil sous lequel la carte ne colore plus la pluie. */
  readonly rainMinMm: number;
  /** Premier niveau de l'échelle d'écart : en dessous, la carte ne colore pas la case. */
  readonly spreadMin: number;
  /** Unité du vent des réglages ; km/h par défaut. */
  readonly windUnit?: Preferences['units']['wind'];
}

/**
 * Sous la carte : ses cases les plus marquées, en mots, avec leur distance et leur direction
 * depuis le lieu. La couleur seule ne se lit pas partout (lecteur d'écran, basse vision,
 * daltonisme) : cette liste dit la même chose, case pour case, et suit l'échéance choisie.
 * Une case sans valeur n'est pas classée et le dit, jamais un zéro.
 */
export function MapCells({
  grid,
  index,
  layer,
  isSpread,
  rainMinMm,
  spreadMin,
  windUnit,
}: MapCellsProps) {
  const { lists, note } = mapCellsLists({
    grid,
    index,
    layer,
    isSpread,
    rainMinMm,
    spreadMin,
    windUnit,
  });
  const shown = lists.filter((list) => list.items.length > 0);
  if (shown.length === 0 && note === null) {
    return null;
  }
  return (
    <section className={styles.cells} aria-label="Cases les plus marquées de la carte">
      {shown.map((list) => (
        <div key={list.title}>
          <h3 className={styles.title}>{list.title}</h3>
          <ul className={styles.list}>
            {list.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
      {note !== null && <p className={styles.note}>{note}</p>}
    </section>
  );
}
