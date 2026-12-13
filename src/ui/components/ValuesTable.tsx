import type { ValuesData } from '../valuesTables';

/** Le tableau d'un graphique (voir `valuesTables.ts`) : la légende dit la provenance, la première colonne est l'en-tête de ligne. */
export function ValuesTable({ data }: { readonly data: ValuesData }) {
  return (
    <table>
      <caption>{data.caption}</caption>
      <thead>
        <tr>
          {data.columns.map((column, index) => (
            // Deux colonnes peuvent porter le même nom (deux lieux homonymes) : la position départage.
            <th scope="col" key={`${index}-${column}`}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.header}</th>
            {row.cells.map((cell, index) => (
              <td key={`${row.key}-${index}`}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
