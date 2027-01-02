import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignDirection } from '../../domain/designDirections';
import type { Preferences } from '../../domain/types';
import { useAndroidLook } from './useAndroidLook';

describe('useAndroidLook', () => {
  const setLook = vi.fn();

  function installBridge(value: unknown): void {
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value });
  }

  beforeEach(() => {
    setLook.mockReset();
  });
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).ReleveAndroid;
  });

  it('ne fait rien dans un navigateur', () => {
    expect(() => renderHook(() => useAndroidLook('auto', 'carnet'))).not.toThrow();
    expect(setLook).not.toHaveBeenCalled();
  });

  it('ne fait rien dans une version de l’application qui ne connaît pas le style', () => {
    installBridge({ setBarsColor: () => undefined });
    expect(() => renderHook(() => useAndroidLook('auto', 'carnet'))).not.toThrow();
    expect(setLook).not.toHaveBeenCalled();
  });

  it('dit à l’application le style et le thème choisis, dès l’ouverture', () => {
    installBridge({ setLook });
    renderHook(() => useAndroidLook('dark', 'gazette'));
    expect(setLook).toHaveBeenCalledTimes(1);
    expect(setLook).toHaveBeenCalledWith('gazette', 'dark');
  });

  it('dit le thème tel qu’il est réglé, pas tel que le système le résout : « auto » reste « auto »', () => {
    installBridge({ setLook });
    renderHook(() => useAndroidLook('auto', 'ciel'));
    expect(setLook).toHaveBeenCalledWith('ciel', 'auto');
  });

  it('le redit quand le style change', () => {
    installBridge({ setLook });
    const { rerender } = renderHook(
      ({ direction }: { direction: DesignDirection }) => useAndroidLook('light', direction),
      { initialProps: { direction: 'carnet' } },
    );
    rerender({ direction: 'lisible' });
    expect(setLook).toHaveBeenCalledTimes(2);
    expect(setLook).toHaveBeenLastCalledWith('lisible', 'light');
  });

  it('le redit quand le thème change', () => {
    installBridge({ setLook });
    const { rerender } = renderHook(
      ({ theme }: { theme: Preferences['theme'] }) => useAndroidLook(theme, 'console'),
      { initialProps: { theme: 'light' } },
    );
    rerender({ theme: 'dark' });
    expect(setLook).toHaveBeenCalledTimes(2);
    expect(setLook).toHaveBeenLastCalledWith('console', 'dark');
  });

  it('ne le redit pas quand rien n’a changé', () => {
    installBridge({ setLook });
    const { rerender } = renderHook(() => useAndroidLook('auto', 'carnet'));
    rerender();
    rerender();
    expect(setLook).toHaveBeenCalledTimes(1);
  });
});
