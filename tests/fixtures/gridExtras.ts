/*
 * Rafales et neige tombee, AJOUTEES A LA MAIN a la capture reelle de la grille de prevision
 * (tests/fixtures/live/grid-lyon-arome.json) : ce n'est PAS une capture.
 *
 * Cette capture date d'avant K5 : elle ne porte que quatre variables (temperature, pluie, vent moyen,
 * direction). La requete de la carte en demande desormais huit ; faute de pouvoir relire la vraie
 * reponse (le quota quotidien d'Open-Meteo etait epuise le 28 decembre 2026, voir BACKLOG.md,
 * « Ecarts constates »), les deux series qui manquent sont construites ici, deterministes, aux unites
 * documentees du service (`wind_gusts_10m` en km/h, `snowfall` en cm sur l'heure ecoulee).
 *
 * - Rafales : un peu plus de une fois et demie le vent moyen du point, plus 8 km/h, sauf au point 1 (la
 *   case du nord, deuxieme colonne), ou le modele n'en donne aucune : toute la serie y est null.
 * - Neige : une bande de neige sur les trois rangees du nord (0,6 puis 0,4 puis 0,2 cm par heure) de la
 *   troisieme a la quatorzieme heure, rien ailleurs. Au point 0 (coin nord-ouest) l'heure 6 est null :
 *   le cumul de ce point n'est pas calculable, et la carte doit le dire au lieu de le lire comme zero.
 *   Sur 24 heures depuis la premiere heure : 7,2 cm sur la rangee du nord, 4,8 sur la suivante, 2,4 sur
 *   la troisieme.
 */

export interface RawGridPoint {
  readonly hourly_units?: Readonly<Record<string, string>>;
  readonly hourly: Readonly<Record<string, readonly (number | string | null)[]>>;
  readonly [key: string]: unknown;
}

/** Cote de la grille de la carte : 9 x 9 points. */
const SIDE = 9;
/** Premiere et derniere heures de la bande de neige (index de ligne). */
const SNOW_FROM = 2;
const SNOW_TO = 13;
/** Cm par heure, par rangee du nord. */
const SNOW_BY_ROW = [0.6, 0.4, 0.2] as const;

export function withGustsAndSnow(points: readonly RawGridPoint[]): RawGridPoint[] {
  return points.map((point, index) => {
    const row = Math.floor(index / SIDE);
    const speeds = point.hourly.wind_speed_10m ?? [];
    const gusts = speeds.map((speed) =>
      index === 1 || typeof speed !== 'number' ? null : Math.round((speed * 1.6 + 8) * 10) / 10,
    );
    const snowfall = (point.hourly.time ?? []).map((_, hour) => {
      if (index === 0 && hour === 6) {
        return null;
      }
      const perHour = SNOW_BY_ROW[row];
      return perHour !== undefined && hour >= SNOW_FROM && hour <= SNOW_TO ? perHour : 0;
    });
    return {
      ...point,
      hourly_units: { ...point.hourly_units, wind_gusts_10m: 'km/h', snowfall: 'cm' },
      hourly: { ...point.hourly, wind_gusts_10m: gusts, snowfall },
    };
  });
}
