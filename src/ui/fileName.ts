/**
 * Le nom d'un lieu en morceau de nom de fichier : sans accents, ni espaces, ni signes, en minuscules.
 * `Saint-Étienne` donne `saint-etienne` ; `lieu` quand il ne reste rien (un nom fait de signes).
 */
export function placeSlug(placeName: string): string {
  const slug = placeName
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/œ/gu, 'oe')
    .replace(/æ/gu, 'ae')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return slug === '' ? 'lieu' : slug;
}
