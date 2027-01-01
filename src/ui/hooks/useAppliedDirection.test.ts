import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DesignDirection } from '../../domain/designDirections';
import { useAppliedDirection } from './useAppliedDirection';

afterEach(() => {
  delete document.documentElement.dataset.direction;
});

describe('useAppliedDirection', () => {
  it('pose data-direction sur <html> pour une direction autre que le carnet', () => {
    renderHook(() => useAppliedDirection('console'));
    expect(document.documentElement.dataset.direction).toBe('console');
  });

  it("retire data-direction pour le carnet : l'aspect d'origine est celui de `:root`", () => {
    document.documentElement.dataset.direction = 'ciel';
    renderHook(() => useAppliedDirection('carnet'));
    expect(document.documentElement.dataset.direction).toBeUndefined();
    expect(document.documentElement.hasAttribute('data-direction')).toBe(false);
  });

  it('met a jour data-direction quand le choix change, et revient au carnet', () => {
    const { rerender } = renderHook(
      ({ direction }: { direction: DesignDirection }) => useAppliedDirection(direction),
      { initialProps: { direction: 'gazette' } },
    );
    expect(document.documentElement.dataset.direction).toBe('gazette');
    rerender({ direction: 'lisible' });
    expect(document.documentElement.dataset.direction).toBe('lisible');
    rerender({ direction: 'carnet' });
    expect(document.documentElement.hasAttribute('data-direction')).toBe(false);
  });

  it('ne touche pas au theme clair ou sombre', () => {
    document.documentElement.dataset.theme = 'dark';
    renderHook(() => useAppliedDirection('ciel'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    delete document.documentElement.dataset.theme;
  });
});
