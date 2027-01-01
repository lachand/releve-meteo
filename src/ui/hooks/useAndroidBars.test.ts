import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignDirection } from '../../domain/designDirections';
import { useAndroidBars } from './useAndroidBars';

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
    expect(() => renderHook(() => useAndroidBars('auto', 'carnet'))).not.toThrow();
    expect(setBarsColor).not.toHaveBeenCalled();
  });

  it('ne fait rien dans une version de l’application qui ne sait pas peindre les barres', () => {
    installBridge({ refreshWidgets: () => undefined });
    expect(() => renderHook(() => useAndroidBars('auto', 'carnet'))).not.toThrow();
    expect(setBarsColor).not.toHaveBeenCalled();
  });

  it('dit à l’application la couleur du fond de la page', () => {
    installBridge({ setBarsColor });
    renderHook(() => useAndroidBars('auto', 'carnet'));
    expect(setBarsColor).toHaveBeenCalledTimes(1);
    expect(setBarsColor).toHaveBeenCalledWith('#f2ede2');
  });

  it('la redit quand le thème choisi change', () => {
    installBridge({ setBarsColor });
    const { rerender } = renderHook(({ theme }) => useAndroidBars(theme, 'carnet'), {
      initialProps: { theme: 'light' as const } as { theme: 'auto' | 'light' | 'dark' },
    });
    document.body.style.backgroundColor = 'rgb(19, 25, 32)';
    rerender({ theme: 'dark' });
    expect(setBarsColor).toHaveBeenCalledTimes(2);
    expect(setBarsColor).toHaveBeenLastCalledWith('#131920');
  });

  it('la redit quand la direction visuelle change : le fond de la page a une autre couleur', () => {
    installBridge({ setBarsColor });
    const { rerender } = renderHook(
      ({ direction }: { direction: DesignDirection }) => useAndroidBars('light', direction),
      { initialProps: { direction: 'carnet' } },
    );
    expect(setBarsColor).toHaveBeenLastCalledWith('#f2ede2');
    document.body.style.backgroundColor = 'rgb(243, 244, 246)';
    rerender({ direction: 'console' });
    expect(setBarsColor).toHaveBeenCalledTimes(2);
    expect(setBarsColor).toHaveBeenLastCalledWith('#f3f4f6');
  });

  it('la redit quand le système change de thème (thème automatique)', () => {
    installBridge({ setBarsColor });
    renderHook(() => useAndroidBars('auto', 'carnet'));
    expect(listeners).toHaveLength(1);
    document.body.style.backgroundColor = 'rgb(19, 25, 32)';
    listeners[0]?.();
    expect(setBarsColor).toHaveBeenLastCalledWith('#131920');
  });

  it('ne dit rien quand le fond n’est pas une couleur lisible', () => {
    installBridge({ setBarsColor });
    document.body.style.backgroundColor = '';
    renderHook(() => useAndroidBars('auto', 'carnet'));
    expect(setBarsColor).not.toHaveBeenCalled();
  });

  it('cesse d’écouter le système quand l’écran disparaît', () => {
    installBridge({ setBarsColor });
    const { unmount } = renderHook(() => useAndroidBars('auto', 'carnet'));
    unmount();
    expect(removed).toBe(1);
  });
});
