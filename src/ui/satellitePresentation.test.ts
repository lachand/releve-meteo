import { describe, expect, it } from 'vitest';
import {
  CLOUD_TYPE_LEGEND,
  INFRARED_SCALE,
  SATELLITE_LABELS,
  sunTooLowSentence,
  withheldSentence,
} from './satellitePresentation';

describe('SATELLITE_LABELS', () => {
  it('nomme les deux produits en français', () => {
    expect(SATELLITE_LABELS).toEqual({ infrared: 'Infrarouge', cloudType: 'Type de nuage' });
  });
});

describe('CLOUD_TYPE_LEGEND', () => {
  it('reprend les huit classes du guide EUMETRAIN, chacune avec sa couleur et son texte', () => {
    expect(CLOUD_TYPE_LEGEND).toHaveLength(8);
    for (const entry of CLOUD_TYPE_LEGEND) {
      expect(entry.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(entry.label.length).toBeGreaterThan(5);
    }
    expect(new Set(CLOUD_TYPE_LEGEND.map((entry) => entry.color)).size).toBe(8);
  });

  it('donne le rouge aux cirrus fins, le jaune aux nuages épais de glace et le vert vif à la neige', () => {
    const byColor = new Map(CLOUD_TYPE_LEGEND.map((entry) => [entry.color, entry.label]));
    expect(byColor.get('#c50c00')).toMatch(/Cirrus fins/);
    expect(byColor.get('#ffff3e')).toMatch(/épais/);
    expect(byColor.get('#5fff12')).toMatch(/Neige/);
  });
});

describe('INFRARED_SCALE', () => {
  it('reprend l’échelle de la légende de la source : du blanc à -80 °C au noir à +30 °C', () => {
    expect(INFRARED_SCALE).toEqual({ coldest: -80, warmest: 30 });
  });
});

describe('sunTooLowSentence', () => {
  it('dit la hauteur du soleil au lieu, arrondie vers le bas pour ne pas contredire le seuil', () => {
    const sentence = sunTooLowSentence(9.6, 'Lyon', '16:00');
    expect(sentence).toContain('À Lyon, le soleil n’est qu’à 9° au-dessus de l’horizon');
    expect(sentence).toContain('16:00, dernière image publiée');
    expect(sentence).toContain('sous 10°');
    expect(sentence).toContain('« Infrarouge », qui vaut de jour comme de nuit');
  });

  it('dit que le soleil est sous l’horizon quand la hauteur est négative ou nulle', () => {
    expect(sunTooLowSentence(-43.02, 'Lyon', '04:00')).toContain(
      'À Lyon, le soleil est sous l’horizon (hauteur à 04:00, dernière image publiée)',
    );
    expect(sunTooLowSentence(0, 'Brest', '07:10')).toContain('le soleil est sous l’horizon');
  });

  it('ne dit rien de précis quand la hauteur manque', () => {
    expect(sunTooLowSentence(null, 'Lyon', '16:00')).toContain('À Lyon, le soleil est trop bas');
  });
});

describe('withheldSentence', () => {
  it('s’accorde au singulier et au pluriel', () => {
    expect(withheldSentence(1, 'Lyon')).toBe(
      '1 image de la boucle n’est pas montrée : le soleil y était sous 10° à Lyon.',
    );
    expect(withheldSentence(3, 'Lyon')).toBe(
      '3 images de la boucle ne sont pas montrées : le soleil y était sous 10° à Lyon.',
    );
  });

  it('ne dit rien quand toutes les images sont montrées', () => {
    expect(withheldSentence(0, 'Lyon')).toBeNull();
  });
});
