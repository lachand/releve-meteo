/*
 * Historiques par jour (journal, confiance verifiee) : la meme regle de fusion
 * pour les deux. Une entree par jour ; quand plusieurs listes portent le meme
 * jour, la premiere liste l'emporte (l'appareil avant une sauvegarde, qui a
 * mesure ce jour-la ici). Du plus recent au plus ancien, `max` jours au plus.
 * Les entrees illisibles sont ecartees, jamais corrigees.
 */
export function unionByDate<T extends { readonly date: string }>(
  lists: readonly unknown[],
  isEntry: (value: unknown) => value is T,
  max: number,
): readonly T[] {
  const seen = new Set<string>();
  const kept: T[] = [];
  for (const list of lists) {
    const items: readonly unknown[] = Array.isArray(list) ? list : [];
    for (const candidate of items) {
      if (isEntry(candidate) && !seen.has(candidate.date)) {
        seen.add(candidate.date);
        kept.push(candidate);
      }
    }
  }
  return kept.sort((a, b) => b.date.localeCompare(a.date)).slice(0, max);
}
