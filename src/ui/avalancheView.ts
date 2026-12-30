import type { AvalancheBulletin } from '../domain/avalanche';
import type { Massif } from '../domain/massif';
import type { DatasetState } from './hooks/useDataset';
import type { MassifLookup } from './hooks/useMassifLookup';

/** Ce que le feuillet « Bulletin d'avalanche » montre pour le lieu ouvert ; `null` : pas de feuillet. */
export type AvalancheView =
  /** Les contours des massifs n'ont pas pu etre lus : on ne sait pas dire si le lieu est en massif. */
  | { readonly kind: 'outlines-unavailable' }
  /** Le lieu est dans un massif, mais aucune cle n'est enregistree : rien n'est demande a Meteo-France. */
  | { readonly kind: 'no-key'; readonly massif: Massif }
  | {
      readonly kind: 'bulletin';
      readonly massif: Massif;
      readonly state: DatasetState<AvalancheBulletin>;
    };

/**
 * Assemble le feuillet : jamais pour un lieu hors massif, ni pendant la lecture des contours (le feuillet
 * n'apparait que s'il a quelque chose a dire), et le bulletin n'est lu que si une cle est enregistree.
 */
export function avalancheView(
  lookup: MassifLookup,
  hasKey: boolean,
  bulletin: DatasetState<AvalancheBulletin>,
): AvalancheView | null {
  if (lookup.status === 'unavailable') {
    return { kind: 'outlines-unavailable' };
  }
  if (lookup.status !== 'found') {
    return null;
  }
  return hasKey
    ? { kind: 'bulletin', massif: lookup.massif, state: bulletin }
    : { kind: 'no-key', massif: lookup.massif };
}
