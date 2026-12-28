import { useMemo } from 'react';
import type { ClimateDaily } from '../../domain/normals';
import { comparableDays, standingOf } from '../../domain/records';
import type { ClimateSeries, ComparableDays, Standing } from '../../domain/records';
import type { ModelId } from '../../domain/types';
import {
  RECORDS_NOT_ENOUGH,
  extremeDate,
  extremeValue,
  forecastClause,
  rankClause,
  recordsCaveat,
  recordsTableTitle,
} from '../recordsPresentation';
import styles from './RecordsPanel.module.css';

interface RecordsPanelProps {
  readonly climate: ClimateDaily;
  /** Date locale 'AAAA-MM-JJ' du jour : la fenetre des jours comparables en est tiree. */
  readonly today: string;
  /** Le modele retenu pour aujourd'hui et ses extremes prevus ; null sans prevision pour ce jour. */
  readonly model: ModelId | null;
  readonly tempMax: number | null;
  readonly tempMin: number | null;
}

interface SeriesRow {
  readonly series: ClimateSeries;
  readonly slug: 'max' | 'min';
  readonly value: number | null;
  readonly days: ComparableDays;
  readonly standing: Standing | null;
}

/**
 * Ou se place la prevision du jour parmi les jours comparables de 1991 a 2020, et les extremes de ces jours.
 * La prevision porte la provenance `forecast` et le modele qui la fait ; le rang et les extremes viennent de la
 * reanalyse ERA5 et portent `estimated`. Le mot « record » n'apparait que dans la note qui le nie.
 */
export function RecordsPanel({ climate, today, model, tempMax, tempMin }: RecordsPanelProps) {
  const rows = useMemo(() => {
    const built: SeriesRow[] = [];
    const forecast = { tempMax, tempMin };
    for (const [series, slug] of [
      ['tempMax', 'max'],
      ['tempMin', 'min'],
    ] as const) {
      const days = comparableDays(climate, today.slice(5), series);
      if (days === null) {
        continue;
      }
      const value = forecast[series];
      built.push({
        series,
        slug,
        value,
        days,
        standing: value === null ? null : standingOf(days, value),
      });
    }
    return built;
  }, [climate, today, tempMax, tempMin]);

  if (rows.length === 0) {
    return <p className={styles.note}>{RECORDS_NOT_ENOUGH}</p>;
  }

  return (
    <div className={styles.panel}>
      {model !== null &&
        rows.map((row) =>
          row.value === null || row.standing === null ? null : (
            <p key={row.slug} className={styles.lead}>
              <span data-donnee={`records-${row.slug}-prevu`} data-provenance="forecast">
                {forecastClause({ model, series: row.series, value: row.value })}
              </span>
              {' : '}
              <span data-donnee={`records-${row.slug}-rang`} data-provenance="estimated">
                {rankClause(row.standing)}
              </span>
              .
            </p>
          ),
        )}

      <div className={styles.tables}>
        {rows.map((row) => (
          <table key={row.slug} className={styles.table}>
            <caption className={styles.tableTitle}>
              {recordsTableTitle({
                series: row.series,
                samples: row.days.values.length,
                years: row.days.years,
              })}
            </caption>
            <tbody>
              {(
                [
                  ['Le plus bas', 'plus-bas', 'lowest'],
                  ['Le plus haut', 'plus-haut', 'highest'],
                ] as const
              ).map(([label, slug, key]) => (
                <tr key={slug}>
                  <th scope="row">{label}</th>
                  <td data-donnee={`records-${row.slug}-${slug}`} data-provenance="estimated">
                    {extremeValue(row.days[key])}{' '}
                    <span className={styles.sub}>{extremeDate(row.days[key])}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>

      <p className={styles.note}>{recordsCaveat()}</p>
    </div>
  );
}
