import { describe, expect, it } from 'vitest';
import type { ObservationTag } from './gridObservationPresentation';
import { fillObservationTag, setCellLabel, windArrow } from './mapLabels';

/*
 * Les etiquettes de la carte de prevision sont des noeuds du DOM, ecrits sans innerHTML : un texte de
 * valeur, une fleche de vent en SVG, l'etiquette datee d'une mesure d'aerodrome.
 */

function tag(over: Partial<ObservationTag> = {}): ObservationTag {
  return {
    id: 'LFLL',
    latitude: 45.7,
    longitude: 5.1,
    text: '4\u00a0°C',
    heading: null,
    age: '20 min',
    old: false,
    ...over,
  };
}

describe('windArrow', () => {
  it('dessine une fleche decorative tournee vers ou va le vent', () => {
    const svg = windArrow(320);
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.querySelector('g')?.getAttribute('transform')).toBe('rotate(320 6 6)');
    expect(svg.querySelectorAll('path')).toHaveLength(2);
  });

  it('prend la taille demandee', () => {
    const svg = windArrow(0, 14);
    expect(svg.getAttribute('width')).toBe('14');
    expect(svg.getAttribute('height')).toBe('14');
  });
});

describe('setCellLabel', () => {
  it('ecrit le texte seul, comme avant la fleche', () => {
    const element = document.createElement('div');
    setCellLabel(element, { text: '12', heading: null });
    expect(element.textContent).toBe('12');
    expect(element.querySelector('svg')).toBeNull();
  });

  it('ajoute la fleche avant le texte quand un cap est donne', () => {
    const element = document.createElement('div');
    setCellLabel(element, { text: '27', heading: 90 });
    expect(element.querySelector('svg')).not.toBeNull();
    expect(element.textContent).toBe('27');
    expect(element.firstElementChild?.tagName.toLowerCase()).toBe('svg');
  });

  it('vide l etiquette quand il n y a rien a dire, fleche comprise', () => {
    const element = document.createElement('div');
    setCellLabel(element, { text: '27', heading: 90 });
    setCellLabel(element, { text: '', heading: 90 });
    expect(element.childNodes).toHaveLength(0);
  });

  it('remplace l ancien contenu a chaque image', () => {
    const element = document.createElement('div');
    setCellLabel(element, { text: '27', heading: 90 });
    setCellLabel(element, { text: '8', heading: null });
    expect(element.textContent).toBe('8');
    expect(element.querySelector('svg')).toBeNull();
  });
});

describe('fillObservationTag', () => {
  it('marque l etiquette observee, la valeur comme donnee, et dit l age du bulletin', () => {
    const element = document.createElement('div');
    fillObservationTag(element, tag());
    expect(element.dataset.provenance).toBe('observed');
    const value = element.querySelector('[data-donnee]');
    expect(value?.textContent).toBe('4\u00a0°C');
    expect(element.querySelector('small')?.textContent).toBe('LFLL · 20 min');
    expect(element.hasAttribute('data-old')).toBe(false);
  });

  it('dessine la fleche du vent mesure dans la valeur', () => {
    const element = document.createElement('div');
    fillObservationTag(element, tag({ text: '18\u00a0km/h', heading: 320 }));
    expect(element.querySelector('[data-donnee] svg')).not.toBeNull();
  });

  it('dit un bulletin ancien : attribut pour le trait en pointilles, mot dans l etiquette', () => {
    const element = document.createElement('div');
    fillObservationTag(element, tag({ age: '1 h 40', old: true }));
    expect(element.hasAttribute('data-old')).toBe(true);
    expect(element.querySelector('small')?.textContent).toBe('LFLL · 1 h 40, ancien');
  });

  it('remplace le contenu et l etat precedents quand l etiquette est reecrite', () => {
    const element = document.createElement('div');
    fillObservationTag(element, tag({ old: true }));
    fillObservationTag(element, tag({ text: '7\u00a0°C' }));
    expect(element.querySelectorAll('[data-donnee]')).toHaveLength(1);
    expect(element.querySelector('[data-donnee]')?.textContent).toBe('7\u00a0°C');
    expect(element.hasAttribute('data-old')).toBe(false);
  });
});
