/*
 * Phrase dite a la place d'un panneau charge a la demande quand son morceau de code n'arrive pas (le reseau
 * a coupe entre le rendu et le telechargement). Elle dit ce qui s'est passe et ce que l'on peut faire, sans
 * accuser personne ni promettre une reprise automatique.
 */
export function failureText(subject: string): string {
  return `${subject} n’a pas pu se charger, le réseau a peut-être coupé. Rechargez la page pour le revoir.`;
}

/** La phrase d'un feuillet de la vue du jour : le cas le plus courant. */
export const LAZY_FAILURE = failureText('Ce feuillet');
