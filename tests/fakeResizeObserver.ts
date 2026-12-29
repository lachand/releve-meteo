import { vi } from 'vitest';

/**
 * Observateur de taille de remplacement : jsdom n'en a pas, et la hauteur d'une page ne se mesure
 * pas sans mise en page. Le test fait « arriver » une hauteur avec `notify`, comme le navigateur le
 * fait apres chaque mise en page ; la premiere notification est celle du debut de l'observation.
 * Un observateur deconnecte ne notifie plus, comme le vrai.
 */
export class FakeResizeObserver {
  static readonly instances: FakeResizeObserver[] = [];
  readonly observed: Element[] = [];
  disconnected = false;
  private readonly callback: ConstructorParameters<typeof ResizeObserver>[0];

  constructor(callback: ConstructorParameters<typeof ResizeObserver>[0]) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  unobserve(): void {}

  disconnect(): void {
    this.disconnected = true;
  }

  /** Le navigateur annonce la hauteur du contenu observe. */
  notify(height: number): void {
    if (this.disconnected) {
      return;
    }
    const entry = { contentRect: { height } } as ResizeObserverEntry;
    this.callback([entry], this as unknown as ResizeObserver);
  }
}

/** Met le faux observateur en place ; a defaire avec `vi.unstubAllGlobals()`. */
export function installFakeResizeObserver(): void {
  FakeResizeObserver.instances.length = 0;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
}

/** Le dernier observateur cree ; echoue clairement s'il n'y en a aucun. */
export function lastResizeObserver(): FakeResizeObserver {
  const last = FakeResizeObserver.instances.at(-1);
  if (last === undefined) {
    throw new Error('Aucun observateur de taille n’a ete cree.');
  }
  return last;
}
