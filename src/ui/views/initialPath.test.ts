import { describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';

/*
 * Le chemin critique du premier affichage : ce que l'ecran d'accueil (recherche, cartes de bienvenue) et l'en-tete
 * n'utilisent pas n'y entre pas. Les six vues sont chargees a la demande et aucune n'est importee statiquement par
 * App. La vue « Aujourd'hui » y etait restee : avec ses feuillets (K1 a K18) elle pesait 22 ko gzip de JavaScript et
 * 3 ko de CSS sur le chemin de chaque ouverture, et a elle seule faisait passer le score de performance de Lighthouse
 * sous son seuil (0,89 pour 0,90) une fois les cinq directions ajoutees. Le budget de poids (200 ko) n'avait rien dit :
 * il est large, Lighthouse est le premier a voir ce genre de derive.
 */
const SOURCES = import.meta.glob('./App.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Readonly<Record<string, string>>;

const APP = Object.values(SOURCES)[0] ?? '';

const VIEWS = [
  'TodayView',
  'HoursView',
  'DaysView',
  'MapView',
  'ModelsView',
  'ReliabilityView',
] as const;

describe('chemin critique du premier affichage', () => {
  it('lit le fichier App.tsx', () => {
    expect(APP.length).toBeGreaterThan(1000);
  });

  it.each(VIEWS)('la vue %s est chargee a la demande, jamais importee statiquement', (view) => {
    const staticImport = new RegExp(`^import\\s+(?!type\\b)[^;]*?from\\s+'\\./${view}';`, 'm');
    expect(APP).not.toMatch(staticImport);
    expect(APP).toContain(`import('./${view}')`);
  });
});

describe('images du premier rendu', () => {
  // Le logo de l'en-tete est demande par le JavaScript, apres son execution : sa requete fermait le chemin critique
  // (150 ms de plus sur le rendu le plus grand de Lighthouse, 0,01 de score). Precharge, il part avec la page.
  it("le logo de l'en-tete est precharge, sa requete ne part pas apres le JavaScript", () => {
    expect(APP).toContain('src="/icons/mark.svg"');
    expect(indexHtml).toMatch(/<link\s+rel="preload"\s+href="\/icons\/mark\.svg"\s+as="image"/);
  });
});
