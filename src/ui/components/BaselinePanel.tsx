import type { CSSProperties } from 'react';
import { useMemo } from 'react';
import type { VerificationReference, VerificationReport } from '../../data/clients/verification';
import { BASELINE_VARIABLE, baselineTables } from '../../domain/baselines';
import type { BaselineTable, ErrorTable, RainTable } from '../../domain/baselines';
import type { ClimateDaily } from '../../domain/normals';
import {
  SAMPLE_NOTE,
  collectingText,
  errorCells,
  rainCells,
  rainDaysText,
  tableNotes,
  tableTitle,
  tableUnit,
} from '../baselinePresentation';
import { MISSING } from '../format';
import type { DatasetState } from '../hooks/useDataset';
import { MODEL_LABELS, modelColorVar } from '../modelPresentation';
import { REANALYSIS_CAVEAT, referenceSentence } from '../referenceSentence';
import styles from './ReliabilityPanel.module.css';

/*
 * Le feuillet « Le modele fait-il mieux que "demain comme aujourd'hui" ? » (K6). L'erreur de chaque
 * modele a un jour d'echeance, a cote de celle de deux regles sans modele, sur les memes jours. Les
 * chiffres viennent de `domain/baselines.ts`, les phrases de `baselinePresentation.ts` : ici, des
 * tableaux. La reference (mesure d'une station ou reanalyse) porte sa provenance, posee sur chaque chiffre.
 */

const NBSP = '\u00a0';

function ErrorTableView({
  table,
  reference,
}: {
  readonly table: ErrorTable;
  readonly reference: VerificationReference | undefined;
}) {
  const unit = tableUnit(table.kind);
  const showNormal = table.normal !== 'none';
  const title = tableTitle(table.kind);
  return (
    <>
      <h3>
        {title} <span className={styles.unit}>erreur moyenne en {unit}</span>
      </h3>
      <ReferenceLine table={table} reference={reference} />
      <div
        className={styles.scroller}
        role="region"
        aria-label={`Erreur du modèle et des règles simples, ${title.toLowerCase()}`}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <table className={styles.table}>
          <caption className="visually-hidden">
            Erreur moyenne ({unit}) du modèle, de «{NBSP}demain comme aujourd’hui{NBSP}»
            {showNormal ? ' et de la normale' : ''}, {title.toLowerCase()}, sur les mêmes jours
          </caption>
          <thead>
            <tr>
              <th scope="col">Modèle</th>
              <th scope="col">Erreur du modèle</th>
              <th scope="col">Demain comme aujourd’hui</th>
              {showNormal && <th scope="col">Normale 1991-2020</th>}
              <th scope="col">Jours</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map(({ model, line }) => {
              const cells = errorCells(line);
              return (
                <tr key={model} style={{ '--model': modelColorVar(model) } as CSSProperties}>
                  <th scope="row" className={styles.model}>
                    <span className={styles.dot} aria-hidden="true" />
                    {MODEL_LABELS[model]}
                  </th>
                  {cells === null ? (
                    <td colSpan={showNormal ? 3 : 2} className={styles.muted}>
                      {collectingText(line)}
                    </td>
                  ) : (
                    <>
                      <Figure
                        provenance={table.provenance}
                        value={cells.model}
                        best={cells.best.includes('model')}
                      />
                      <Figure
                        provenance={table.provenance}
                        value={cells.persistence}
                        best={cells.best.includes('persistence')}
                      />
                      {showNormal &&
                        (cells.normal === null ? (
                          <td className={styles.muted}>{MISSING}</td>
                        ) : (
                          <Figure
                            provenance={table.provenance}
                            value={cells.normal}
                            best={cells.best.includes('normal')}
                          />
                        ))}
                    </>
                  )}
                  <td data-donnee data-provenance={table.provenance}>
                    {line.days}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function RainTableView({
  table,
  reference,
}: {
  readonly table: RainTable;
  readonly reference: VerificationReference | undefined;
}) {
  const title = tableTitle('rain');
  return (
    <>
      <h3>{title}</h3>
      <ReferenceLine table={table} reference={reference} />
      <div
        className={styles.scroller}
        role="region"
        aria-label="Jours bien annoncés par le modèle et par les règles simples, pluie"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <table className={styles.table}>
          <caption className="visually-hidden">
            Jours de pluie ou secs bien annoncés par le modèle, par «{NBSP}demain comme aujourd’hui
            {NBSP}» et par «{NBSP}toujours la situation la plus fréquente{NBSP}», sur les mêmes
            jours
          </caption>
          <thead>
            <tr>
              <th scope="col">Modèle</th>
              <th scope="col">Jours bien annoncés</th>
              <th scope="col">Demain comme aujourd’hui</th>
              <th scope="col">Toujours la situation la plus fréquente</th>
              <th scope="col">Jours comparables</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map(({ model, line }) => {
              const cells = rainCells(line);
              return (
                <tr key={model} style={{ '--model': modelColorVar(model) } as CSSProperties}>
                  <th scope="row" className={styles.model}>
                    <span className={styles.dot} aria-hidden="true" />
                    {MODEL_LABELS[model]}
                  </th>
                  {cells === null ? (
                    <td colSpan={3} className={styles.muted}>
                      {collectingText(line)}
                    </td>
                  ) : (
                    <>
                      <Figure
                        provenance={table.provenance}
                        value={cells.model}
                        best={cells.best.includes('model')}
                      />
                      <Figure
                        provenance={table.provenance}
                        value={cells.persistence}
                        best={cells.best.includes('persistence')}
                      />
                      <Figure
                        provenance={table.provenance}
                        value={cells.majority}
                        best={cells.best.includes('majority')}
                      />
                    </>
                  )}
                  <td data-donnee data-provenance={table.provenance}>
                    {rainDaysText(line)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Une case chiffree : la valeur porte la provenance de la reference, la plus favorable est soulignee. */
function Figure({
  value,
  provenance,
  best,
}: {
  readonly value: string;
  readonly provenance: BaselineTable['provenance'];
  readonly best: boolean;
}) {
  return (
    <td className={styles.value} data-best={best || undefined}>
      <span data-donnee data-provenance={provenance}>
        {value}
      </span>
      {best && <span className="visually-hidden"> (la meilleure de la ligne)</span>}
    </td>
  );
}

/** Contre quoi tout est compare : mesure d'une station (observe) ou reanalyse (estime). */
function ReferenceLine({
  table,
  reference,
}: {
  readonly table: BaselineTable;
  readonly reference: VerificationReference | undefined;
}) {
  if (reference === undefined) {
    return null;
  }
  return (
    <ul className={styles.references}>
      <li data-provenance={table.provenance}>
        <span className={styles.pastille} aria-hidden="true" />
        Référence{NBSP}: {referenceSentence(reference)}.
      </li>
    </ul>
  );
}

interface BaselinePanelProps {
  readonly state: DatasetState<VerificationReport>;
  /** Le climat 1991-2020 du lieu, deja charge pour l'ecart a la normale ; null tant qu'il ne l'est pas. */
  readonly climate: ClimateDaily | null;
}

export function BaselinePanel({ state, climate }: BaselinePanelProps) {
  const tables = useMemo(
    () => (state.status === 'ready' ? baselineTables(state.value.baselines, climate) : []),
    [state, climate],
  );
  if (state.status === 'idle') {
    return null;
  }
  if (state.status === 'loading') {
    return (
      <div className={styles.loading} aria-busy="true">
        <p className="note">Rapprochement des prévisions passées et des mesures…</p>
        <div className={styles.skeleton} />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      // Pas de role="alert" : le feuillet « Qui a vu juste » annonce deja l'echec de la meme lecture.
      <p className={styles.error}>
        Comparaison indisponible : le service des prévisions passées ou des mesures ne répond pas.
      </p>
    );
  }
  if (tables.length === 0) {
    return (
      <p className={styles.muted}>
        Pas encore assez de données appariées pour comparer les modèles à une règle simple. La
        comparaison reprendra automatiquement à la prochaine consultation.
      </p>
    );
  }
  const { references } = state.value;
  return (
    <div className={styles.panel}>
      <div className={styles.method}>
        <p>
          Une erreur moyenne ne dit pas, seule, si un modèle est bon : elle se lit à côté de ce que
          donnerait une règle sans aucun modèle. Pour la prévision émise la veille, l’erreur de
          chaque modèle est mise face à deux règles : «{NBSP}demain comme aujourd’hui{NBSP}» (la
          prévision d’un jour est la mesure de la veille) et la normale du jour. Tout se compare
          jour par jour, sur les mêmes jours.
        </p>
        <p className={styles.caveat}>{SAMPLE_NOTE}</p>
        {tables.some((table) => table.provenance === 'estimated') && (
          <p className={styles.caveat}>{REANALYSIS_CAVEAT}</p>
        )}
      </div>
      {tables.map((table) => {
        const reference = references.find(
          (candidate) => candidate.variable === BASELINE_VARIABLE[table.kind],
        );
        return (
          <section key={table.kind} className={styles.section}>
            {table.kind === 'rain' ? (
              <RainTableView table={table} reference={reference} />
            ) : (
              <ErrorTableView table={table} reference={reference} />
            )}
            {tableNotes(table).map((note) => (
              <p key={note} className={styles.caption}>
                {note}
              </p>
            ))}
          </section>
        );
      })}
    </div>
  );
}
