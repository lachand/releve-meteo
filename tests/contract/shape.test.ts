import { describe, expect, it } from 'vitest';
import { problemsAgainst, shapeOf } from './shape';

/*
 * La forme d'une reponse : ses cles et le type de chaque valeur, jamais les
 * valeurs elles-memes (elles changent a chaque heure). C'est ce que le
 * controle hebdomadaire des sources compare a une capture figee.
 */

describe('shapeOf', () => {
  it('decrit le type de chaque valeur, sans jamais la garder', () => {
    expect(shapeOf({ a: 1, b: 'x', c: true, d: null })).toEqual({
      kind: 'object',
      fields: {
        a: { kind: 'number' },
        b: { kind: 'string' },
        c: { kind: 'boolean' },
        d: { kind: 'null' },
      },
    });
  });

  it('fond les elements d un tableau en une seule forme', () => {
    expect(shapeOf([1, 2, 3])).toEqual({ kind: 'array', element: { kind: 'number' } });
    // Une valeur absente (null) au milieu de nombres reste un tableau de nombres.
    expect(shapeOf([1, null, 3])).toEqual({ kind: 'array', element: { kind: 'number' } });
    expect(shapeOf([])).toEqual({ kind: 'array', element: null });
    // Des objets dont les cles different : l'union des cles.
    expect(shapeOf([{ a: 1 }, { b: 'x' }])).toEqual({
      kind: 'array',
      element: { kind: 'object', fields: { a: { kind: 'number' }, b: { kind: 'string' } } },
    });
  });

  it('dit « mixte » quand un tableau melange des types, sans conclure', () => {
    expect(shapeOf([1, 'a'])).toEqual({ kind: 'array', element: { kind: 'mixed' } });
    expect(shapeOf([[1], { a: 1 }])).toEqual({ kind: 'array', element: { kind: 'mixed' } });
  });

  it('traite undefined comme une valeur absente', () => {
    expect(shapeOf(undefined)).toEqual({ kind: 'null' });
  });
});

describe('problemsAgainst', () => {
  const captured = shapeOf({
    latitude: 45.7,
    hourly: { time: ['2026-09-28T00:00'], temperature_2m_arome: [14.2, 13.9] },
    results: [{ name: 'Lyon', admin2: 'Rhône' }],
  });

  it('ne dit rien quand la reponse a la meme forme, valeurs differentes', () => {
    const live = shapeOf({
      latitude: 45.8,
      hourly: { time: ['2026-12-12T00:00', '2026-12-12T01:00'], temperature_2m_arome: [3, 4, 5] },
      results: [
        { name: 'Lyon', admin2: 'Rhône' },
        { name: 'Lyon', admin2: 'Rhône' },
      ],
    });
    expect(problemsAgainst(captured, live)).toEqual([]);
  });

  it('tolere les cles en plus et les valeurs absentes', () => {
    const live = shapeOf({
      latitude: null,
      nouveau: 1,
      hourly: { time: ['2026-12-12T00:00'], temperature_2m_arome: [null, null], autre: [1] },
      results: [{ name: 'Lyon', admin2: null, pays: 'FR' }],
    });
    expect(problemsAgainst(captured, live)).toEqual([]);
  });

  it('nomme une cle disparue, avec son chemin', () => {
    const live = shapeOf({
      latitude: 45.7,
      hourly: { time: ['2026-12-12T00:00'], temperature_2m_arome_v2: [1] },
      results: [{ name: 'Lyon', admin2: 'Rhône' }],
    });
    expect(problemsAgainst(captured, live)).toEqual([
      '$.hourly.temperature_2m_arome : clé absente de la réponse',
    ]);
  });

  it('nomme un type qui a change', () => {
    const live = shapeOf({
      latitude: '45.7',
      hourly: { time: [20261212], temperature_2m_arome: [1] },
      results: [{ name: 'Lyon', admin2: 'Rhône' }],
    });
    expect(problemsAgainst(captured, live)).toEqual([
      '$.latitude : un nombre était attendu, une chaîne est reçue',
      '$.hourly.time[] : une chaîne était attendue, un nombre est reçu',
    ]);
  });

  it('nomme un tableau devenu vide, un objet devenu autre chose', () => {
    const live = shapeOf({
      latitude: 45.7,
      hourly: [],
      results: [],
    });
    expect(problemsAgainst(captured, live)).toEqual([
      '$.hourly : un objet était attendu, un tableau est reçu',
      '$.results : tableau vide, la capture avait des éléments',
    ]);
  });

  it('ne conclut rien d un type mixte', () => {
    expect(problemsAgainst(shapeOf([1, 'a']), shapeOf([2, 3]))).toEqual([]);
    expect(problemsAgainst(shapeOf([1, 2]), shapeOf([2, 'a']))).toEqual([]);
  });

  it('prend la racine pour chemin quand la reponse entiere change de nature', () => {
    expect(problemsAgainst(shapeOf({ a: 1 }), shapeOf([1]))).toEqual([
      '$ : un objet était attendu, un tableau est reçu',
    ]);
  });
});
