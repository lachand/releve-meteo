import { describe, expect, it } from 'vitest';

/*
 * Un squelette de chargement dit ce qu'il attend par `aria-label`, or un `div` sans role n'a pas le droit d'en
 * porter (regle axe `aria-prohibited-attr`) : le defaut n'apparait que si l'analyse tombe pendant le
 * chargement, d'ou un essai de bout en bout instable (WebKit, 28 decembre). Cette garde lit les sources :
 * tout element marque `aria-busy` qui porte `aria-label` porte aussi un role (`status`).
 */
const sources = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

function busyTags(): { readonly file: string; readonly tag: string }[] {
  return Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(/<\w+\s[^<>]*?aria-busy[^<>]*?>/g)].map((match) => ({
      file,
      tag: match[0].replace(/\s+/g, ' '),
    })),
  );
}

describe('squelettes de chargement', () => {
  it('lit bien les squelettes de l interface (la garde ne tourne pas dans le vide)', () => {
    expect(busyTags().length).toBeGreaterThanOrEqual(5);
  });

  it('un element occupe qui porte aria-label porte aussi un role', () => {
    const bare = busyTags()
      .filter(({ tag }) => tag.includes('aria-label') && !/\srole=/.test(tag))
      .map(({ file, tag }) => `${file} : ${tag}`);
    expect(bare).toEqual([]);
  });
});
