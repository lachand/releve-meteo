import { useId } from 'react';
import { DESIGN_DIRECTIONS } from '../../domain/designDirections';
import type { DesignDirection } from '../../domain/designDirections';
import { DIRECTION_TEXTS } from '../designDirections';
import styles from './DirectionPicker.module.css';

interface DirectionPickerProps {
  readonly value: DesignDirection;
  readonly onChange: (direction: DesignDirection) => void;
}

/**
 * Choix de la direction visuelle (DESIGN.md section 10). Chaque carte montre un petit apercu VIVANT : il
 * reprend les jetons de sa direction (`data-preview-direction`, styles/directions.css), clairs ou sombres
 * selon le theme en cours, donc il ne ment jamais sur ce que le choix donnera. L'apercu est decoratif ; le
 * nom et la description sont ce que lit un lecteur d'ecran.
 */
export function DirectionPicker({ value, onChange }: DirectionPickerProps) {
  const groupId = useId();
  return (
    <fieldset className={styles.group}>
      <legend className="eyebrow">Style</legend>
      <p className={styles.note}>
        Le style ne change ni les données ni leur provenance : les couleurs officielles de la
        vigilance et les marques d’observé, d’estimé et de prévu restent les mêmes.
      </p>
      <div className={styles.options}>
        {DESIGN_DIRECTIONS.map((direction) => {
          const { name, description } = DIRECTION_TEXTS[direction];
          const nameId = `${groupId}-${direction}-nom`;
          const descriptionId = `${groupId}-${direction}-description`;
          return (
            <label key={direction} className={styles.card}>
              <input
                type="radio"
                name={`${groupId}-direction`}
                value={direction}
                checked={value === direction}
                onChange={() => onChange(direction)}
                aria-labelledby={nameId}
                aria-describedby={descriptionId}
                className={styles.radio}
              />
              <span
                className={styles.preview}
                data-preview-direction={direction}
                aria-hidden="true"
              >
                <span className={styles.sheet}>
                  <span className={styles.place}>Lyon</span>
                  <span className={styles.reading}>18,4 °C</span>
                  <span className={styles.traces}>
                    <span className={styles.traceA} />
                    <span className={styles.traceB} />
                    <span className={styles.traceC} />
                  </span>
                </span>
              </span>
              <span id={nameId} className={styles.name}>
                {name}
              </span>
              <span id={descriptionId} className={styles.description}>
                {description}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
