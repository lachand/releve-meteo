/*
 * Mise en page de l'image du bilan de fiabilite : pure, sans canvas. La largeur d'un texte est
 * injectee (`measure`) : en navigateur c'est le canvas qui la donne, dans les tests une fausse
 * mesure. Ce module decide ou va chaque ligne ; `bilanImage.ts` ne fait que les dessiner.
 */

export type TextStyle = 'brand' | 'title' | 'date' | 'label' | 'body' | 'caption' | 'url';

/** Largeur en pixels d'un texte dans un style. */
export type Measure = (text: string, style: TextStyle) => number;

export interface BilanContent {
  /** Nom de l'application, en tete. */
  readonly brand: string;
  /** « Fiabilite a Lyon » */
  readonly heading: string;
  /** « dimanche 27 septembre 2026 » */
  readonly dateLabel: string;
  /** Les lignes qui disent quelque chose, dans l'ordre : l'intitule et sa phrase. */
  readonly items: readonly { readonly label: string; readonly text: string }[];
  readonly caption: string;
  readonly url: string;
}

export interface BilanLine {
  readonly text: string;
  readonly style: TextStyle;
  readonly x: number;
  /** Centre vertical de la ligne, en pixels depuis le haut de l'image. */
  readonly y: number;
}

export interface BilanRule {
  readonly y: number;
  readonly x1: number;
  readonly x2: number;
}

export interface BilanLayout {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly BilanLine[];
  readonly rules: readonly BilanRule[];
}

export const BILAN_WIDTH = 1080;
export const BILAN_MARGIN = 72;

/** Hauteur d'une ligne de chaque style, en pixels. */
export const LINE_HEIGHT: Readonly<Record<TextStyle, number>> = {
  brand: 36,
  title: 64,
  date: 44,
  label: 38,
  body: 46,
  caption: 42,
  url: 34,
};

const GAP_AFTER_HEADER = 40;
const GAP_AROUND_RULE = 28;
const GAP_AFTER_LABEL = 6;

/**
 * Coupe un texte en lignes qui tiennent dans `maxWidth`. On ne coupe qu'a l'espace ordinaire : une
 * espace insecable (avant « °C », « : », entre un nombre et son unite) garde ses mots ensemble. Un mot
 * plus large qu'une ligne (une adresse) se coupe apres « & », « / », « ? » ou « = », puis, a defaut,
 * entre deux caracteres.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  widthOf: (candidate: string) => number,
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ').filter((piece) => piece !== '')) {
    if (widthOf(word) <= maxWidth) {
      const candidate = current === '' ? word : `${current} ${word}`;
      if (widthOf(candidate) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
      continue;
    }
    // Un mot trop large commence sur une ligne neuve et s'y coupe.
    if (current !== '') {
      lines.push(current);
    }
    const pieces = breakLongWord(word, maxWidth, widthOf);
    current = pieces.pop() ?? '';
    lines.push(...pieces);
  }
  if (current !== '') {
    lines.push(current);
  }
  return lines;
}

function breakLongWord(
  word: string,
  maxWidth: number,
  widthOf: (candidate: string) => number,
): string[] {
  const pieces: string[] = [];
  let accumulated = '';
  for (const part of word.split(/(?<=[&/?=])/u)) {
    if (widthOf(accumulated + part) <= maxWidth) {
      accumulated += part;
      continue;
    }
    if (accumulated !== '') {
      pieces.push(accumulated);
      accumulated = '';
    }
    // Un segment seul plus large qu'une ligne : caractere par caractere.
    for (const character of part) {
      if (accumulated === '' || widthOf(accumulated + character) <= maxWidth) {
        accumulated += character;
      } else {
        pieces.push(accumulated);
        accumulated = character;
      }
    }
  }
  if (accumulated !== '') {
    pieces.push(accumulated);
  }
  return pieces;
}

export function layoutBilan(content: BilanContent, measure: Measure): BilanLayout {
  const textWidth = BILAN_WIDTH - 2 * BILAN_MARGIN;
  const lines: BilanLine[] = [];
  const rules: BilanRule[] = [];
  let top = BILAN_MARGIN;

  const place = (text: string, style: TextStyle) => {
    for (const line of wrapText(text, textWidth, (candidate) => measure(candidate, style))) {
      const height = LINE_HEIGHT[style];
      lines.push({ text: line, style, x: BILAN_MARGIN, y: top + height / 2 });
      top += height;
    }
  };
  const rule = () => {
    top += GAP_AROUND_RULE;
    rules.push({ y: top, x1: BILAN_MARGIN, x2: BILAN_WIDTH - BILAN_MARGIN });
    top += GAP_AROUND_RULE;
  };

  place(content.brand, 'brand');
  place(content.heading, 'title');
  place(content.dateLabel, 'date');
  top += GAP_AFTER_HEADER;
  content.items.forEach((item, index) => {
    if (index > 0) {
      rule();
    } else {
      rules.push({ y: top, x1: BILAN_MARGIN, x2: BILAN_WIDTH - BILAN_MARGIN });
      top += GAP_AROUND_RULE;
    }
    place(item.label, 'label');
    top += GAP_AFTER_LABEL;
    place(item.text, 'body');
  });
  rule();
  place(content.caption, 'caption');
  top += GAP_AROUND_RULE;
  place(content.url, 'url');
  top += BILAN_MARGIN;

  return { width: BILAN_WIDTH, height: top, lines, rules };
}
