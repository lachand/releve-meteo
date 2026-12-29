import { describe, expect, it } from 'vitest';

/*
 * Chaque graphique a son tableau de valeurs : c'est vérifié ici, pas laissé à la convention
 * (AGENTS.md règle 7, et la déclaration d'accessibilité s'y engage). Un composant qui dessine
 * une figure de données (`role="img"`) doit proposer « Voir les valeurs » (`<ChartValues`).
 * Seule exception : un tableau qui est déjà visible en permanence à côté du tracé.
 */

const sources = import.meta.glob<string>('./components/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const components = Object.entries(sources)
  .filter(([path]) => !path.endsWith('.test.tsx'))
  .map(([path, source]) => ({ name: path.replace('./components/', ''), source }));

const graphics = components.filter(({ source }) => source.includes('role="img"'));

/** Figures dont le tableau est déjà toujours visible : le classement des erreurs de ReliabilityPanel. */
const VISIBLE_TABLE = ['ReliabilityPanel.tsx'];

describe('« Voir les valeurs » sous chaque graphique', () => {
  it('repère bien tous les graphiques (la garde ne se vide pas en silence)', () => {
    expect(graphics.map(({ name }) => name).sort()).toEqual(
      [
        'ComparisonView.tsx',
        'EnsembleChart.tsx',
        'EnsembleSpaghetti.tsx',
        'NowcastPanel.tsx',
        'PlaceComparison.tsx',
        'PrecipitationChart.tsx',
        'PressureChart.tsx',
        'RainOutlookChart.tsx',
        'ReliabilityHistory.tsx',
        'ReliabilityPanel.tsx',
        'RiverChart.tsx',
        'SolarPanel.tsx',
        'StationTraceChart.tsx',
        'Timeline48h.tsx',
        'WindRose.tsx',
      ].sort(),
    );
  });

  it.each(graphics.filter(({ name }) => !VISIBLE_TABLE.includes(name)))(
    '$name propose ses valeurs',
    ({ source }) => {
      expect(source).toContain('<ChartValues');
    },
  );

  it('n’exempte qu’un tableau réellement visible, jamais caché', () => {
    for (const name of VISIBLE_TABLE) {
      const source = components.find((component) => component.name === name)?.source ?? '';
      expect(source, name).toContain('<table');
      expect(source, name).not.toContain('visually-hidden"><table');
      expect(source, name).not.toContain('dataTable');
    }
  });

  it('n’a plus de tableau réservé aux lecteurs d’écran sous un graphique', () => {
    for (const { name, source } of components) {
      expect(source, name).not.toContain('styles.dataTable');
      expect(source, name).not.toMatch(/className="visually-hidden">\s*<table/);
    }
  });
});
