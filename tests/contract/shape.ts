/*
 * Forme d'une reponse JSON : ses cles et le type de chaque valeur, jamais les
 * valeurs (elles changent a chaque heure). Le controle hebdomadaire des sources
 * compare la forme de la reponse du jour a celle d'une capture figee
 * (tests/fixtures/live/) : une cle disparue ou un type change est un contrat
 * rompu, une valeur differente n'en est pas un.
 */

export type Shape =
  | { readonly kind: 'null' | 'number' | 'string' | 'boolean' | 'mixed' }
  | { readonly kind: 'array'; readonly element: Shape | null }
  | { readonly kind: 'object'; readonly fields: Readonly<Record<string, Shape>> };

/** Fond deux formes d'un meme emplacement (elements d'un tableau) ; un type qui differe rend « mixte ». */
function mergeShapes(a: Shape, b: Shape): Shape {
  if (a.kind === 'null') {
    return b;
  }
  if (b.kind === 'null') {
    return a;
  }
  if (a.kind === 'array' && b.kind === 'array') {
    const element =
      a.element === null
        ? b.element
        : b.element === null
          ? a.element
          : mergeShapes(a.element, b.element);
    return { kind: 'array', element };
  }
  if (a.kind === 'object' && b.kind === 'object') {
    const fields: Record<string, Shape> = { ...a.fields };
    for (const [key, shape] of Object.entries(b.fields)) {
      const known = fields[key];
      fields[key] = known === undefined ? shape : mergeShapes(known, shape);
    }
    return { kind: 'object', fields };
  }
  return a.kind === b.kind ? a : { kind: 'mixed' };
}

export function shapeOf(value: unknown): Shape {
  if (value === null || value === undefined) {
    return { kind: 'null' };
  }
  if (Array.isArray(value)) {
    let element: Shape | null = null;
    for (const item of value as unknown[]) {
      const shape = shapeOf(item);
      element = element === null ? shape : mergeShapes(element, shape);
    }
    return { kind: 'array', element };
  }
  if (typeof value === 'number') {
    return { kind: 'number' };
  }
  if (typeof value === 'string') {
    return { kind: 'string' };
  }
  if (typeof value === 'boolean') {
    return { kind: 'boolean' };
  }
  const fields: Record<string, Shape> = {};
  for (const [key, field] of Object.entries(value as Record<string, unknown>)) {
    fields[key] = shapeOf(field);
  }
  return { kind: 'object', fields };
}

const NAMES = {
  number: { text: 'un nombre', feminine: false },
  string: { text: 'une chaîne', feminine: true },
  boolean: { text: 'un booléen', feminine: false },
  array: { text: 'un tableau', feminine: false },
  object: { text: 'un objet', feminine: false },
} as const;

/**
 * Ce que la reponse du jour (`actual`) ne tient pas de ce que la capture
 * (`expected`) promettait. Tolere les cles en plus, et toute valeur absente
 * (une donnee manquante n'est pas une forme changee).
 */
export function problemsAgainst(expected: Shape, actual: Shape, path = '$'): string[] {
  if (
    expected.kind === 'null' ||
    expected.kind === 'mixed' ||
    actual.kind === 'null' ||
    actual.kind === 'mixed'
  ) {
    return [];
  }
  if (expected.kind !== actual.kind) {
    const want = NAMES[expected.kind];
    const got = NAMES[actual.kind];
    return [
      `${path} : ${want.text} était attendu${want.feminine ? 'e' : ''}, ${got.text} est reçu${got.feminine ? 'e' : ''}`,
    ];
  }
  if (expected.kind === 'object' && actual.kind === 'object') {
    return Object.entries(expected.fields).flatMap(([key, shape]) => {
      const live = actual.fields[key];
      return live === undefined
        ? [`${path}.${key} : clé absente de la réponse`]
        : problemsAgainst(shape, live, `${path}.${key}`);
    });
  }
  if (expected.kind === 'array' && actual.kind === 'array') {
    if (expected.element === null) {
      return [];
    }
    if (actual.element === null) {
      return [`${path} : tableau vide, la capture avait des éléments`];
    }
    return problemsAgainst(expected.element, actual.element, `${path}[]`);
  }
  return [];
}
