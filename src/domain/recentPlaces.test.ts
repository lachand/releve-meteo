import { describe, expect, it } from 'vitest';
import {
  RECENT_PLACES_KEPT,
  RECENT_PLACES_SHOWN,
  pushRecentPlace,
  recentPlacesToShow,
} from './recentPlaces';
import type { Place } from './types';

function place(index: number, overrides: Partial<Place> = {}): Place {
  return {
    id: `45.${String(index).padStart(4, '0')}:5.0000`,
    name: `Lieu ${index}`,
    latitude: 45 + index / 10000,
    longitude: 5,
    elevation: 100 + index,
    admin: 'Isère',
    alias: null,
    ...overrides,
  };
}

describe('pushRecentPlace', () => {
  it('met le lieu ouvert en tête', () => {
    const next = pushRecentPlace([place(1), place(2)], place(3));
    expect(next.map((p) => p.name)).toEqual(['Lieu 3', 'Lieu 1', 'Lieu 2']);
  });

  it('démarre la liste au premier lieu ouvert', () => {
    expect(pushRecentPlace([], place(1))).toEqual([place(1)]);
  });

  it('rouvrir un lieu le remonte sans le doubler', () => {
    const next = pushRecentPlace([place(1), place(2), place(3)], place(3));
    expect(next.map((p) => p.name)).toEqual(['Lieu 3', 'Lieu 1', 'Lieu 2']);
  });

  it("garde la version la plus récente du lieu (l'altitude lue par la prévision)", () => {
    const opened = place(2, { elevation: 0 });
    const resolved = place(2, { elevation: 412 });
    const next = pushRecentPlace(pushRecentPlace([place(1)], opened), resolved);
    expect(next.map((p) => p.elevation)).toEqual([412, 101]);
  });

  it('ne garde que les plus récents', () => {
    let recents: readonly Place[] = [];
    for (let index = 1; index <= RECENT_PLACES_KEPT + 3; index += 1) {
      recents = pushRecentPlace(recents, place(index));
    }
    expect(recents).toHaveLength(RECENT_PLACES_KEPT);
    expect(recents[0]?.name).toBe(`Lieu ${RECENT_PLACES_KEPT + 3}`);
    // Les plus anciens sont sortis.
    expect(recents.some((p) => p.name === 'Lieu 1')).toBe(false);
    expect(recents.some((p) => p.name === 'Lieu 3')).toBe(false);
    expect(recents.some((p) => p.name === 'Lieu 4')).toBe(true);
  });

  it('ne modifie pas la liste reçue', () => {
    const before: readonly Place[] = Object.freeze([place(1), place(2)]);
    const next = pushRecentPlace(before, place(3));
    expect(before.map((p) => p.name)).toEqual(['Lieu 1', 'Lieu 2']);
    expect(next).not.toBe(before);
  });
});

describe('recentPlacesToShow', () => {
  it('ne propose ni un favori (déjà dans la barre) ni le lieu ouvert', () => {
    const recents = [place(1), place(2), place(3), place(4)];
    const shown = recentPlacesToShow(recents, [place(2)], place(1).id);
    expect(shown.map((p) => p.name)).toEqual(['Lieu 3', 'Lieu 4']);
  });

  it("garde l'ordre du plus récent au plus ancien", () => {
    const recents = [place(5), place(3), place(4)];
    expect(recentPlacesToShow(recents, [], null).map((p) => p.name)).toEqual([
      'Lieu 5',
      'Lieu 3',
      'Lieu 4',
    ]);
  });

  it(`en montre ${RECENT_PLACES_SHOWN} au plus`, () => {
    const recents = Array.from({ length: RECENT_PLACES_KEPT }, (_, index) => place(index + 1));
    expect(recentPlacesToShow(recents, [], null)).toHaveLength(RECENT_PLACES_SHOWN);
  });

  it('les favoris ne prennent pas la place des lieux utiles', () => {
    // Six des dix lieux gardés sont des favoris : les quatre autres se montrent tous.
    const recents = Array.from({ length: RECENT_PLACES_KEPT }, (_, index) => place(index + 1));
    const favourites = recents.slice(0, 6);
    expect(recentPlacesToShow(recents, favourites, null).map((p) => p.name)).toEqual([
      'Lieu 7',
      'Lieu 8',
      'Lieu 9',
      'Lieu 10',
    ]);
  });

  it('ne rend rien quand rien ne reste à proposer', () => {
    expect(recentPlacesToShow([], [], null)).toEqual([]);
    expect(recentPlacesToShow([place(1)], [place(1)], null)).toEqual([]);
    expect(recentPlacesToShow([place(1)], [], place(1).id)).toEqual([]);
  });
});
