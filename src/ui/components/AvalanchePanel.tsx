import { httpStatusOf } from '../../data/clients/http';
import { bulletinStatus } from '../../domain/avalanche';
import type { AvalancheBulletin } from '../../domain/avalanche';
import type { Massif } from '../../domain/massif';
import {
  AVALANCHE_ALTITUDE_NOTE,
  AVALANCHE_SOURCE_NOTE,
  MOUNTAIN_BULLETINS_URL,
  bandRows,
  expiredSentence,
  failureSentence,
  indexLabel,
  issuedSentence,
  nextDayHeading,
  officialBulletinUrl,
  placeAltitudeSentence,
  slopesSentence,
  validUntilSentence,
} from '../avalanchePresentation';
import type { AvalancheView } from '../avalancheView';
import styles from './AvalanchePanel.module.css';

interface AvalanchePanelProps {
  readonly view: AvalancheView;
  /** L'altitude du lieu, lue dans la prevision, a cote des tranches du bulletin. */
  readonly elevation: number;
  readonly now: Date;
  /** Ouvre les reglages, la ou se saisit la cle. */
  readonly onOpenSettings: () => void;
}

function OfficialLink({ massif }: { readonly massif: Massif }) {
  return (
    <a
      className={styles.link}
      href={officialBulletinUrl(massif.zone)}
      target="_blank"
      rel="noreferrer"
    >
      Bulletin officiel de Météo-France
    </a>
  );
}

function Heading({ massif }: { readonly massif: Massif }) {
  return (
    <p className={styles.headline}>
      {massif.name} · {massif.zone}
    </p>
  );
}

/** Un texte du bulletin, cite tel que publie, avec sa provenance : une prevision de Meteo-France. */
function Published({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div className={styles.block} data-provenance="forecast">
      <p className={styles.label}>{label}</p>
      <p className={styles.text}>{children}</p>
    </div>
  );
}

function Bulletin({
  bulletin,
  massif,
  stale,
  elevation,
  now,
}: {
  readonly bulletin: AvalancheBulletin;
  readonly massif: Massif;
  readonly stale: boolean;
  readonly elevation: number;
  readonly now: Date;
}) {
  const rows = bandRows(bulletin.bands);
  const { nextDay, slopes, stability } = bulletin;
  const nextLabel =
    nextDay.label ?? (nextDay.maxIndex === null ? null : indexLabel(nextDay.maxIndex));
  const hasNextDay = nextLabel !== null || nextDay.comment !== null;
  const hasDetailedTexts = bulletin.spontaneous !== null || bulletin.triggered !== null;
  return (
    <div className={styles.panel}>
      <Heading massif={massif} />
      <p className={styles.meta}>
        {issuedSentence(bulletin.issuedUtcMs, now)},{' '}
        {validUntilSentence(bulletin.validUntilUtcMs, now)} (heure de Paris).
      </p>
      {bulletin.amended && <p className={styles.meta}>Bulletin amendé.</p>}
      {stale && <p className={styles.meta}>Copie enregistrée : le réseau ne répond pas.</p>}
      {bulletin.notice !== null && (
        <p className={styles.notice} data-provenance="forecast">
          Avis de Météo-France : {bulletin.notice}
        </p>
      )}
      <ul
        className={styles.bands}
        aria-label="Indice de risque par tranche d’altitude"
        data-provenance="forecast"
      >
        {rows.map((row) => (
          <li key={row.key}>
            <span>{row.scope}</span> : <strong data-donnee>{row.risk}</strong>
            {row.evolution === null ? '' : `, ${row.evolution}`}
          </li>
        ))}
      </ul>
      {bulletin.riskComment !== null && (
        <p className={styles.quote} data-provenance="forecast">
          « {bulletin.riskComment} »
        </p>
      )}
      <p>{placeAltitudeSentence(elevation)}</p>
      <p className={styles.caption}>{AVALANCHE_ALTITUDE_NOTE}</p>
      <p data-provenance="forecast">{slopesSentence(slopes.orientations)}</p>
      {slopes.comment !== null && (
        <p className={styles.quote} data-provenance="forecast">
          « {slopes.comment} »
        </p>
      )}
      {bulletin.spontaneous !== null && (
        <Published label="Départs spontanés">{bulletin.spontaneous}</Published>
      )}
      {bulletin.triggered !== null && (
        <Published label="Déclenchements par un skieur">{bulletin.triggered}</Published>
      )}
      {!hasDetailedTexts && bulletin.summary !== null && (
        <p className={styles.text} data-provenance="forecast">
          {bulletin.summary}
        </p>
      )}
      {hasNextDay && (
        <div className={styles.block} data-provenance="forecast">
          <h3 className={styles.subtitle}>{nextDayHeading(nextDay.dateWall)}</h3>
          {nextLabel !== null && <p>{nextLabel}</p>}
          {nextDay.comment !== null && <p className={styles.text}>{nextDay.comment}</p>}
        </div>
      )}
      {(stability.title !== null || stability.text !== null) && (
        <details className={styles.details}>
          <summary>Situation avalancheuse</summary>
          {stability.title !== null && (
            <p className={styles.textTitle} data-provenance="forecast">
              {stability.title}
            </p>
          )}
          {stability.text !== null && (
            <p className={styles.text} data-provenance="forecast">
              {stability.text}
            </p>
          )}
        </details>
      )}
      {bulletin.snowQuality !== null && (
        <details className={styles.details}>
          <summary>Neige et conditions</summary>
          <p className={styles.text} data-provenance="forecast">
            {bulletin.snowQuality}
          </p>
        </details>
      )}
      <p className={styles.caption}>{AVALANCHE_SOURCE_NOTE}</p>
      <OfficialLink massif={massif} />
    </div>
  );
}

/**
 * Le bulletin d'estimation du risque d'avalanche de Meteo-France pour le massif du lieu, cite tel que
 * publie : indice par tranche d'altitude, pentes, departs, tendance du lendemain, avec son heure
 * d'emission et son echeance. Aucune couleur de danger, aucun resume, aucun verdict de Relevé. Un bulletin
 * perime se dit perime et n'est jamais montre comme celui du jour.
 */
export function AvalanchePanel({ view, elevation, now, onOpenSettings }: AvalanchePanelProps) {
  if (view.kind === 'outlines-unavailable') {
    return (
      <div className={styles.panel}>
        <p className={styles.muted}>
          Les contours des massifs n’ont pas pu être lus : Relevé ne peut pas dire si ce lieu est
          dans un massif. Réessayez plus tard, ou consultez les{' '}
          <a href={MOUNTAIN_BULLETINS_URL} target="_blank" rel="noreferrer">
            bulletins de Météo-France
          </a>
          .
        </p>
      </div>
    );
  }
  const { massif } = view;
  if (view.kind === 'no-key') {
    return (
      <div className={styles.panel}>
        <Heading massif={massif} />
        <p>
          Ce lieu est dans le massif {massif.name} ({massif.zone}). Météo-France y publie un
          bulletin d’estimation du risque d’avalanche chaque jour de la saison, de novembre à mai.
          Relevé peut le citer tel quel avec votre clé personnelle et gratuite ; aucune demande
          n’est faite sans elle.
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={onOpenSettings}>
            Régler la clé
          </button>
          <OfficialLink massif={massif} />
        </div>
      </div>
    );
  }
  const { state } = view;
  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <div className={styles.panel}>
        <Heading massif={massif} />
        <p className={styles.muted}>Lecture du bulletin…</p>
      </div>
    );
  }
  if (state.status === 'error') {
    const status = httpStatusOf(state.failure);
    return (
      <div className={styles.panel}>
        <Heading massif={massif} />
        <p>{failureSentence(state.failure)}</p>
        <div className={styles.actions}>
          {(status === 401 || status === 403) && (
            <button type="button" className={styles.button} onClick={onOpenSettings}>
              Régler la clé
            </button>
          )}
          <OfficialLink massif={massif} />
        </div>
      </div>
    );
  }
  const bulletin = state.value;
  if (bulletinStatus(bulletin.validUntilUtcMs, now.getTime()) === 'expired') {
    return (
      <div className={styles.panel}>
        <Heading massif={massif} />
        <p>{expiredSentence(bulletin.validUntilUtcMs)}</p>
        <OfficialLink massif={massif} />
      </div>
    );
  }
  return (
    <Bulletin
      bulletin={bulletin}
      massif={massif}
      stale={state.stale}
      elevation={elevation}
      now={now}
    />
  );
}
