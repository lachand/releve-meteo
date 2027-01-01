// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIRECTIONS } from '../src/domain/designDirections';
import type { DesignDirection } from '../src/domain/designDirections';
import { blockOf, hexTokens } from '../src/ui/styles/themeBlocks';
import {
  WIDGET_LOOK_DATA_FILE,
  WIDGET_ROLES,
  contrast,
  renderWidgetLookData,
  textTarget,
  widgetColors,
} from '../src/ui/styles/widgetLooks';

/*
 * Les widgets sont dessines en Kotlin, hors de la page : ils ne lisent pas le CSS. Leurs couleurs par style
 * (android/.../WidgetLookData.kt) sont donc un fichier GENERE a partir des jetons de tokens.css et de
 * directions.css, et ce controle garde trois choses : le fichier est celui que le generateur ecrit (aucune
 * valeur recopiee a la main qui deriverait du CSS), chaque couleur vient bien du jeton prevu, et le texte
 * reste lisible sur le papier et sur la colonne du jour de chaque style, en clair comme en sombre.
 *
 * Pour regenerer le fichier apres un changement de jeton :
 *   UPDATE_WIDGET_LOOKS=1 npx vitest run tests/widgetLooks.test.ts
 */

const root = process.cwd();
const file = join(root, WIDGET_LOOK_DATA_FILE);

function tokens(direction: DesignDirection, dark: boolean): Readonly<Record<string, string>> {
  const light = hexTokens(blockOf(direction, 'light'));
  return dark ? { ...light, ...hexTokens(blockOf(direction, 'darkForced')) } : light;
}

const OTHERS = DESIGN_DIRECTIONS.filter((direction) => direction !== 'carnet');
const CASES = DESIGN_DIRECTIONS.flatMap((direction) =>
  [false, true].map((dark) => ({
    direction,
    dark,
    label: `${direction} ${dark ? 'sombre' : 'clair'}`,
  })),
);
const OTHER_CASES = CASES.filter(({ direction }) => direction !== 'carnet');

describe('couleurs des widgets par style', () => {
  it('le fichier Kotlin est celui que le generateur ecrit', () => {
    const expected = renderWidgetLookData();
    if (process.env.UPDATE_WIDGET_LOOKS === '1') {
      writeFileSync(file, expected, 'utf8');
    }
    expect(readFileSync(file, 'utf8')).toBe(expected);
  });

  it('le fichier donne les quinze roles, dans l’ordre, pour chaque style et chaque mode', () => {
    const generated = renderWidgetLookData();
    expect(generated).toContain(`listOf(${WIDGET_ROLES.map((role) => `"${role}"`).join(', ')})`);
    for (const direction of DESIGN_DIRECTIONS) {
      expect(generated).toContain(`"${direction}" -> if (dark) ${direction.toUpperCase()}_DARK`);
    }
    const values = generated.match(/0xFF[0-9A-F]{6}\.toInt\(\)/g) ?? [];
    expect(values).toHaveLength(DESIGN_DIRECTIONS.length * 2 * WIDGET_ROLES.length);
  });

  it('chaque couleur est en hexadecimal sur six chiffres, pour les quinze roles', () => {
    for (const { direction, dark, label } of CASES) {
      const colors = widgetColors(direction, dark);
      expect(Object.keys(colors).sort(), label).toEqual([...WIDGET_ROLES].sort());
      for (const role of WIDGET_ROLES) {
        expect(colors[role], `${label} ${role}`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('le carnet garde a l’identique les couleurs des widgets d’avant les styles', () => {
    expect(widgetColors('carnet', false)).toMatchObject({
      paper: '#f2ede2',
      panel: '#e8e0ce',
      line: '#d3cab5',
      ink: '#1c2733',
      faint: '#5b6570',
      margin: '#ac4336',
      alert: '#ac4336',
      rain: '#2f5d8a',
    });
    expect(widgetColors('carnet', true)).toMatchObject({
      paper: '#131920',
      panel: '#1d2630',
      line: '#2b3642',
      ink: '#e8e1d2',
      faint: '#a39a8b',
      margin: '#e0715f',
      alert: '#e0715f',
      rain: '#8db4db',
    });
  });

  it.each(CASES)(
    'les pictogrammes reprennent les jetons --picto-* de la page : $label',
    ({ direction, dark }) => {
      const t = tokens(direction, dark);
      const colors = widgetColors(direction, dark);
      expect(colors.sun).toBe(t['picto-soleil']);
      expect(colors.moon).toBe(t['picto-lune']);
      expect(colors.cloud).toBe(t['picto-nuage']);
      expect(colors.cloudDark).toBe(t['picto-nuage-sombre']);
      expect(colors.drop).toBe(t['picto-pluie']);
      expect(colors.flake).toBe(t['picto-neige']);
      expect(colors.bolt).toBe(t['picto-eclair']);
    },
  );

  it.each(CASES)(
    'le papier, l’encre, les filets et la marge reprennent leurs jetons : $label',
    ({ direction, dark }) => {
      const t = tokens(direction, dark);
      const colors = widgetColors(direction, dark);
      expect(colors.paper).toBe(t.papier);
      expect(colors.ink).toBe(t.encre);
      expect(colors.faint).toBe(t['encre-faible']);
      expect(colors.margin).toBe(t.marge);
      if (direction !== 'carnet') {
        expect(colors.line).toBe(t.grille);
        // L'alerte a son jeton : le filet de marge est un decor, et vaut du bleu en Ciel et en Lisible.
        expect(colors.alert).toBe(t.alerte);
      }
    },
  );

  it.each(OTHER_CASES)(
    'la colonne du jour est un papier du style, qui se detache du papier : $label',
    ({ direction, dark }) => {
      const t = tokens(direction, dark);
      const colors = widgetColors(direction, dark);
      expect([t['papier-haut'], t['papier-creux']]).toContain(colors.panel);
      expect(colors.panel).not.toBe(colors.paper);
      const other = colors.panel === t['papier-haut'] ? t['papier-creux'] : t['papier-haut'];
      expect(contrast(colors.panel, colors.paper)).toBeGreaterThanOrEqual(
        contrast(other ?? colors.paper, colors.paper),
      );
    },
  );

  it.each(OTHER_CASES)(
    'la pluie ecrite garde la teinte de son pictogramme quand elle se lit, sinon celle du modele AROME : $label',
    ({ direction, dark }) => {
      const t = tokens(direction, dark);
      const colors = widgetColors(direction, dark);
      const target = textTarget(direction);
      const drop = t['picto-pluie'] ?? '';
      const reads =
        contrast(drop, colors.paper) >= target && contrast(drop, colors.panel) >= target;
      expect(colors.rain).toBe(reads ? drop : t.arome);
    },
  );

  it.each(CASES)('le texte se lit sur le papier : $label', ({ direction, dark }) => {
    const c = widgetColors(direction, dark);
    for (const role of ['ink', 'faint', 'alert', 'rain'] as const) {
      expect(contrast(c[role], c.paper), role).toBeGreaterThanOrEqual(textTarget(direction));
    }
  });

  it.each(CASES)(
    'l’encre et l’encre faible se lisent sur la colonne du jour : $label',
    ({ direction, dark }) => {
      const c = widgetColors(direction, dark);
      for (const role of ['ink', 'faint'] as const) {
        expect(contrast(c[role], c.panel), role).toBeGreaterThanOrEqual(textTarget(direction));
      }
    },
  );

  it.each(CASES)('le filet de marge et les filets se voient : $label', ({ direction, dark }) => {
    const c = widgetColors(direction, dark);
    expect(contrast(c.margin, c.paper)).toBeGreaterThanOrEqual(3);
    // Un filet fin n'a pas de seuil de texte : il doit seulement se distinguer du papier.
    expect(contrast(c.line, c.paper)).toBeGreaterThan(1.1);
  });

  it('le clair et le sombre d’un style sont deux papiers differents', () => {
    for (const direction of DESIGN_DIRECTIONS) {
      expect(widgetColors(direction, false).paper).not.toBe(widgetColors(direction, true).paper);
    }
  });

  it('la gazette garde ses pictogrammes noirs et blancs : le soleil, la pluie et l’eclair sont a l’encre', () => {
    for (const dark of [false, true]) {
      const c = widgetColors('gazette', dark);
      expect(c.sun).toBe(c.ink);
      expect(c.drop).toBe(c.ink);
      expect(c.bolt).toBe(c.ink);
    }
  });

  it('les styles de WidgetStyle.kt sont ceux de la page, dans le meme ordre', () => {
    // Un style ajoute a la page sans l'etre dans l'application Android donnerait au widget le carnet, sans le dire.
    const source = readFileSync(
      join(root, 'android/app/src/main/kotlin/fr/releve/meteo/WidgetStyle.kt'),
      'utf8',
    );
    const keys = [...source.matchAll(/^ {4}[A-Z]+\(\s*\n\s*"([a-z]+)",/gm)].map(
      (match) => match[1],
    );
    expect(keys).toEqual([...DESIGN_DIRECTIONS]);
  });

  it('seul le style lisible demande 7:1 pour le texte', () => {
    expect(textTarget('lisible')).toBe(7);
    for (const direction of OTHERS.filter((d) => d !== 'lisible')) {
      expect(textTarget(direction)).toBe(4.5);
    }
    expect(textTarget('carnet')).toBe(4.5);
  });
});
