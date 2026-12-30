import { Chart } from 'chart.js';
import type { ChartOptions } from 'chart.js';
import { useEffect, useRef } from 'react';
import { chartPoints } from '../../domain/river';
import type { RiverReading } from '../../domain/river';
import { TOOLTIP_STYLE, axisTime, axisY, faintInk, ink } from '../chartTheme';
import { MISSING } from '../format';
import {
  chartLabel,
  chartScale,
  chartTicks,
  formatReading,
  hourlyRows,
  quantityLabel,
  readingProvenance,
  tickLabel,
} from '../riverPresentation';
import { ChartValues } from './ChartValues';
import styles from './RiverChart.module.css';

/*
 * La courbe d'une grandeur (hauteur ou debit) d'une station sur ce que le service a donne, et son tableau
 * heure par heure. Le temps est en millisecondes sur un axe lineaire : les stations ne mesurent pas
 * toutes toutes les dix minutes, et un trou de mesure reste un trou (jamais un trait qui l'enjambe).
 * Trait plein d'encre pour une valeur mesuree par la station ; trait pointille et encre plus pale pour
 * une valeur calculee ou reconstituee (DESIGN.md, provenance). La derniere mesure est un point plein.
 */

interface RiverChartProps {
  readonly reading: RiverReading;
  readonly stationName: string;
}

export function RiverChart({ reading, stationName }: RiverChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scale = chartScale(reading);
  const provenance = readingProvenance(reading);
  const label = quantityLabel(reading.quantity);
  const points = chartPoints(reading.points);
  const first = points[0]?.timeMs;
  const last = points.at(-1)?.timeMs;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    const data = points.map((point) => ({
      x: point.timeMs,
      y: point.value === null ? null : point.value * scale.factor,
    }));
    // Le dernier point qui porte une valeur : le seul que la courbe marque d'un rond plus gros.
    let lastValued = -1;
    points.forEach((point, index) => {
      if (point.value !== null) {
        lastValued = index;
      }
    });
    const color = provenance === 'observed' ? ink() : faintInk();
    const time = axisTime();
    const options: ChartOptions<'line'> = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      scales: {
        x: {
          ...time,
          min: first,
          max: last,
          ticks: { ...time.ticks, callback: (value) => tickLabel(Number(value)) },
          afterBuildTicks: (axis) => {
            axis.ticks = chartTicks(axis.min, axis.max).map((value) => ({ value }));
          },
        },
        y: { ...axisY(scale.unit), beginAtZero: reading.quantity === 'discharge' },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_STYLE,
          callbacks: {
            title: (items) => {
              const x = items[0]?.parsed.x;
              return typeof x === 'number' ? chartLabel(x) : '';
            },
            label: (item) => {
              const value = points[item.dataIndex]?.value;
              return value === null || value === undefined
                ? MISSING
                : formatReading(reading.quantity, value);
            },
          },
        },
      },
    };
    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        datasets: [
          {
            label,
            data,
            borderColor: color,
            backgroundColor: color,
            borderWidth: 2,
            borderDash: provenance === 'observed' ? [] : [6, 4],
            pointRadius: data.map((_, index) => (index === lastValued ? 4 : 0)),
            pointHoverRadius: 4,
            spanGaps: false,
            tension: 0,
          },
        ],
      },
      options,
    });
    return () => {
      chart.destroy();
    };
    // `points`, `scale` et `provenance` derivent de `reading` : seule la lecture recree le graphique.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- derives de `reading` a chaque rendu.
  }, [reading]);

  const rows = hourlyRows(reading);
  return (
    <div className={styles.wrapper}>
      <div className={styles.chart}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`${label} à ${stationName}, du ${first === undefined ? '' : chartLabel(first)} au ${last === undefined ? '' : chartLabel(last)}`}
        />
      </div>
      <ChartValues label={`${label} à ${stationName}`}>
        <table>
          <caption>
            {label} heure par heure à {stationName} (
            {provenance === 'observed' ? 'observée' : 'estimée'}
            ), avec l’état de la donnée
          </caption>
          <thead>
            <tr>
              <th scope="col">Heure</th>
              <th scope="col">
                {label} ({scale.unit})
              </th>
              <th scope="col">État</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.time}</th>
                <td data-donnee data-provenance={row.provenance}>
                  {row.value ?? MISSING}
                </td>
                <td>{row.state ?? MISSING}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ChartValues>
    </div>
  );
}
