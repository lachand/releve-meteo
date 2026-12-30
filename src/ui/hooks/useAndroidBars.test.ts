import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssColorToHex, useAndroidBars } from './useAndroidBars';

describe('cssColorToHex', () => {
  it('lit la couleur calculée d’un fond opaque', () => {
    expect(cssColorToHex('rgb(242, 237, 226)')).toBe('#f2ede2');
    expect(cssColorToHex('rgb(19, 25, 32)')).toBe('#131920');
    expect(cssColorToHex('rgb(0, 0, 0)')).toBe('#000000');
    expect(cssColorToHex('rgb(255, 255, 255)')).toBe('#ffffff');
  });

  it('accepte rgba tant que le fond est opaque, et la syntaxe à espaces', () => {
    expect(cssColorToHex('rgba(19, 25, 32, 1)')).toBe('#131920');
    expect(cssColorToHex('rgb(19 25 32)')).toBe('#131920');
    expect(cssColorToHex('rgb(19 25 32 / 1)')).toBe('#131920');
  });

  it('ne rend rien d’un fond transparent ou translucide : ce n’est pas la couleur de la page', () => {
    expect(cssColorToHex('rgba(0, 0, 0, 0)')).toBeNull();
    expect(cssColorToHex('rgba(19, 25, 32, 0.5)')).toBeNull();
    expect(cssColorToHex('transparent')).toBeNull();
  });

  it('ne rend rien d’un texte qui n’est pas une couleur rgb lisible', () => {
    expect(cssColorToHex('')).toBeNull();
    expect(cssColorToHex('red')).toBeNull();
    expect(cssColorToHex('#131920')).toBeNull();
    expect(cssColorToHex('color(srgb 0.1 0.1 0.1)')).toBeNull();
    expect(cssColorToHex('rgb(19, 25)')).toBeNull();
    expect(cssColorToHex('rgb(19, 25, 32, 1, 2)')).toBeNull();
    expect(cssColorToHex('rgb(300, 25, 32)')).toBeNull();
    expect(cssColorToHex('rgb(-1, 25, 32)')).toBeNull();
    expect(cssColorToHex('rgb(1.5, 25, 32)')).toBeNull();
    expect(cssColorToHex('rgb(a, b, c)')).toBeNull();
  });
});

describe('useAndroidBars', () => {
  const setBarsColor = vi.fn();
  type Listener = () => void;
  let listeners: Listener[];
  let removed: number;

  function installBridge(value: unknown): void {
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value });
  }

  beforeEach(() => {
    setBarsColor.mockReset();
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
    document.body.style.backgroundColor = 'rgb(242, 237, 226)';
  });
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).ReleveAndroid;
    document.body.style.backgroundColor = '';
  });

  it('ne fait rien dans un navigateur', () => {
    expect(() => renderHook(() => useAndroidBars('auto'))).not.toThrow();
    expect(setBarsColor).not.toHaveBeenCalled();
  });

  it('ne fait rien dans une version de l’application qui ne sait pas peindre les barres', () => {
    installBridge({ refreshWidgets: () => undefined });
    expect(() => renderHook(() => useAndroidBars('auto'))).not.toThrow();
    expect(setBarsColor).not.toHaveBeenCalled();
  });

  it('dit à l’application la couleur du fond de la page', () => {
    installBridge({ setBarsColor });
    renderHook(() => useAndroidBars('auto'));
    expect(setBarsColor).toHaveBeenCalledTimes(1);
    expect(setBarsColor).toHaveBeenCalledWith('#f2ede2');
  });

  it('la redit quand le thème choisi change', () => {
    installBridge({ setBarsColor });
    const { rerender } = renderHook(({ theme }) => useAndroidBars(theme), {
      initialProps: { theme: 'light' as const } as { theme: 'auto' | 'light' | 'dark' },
    });
    document.body.style.backgroundColor = 'rgb(19, 25, 32)';
    rerender({ theme: 'dark' });
    expect(setBarsColor).toHaveBeenCalledTimes(2);
    expect(setBarsColor).toHaveBeenLastCalledWith('#131920');
  });

  it('la redit quand le système change de thème (thème automatique)', () => {
    installBridge({ setBarsColor });
    renderHook(() => useAndroidBars('auto'));
    expect(listeners).toHaveLength(1);
    document.body.style.backgroundColor = 'rgb(19, 25, 32)';
    listeners[0]?.();
    expect(setBarsColor).toHaveBeenLastCalledWith('#131920');
  });

  it('ne dit rien quand le fond n’est pas une couleur lisible', () => {
    installBridge({ setBarsColor });
    document.body.style.backgroundColor = '';
    renderHook(() => useAndroidBars('auto'));
    expect(setBarsColor).not.toHaveBeenCalled();
  });

  it('cesse d’écouter le système quand l’écran disparaît', () => {
    installBridge({ setBarsColor });
    const { unmount } = renderHook(() => useAndroidBars('auto'));
    unmount();
    expect(removed).toBe(1);
  });
});
