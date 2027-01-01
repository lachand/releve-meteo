import { describe, expect, it } from 'vitest';
import { parseCssRules } from './cssRules';

describe('parseCssRules', () => {
  it('lit les regles simples, leurs selecteurs et leurs declarations', () => {
    const rules = parseCssRules(`
      /* commentaire { ignore } */
      :root,
      [data-preview-direction='x'] {
        --a: #ffffff;
        --ombre: 0 1px 0 rgb(0 0 0 / 30%), 0 8px 24px -16px rgb(0 0 0 / 70%);
      }
    `);
    expect(rules).toEqual([
      {
        selectors: [':root', "[data-preview-direction='x']"],
        media: null,
        declarations: {
          '--a': '#ffffff',
          '--ombre': '0 1px 0 rgb(0 0 0 / 30%), 0 8px 24px -16px rgb(0 0 0 / 70%)',
        },
      },
    ]);
  });

  it('garde la condition du @media, et lit ce qui suit le bloc', () => {
    const rules = parseCssRules(`
      @media screen and (prefers-color-scheme: dark) {
        :root:not([data-theme='light']) { --a: #000000; }
      }
      @media screen { :root[data-theme='dark'] { --a: #111111; } }
      .apres { color: red }
    `);
    expect(rules.map((rule) => [rule.selectors[0], rule.media, rule.declarations])).toEqual([
      [
        ":root:not([data-theme='light'])",
        'screen and (prefers-color-scheme: dark)',
        { '--a': '#000000' },
      ],
      [":root[data-theme='dark']", 'screen', { '--a': '#111111' }],
      ['.apres', null, { color: 'red' }],
    ]);
  });

  it('ignore les at-rules qui ne sont pas des regles de jetons', () => {
    const rules = parseCssRules(`
      @font-face { font-family: 'X'; src: url('/x.woff2') format('woff2'); }
      @page { margin: 14mm; }
      .a { --b: 1px solid var(--grille); }
    `);
    expect(rules).toEqual([
      { selectors: ['.a'], media: null, declarations: { '--b': '1px solid var(--grille)' } },
    ]);
  });
});
