import type { ReactNode } from 'react';
import { rainReliability } from '../../domain/rainCalibration';
import type { RainBin } from '../../domain/rainCalibration';
import { formatInteger } from '../format';
import { useRainRecords } from '../hooks/useStoredHistory';
import {
  RAIN_CAPTION,
  RAIN_EMPTY,
  RAIN_NOTE,
  rainBinAnnounced,
  rainBinLabel,
  rainBinObserved,
  rainBinProvenance,
  rainBinReading,
  rainHeadline,
  rainPendingLine,
  rainSourceLine,
  rainVerdict,
  rainVerdictProvenance,
} from '../rainCalibrationPresentation';
import styles from './RainCalibrationPanel.module.css';

interface RainCalibrationPanelProps {
  readonly placeId: string;
  /** Change quand un jour a pu etre tranche (station ou reanalyse) : relit alors le bilan. */
  readonly refreshKey: string;
}

/** Une valeur du tableau : etiquetee de sa provenance, ou une valeur absente, qui n'en porte aucune. */
function Value({
  provenance,
  children,
}: {
  readonly provenance: 'forecast' | 'observed' | 'estimated' | null;
  readonly children: ReactNode;
}) {
  return provenance === null ? (
    <td>{children}</td>
  ) : (
    <td data-donnee data-provenance={provenance}>
      {children}
    </td>
  );
}

function BinRow({ bin }: { readonly bin: RainBin }) {
  return (
    <tr>
      <th scope="row">{rainBinLabel(bin)}</th>
      <td className={styles.count}>{formatInteger(bin.days)}</td>
      <Value provenance={bin.announced === null ? null : 'forecast'}>{rainBinAnnounced(bin)}</Value>
      <Value provenance={bin.observed === null ? null : rainBinProvenance(bin)}>
        {rainBinObserved(bin)}
      </Value>
      <td className={styles.reading}>{rainBinReading(bin)}</td>
    </tr>
  );
}

/**
 * Les probabilites de pluie annoncees sont-elles justes ? Chaque jour annonce
 * la veille (la part des membres de l'ensemble qui prevoient au moins 1 mm) est
 * garde sur cet appareil, puis tranche pluvieux ou sec d'apres la station
 * (observe) ou la reanalyse ERA5 (estime). Rien n'est conclu avant assez de jours.
 */
export function RainCalibrationPanel({ placeId, refreshKey }: RainCalibrationPanelProps) {
  const records = useRainRecords(placeId, refreshKey);

  if (records === null) {
    return <p className={styles.muted}>Lecture du bilan…</p>;
  }
  const summary = rainReliability(records);
  if (summary === null) {
    return <p className={styles.muted}>{RAIN_EMPTY}</p>;
  }
  const pending = rainPendingLine(summary);
  if (summary.days === 0) {
    return (
      <div className={styles.panel}>
        <p className={styles.headline}>{rainHeadline(summary)}</p>
        {pending === null ? null : <p className={styles.muted}>{pending}</p>}
      </div>
    );
  }
  const captionId = 'probabilites-legende';
  const source = rainSourceLine(summary);
  return (
    <div className={styles.panel}>
      <p className={styles.headline}>{rainHeadline(summary)}</p>
      <p className={styles.verdict} data-provenance={rainVerdictProvenance(summary) ?? undefined}>
        {rainVerdict(summary)}
      </p>
      <p id={captionId} className={styles.caption}>
        {RAIN_CAPTION}
      </p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className={styles.scroller} role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className={styles.table} aria-labelledby={captionId}>
          <thead>
            <tr>
              <th scope="col">Annoncé la veille</th>
              <th scope="col">Jours</th>
              <th scope="col">Annoncé en moyenne</th>
              <th scope="col">Pluie observée</th>
              <th scope="col">Lecture</th>
            </tr>
          </thead>
          <tbody>
            {summary.bins.map((bin) => (
              <BinRow key={bin.from} bin={bin} />
            ))}
          </tbody>
        </table>
      </div>
      {source === null ? null : <p className={styles.note}>{source}</p>}
      {pending === null ? null : <p className={styles.note}>{pending}</p>}
      <p className={styles.note}>{RAIN_NOTE}</p>
    </div>
  );
}
