import { describe, expect, it } from 'vitest';
import { frameTimes, inverseMercator, mercatorPoint, squareImageArea } from './imageArea';

describe('frameTimes', () => {
  it('finit sur la dernière image publiée et remonte au pas donné', () => {
    const latest = Date.UTC(2026, 9, 1, 11, 30);
    const times = frameTimes(latest, 13, 10);
    expect(times).toHaveLength(13);
    expect(times.at(-1)).toBe(latest);
    expect(times[0]).toBe(latest - 12 * 10 * 60_000);
    expect(times[1]! - times[0]!).toBe(10 * 60_000);
  });

  it('accepte un autre nombre d’images et un autre pas', () => {
    expect(frameTimes(600_000, 3, 1)).toEqual([480_000, 540_000, 600_000]);
  });

  it('ne rend qu’une image, la dernière, quand on n’en demande qu’une', () => {
    expect(frameTimes(600_000, 1, 10)).toEqual([600_000]);
  });
});

describe('mercatorPoint', () => {
  it("place l'equateur et le meridien d'origine a zero", () => {
    const origin = mercatorPoint(0, 0);
    expect(origin.x).toBe(0);
    expect(origin.y).toBeCloseTo(0, 6);
  });

  it('retrouve la valeur connue de Greenwich a 45 degres nord', () => {
    const { x, y } = mercatorPoint(45, 90);
    expect(x).toBeCloseTo(10018754.17, 1);
    expect(y).toBeCloseTo(5621521.49, 1);
  });
});

describe('inverseMercator', () => {
  it('rend la position projetee par mercatorPoint', () => {
    const { x, y } = mercatorPoint(45.49, 5.47);
    const back = inverseMercator(x, y);
    expect(back.latitude).toBeCloseTo(45.49, 8);
    expect(back.longitude).toBeCloseTo(5.47, 8);
  });
});

describe('squareImageArea', () => {
  const lyon = { latitude: 45.75, longitude: 4.85 };

  it('couvre le côté demandé autour du point', () => {
    const area = squareImageArea(lyon, 300, 640);
    expect((area.north - area.south) * 111.32).toBeCloseTo(600, 0);
    expect((area.south + area.north) / 2).toBeCloseTo(lyon.latitude, 6);
    expect((area.west + area.east) / 2).toBeCloseTo(lyon.longitude, 6);
  });

  it('demande une image de la taille de la zone en Mercator, jamais déformée', () => {
    const area = squareImageArea(lyon, 300, 640);
    const { minX, minY, maxX, maxY } = area.mercator;
    expect(area.width).toBe(640);
    expect(area.height).toBe(Math.round((640 * (maxY - minY)) / (maxX - minX)));
    // A cette latitude la projection etire le nord-sud : l'image est plus haute que large.
    expect(area.height).toBeGreaterThan(area.width);
  });

  it('est carrée à l’équateur', () => {
    const area = squareImageArea({ latitude: 0, longitude: 0 }, 100, 200);
    expect(area.height).toBe(200);
    expect(area.mercator.minX).toBeCloseTo(-area.mercator.maxX, 6);
  });

  it('élargit la zone vers l’est et l’ouest quand la latitude augmente, pour rester carrée au sol', () => {
    const south = squareImageArea({ latitude: 42, longitude: 5 }, 400, 640);
    const north = squareImageArea({ latitude: 50, longitude: 5 }, 400, 640);
    expect(north.east - north.west).toBeGreaterThan(south.east - south.west);
    expect(north.north - north.south).toBeCloseTo(south.north - south.south, 6);
  });
});
