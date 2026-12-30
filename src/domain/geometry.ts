/*
 * Geometrie plane partagee par les contours que l'application livre (departements de la vigilance,
 * massifs du bulletin d'avalanche) : un anneau est une suite de points [longitude, latitude] dont le
 * dernier reprend le premier.
 */

export type Ring = readonly (readonly [number, number])[];

/** Lancer de rayon : le point est-il dans l'anneau ? */
export function insideRing(latitude: number, longitude: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i];
    const b = ring[j];
    // Indices bornes par la boucle : garde pour le typage seulement.
    /* v8 ignore next 3 */
    if (a === undefined || b === undefined) {
      continue;
    }
    const [xi, yi] = a;
    const [xj, yj] = b;
    if (yi > latitude !== yj > latitude) {
      const crossing = ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
      if (longitude < crossing) {
        inside = !inside;
      }
    }
  }
  return inside;
}
