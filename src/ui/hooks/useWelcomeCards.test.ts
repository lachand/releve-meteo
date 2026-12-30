import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  readWelcomeClosed,
  resetMemoryWelcomeForTests,
  writeWelcomeClosed,
} from '../../data/cache/welcomeClosed';
import { useWelcomeCards } from './useWelcomeCards';

describe('useWelcomeCards', () => {
  beforeEach(() => {
    localStorage.clear();
    resetMemoryWelcomeForTests();
  });

  afterEach(() => {
    localStorage.clear();
    resetMemoryWelcomeForTests();
  });

  it('montre les trois cartes au premier lancement', () => {
    const { result } = renderHook(() => useWelcomeCards());
    expect(result.current.cards.map((card) => card.id)).toEqual(['observe', 'estime', 'prevu']);
  });

  it('ne montre pas les cartes deja fermees sur cet appareil', () => {
    writeWelcomeClosed(['observe', 'prevu']);
    const { result } = renderHook(() => useWelcomeCards());
    expect(result.current.cards.map((card) => card.id)).toEqual(['estime']);
  });

  it('retient une carte fermee, sans fermer les autres', () => {
    const { result } = renderHook(() => useWelcomeCards());
    act(() => result.current.close('estime'));
    expect(result.current.cards.map((card) => card.id)).toEqual(['observe', 'prevu']);
    expect(readWelcomeClosed()).toEqual(['estime']);
  });

  it('retient les trois cartes fermees d’un coup', () => {
    const { result } = renderHook(() => useWelcomeCards());
    act(() => result.current.closeAll());
    expect(result.current.cards).toEqual([]);
    expect(readWelcomeClosed()).toEqual(['observe', 'estime', 'prevu']);
  });

  it('ajoute les fermetures les unes aux autres, meme dans le meme instant', () => {
    const { result } = renderHook(() => useWelcomeCards());
    act(() => {
      result.current.close('observe');
      result.current.close('prevu');
    });
    expect(readWelcomeClosed()).toEqual(['observe', 'prevu']);
    expect(result.current.cards.map((card) => card.id)).toEqual(['estime']);
  });

  it('refermer une carte deja fermee ne change rien', () => {
    const { result } = renderHook(() => useWelcomeCards());
    act(() => result.current.close('observe'));
    act(() => result.current.close('observe'));
    expect(readWelcomeClosed()).toEqual(['observe']);
  });

  it('remontre les trois cartes apres une purge des donnees locales', () => {
    writeWelcomeClosed(['observe', 'estime', 'prevu']);
    const { result } = renderHook(() => useWelcomeCards());
    expect(result.current.cards).toEqual([]);
    act(() => result.current.reset());
    expect(result.current.cards.map((card) => card.id)).toEqual(['observe', 'estime', 'prevu']);
    expect(readWelcomeClosed()).toEqual([]);
  });
});
