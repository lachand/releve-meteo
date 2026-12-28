import { describe, expect, it } from 'vitest';
import massifsJson from '../../public/data/massifs-bra.json';
import { MASSIF_REGIONS, massifAt, mayBeInMassif } from './massif';
import type { Massif } from './massif';

/*
 * Essais sur des massifs de fabrication (carre, « L », deux parties) pour la logique, puis sur le
 * fichier livre avec l'application (public/data/massifs-bra.json, contours officiels de Meteo-France)
 * pour ce qui compte vraiment : les lieux connus tombent dans le bon massif, et ailleurs il n'y en a pas.
 */

const SQUARE: Massif = {
  id: 1,
  name: 'Carre',
  zone: 'Alpes du Nord',
  rings: [
    [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ],
  ],
};

const TWO_PARTS: Massif = {
  id: 2,
  name: 'Deux parties',
  zone: 'Corse',
  rings: [
    [
      [10, 10],
      [11, 10],
      [11, 11],
      [10, 11],
      [10, 10],
    ],
    [
      [20, 10],
      [21, 10],
      [21, 11],
      [20, 11],
      [20, 10],
    ],
  ],
};

describe('massifAt', () => {
  it('rend le massif qui contient le point, et null ailleurs', () => {
    expect(massifAt(1, 1, [SQUARE, TWO_PARTS])).toBe(SQUARE);
    expect(massifAt(5, 5, [SQUARE, TWO_PARTS])).toBeNull();
    expect(massifAt(1, 1, [])).toBeNull();
  });

  it('cherche dans toutes les parties d’un massif', () => {
    expect(massifAt(10.5, 10.5, [SQUARE, TWO_PARTS])).toBe(TWO_PARTS);
    expect(massifAt(10.5, 20.5, [SQUARE, TWO_PARTS])).toBe(TWO_PARTS);
    expect(massifAt(10.5, 15, [SQUARE, TWO_PARTS])).toBeNull();
  });

  it('ne rattache jamais a un massif voisin un point qui est juste dehors', () => {
    // Pas de repli sur le plus proche (comme pour les departements) : hors des contours officiels,
    // il n'y a pas de bulletin, et un bulletin d'une autre montagne serait pire que pas de bulletin.
    expect(massifAt(2.001, 1, [SQUARE])).toBeNull();
  });

  it('ne trouve rien pour une coordonnee absente ou illisible, jamais un massif par defaut', () => {
    expect(massifAt(Number.NaN, 1, [SQUARE])).toBeNull();
    expect(massifAt(1, Number.NaN, [SQUARE])).toBeNull();
    expect(massifAt(Number.POSITIVE_INFINITY, 1, [SQUARE])).toBeNull();
  });
});

describe('mayBeInMassif', () => {
  it('ecarte sans rien charger les lieux qui ne peuvent pas etre en massif', () => {
    expect(mayBeInMassif(48.85, 2.35)).toBe(false); // Paris
    expect(mayBeInMassif(45.76, 4.84)).toBe(false); // Lyon
    expect(mayBeInMassif(48.39, -4.49)).toBe(false); // Brest
    expect(mayBeInMassif(43.3, 5.37)).toBe(false); // Marseille
    expect(mayBeInMassif(Number.NaN, 6)).toBe(false);
  });

  it('laisse passer les Alpes, les Pyrenees et la Corse', () => {
    expect(mayBeInMassif(45.92, 6.87)).toBe(true); // Chamonix
    expect(mayBeInMassif(42.79, 0.6)).toBe(true); // Luchon
    expect(mayBeInMassif(42.3, 9.15)).toBe(true); // Corte
  });

  it('a une boite par region, nommee', () => {
    expect(MASSIF_REGIONS.map((region) => region.name)).toEqual(['Alpes', 'Pyrénées', 'Corse']);
  });
});

describe('les contours livres (public/data/massifs-bra.json)', () => {
  interface MassifFile {
    readonly sourceSha1: string;
    readonly depositedAt: string;
    readonly licence: string;
    readonly sourceUrl: string;
    readonly decimals: number;
    readonly massifs: readonly Massif[];
  }
  const file = massifsJson as unknown as MassifFile;
  const massifs = file.massifs;

  it('porte sa source, sa licence, sa date de depot et l’empreinte de l’original', () => {
    expect(file.sourceSha1).toMatch(/^[0-9a-f]{40}$/);
    expect(file.depositedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(file.licence).toBe('Licence Ouverte 2.0');
    expect(file.sourceUrl).toBe(
      'https://www.data.gouv.fr/api/1/datasets/r/7c7bc2d5-d317-483f-b792-a1742e70bdba',
    );
    expect(file.decimals).toBe(4);
  });

  it('compte 35 massifs aux numeros distincts, tous fermes', () => {
    expect(massifs).toHaveLength(35);
    expect(new Set(massifs.map((massif) => massif.id)).size).toBe(35);
    for (const massif of massifs) {
      expect(massif.rings.length, massif.name).toBeGreaterThan(0);
      for (const ring of massif.rings) {
        expect(ring.length, massif.name).toBeGreaterThanOrEqual(4);
        expect(ring[0], massif.name).toEqual(ring.at(-1));
      }
    }
  });

  it('donne le bon massif aux lieux connus', () => {
    const known: readonly (readonly [string, number, number, string])[] = [
      ['Chamonix', 45.924, 6.87, 'Mont-Blanc'],
      ["Val d'Isère", 45.448, 6.98, 'Haute-Tarentaise'],
      ['Briançon', 44.898, 6.639, 'Thabor'],
      ['Barcelonnette', 44.386, 6.652, 'Ubaye'],
      ['Luchon', 42.79, 0.595, 'Luchonnais'],
      ['Gavarnie', 42.735, -0.015, 'Haute-Bigorre'],
      // Les contours englobent des piemonts : le centre de ces deux villes y est.
      ['Grenoble', 45.188, 5.725, 'Chartreuse'],
      ['Chambéry', 45.564, 5.917, 'Bauges'],
    ];
    for (const [place, latitude, longitude, name] of known) {
      expect(massifAt(latitude, longitude, massifs)?.name, place).toBe(name);
    }
  });

  it('ne donne aucun massif aux lieux qui n’en ont pas', () => {
    const outside: readonly (readonly [string, number, number])[] = [
      ['Paris', 48.857, 2.352],
      ['Lyon', 45.764, 4.836],
      ['Annecy', 45.899, 6.129],
      ['Lourdes', 43.095, -0.046],
      ['Saint-Jean-de-Luz', 43.389, -1.662],
      ['Corte', 42.306, 9.15],
      ['Bastia', 42.7, 9.45],
    ];
    for (const [place, latitude, longitude] of outside) {
      expect(massifAt(latitude, longitude, massifs), place).toBeNull();
    }
  });

  it('tient dans les boites des regions : un lieu en massif n’est jamais ecarte d’avance', () => {
    for (const massif of massifs) {
      for (const ring of massif.rings) {
        for (const [longitude, latitude] of ring) {
          expect(
            mayBeInMassif(latitude, longitude),
            `${massif.name} ${latitude},${longitude}`,
          ).toBe(true);
        }
      }
    }
  });

  it('n’a aucun recouvrement : un point ne tombe jamais dans deux massifs', () => {
    // Grille de 0,05 degre sur chaque boite de region : assez fine pour voir un recouvrement de la
    // taille d'une vallee, assez large pour rester rapide.
    for (const region of MASSIF_REGIONS) {
      for (let latitude = region.minLatitude; latitude <= region.maxLatitude; latitude += 0.05) {
        for (
          let longitude = region.minLongitude;
          longitude <= region.maxLongitude;
          longitude += 0.05
        ) {
          const containing = massifs.filter(
            (massif) => massifAt(latitude, longitude, [massif]) !== null,
          );
          expect(containing.length, `${latitude},${longitude}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
