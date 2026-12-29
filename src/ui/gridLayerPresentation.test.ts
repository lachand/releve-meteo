import { describe, expect, it } from 'vitest';
import { gridPoints } from '../domain/grid';
import type { ForecastGrid, GridSeries } from '../domain/grid';
import {
  borrowedSnowNotice,
  layerCaption,
  layerLabel,
  layerLegend,
  layerSummary,
  lastLayerIndex,
  observationCaption,
} from './gridLayerPresentation';
import { GUST_COLORS, SNOW_COLORS, WIND_COLORS } from './mapScales';

/*
 * Les mots des couches vent, rafales et neige de la carte de prevision : resume de l'image, legende,
 * legende ecrite. Une case sans valeur est comptee a part et dite, jamais lue comme un zero.
 */

const STEP = 10;
const HOURS = 30;
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

function rows(values: readonly (number | null)[], count = HOURS): GridSeries {
  return Array.from({ length: count }, () => [...values]);
}
const flat = (value: number | null, count = HOURS): GridSeries =>
  rows(
    Array.from({ length: 9 }, () => value),
    count,
  );

function gridOf(over: Partial<ForecastGrid> = {}): ForecastGrid {
  return {
    model: 'arome',
    provenance: 'forecast',
    points: gridPoints({ latitude: 45, longitude: 5 }, 3, STEP),
    stepKm: STEP,
    times: Array.from(
      { length: HOURS },
      (_, hour) => `2026-09-${28 + Math.floor(hour / 24)}T${String(hour % 24).padStart(2, '0')}:00`,
    ),
    temperature: flat(null),
    precipitation: flat(null),
    windSpeed: flat(null),
    windDirection: flat(null),
    windGusts: flat(null),
    snowfall: flat(null),
    cape: flat(null),
    weatherCode: flat(null),
    ...over,
  };
}

describe('layerLabel', () => {
  it('nomme les six couches, et les deux ecarts de la carte du desaccord', () => {
    expect(layerLabel('pluie', false)).toBe('Pluie');
    expect(layerLabel('neige', false)).toBe('Neige');
    expect(layerLabel('temperature', false)).toBe('Température');
    expect(layerLabel('vent', false)).toBe('Vent');
    expect(layerLabel('rafales', false)).toBe('Rafales');
    expect(layerLabel('orage', false)).toBe('Orage');
    expect(layerLabel('pluie', true)).toBe('Écart de pluie');
    expect(layerLabel('temperature', true)).toBe('Écart de température');
  });
});

describe('lastLayerIndex', () => {
  it('borne le curseur a la portee du modele, et la neige aux departs dont les 24 heures sont connues', () => {
    expect(lastLayerIndex({ layer: 'pluie', covered: 40, startIndex: 3 })).toBe(40);
    expect(lastLayerIndex({ layer: 'vent', covered: 40, startIndex: 3 })).toBe(40);
    expect(lastLayerIndex({ layer: 'neige', covered: 40, startIndex: 3 })).toBe(16);
  });

  it('garde au moins l echeance de depart quand la neige n a pas ses 24 heures', () => {
    expect(lastLayerIndex({ layer: 'neige', covered: 10, startIndex: 3 })).toBe(3);
  });
});

describe('layerSummary, vent', () => {
  it('dit le vent le plus fort et le nombre de cases a 20 km/h ou plus', () => {
    const grid = gridOf({ windSpeed: rows([10, 25, 25, 60, 5, 5, 5, 5, 5]) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'vent', windUnit: 'kmh' }))).toBe(
      'Vent de 20 km/h ou plus sur 3 cases sur 9, jusqu’à 60 km/h.',
    );
  });

  it('dit le vent faible partout plutot que de taire la carte', () => {
    const grid = gridOf({ windSpeed: flat(12) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'vent', windUnit: 'kmh' }))).toBe(
      'Vent faible partout : au plus 12 km/h.',
    );
  });

  it('parle en nœuds quand l utilisateur les prefere', () => {
    const grid = gridOf({ windSpeed: rows([10, 25, 25, 60, 5, 5, 5, 5, 5]) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'vent', windUnit: 'kt' }))).toBe(
      'Vent de 11 kt ou plus sur 3 cases sur 9, jusqu’à 32 kt.',
    );
  });

  it('dit que le modele ne fournit pas le vent, sans en faire un vent calme', () => {
    expect(layerSummary({ grid: gridOf(), index: 0, layer: 'vent', windUnit: 'kmh' })).toBe(
      'Vent non fourni par le modèle à cette heure.',
    );
  });

  it('accorde le mot case au singulier', () => {
    const grid = gridOf({ windSpeed: rows([null, null, null, null, 33, null, null, null, null]) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'vent', windUnit: 'kmh' }))).toBe(
      'Vent de 20 km/h ou plus sur 1 case sur 9, jusqu’à 33 km/h.',
    );
  });
});

describe('layerSummary, rafales', () => {
  it('dit la rafale la plus forte et le nombre de cases a 40 km/h ou plus', () => {
    const grid = gridOf({ windGusts: rows([10, 45, 80, 39, 40, 5, 5, 5, 5]) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'rafales', windUnit: 'kmh' }))).toBe(
      'Rafales de 40 km/h ou plus sur 3 cases sur 9, jusqu’à 80 km/h.',
    );
  });

  it('dit l absence de rafale marquee, au plus la valeur la plus forte', () => {
    const grid = gridOf({ windGusts: flat(30) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'rafales', windUnit: 'kmh' }))).toBe(
      'Pas de rafale marquée : au plus 30 km/h.',
    );
  });

  it('dit que les rafales manquent, le vent moyen ne les remplaçant pas', () => {
    const grid = gridOf({ windSpeed: flat(50) });
    expect(layerSummary({ grid, index: 0, layer: 'rafales', windUnit: 'kmh' })).toBe(
      'Rafales non fournies par le modèle à cette heure : le vent moyen ne les remplace pas.',
    );
  });
});

describe('layerSummary, neige', () => {
  it('dit le cumul le plus fort et la periode des 24 heures', () => {
    const grid = gridOf({ snowfall: rows([0, 0.5, 0.25, 0, 0, 0, 0, 0, 0]) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'neige', windUnit: 'kmh' }))).toBe(
      'Neige prévue sur 2 cases sur 9, de lundi 00h à mardi 00h, jusqu’à 12 cm.',
    );
  });

  it('dit l absence de neige marquee la ou le modele donne une valeur', () => {
    const grid = gridOf({ snowfall: flat(0.01) });
    expect(plain(layerSummary({ grid, index: 0, layer: 'neige', windUnit: 'kmh' }))).toBe(
      'Pas de neige marquée de lundi 00h à mardi 00h : moins de 0,5 cm sur les 9 cases qui ont une valeur.',
    );
  });

  it('dit que le cumul est incalculable quand la grille ne couvre pas 24 heures', () => {
    const grid = gridOf({ snowfall: flat(1) });
    expect(layerSummary({ grid, index: 10, layer: 'neige', windUnit: 'kmh' })).toBe(
      'Cumul de neige non calculable : la grille ne couvre pas les 24 heures qui suivent cette heure.',
    );
  });

  it('dit que le modele ne fournit pas la neige, sans la lire comme zero', () => {
    expect(layerSummary({ grid: gridOf(), index: 0, layer: 'neige', windUnit: 'kmh' })).toBe(
      'Neige non fournie par le modèle sur ces 24 heures.',
    );
  });

  it('nomme le modele dont la neige est lue quand ce n’est pas celui de la carte', () => {
    expect(
      layerSummary({
        grid: gridOf(),
        index: 0,
        layer: 'neige',
        windUnit: 'kmh',
        snowModelLabel: 'AROME France',
      }),
    ).toBe('Neige non fournie par AROME France sur ces 24 heures.');
  });
});

describe('borrowedSnowNotice', () => {
  const names = { mapModelLabel: 'AROME', donorLabel: 'AROME France' } as const;

  it('dit pourquoi la neige est lue chez un voisin, tant qu’elle se charge', () => {
    expect(borrowedSnowNotice({ ...names, status: 'loading' })).toBe(
      'AROME ne fournit pas la neige : la carte la lit chez AROME France, elle se charge…',
    );
  });

  it('dit que la couche reste vide quand le voisin ne l’a pas donnee, sans la lire comme un zero', () => {
    expect(borrowedSnowNotice({ ...names, status: 'unavailable' })).toBe(
      'AROME ne fournit pas la neige, et AROME France ne l’a pas donnée pour l’instant : la couche reste vide.',
    );
  });
});

describe('layerLegend', () => {
  it('donne les seuils du vent dans l unite choisie, la couleur de chaque classe', () => {
    const kmh = layerLegend('vent', 'kmh');
    expect(kmh?.label).toBe('Légende du vent moyen, km/h');
    expect(kmh?.items.map((item) => plain(item.text))).toEqual([
      'dès 20',
      '40',
      '60',
      '80 km/h et plus',
    ]);
    expect(kmh?.items.map((item) => item.color)).toEqual([...WIND_COLORS]);
    const kt = layerLegend('vent', 'kt');
    expect(kt?.label).toBe('Légende du vent moyen, kt');
    expect(kt?.items.map((item) => plain(item.text))).toEqual([
      'dès 11',
      '22',
      '32',
      '43 kt et plus',
    ]);
  });

  it('donne les seuils des rafales et du cumul de neige', () => {
    const gusts = layerLegend('rafales', 'kmh');
    expect(gusts?.items.map((item) => plain(item.text))).toEqual([
      'dès 40',
      '60',
      '80',
      '100 km/h et plus',
    ]);
    expect(gusts?.items.map((item) => item.color)).toEqual([...GUST_COLORS]);
    const snow = layerLegend('neige', 'kmh');
    expect(snow?.label).toBe('Légende de la neige, cm cumulés en 24 heures');
    expect(snow?.items.map((item) => plain(item.text))).toEqual([
      'dès 0,5',
      '2',
      '5',
      '10',
      '20 cm et plus',
    ]);
    expect(snow?.items.map((item) => item.color)).toEqual([...SNOW_COLORS]);
  });

  it('n a pas de legende ecrite pour les couches dessinees par leur propre composant', () => {
    expect(layerLegend('pluie', 'kmh')).toBeNull();
    expect(layerLegend('temperature', 'kmh')).toBeNull();
    expect(layerLegend('orage', 'kmh')).toBeNull();
  });
});

describe('layerCaption', () => {
  const base = { modelLabel: 'AROME', resolutionKm: 1.3, stepKm: 12.5, windUnit: 'kmh' } as const;

  it('dit pour le vent la fleche, la convention, et la limite de la maille', () => {
    const text = plain(layerCaption({ ...base, layer: 'vent' }) ?? '');
    expect(text).toContain('Vent moyen à 10 m prévu par AROME');
    expect(text).toContain('La flèche pointe là où va le vent');
    expect(text).toContain('12,5 km');
    expect(text).toContain('vallées');
    expect(text).not.toContain('nœuds');
  });

  it('precise en nœuds que l echelle de couleur est definie en km/h', () => {
    const text = plain(layerCaption({ ...base, layer: 'vent', windUnit: 'kt' }) ?? '');
    expect(text).toContain('seuils de couleur définis en km/h');
  });

  it('dit pour les rafales que le vent moyen ne les remplace pas et d ou viennent les seuils', () => {
    const text = plain(layerCaption({ ...base, layer: 'rafales' }) ?? '');
    expect(text).toContain('maximum de l’heure écoulée');
    expect(text).toContain('le vent moyen ne la remplace pas');
    expect(text).toContain('alerte « vent fort »');
  });

  it('dit pour la neige la hauteur fraiche, l absence de mesure et le radar', () => {
    const text = plain(layerCaption({ ...base, layer: 'neige' }) ?? '');
    expect(text).toContain('24 heures');
    expect(text).toContain('la hauteur de neige fraîche que le modèle compte faire tomber');
    expect(text).toContain('pas l’épaisseur');
    expect(text).toContain('Aucune quantité de neige observée');
    expect(text).toContain('le radar plus haut dit seulement où il neige');
  });

  it('dit pour la neige d’un voisin que ce n’est pas celle du modele de la carte, et pourquoi', () => {
    const text = plain(
      layerCaption({
        ...base,
        layer: 'neige',
        modelLabel: 'AROME France',
        resolutionKm: 2.5,
        mapModelLabel: 'AROME',
      }) ?? '',
    );
    expect(text).toContain(
      'Neige prévue par AROME France, et non par AROME : AROME ne la fournit pas, la carte la lit donc chez son voisin du même producteur (maille 2,5 km), une case tous les 12,5 km, cumulée sur les 24 heures',
    );
    // Le reste du texte est celui de la neige : fraiche, aucune mesure, le radar.
    expect(text).toContain('la hauteur de neige fraîche que le modèle compte faire tomber');
    expect(text).toContain('Aucune quantité de neige observée');
    // Sans voisin, le texte ne parle d'aucun autre modele.
    expect(plain(layerCaption({ ...base, layer: 'neige' }) ?? '')).not.toContain('et non par');
  });

  it('renvoie la legende de la pluie et de la temperature au composant, qui garde la sienne', () => {
    expect(layerCaption({ ...base, layer: 'temperature' })).toBeNull();
    expect(layerCaption({ ...base, layer: 'orage' })).toBeNull();
  });

  it('dit pour la pluie que la neige y est comptee en equivalent eau, et ou la voir seule', () => {
    const text = plain(layerCaption({ ...base, layer: 'pluie' }) ?? '');
    expect(text).toContain('neige comprise');
    expect(text).toContain('couche Neige');
  });
});

describe('observationCaption', () => {
  it('dit que les etiquettes sont des mesures datees, a comparer a la case sans les y fondre', () => {
    const text = observationCaption(12.5);
    expect(text).toContain('mesures d’aérodromes');
    expect(text).toContain('observé');
    expect(text).toContain('12,5');
    expect(text).toContain('pas à l’aérodrome');
  });
});
