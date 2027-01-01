import type { CSSProperties } from 'react';
import { useId, useMemo } from 'react';
import type { VerificationReport } from '../../data/clients/verification';
import { divergenceOutlook, divergencePhase } from '../../domain/divergence';
import type { ForecastBundle, Preferences } from '../../domain/types';
import { divergenceCards } from '../divergencePresentation';
import type { DivergenceCard, VerificationInput } from '../divergencePresentation';
import type { DatasetState } from '../hooks/useDataset';
import { modelColorVar } from '../modelPresentation';
import { SNOW_WATER_NOTE, waterUnit } from '../precipitationPresentation';
import styles from './DivergencePanel.module.css';

interface DivergencePanelProps {
  readonly bundle: ForecastBundle;
  /** Indice de « maintenant » dans la serie. */
  readonly nowIndex: number;
  readonly windUnit: Preferences['units']['wind'];
  readonly verification: DatasetState<VerificationReport>;
}

function verificationInput(state: DatasetState<VerificationReport>): VerificationInput {
  if (state.status === 'ready') {
    return { status: 'ready', verifications: state.value.verifications };
  }
  return state.status === 'error' ? { status: 'unavailable' } : { status: 'pending' };
}

function Card({ card, idBase }: { readonly card: DivergenceCard; readonly idBase: string }) {
  const titleId = `${idBase}-${card.variable}`;
  const captionId = `${titleId}-caption`;
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.title}>
        {card.title}
      </h3>
      <p className={styles.headline} data-provenance="forecast">
        {card.headline}
      </p>
      {card.rows.length > 0 && (
        // Le tableau defile dans son cadre quand la colonne est trop etroite : il ne deborde jamais de la page.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className={styles.scroller} role="region" aria-labelledby={captionId} tabIndex={0}>
          <table className={styles.table} data-provenance="forecast">
            <caption id={captionId} className="visually-hidden">
              {card.title} annoncée par chaque modèle {card.hourLabel}, du plus haut au plus bas
            </caption>
            <thead>
              <tr>
                <th scope="col">Modèle</th>
                <th scope="col">Maille</th>
                <th scope="col" className={styles.value}>
                  {card.title}
                </th>
              </tr>
            </thead>
            <tbody>
              {card.rows.map((row, index) => (
                <tr
                  key={row.model}
                  data-extreme={
                    index === 0 ? 'high' : index === card.rows.length - 1 ? 'low' : undefined
                  }
                  style={{ '--model': modelColorVar(row.model) } as CSSProperties}
                >
                  <th scope="row" className={styles.model}>
                    <span className={styles.dot} aria-hidden="true" />
                    {row.label}
                  </th>
                  <td data-donnee className={styles.mesh}>
                    {row.mesh}
                  </td>
                  <td data-donnee className={styles.value}>
                    {row.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {card.rain !== null && (
        <p className={styles.line} data-provenance="forecast">
          {card.rain}
        </p>
      )}
      <p className={styles.line} data-provenance="forecast">
        {card.peak}
      </p>
      {card.record !== null && (
        <p
          className={styles.record}
          data-provenance={card.record.provenance ?? undefined}
          data-record={card.record.provenance === null ? 'missing' : 'known'}
        >
          {card.record.text}
        </p>
      )}
    </section>
  );
}

/**
 * Ou et de combien les modeles s'ecartent sur les prochaines heures. Les chiffres sont des
 * previsions ; l'erreur passee porte sa propre provenance (mesure ou estimation). Aucune cause
 * meteorologique n'est avancee : seulement ce que le catalogue et la verification locale disent.
 */
export function DivergencePanel({
  bundle,
  nowIndex,
  windUnit,
  verification,
}: DivergencePanelProps) {
  const idBase = useId();
  const outlook = useMemo(() => divergenceOutlook(bundle, nowIndex), [bundle, nowIndex]);
  // Ce que les modeles annoncent sur la fenetre : les millimetres compares sont de l'eau, neige comprise.
  const phase = useMemo(() => divergencePhase(bundle, outlook), [bundle, outlook]);
  const cards = useMemo(
    () =>
      divergenceCards(outlook, { windUnit, verification: verificationInput(verification), phase }),
    [outlook, windUnit, verification, phase],
  );
  const hours = outlook.toIndex - outlook.fromIndex;

  if (cards.length === 0) {
    return (
      <p className="note">
        Moins de deux modèles couvrent les prochaines heures ici : il n’y a rien à comparer.
      </p>
    );
  }

  return (
    <div className={styles.panel}>
      <p className={styles.lede}>
        Pour chaque grandeur, l’heure des {hours} prochaines où les modèles s’écartent le plus, et
        qui s’oppose à qui. Un écart ne dit pas lequel des modèles a raison : l’erreur passée de
        chacun, mesurée ici, aide à en juger.
      </p>
      {cards.map((card) => (
        <Card key={card.variable} card={card} idBase={idBase} />
      ))}
      {waterUnit([phase]) !== 'mm' && cards.some((card) => card.variable === 'precipitation') && (
        <p className="note">{SNOW_WATER_NOTE}</p>
      )}
    </div>
  );
}
