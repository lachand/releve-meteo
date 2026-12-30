import { describe, expect, it } from 'vitest';
import {
  SATELLITE,
  SATELLITE_PRODUCTS,
  satelliteArea,
  satellitePlan,
  satelliteProduct,
} from './satellite';

const LYON = { latitude: 45.76, longitude: 4.84 };
const TEN_MINUTES = 600_000;

describe('SATELLITE_PRODUCTS', () => {
  it('propose l’infrarouge d’abord, de jour comme de nuit, puis le type de nuage, de jour seulement', () => {
    expect(SATELLITE_PRODUCTS.map((product) => product.id)).toEqual(['infrared', 'cloudType']);
    expect(satelliteProduct('infrared').needsSunlight).toBe(false);
    expect(satelliteProduct('cloudType').needsSunlight).toBe(true);
  });

  it('donne à chaque produit sa propre couche chez EUMETView', () => {
    const layers = SATELLITE_PRODUCTS.map((product) => product.layer);
    expect(new Set(layers).size).toBe(layers.length);
    expect(satelliteProduct('infrared').layer).toBe('ir105_hrfi');
    expect(satelliteProduct('cloudType').layer).toBe('rgb_cloudtype');
  });

  it('demande le jpeg pour les images sans transparence : un tiers à un douzième du poids du png', () => {
    expect(SATELLITE.format).toBe('image/jpeg');
  });
});

describe('satelliteArea', () => {
  it('couvre 800 km de côté, centrée sur le demi-degré de grille le plus proche du lieu', () => {
    const area = satelliteArea(LYON);
    expect((area.north + area.south) / 2).toBeCloseTo(46, 6);
    expect((area.east + area.west) / 2).toBeCloseTo(5, 6);
    expect((area.north - area.south) * 111.32).toBeCloseTo(800, 0);
    expect(area.width).toBe(SATELLITE.width);
  });

  it('garde toujours le lieu dans la zone, à moins d’un quart de degré du centre', () => {
    for (const place of [
      { latitude: 45.76, longitude: 4.84 },
      { latitude: 42.7, longitude: 9.45 },
      { latitude: 48.39, longitude: -4.49 },
      { latitude: 51.03, longitude: 2.37 },
    ]) {
      const area = satelliteArea(place);
      expect(place.latitude).toBeGreaterThan(area.south);
      expect(place.latitude).toBeLessThan(area.north);
      expect(place.longitude).toBeGreaterThan(area.west);
      expect(place.longitude).toBeLessThan(area.east);
      expect(Math.abs((area.north + area.south) / 2 - place.latitude)).toBeLessThanOrEqual(0.25);
      expect(Math.abs((area.east + area.west) / 2 - place.longitude)).toBeLessThanOrEqual(0.25);
    }
  });

  it('donne la même zone à deux lieux voisins : les images sont partagées, et le service ne reçoit pas la position exacte', () => {
    const lyon = satelliteArea({ latitude: 45.76, longitude: 4.84 });
    const villeurbanne = satelliteArea({ latitude: 45.77, longitude: 4.89 });
    expect(villeurbanne).toEqual(lyon);
  });

  it('change de zone quand le lieu passe de l’autre côté d’un demi-degré', () => {
    const west = satelliteArea({ latitude: 45.76, longitude: 4.7 });
    const east = satelliteArea({ latitude: 45.76, longitude: 4.8 });
    expect(east.west).toBeGreaterThan(west.west);
  });
});

describe('satellitePlan', () => {
  const latestIn = (iso: string): number => Date.parse(iso);

  it('prévoit treize images à dix minutes d’écart, la dernière étant la plus récente publiée', () => {
    const latest = latestIn('2026-12-13T15:00:00Z');
    const plan = satellitePlan({ product: satelliteProduct('infrared'), center: LYON, latest });
    expect(plan.times).toHaveLength(13);
    expect(plan.times.at(-1)).toBe(latest);
    expect(plan.times[0]).toBe(latest - 12 * TEN_MINUTES);
    expect(plan.times[1]! - plan.times[0]!).toBe(TEN_MINUTES);
    expect(plan.area).toEqual(satelliteArea(LYON));
    expect(plan.latest).toBe(latest);
  });

  it('garde toutes les images de l’infrarouge, même la nuit, et ne parle pas du soleil', () => {
    const plan = satellitePlan({
      product: satelliteProduct('infrared'),
      center: LYON,
      latest: latestIn('2026-12-13T03:00:00Z'),
    });
    expect(plan.times).toHaveLength(13);
    expect(plan.withheld).toBe(0);
    expect(plan.sunElevation).toBeNull();
  });

  it('garde toutes les images du type de nuage en plein jour', () => {
    const plan = satellitePlan({
      product: satelliteProduct('cloudType'),
      center: LYON,
      latest: latestIn('2026-06-21T10:00:00Z'),
    });
    expect(plan.times).toHaveLength(13);
    expect(plan.withheld).toBe(0);
    expect(plan.sunElevation).toBeCloseTo(59.56, 1);
  });

  it('retire au crépuscule les images où le soleil est sous 10 degrés, et dit combien', () => {
    // 12 décembre 2026, Lyon : 13 h 00 à 14 h 30 (UTC) au-dessus de 10 degrés (18,4 à 10,4),
    // 14 h 40 à 15 h 00 en dessous (9,3 à 6,8). Hauteurs calculées avec ephem.
    const latest = latestIn('2026-12-12T15:00:00Z');
    const plan = satellitePlan({ product: satelliteProduct('cloudType'), center: LYON, latest });
    expect(plan.times).toHaveLength(10);
    expect(plan.times[0]).toBe(latestIn('2026-12-12T13:00:00Z'));
    expect(plan.times.at(-1)).toBe(latestIn('2026-12-12T14:30:00Z'));
    expect(plan.withheld).toBe(3);
    expect(plan.sunElevation).toBeCloseTo(6.84, 1);
    // L'image la plus récente publiée reste celle de 15 h : c'est elle qui dit l'âge du satellite.
    expect(plan.latest).toBe(latest);
  });

  it('retire à l’aube les premières images, et garde celles qui suivent le passage des 10 degrés', () => {
    // 13 décembre 2026, Lyon : 8 h 40 (10,5 degrés), 8 h 50 et 9 h 00 gardées ; avant, trop bas.
    const plan = satellitePlan({
      product: satelliteProduct('cloudType'),
      center: LYON,
      latest: latestIn('2026-12-13T09:00:00Z'),
    });
    expect(plan.times).toEqual([
      latestIn('2026-12-13T08:40:00Z'),
      latestIn('2026-12-13T08:50:00Z'),
      latestIn('2026-12-13T09:00:00Z'),
    ]);
    expect(plan.withheld).toBe(10);
    expect(plan.sunElevation).toBeCloseTo(12.65, 1);
  });

  it('ne garde aucune image la nuit, et dit la hauteur du soleil, négative', () => {
    const plan = satellitePlan({
      product: satelliteProduct('cloudType'),
      center: LYON,
      latest: latestIn('2026-12-13T03:00:00Z'),
    });
    expect(plan.times).toEqual([]);
    expect(plan.withheld).toBe(13);
    expect(plan.sunElevation).toBeCloseTo(-43.02, 1);
  });

  it('mesure le soleil au lieu, pas au centre arrondi de la zone', () => {
    // Deux lieux d'un même carré d'arrondi (longitudes 4,76 et 5,24, centre 5,0) : à 14 h 33 UTC
    // le 12 décembre le soleil est à 10,14 degrés pour le premier, 9,92 pour le second (ephem).
    const latest = latestIn('2026-12-12T14:33:00Z');
    const west = satellitePlan({
      product: satelliteProduct('cloudType'),
      center: { latitude: 45.76, longitude: 4.76 },
      latest,
    });
    const east = satellitePlan({
      product: satelliteProduct('cloudType'),
      center: { latitude: 45.76, longitude: 5.24 },
      latest,
    });
    expect(east.area).toEqual(west.area);
    expect(west.times.at(-1)).toBe(latest);
    expect(west.withheld).toBe(0);
    expect(east.times.at(-1)).toBe(latest - TEN_MINUTES);
    expect(east.withheld).toBe(1);
  });
});
