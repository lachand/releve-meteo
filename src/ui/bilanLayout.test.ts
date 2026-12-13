import { describe, expect, it } from 'vitest';
import type { BilanContent, TextStyle } from './bilanLayout';
import { BILAN_MARGIN, BILAN_WIDTH, LINE_HEIGHT, layoutBilan, wrapText } from './bilanLayout';

/** Dix pixels par caractere, quel que soit le style : la mise en page se calcule à la main. */
const tenPerCharacter = (text: string, _style?: TextStyle) => text.length * 10;
const widthOf = (text: string) => tenPerCharacter(text);

describe('wrapText', () => {
  it('garde sur une ligne ce qui tient', () => {
    expect(wrapText('Mesuré à Bron', 200, widthOf)).toEqual(['Mesuré à Bron']);
  });

  it('coupe aux espaces, sans rien perdre ni inventer', () => {
    // Huit caracteres par ligne au plus (80 px).
    expect(wrapText('un deux trois quatre cinq', 80, widthOf)).toEqual([
      'un deux',
      'trois',
      'quatre',
      'cinq',
    ]);
  });

  it('ne coupe jamais à une espace insécable : le nombre garde son unité', () => {
    const nbsp = ' ';
    const narrowNbsp = ' ';
    const text = `il fait 26${nbsp}°C ici : oui${narrowNbsp}!`;
    const lines = wrapText(text, 90, widthOf);
    expect(lines.join(' ')).toBe(text);
    expect(lines.some((line) => line.endsWith('26'))).toBe(false);
    expect(lines.some((line) => line.endsWith(nbsp))).toBe(false);
    // La mesure d'un mot insécable est celle du mot entier : "26 °C" tient en un bloc.
    expect(lines.find((line) => line.includes('26'))).toContain(`26${nbsp}°C`);
  });

  it('coupe une adresse trop longue après « & », « / », « ? » ou « = », puis entre deux caractères', () => {
    const url = 'http://x.test/?lat=45.7&lon=4.8&nom=Lyon';
    const lines = wrapText(url, 160, widthOf);
    expect(lines.join('')).toBe(url);
    for (const line of lines) {
      expect(widthOf(line)).toBeLessThanOrEqual(160);
    }
    // Les coupures naturelles d'abord : jamais au milieu de « lat », « lon » ou « nom ».
    expect(lines).toEqual(['http://x.test/?', 'lat=45.7&lon=', '4.8&nom=Lyon']);
    // Un segment seul plus large qu'une ligne se coupe entre deux caractères.
    const flat = wrapText('abcdefghijklmnopqrstuvwxyz', 100, widthOf);
    expect(flat.join('')).toBe('abcdefghijklmnopqrstuvwxyz');
    for (const line of flat) {
      expect(widthOf(line)).toBeLessThanOrEqual(100);
    }
  });

  it('commence un mot trop large sur une ligne neuve et reprend le texte juste après', () => {
    const lines = wrapText('avant http://exemple.test/long/chemin apres', 150, widthOf);
    expect(lines[0]).toBe('avant');
    expect(lines.at(-1)?.endsWith('apres')).toBe(true);
    for (const line of lines) {
      expect(widthOf(line)).toBeLessThanOrEqual(150);
    }
  });

  it('rend aucune ligne pour un texte vide, sans ligne vide parasite', () => {
    expect(wrapText('', 100, widthOf)).toEqual([]);
    expect(wrapText('   ', 100, widthOf)).toEqual([]);
  });
});

const CONTENT: BilanContent = {
  brand: 'Relevé',
  heading: 'Fiabilité à Lyon',
  dateLabel: 'dimanche 27 septembre 2026',
  items: [
    { label: 'Dernier relevé', text: 'Mesuré à Bron à 12h : 26 °C (il y a 3 h 27).' },
    { label: 'Hier', text: 'Dimanche 27 septembre 2026, la station a mesuré de 13 °C à 29 °C.' },
  ],
  caption: 'Chaque ligne met face à face ce que les modèles avaient prévu.',
  url: 'http://localhost/?lat=45.74&lon=4.84&nom=Lyon&vue=fiabilite',
};

describe('layoutBilan', () => {
  const layout = layoutBilan(CONTENT, tenPerCharacter);

  it('a la largeur d’une image de partage et une hauteur qui contient tout', () => {
    expect(layout.width).toBe(BILAN_WIDTH);
    const bottom = Math.max(...layout.lines.map((line) => line.y + LINE_HEIGHT[line.style] / 2));
    expect(layout.height).toBe(bottom + BILAN_MARGIN);
  });

  it('range les lignes de haut en bas dans l’ordre du bilan', () => {
    const ys = layout.lines.map((line) => line.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(layout.lines.map((line) => line.style).slice(0, 3)).toEqual(['brand', 'title', 'date']);
    expect(layout.lines.at(-1)?.style).toBe('url');
    const order = layout.lines.map((line) => line.text);
    expect(order.indexOf('Dernier relevé')).toBeLessThan(order.indexOf('Hier'));
  });

  it('garde toutes les lignes dans les marges', () => {
    for (const line of layout.lines) {
      expect(line.x).toBe(BILAN_MARGIN);
      expect(tenPerCharacter(line.text)).toBeLessThanOrEqual(BILAN_WIDTH - 2 * BILAN_MARGIN);
    }
  });

  it('trace un filet avant chaque ligne du bilan et avant la légende, dans les marges', () => {
    expect(layout.rules).toHaveLength(CONTENT.items.length + 1);
    for (const rule of layout.rules) {
      expect(rule.x1).toBe(BILAN_MARGIN);
      expect(rule.x2).toBe(BILAN_WIDTH - BILAN_MARGIN);
    }
    const ruleYs = layout.rules.map((rule) => rule.y);
    expect([...ruleYs].sort((a, b) => a - b)).toEqual(ruleYs);
  });

  it('ne perd aucun mot du texte : tout ce qui est dit s’affiche', () => {
    const shown = layout.lines.map((line) => line.text).join(' ');
    for (const item of CONTENT.items) {
      expect(shown).toContain(item.label);
      for (const word of item.text.split(' ')) {
        expect(shown).toContain(word);
      }
    }
  });

  it('grandit avec le texte : plus de lignes, plus de hauteur', () => {
    const long = layoutBilan(
      { ...CONTENT, items: [{ label: 'Hier', text: 'mot '.repeat(120).trim() }] },
      tenPerCharacter,
    );
    const short = layoutBilan(
      { ...CONTENT, items: [{ label: 'Hier', text: 'mot' }] },
      tenPerCharacter,
    );
    expect(long.height).toBeGreaterThan(short.height);
    expect(long.lines.length).toBeGreaterThan(short.lines.length);
  });

  it('dépend du style : un texte plus large à mesurer prend plus de lignes', () => {
    const wide = layoutBilan(CONTENT, (text, style) =>
      style === 'body' ? text.length * 30 : text.length * 10,
    );
    expect(wide.lines.filter((line) => line.style === 'body').length).toBeGreaterThan(
      layout.lines.filter((line) => line.style === 'body').length,
    );
  });
});
