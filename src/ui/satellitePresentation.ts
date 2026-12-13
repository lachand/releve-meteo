import { SUN } from '../domain/sun';
import type { SatelliteProductId } from '../domain/satellite';

/*
 * Mots et couleurs de la couche satellite : noms des produits, legende de chacun, et les deux
 * phrases qui disent pourquoi une image de jour n'est pas montree. Rien ici ne calcule.
 */

export const SATELLITE_LABELS: Readonly<Record<SatelliteProductId, string>> = {
  infrared: 'Infrarouge',
  cloudType: 'Type de nuage',
};

/**
 * Legende du produit « type de nuage » (Cloud Type RGB), d'apres le guide rapide d'EUMETRAIN, le
 * centre de formation d'EUMETSAT : couleurs relevees sur les pastilles du guide, textes traduits
 * dans l'ordre du guide. Le guide a ete ecrit avec des satellites voisins de MTG (GOES-16, VIIRS) ;
 * la recette de couleurs est celle du produit d'EUMETView, mais les teintes varient avec
 * l'humidite de l'air. La source ne publie pas de legende de ce produit (pastille de 20 pixels).
 */
export const CLOUD_TYPE_LEGEND: readonly { readonly color: string; readonly label: string }[] = [
  {
    color: '#c50c00',
    label: 'Cirrus fins, sur terre comme sur mer (rouge plus sombre sur la mer)',
  },
  { color: '#ffff3e', label: 'Nuages épais à sommet de glace, souvent sur plusieurs couches' },
  { color: '#453699', label: 'Sol, sans nuage' },
  { color: '#8efdeb', label: 'Nuages d’eau, bas à moyens' },
  { color: '#46ad71', label: 'Nuages de phase mixte, bas et moyens' },
  {
    color: '#cc3f8a',
    label: 'Nuages d’eau, hauts et fins (plus orangés s’ils contiennent de la glace)',
  },
  { color: '#ffffff', label: 'Nuages d’eau en surfusion' },
  { color: '#5fff12', label: 'Neige et glace au sol' },
];

/** Echelle de la legende que publie la source pour l'infrarouge : °C, du blanc (froid) au noir (chaud). */
export const INFRARED_SCALE = { coldest: -80, warmest: 30 } as const;

/**
 * Pourquoi aucune image du type de nuage n'est montree : le soleil est trop bas au lieu a l'instant
 * de la derniere image publiee. `elevation` est null quand le produit n'en depend pas.
 */
export function sunTooLowSentence(elevation: number | null, place: string, time: string): string {
  const where =
    elevation === null
      ? `À ${place}, le soleil est trop bas`
      : elevation <= 0
        ? `À ${place}, le soleil est sous l’horizon (hauteur à ${time}, dernière image publiée)`
        : `À ${place}, le soleil n’est qu’à ${Math.floor(elevation)}° au-dessus de l’horizon (hauteur à ${time}, dernière image publiée)`;
  return `${where} : le type de nuage est fait de lumière du jour, et sous ${SUN.minimumForVisibleLight}° l’image est noire ou trompeuse. Choisissez « Infrarouge », qui vaut de jour comme de nuit.`;
}

/** Les images de la boucle qu'on a ecartees faute de soleil, ou null s'il n'y en a pas. */
export function withheldSentence(count: number, place: string): string | null {
  if (count <= 0) {
    return null;
  }
  const minimum = SUN.minimumForVisibleLight;
  return count === 1
    ? `1 image de la boucle n’est pas montrée : le soleil y était sous ${minimum}° à ${place}.`
    : `${count} images de la boucle ne sont pas montrées : le soleil y était sous ${minimum}° à ${place}.`;
}
