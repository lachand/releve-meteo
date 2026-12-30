import type { Place } from './types';

/*
 * Les lieux ouverts ces derniers temps, pour les retrouver sans les chercher de nouveau. Pur : la
 * liste est une donnee, son stockage est ailleurs (`data/cache/recentPlaces.ts`).
 *
 * On en garde plus qu'on n'en montre : un favori n'est pas propose deux fois (il est deja dans la
 * barre des favoris), et il ne doit pas non plus prendre la place des lieux que la barre ne montre pas.
 */

/** Lieux gardes. */
export const RECENT_PLACES_KEPT = 10;

/** Lieux proposes sous la recherche. */
export const RECENT_PLACES_SHOWN = 5;

/**
 * Le lieu ouvert passe en tete. Le rouvrir le remonte sans le doubler et garde sa version la plus
 * recente (la prevision peut lire une altitude que l'ouverture ne donnait pas).
 */
export function pushRecentPlace(recents: readonly Place[], place: Place): readonly Place[] {
  return [place, ...recents.filter((recent) => recent.id !== place.id)].slice(
    0,
    RECENT_PLACES_KEPT,
  );
}

/** Ce que la recherche propose : ni un favori, ni le lieu ouvert, les plus recents d'abord. */
export function recentPlacesToShow(
  recents: readonly Place[],
  favourites: readonly Place[],
  activePlaceId: string | null,
): readonly Place[] {
  const favouriteIds = new Set(favourites.map((favourite) => favourite.id));
  return recents
    .filter((recent) => recent.id !== activePlaceId && !favouriteIds.has(recent.id))
    .slice(0, RECENT_PLACES_SHOWN);
}
