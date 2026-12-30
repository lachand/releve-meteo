import type { BlendedPoint } from '../domain/modelCascade';
import type { ForecastBundle } from '../domain/types';
import type { CascadeView } from './cascadeView';

/**
 * Une colonne du releve horaire : une echeance et le point que la cascade y retient. Le tableau a
 * l'ecran et l'export en tableau (CSV) lisent la MEME liste, pour que le fichier dise exactement ce
 * que l'ecran montre.
 */
export interface HourlyColumn {
  readonly index: number;
  readonly time: string;
  readonly point: BlendedPoint;
  readonly newDay: boolean;
  readonly transition: boolean;
}

/**
 * Les colonnes a montrer : `hours` echeances a partir de maintenant, une toutes les `step` heures,
 * sans celles qu'aucun modele ne couvre.
 */
export function hourlyColumns(
  bundle: ForecastBundle,
  cascade: CascadeView,
  hours: number,
  step: number,
): HourlyColumn[] {
  const start = cascade.nowIndex === -1 ? 0 : cascade.nowIndex;
  const columns: HourlyColumn[] = [];
  let previousDate: string | null = null;
  let previousModel: string | null = null;
  for (let i = start; i < Math.min(start + hours, bundle.timeline.length); i += step) {
    const point = cascade.points[i];
    const time = bundle.timeline[i];
    if (point === null || point === undefined || time === undefined) {
      continue;
    }
    const date = time.slice(0, 10);
    columns.push({
      index: i,
      time,
      point,
      newDay: previousDate !== null && date !== previousDate,
      transition: previousModel !== null && point.model !== previousModel,
    });
    previousDate = date;
    previousModel = point.model;
  }
  return columns;
}
