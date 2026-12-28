import { describe, expect, it } from 'vitest';
import { glanceItems } from './glancePresentation';
import { reliabilitySections } from './reliabilitySections';

const IDLE = { status: 'idle' } as const;

describe('reliabilitySections', () => {
  it('liste les treize feuillets dans l’ordre de la page quand la courbe heure par heure existe', () => {
    expect(reliabilitySections('Lyon', true).map((section) => section.id)).toEqual([
      'controle',
      'trace',
      'pluie',
      'hier',
      'mon-releve',
      'observations',
      'journal',
      'confiance',
      'probabilites',
      'choix',
      'echeances',
      'qui-a-vu-juste',
      'regle-simple',
    ]);
  });

  it('n’annonce pas la courbe heure par heure quand la station n’a rien rendu', () => {
    const ids = reliabilitySections('Lyon', false).map((section) => section.id);
    expect(ids).not.toContain('trace');
    expect(ids).toHaveLength(12);
  });

  it('nomme le lieu dans le titre de la vérification locale', () => {
    const verification = reliabilitySections('Croix-Rousse', true).find(
      (section) => section.id === 'qui-a-vu-juste',
    );
    expect(verification?.title).toBe('Qui a vu juste à Croix-Rousse');
  });

  it('n’ouvre d’office que le contrôle au réel et la vérification locale', () => {
    const open = reliabilitySections('Lyon', true)
      .filter((section) => section.defaultOpen)
      .map((section) => section.id);
    expect(open).toEqual(['controle', 'qui-a-vu-juste']);
  });

  it('pose la comparaison aux règles simples après la vérification locale, repliée d’office', () => {
    const sections = reliabilitySections('Lyon', true);
    const rule = sections.find((section) => section.id === 'regle-simple');
    expect(rule?.defaultOpen).toBe(false);
    expect(rule?.title).toBe(
      'Le modèle fait-il mieux que «\u00a0demain comme aujourd’hui\u00a0»\u00a0?',
    );
    expect(sections.map((section) => section.id).indexOf('regle-simple')).toBe(
      sections.map((section) => section.id).indexOf('qui-a-vu-juste') + 1,
    );
  });

  it('donne à chaque feuillet un identifiant unique, un surtitre et un titre', () => {
    const sections = reliabilitySections('Lyon', true);
    expect(new Set(sections.map((section) => section.id)).size).toBe(sections.length);
    for (const section of sections) {
      expect(section.eyebrow.trim()).not.toBe('');
      expect(section.title.trim()).not.toBe('');
    }
  });

  it('contient le feuillet de chaque ligne du coup d’œil : aucun lien ne vise dans le vide', () => {
    const ids = reliabilitySections('Lyon', false).map((section) => section.id);
    const items = glanceItems({
      station: { state: IDLE, check: null, activeModel: null },
      verification: IDLE,
      yesterday: null,
      calibration: undefined,
      audit: undefined,
    });
    expect(items).toHaveLength(5);
    for (const item of items) {
      expect(ids).toContain(item.sectionId);
    }
  });
});
