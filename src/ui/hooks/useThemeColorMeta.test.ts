import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DesignDirection } from '../../domain/designDirections';
import { useThemeColorMeta } from './useThemeColorMeta';

/*
 * La couleur de la barre du navigateur (PWA installee, Chrome mobile) suit le fond de la page : index.html n'en
 * declare que deux, une par theme du systeme, au carnet. Avec un theme choisi dans les reglages et une autre
 * direction visuelle, elles seraient fausses : la page les reecrit.
 */

type Listener = () => void;

describe('useThemeColorMeta', () => {
  let listeners: Listener[];
  let removed: number;

  function meta(media: string, content: string): HTMLMetaElement {
    const element = document.createElement('meta');
    element.name = 'theme-color';
    element.media = media;
    element.content = content;
    document.head.appendChild(element);
    return element;
  }

  beforeEach(() => {
    listeners = [];
    removed = 0;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_type: string, listener: Listener) => listeners.push(listener),
      removeEventListener: () => {
        removed += 1;
      },
    })) as unknown as typeof window.matchMedia;
    document.body.style.backgroundColor = 'rgb(243, 244, 246)';
  });

  afterEach(() => {
    document.body.style.backgroundColor = '';
    for (const element of document.querySelectorAll('meta[name="theme-color"]')) {
      element.remove();
    }
  });

  it('ecrit la couleur du fond de la page dans chaque balise theme-color, celle du systeme comprise', () => {
    const light = meta('(prefers-color-scheme: light)', '#F2EDE2');
    const dark = meta('(prefers-color-scheme: dark)', '#131920');
    renderHook(() => useThemeColorMeta('auto', 'console'));
    expect(light.content).toBe('#f3f4f6');
    expect(dark.content).toBe('#f3f4f6');
    // Leur condition de media reste : le navigateur choisit encore la balise selon le systeme.
    expect(light.media).toBe('(prefers-color-scheme: light)');
    expect(dark.media).toBe('(prefers-color-scheme: dark)');
  });

  it('la reecrit quand le theme ou la direction change', () => {
    const only = meta('', '#F2EDE2');
    const { rerender } = renderHook(
      ({ theme, direction }: { theme: 'auto' | 'light' | 'dark'; direction: DesignDirection }) =>
        useThemeColorMeta(theme, direction),
      { initialProps: { theme: 'light', direction: 'console' } },
    );
    expect(only.content).toBe('#f3f4f6');
    document.body.style.backgroundColor = 'rgb(13, 20, 28)';
    rerender({ theme: 'dark', direction: 'gazette' });
    expect(only.content).toBe('#0d141c');
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    rerender({ theme: 'dark', direction: 'lisible' });
    expect(only.content).toBe('#ffffff');
  });

  it('la reecrit quand le systeme change de theme (theme automatique)', () => {
    const only = meta('', '#F2EDE2');
    renderHook(() => useThemeColorMeta('auto', 'carnet'));
    expect(listeners).toHaveLength(1);
    document.body.style.backgroundColor = 'rgb(19, 25, 32)';
    listeners[0]?.();
    expect(only.content).toBe('#131920');
  });

  it("ne touche a rien quand le fond n'est pas une couleur lisible", () => {
    const only = meta('', '#F2EDE2');
    document.body.style.backgroundColor = '';
    renderHook(() => useThemeColorMeta('auto', 'carnet'));
    expect(only.content).toBe('#F2EDE2');
  });

  it('ne fait rien sans balise, et cesse d ecouter le systeme quand l ecran disparait', () => {
    const { unmount } = renderHook(() => useThemeColorMeta('auto', 'carnet'));
    unmount();
    expect(removed).toBe(1);
  });
});
