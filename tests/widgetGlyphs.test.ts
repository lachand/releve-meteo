// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Les pictogrammes des widgets (android/.../res/drawable/wg_*.xml) sont les dessins de la page
 * (src/ui/symbols/WeatherSymbol.tsx) recopies en couches d'une seule couleur : Glance ne lit pas le SVG de la
 * page et teinte chaque couche d'une couleur du style. Ce controle garde que la recopie ne derive pas : les
 * trois traces fixes (nuage, eclair, traits du brouillard) sont ceux de la page au caractere pres, et chaque
 * epaisseur de trait est celle de la page (pour un nuage, une fois compensee la mise a l'echelle du groupe).
 *
 * La disposition des gouttes, des flocons et du croissant, calculee par la page, n'est pas recopiee ici : elle
 * a ete comparee a l'image, style par style. Si un trace change dans WeatherSymbol.tsx, ce controle dit
 * quelles couches refaire.
 */

const root = process.cwd();
const drawables = join(root, 'android/app/src/main/res/drawable');
const symbols = readFileSync(join(root, 'src/ui/symbols/WeatherSymbol.tsx'), 'utf8');

function capture(pattern: RegExp, what: string): string {
  const found = pattern.exec(symbols)?.[1];
  if (found === undefined) {
    throw new Error(
      `${what} introuvable dans WeatherSymbol.tsx : adapter tests/widgetGlyphs.test.ts`,
    );
  }
  return found;
}

/** L'epaisseur `strokeWidth={...}` lue dans le corps du composant nomme. */
function widthOf(component: string): number {
  return Number(
    capture(
      new RegExp(`function ${component}\\b[\\s\\S]*?strokeWidth=\\{([0-9.]+)\\}`),
      `le trait de ${component}`,
    ),
  );
}

const CLOUD_PATH = capture(/function Cloud\b[\s\S]*?\bd="([^"]+)"/, 'le trace du nuage');
const BOLT_PATH = capture(/function Bolt\b[\s\S]*?\bd="([^"]+)"/, 'le trace de l’eclair');
const FOG_LINES = capture(
  /function FogLines\b[\s\S]*?<path d="([^"]+)"/,
  'les traits du brouillard',
);
const INK_WIDTH = Number(capture(/const STROKE = ([0-9.]+);/, 'l’epaisseur du trait d’encre'));

const layers = readdirSync(drawables).filter(
  (name) => name.startsWith('wg_') && name.endsWith('.xml'),
);
const read = (name: string): string => readFileSync(join(drawables, name), 'utf8');
const named = (prefix: string): string[] => layers.filter((name) => name.startsWith(prefix));

/** Les epaisseurs `android:strokeWidth="..."` d'une couche, dans l'ordre. */
function strokeWidths(name: string): number[] {
  return [...read(name).matchAll(/android:strokeWidth="([0-9.]+)"/g)].map((match) =>
    Number(match[1]),
  );
}

describe('pictogrammes des widgets', () => {
  it('les couches sont bien celles que l’on garde : vingt-cinq dessins wg_*', () => {
    expect(layers).toHaveLength(25);
  });

  it('les cinq nuages, remplissage et trait, ont le trace du nuage de la page', () => {
    const clouds = named('wg_cloud_');
    expect(clouds).toHaveLength(10);
    for (const name of clouds) {
      expect(read(name), name).toContain(`android:pathData="${CLOUD_PATH}"`);
    }
  });

  it('l’eclair, rempli et trace, a le trace de l’eclair de la page', () => {
    const bolts = named('wg_bolt_');
    expect(bolts).toHaveLength(2);
    for (const name of bolts) {
      expect(read(name), name).toContain(`android:pathData="${BOLT_PATH}"`);
    }
  });

  it('les traits du brouillard sont ceux de la page', () => {
    expect(read('wg_fog_lines.xml')).toContain(`android:pathData="${FOG_LINES}"`);
  });

  it('le trait d’encre d’un nuage a l’epaisseur de la page une fois le groupe mis a l’echelle', () => {
    const lines = named('wg_cloud_').filter((name) => name.endsWith('_line.xml'));
    expect(lines).toHaveLength(5);
    for (const name of lines) {
      const text = read(name);
      const width = Number(/android:strokeWidth="([0-9.]+)"/.exec(text)?.[1]);
      const scale = Number(/android:scaleX="([0-9.]+)"/.exec(text)?.[1]);
      // Le trait de la page ne grossit pas avec le nuage (non-scaling-stroke) : le dessin compense.
      expect(Math.abs(width * scale - INK_WIDTH), `${name} : ${width} x ${scale}`).toBeLessThan(
        0.02,
      );
    }
  });

  it('chaque trait de gouttes, de flocons, d’eclair, de rayons et de brouillard a l’epaisseur de la page', () => {
    const expected: ReadonlyArray<readonly [string, number]> = [
      ['wg_drops3.xml', widthOf('Drops')],
      ['wg_drops2.xml', widthOf('Drops')],
      ['wg_flakes3.xml', widthOf('Flake')],
      ['wg_bolt_line.xml', widthOf('Bolt')],
      ['wg_fog_lines.xml', widthOf('FogLines')],
      // Le premier trait d'un soleil : ses huit rayons (le disque est plein).
      ['wg_sun1_body.xml', widthOf('Sun')],
      ['wg_sun2_body.xml', widthOf('Sun')],
    ];
    for (const [name, width] of expected) {
      expect(strokeWidths(name)[0], name).toBe(width);
    }
  });

  it('le trait d’encre du soleil et de la lune est celui du trait d’encre de la page', () => {
    for (const name of [
      'wg_sun1_line.xml',
      'wg_sun2_line.xml',
      'wg_moon1_line.xml',
      'wg_moon2_line.xml',
    ]) {
      expect(strokeWidths(name), name).toEqual([INK_WIDTH]);
    }
  });
});
