import type { ObservationTag } from './gridObservationPresentation';

/*
 * Les etiquettes de la carte de prevision, en noeuds du DOM : Leaflet pose une enveloppe, ce module
 * ecrit dedans. Jamais d'innerHTML : le texte est un noeud texte, la fleche un SVG construit ici.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Cap du vent : l'arrivee de la fleche, degres, ou va le vent. Decorative : sa valeur est ecrite a cote. */
export function windArrow(heading: number, size = 11): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  // Dessinee vers le haut (le nord), puis tournee vers ou va le vent.
  const group = document.createElementNS(SVG_NS, 'g');
  group.setAttribute('transform', `rotate(${heading} 6 6)`);
  const shaft = document.createElementNS(SVG_NS, 'path');
  shaft.setAttribute('d', 'M6 10.5 V2.5');
  const head = document.createElementNS(SVG_NS, 'path');
  head.setAttribute('d', 'M3.2 5 L6 1.3 L8.8 5 Z');
  head.setAttribute('fill', 'currentColor');
  group.append(shaft, head);
  svg.append(group);
  return svg;
}

/** Ecrit le texte d'une case, precede de la fleche du vent quand un cap est donne ; vide : rien. */
export function setCellLabel(
  element: HTMLElement,
  label: { readonly text: string; readonly heading: number | null },
): void {
  element.replaceChildren();
  if (label.text === '') {
    return;
  }
  if (label.heading !== null) {
    element.append(windArrow(label.heading));
  }
  element.append(document.createTextNode(label.text));
}

/**
 * Ecrit l'etiquette d'une mesure d'aerodrome : la valeur (une donnee observee) et, dessous, le code OACI
 * et l'age du bulletin. Un bulletin ancien est dit ancien et prend un trait en pointilles (attribut
 * `data-old`, que la feuille de style lit).
 */
export function fillObservationTag(element: HTMLElement, tag: ObservationTag): void {
  element.replaceChildren();
  element.dataset.provenance = 'observed';
  element.toggleAttribute('data-old', tag.old);
  const value = document.createElement('span');
  value.setAttribute('data-donnee', '');
  if (tag.heading !== null) {
    value.append(windArrow(tag.heading));
  }
  value.append(document.createTextNode(tag.text));
  const age = document.createElement('small');
  age.textContent = `${tag.id} · ${tag.age}${tag.old ? ', ancien' : ''}`;
  element.append(value, age);
}
