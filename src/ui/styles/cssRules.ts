/*
 * Lecteur de feuille de style minimal, pour les essais qui verifient les jetons tels qu'ils sont ecrits
 * (contrast.test.ts, directions.test.ts). Il ne sert qu'aux tests : aucune page ne l'importe.
 *
 * Il lit les regles simples (`selecteurs { declarations }`), y compris dans un `@media`, et ignore les autres
 * at-rules (`@font-face`, `@page`...). Les commentaires sont retires d'abord. Les valeurs de nos jetons
 * contiennent des parentheses et des virgules mais ni accolade ni point-virgule hors parentheses.
 */

export interface CssRule {
  readonly selectors: readonly string[];
  /** La condition du `@media` qui contient la regle (« screen and (prefers-color-scheme: dark) »), ou null. */
  readonly media: string | null;
  readonly declarations: Readonly<Record<string, string>>;
}

function readDeclarations(body: string): Record<string, string> {
  const declarations: Record<string, string> = {};
  let depth = 0;
  let start = 0;
  const flush = (end: number): void => {
    const piece = body.slice(start, end).trim();
    const colon = piece.indexOf(':');
    if (colon > 0) {
      declarations[piece.slice(0, colon).trim()] = piece.slice(colon + 1).trim();
    }
  };
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
    } else if (char === ';' && depth === 0) {
      flush(index);
      start = index + 1;
    }
  }
  flush(body.length);
  return declarations;
}

export function parseCssRules(css: string): readonly CssRule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: CssRule[] = [];
  let index = 0;

  const skipBlock = (): void => {
    let depth = 1;
    while (index < text.length && depth > 0) {
      const char = text[index];
      depth += char === '{' ? 1 : char === '}' ? -1 : 0;
      index += 1;
    }
  };

  const readRules = (media: string | null): void => {
    while (index < text.length) {
      const open = text.indexOf('{', index);
      const close = text.indexOf('}', index);
      if (close !== -1 && (open === -1 || close < open)) {
        index = close + 1;
        return;
      }
      if (open === -1) {
        index = text.length;
        return;
      }
      const prelude = text.slice(index, open).trim();
      index = open + 1;
      if (prelude.startsWith('@media')) {
        readRules(prelude.slice('@media'.length).trim().replace(/\s+/g, ' '));
      } else if (prelude.startsWith('@')) {
        skipBlock();
      } else {
        const end = text.indexOf('}', index);
        rules.push({
          selectors: prelude.split(',').map((selector) => selector.trim().replace(/\s+/g, ' ')),
          media,
          declarations: readDeclarations(text.slice(index, end)),
        });
        index = end + 1;
      }
    }
  };

  readRules(null);
  return rules;
}
