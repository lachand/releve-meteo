import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssColorToHex, watchPageBackground } from './pageBackground';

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

describe('watchPageBackground', () => {
  type Listener = () => void;
  let listeners: Listener[];
  let removed: number;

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
    document.body.style.backgroundColor = 'rgb(242, 237, 226)';
  });
  afterEach(() => {
    document.body.style.backgroundColor = '';
  });

  it('rend tout de suite la couleur du fond, puis celle du fond apres un changement de theme du systeme', () => {
    const apply = vi.fn();
    watchPageBackground(apply);
    expect(apply).toHaveBeenCalledExactlyOnceWith('#f2ede2');
    document.body.style.backgroundColor = 'rgb(19, 25, 32)';
    listeners[0]?.();
    expect(apply).toHaveBeenLastCalledWith('#131920');
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('ne rend rien quand le fond n est pas une couleur lisible', () => {
    const apply = vi.fn();
    document.body.style.backgroundColor = '';
    watchPageBackground(apply);
    expect(apply).not.toHaveBeenCalled();
  });

  it('cesse d ecouter le systeme quand on l arrete', () => {
    const stop = watchPageBackground(vi.fn());
    expect(removed).toBe(0);
    stop();
    expect(removed).toBe(1);
  });

  it('se passe de matchMedia (navigateur qui ne l a pas)', () => {
    // @ts-expect-error un vieux navigateur n a pas matchMedia
    window.matchMedia = undefined;
    const apply = vi.fn();
    expect(() => watchPageBackground(apply)()).not.toThrow();
    expect(apply).toHaveBeenCalledExactlyOnceWith('#f2ede2');
  });
});
