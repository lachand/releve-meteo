import { useEffect, useRef } from 'react';
import type { RainOutlookHour } from '../../domain/ensemble';
import type { PrecipitationPhase } from '../../domain/precipitationPhase';
import { Chart, TOOLTIP_STYLE, axisX, axisY, hachurePattern, ink } from '../chartTheme';
import { formatHour, formatOneDecimal, formatPercent } from '../format';
import { SNOW_WATER_NOTE, waterUnit, wetNoun, wetPartitive } from '../precipitationPresentation';
import { rainOutlookValues } from '../valuesTables';
import { ChartValues } from './ChartValues';
import styles from './RainOutlookChart.module.css';
import { ValuesTable } from './ValuesTable';

interface RainOutlookChartProps {
  /** null : ensemble en chargement ou indisponible. */
  readonly hours: readonly RainOutlookHour[] | null;
  readonly memberCount: number;
  /**
   * Ce que la prevision deterministe annonce sur ces heures. Les membres de l'ensemble comptent l'eau tombee
   * sans dire sa phase : le graphique dit « pluie » tant que la prevision n'annonce que de la pluie, et
   * « précipitations » (en mm d'eau) des qu'elle annonce de la neige, un melange ou une phase inconnue.
   */
  readonly phase?: PrecipitationPhase;
}

/**
 * Probabilite de pluie heure par heure : la part des membres de l'ensemble
 * ECMWF qui annoncent de la pluie. Ce n'est pas une certitude de modele
 * unique mais un desaccord mesure entre trajectoires plausibles ; barres
 * hachurees, car c'est une prevision. Une heure sans membre reste vide.
 */
export function RainOutlookChart({ hours, memberCount, phase = 'dry' }: RainOutlookChartProps) {
  const unit = waterUnit([phase]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || hours === null || hours.length === 0) {
      return;
    }
    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: hours.map((hour) => formatHour(hour.time)),
        datasets: [
          {
            data: hours.map((hour) => (hour.probability === null ? null : hour.probability * 100)),
            backgroundColor: hachurePattern(ink(), 6, 1.5),
            borderColor: ink(),
            borderWidth: 1,
            borderSkipped: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: { x: axisX(8), y: { ...axisY('%'), min: 0, max: 100 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...TOOLTIP_STYLE,
            callbacks: {
              label: (item) => {
                const hour = hours[item.dataIndex];
                if (hour === undefined || hour.probability === null) {
                  return 'aucun membre';
                }
                const amounts =
                  hour.median === null || hour.p90 === null
                    ? ''
                    : `, cumul probable ${formatOneDecimal(hour.median)} ${unit}, jusqu’à ${formatOneDecimal(hour.p90)} ${unit} dans 1 cas sur 10`;
                return `${formatPercent(hour.probability)} des membres annoncent ${wetPartitive(phase)}${amounts}`;
              },
            },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [hours, phase, unit]);

  if (hours === null || hours.length === 0) {
    return (
      <p className={styles.caption}>
        L’ensemble ECMWF se charge ou n’est pas disponible : pas de probabilité de {wetNoun(phase)}{' '}
        pour l’instant.
      </p>
    );
  }
  return (
    <figure className={styles.figure}>
      <div className={styles.chart}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Probabilité de ${wetNoun(phase)} heure par heure sur 72 heures, ensemble ECMWF`}
        />
      </div>
      <figcaption className={styles.caption}>
        Part des {memberCount} membres de l’ensemble ECMWF qui annoncent 0,1 {unit} ou plus à cette
        heure. Plus la barre est haute, plus les trajectoires s’accordent sur {wetPartitive(phase)}{' '}
        ; une barre à mi-hauteur dit que les modèles se partagent. Prévision, pas mesure.
      </figcaption>
      {unit !== 'mm' && <p className={styles.caption}>{SNOW_WATER_NOTE}</p>}
      <ChartValues label={`Probabilité de ${wetNoun(phase)} sur 72 heures`}>
        <ValuesTable data={rainOutlookValues(hours, memberCount, phase)} />
      </ChartValues>
    </figure>
  );
}
