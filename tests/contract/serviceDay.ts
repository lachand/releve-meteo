/*
 * La date du jour pour les services : celle de l'horloge UTC, pas celle de Paris. Entre minuit a Paris et
 * minuit UTC (une heure l'hiver, deux l'ete), Paris est deja le lendemain pour eux : demander a l'archive
 * d'Open-Meteo une `end_date` de demain est refuse (HTTP 400), et le controle de contrat rougit pour rien.
 */
export function serviceToday(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}
