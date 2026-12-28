import { describe, expect, it } from 'vitest';
import { LAZY_FAILURE, failureText } from './lazyFailure';

describe('lazyFailure', () => {
  it('dit ce qui s’est passé et ce qu’on peut faire, sans accuser personne', () => {
    expect(failureText('Cet onglet')).toBe(
      'Cet onglet n’a pas pu se charger, le réseau a peut-être coupé. Rechargez la page pour le revoir.',
    );
    expect(failureText('Ce réglage')).toMatch(/^Ce réglage n’a pas pu se charger/);
  });

  it('a une phrase par défaut pour un feuillet', () => {
    expect(LAZY_FAILURE).toBe(failureText('Ce feuillet'));
    expect(LAZY_FAILURE).toMatch(/Rechargez la page/);
  });

  it('ne promet rien et ne juge rien', () => {
    expect(LAZY_FAILURE).not.toMatch(/automatiquement|bientôt|erreur|faute|bug/i);
  });
});
