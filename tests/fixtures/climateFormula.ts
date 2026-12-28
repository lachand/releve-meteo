import type { ClimateDaily } from '../../src/domain/normals';

/*
 * Une serie quotidienne de 1991 a 2020 fabriquee par une formule, pour eprouver le rang et les extremes des
 * jours comparables (K9) : un petit programme Python, independant du code de l'application, recalcule les memes
 * comptes a la main (voir `src/domain/records.test.ts`). Elle est fabriquee, et le dit : elle prouve le calcul,
 * pas la climatologie d'un lieu.
 *
 *   maximum = 5 + ((annee * 7 + jour_de_l_annee * 13) mod 31)
 *   minimum = maximum - 6 - ((annee + jour_de_l_annee) mod 4)
 *
 * Les valeurs sont entieres : beaucoup d'egalites, pour eprouver le rang moyen.
 */
export function formulaClimate(): ClimateDaily {
  const dates: string[] = [];
  const tempMax: number[] = [];
  const tempMin: number[] = [];
  for (let year = 1991; year <= 2020; year += 1) {
    for (let day = 1; day <= 366; day += 1) {
      const date = new Date(Date.UTC(year, 0, day));
      if (date.getUTCFullYear() !== year) {
        continue;
      }
      dates.push(date.toISOString().slice(0, 10));
      const high = 5 + ((year * 7 + day * 13) % 31);
      tempMax.push(high);
      tempMin.push(high - 6 - ((year + day) % 4));
    }
  }
  return { dates, tempMax, tempMin };
}

/** La meme serie, au format de la reponse de l'archive Open-Meteo (`daily`). */
export function formulaClimateBody() {
  const climate = formulaClimate();
  return {
    daily: {
      time: climate.dates,
      temperature_2m_max: climate.tempMax,
      temperature_2m_min: climate.tempMin,
    },
  };
}
