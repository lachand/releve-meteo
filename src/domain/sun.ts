/*
 * Hauteur du soleil au-dessus de l'horizon, pour savoir si une image de lumiere visible (satellite)
 * a de quoi montrer quelque chose. Formule du NOAA Global Monitoring Laboratory (algorithmes de
 * Jean Meeus, simplifies), sans refraction : l'ecart a une bibliotheque astronomique complete
 * (VSOP87) est d'au plus 0,013 degre en France de 2026 a 2030, mesure sur 4 000 instants.
 * Le temps est un parametre : cette couche ne lit jamais l'horloge.
 */

export const SUN = {
  /**
   * Hauteur minimale, degres, pour qu'une image en lumiere du jour soit lisible. Constate le
   * 12 decembre 2026 sur le produit « type de nuage » d'EUMETSAT autour de Lyon : a 10 degres de
   * soleil 85 % de l'image est eclairee, a 7 degres 58 %, a 4 degres 27 %, a 1,5 degre 2 %, et
   * sous l'horizon rien. Un seuil de prudence choisi ici, pas une valeur de la source.
   */
  minimumForVisibleLight: 10,
} as const;

const RADIANS = Math.PI / 180;
const MINUTES_PER_DAY = 1440;
const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JULIAN_DAY = 2_440_587.5;
const J2000_JULIAN_DAY = 2_451_545;
const DAYS_PER_CENTURY = 36_525;

/** Hauteur du soleil, degres, au point donne et a l'instant donne (epoch ms UTC). */
export function sunElevation(latitude: number, longitude: number, atMs: number): number {
  const julianDay = atMs / MS_PER_DAY + UNIX_EPOCH_JULIAN_DAY;
  const t = (julianDay - J2000_JULIAN_DAY) / DAYS_PER_CENTURY;

  // Position du soleil sur son orbite apparente (longitude moyenne, anomalie moyenne).
  const meanLongitude = 280.46646 + t * (36000.76983 + t * 0.0003032);
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const equationOfCentre =
    Math.sin(meanAnomaly * RADIANS) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * meanAnomaly * RADIANS) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * meanAnomaly * RADIANS) * 0.000289;
  const ascendingNode = 125.04 - 1934.136 * t;
  const apparentLongitude =
    meanLongitude + equationOfCentre - 0.00569 - 0.00478 * Math.sin(ascendingNode * RADIANS);

  // Inclinaison de l'axe de la Terre, puis declinaison du soleil.
  const meanObliquity =
    23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = meanObliquity + 0.00256 * Math.cos(ascendingNode * RADIANS);
  const declination = Math.asin(
    Math.sin(obliquity * RADIANS) * Math.sin(apparentLongitude * RADIANS),
  );

  // Equation du temps (minutes) : ecart entre le midi solaire moyen et le midi solaire vrai.
  const y = Math.tan((obliquity * RADIANS) / 2) ** 2;
  const equationOfTime =
    4 *
    (1 / RADIANS) *
    (y * Math.sin(2 * meanLongitude * RADIANS) -
      2 * eccentricity * Math.sin(meanAnomaly * RADIANS) +
      4 *
        eccentricity *
        y *
        Math.sin(meanAnomaly * RADIANS) *
        Math.cos(2 * meanLongitude * RADIANS) -
      0.5 * y * y * Math.sin(4 * meanLongitude * RADIANS) -
      1.25 * eccentricity * eccentricity * Math.sin(2 * meanAnomaly * RADIANS));

  // Angle horaire : 0 au midi solaire vrai, 15 degres par heure.
  const minutesOfDay = (atMs / 60_000) % MINUTES_PER_DAY;
  const trueSolarMinutes = minutesOfDay + equationOfTime + 4 * longitude;
  const hourAngle = trueSolarMinutes / 4 - 180;

  const sine =
    Math.sin(latitude * RADIANS) * Math.sin(declination) +
    Math.cos(latitude * RADIANS) * Math.cos(declination) * Math.cos(hourAngle * RADIANS);
  // Le garde-fou ne sert qu'aux arrondis flottants aux poles : asin sort de [-1, 1] sinon.
  return Math.asin(Math.max(-1, Math.min(1, sine))) / RADIANS;
}

/** Le soleil est-il assez haut (borne comprise) pour une image en lumiere visible ? */
export function sunIsHighEnough(
  elevationDegrees: number,
  minimum: number = SUN.minimumForVisibleLight,
): boolean {
  return elevationDegrees >= minimum;
}
