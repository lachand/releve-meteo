import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  FakeResizeObserver,
  installFakeResizeObserver,
  lastResizeObserver,
} from '../../tests/fakeResizeObserver';
import {
  ALIGN_WINDOW_MS,
  OPEN_SECTION_EVENT,
  PENDING_SECTION_MAX_AGE_MS,
  keepSectionAligned,
  openSection,
  peekPendingSection,
  resetAlignmentForTests,
  resetPendingSectionForTests,
  sectionAnchor,
  takePendingSection,
} from './sectionNav';

describe('sectionNav', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
    resetPendingSectionForTests();
  });
  afterEach(() => {
    vi.useRealTimers();
    resetPendingSectionForTests();
  });

  it('donne une ancre stable à chaque feuillet', () => {
    expect(sectionAnchor('choix')).toBe('section-choix');
  });

  it('annonce la demande à la fenêtre, avec l’identifiant du feuillet', () => {
    const received: string[] = [];
    const listener = (event: Event) =>
      received.push((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener(OPEN_SECTION_EVENT, listener);
    openSection('hier');
    window.removeEventListener(OPEN_SECTION_EVENT, listener);
    expect(received).toEqual(['hier']);
  });

  it('garde la demande pour le feuillet qui se monte ensuite, et ne la sert qu’une fois', () => {
    openSection('choix');
    expect(takePendingSection('choix')).toBe(true);
    expect(takePendingSection('choix')).toBe(false);
  });

  it('laisse en attente la demande d’un autre feuillet', () => {
    openSection('choix');
    expect(takePendingSection('hier')).toBe(false);
    expect(takePendingSection('choix')).toBe(true);
  });

  it('oublie une demande que personne n’a servie à temps', () => {
    openSection('choix');
    vi.setSystemTime(Date.now() + PENDING_SECTION_MAX_AGE_MS + 1);
    expect(takePendingSection('choix')).toBe(false);
    // Et elle est consommée : un feuillet monté plus tard ne s'ouvre pas tout seul.
    vi.setSystemTime(Date.now() - PENDING_SECTION_MAX_AGE_MS);
    expect(takePendingSection('choix')).toBe(false);
  });

  it('sert encore une demande qui touche juste la limite', () => {
    openSection('choix');
    vi.setSystemTime(Date.now() + PENDING_SECTION_MAX_AGE_MS);
    expect(takePendingSection('choix')).toBe(true);
  });

  it('lit la demande sans la consommer (état initial d’un feuillet)', () => {
    openSection('choix');
    expect(peekPendingSection('choix')).toBe(true);
    expect(peekPendingSection('choix')).toBe(true);
    expect(peekPendingSection('hier')).toBe(false);
    expect(takePendingSection('choix')).toBe(true);
    expect(peekPendingSection('choix')).toBe(false);
  });

  it('ne lit pas comme en attente une demande périmée', () => {
    openSection('choix');
    vi.setSystemTime(Date.now() + PENDING_SECTION_MAX_AGE_MS + 1);
    expect(peekPendingSection('choix')).toBe(false);
  });

  it('remplace la demande précédente par la plus récente', () => {
    openSection('choix');
    openSection('hier');
    expect(takePendingSection('choix')).toBe(false);
    expect(takePendingSection('hier')).toBe(true);
  });
});

describe('keepSectionAligned', () => {
  let section: HTMLElement;
  let top: number;
  let scroll: Mock<Element['scrollIntoView']>;

  beforeEach(() => {
    vi.useFakeTimers();
    installFakeResizeObserver();
    resetAlignmentForTests();
    top = 16;
    section = document.createElement('section');
    document.body.append(section);
    scroll = vi.fn<Element['scrollIntoView']>();
    section.scrollIntoView = scroll;
    section.getBoundingClientRect = () => ({ top }) as DOMRect;
    // La marge de defilement du feuillet (16 px, Section.module.css) : jsdom ne la calcule pas.
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      scrollMarginTop: '16px',
    } as CSSStyleDeclaration);
  });
  afterEach(() => {
    resetAlignmentForTests();
    section.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('observe la hauteur de la page entière', () => {
    keepSectionAligned(section);
    expect(lastResizeObserver().observed).toEqual([document.body]);
  });

  it('ramène le feuillet en place quand la page s’allonge au-dessus de lui', () => {
    keepSectionAligned(section);
    const observer = lastResizeObserver();
    observer.notify(5937);
    expect(scroll).not.toHaveBeenCalled();
    // Les relevés de la station arrivent : 821 px s'insèrent au-dessus du feuillet.
    top = 837;
    observer.notify(6758);
    expect(scroll).toHaveBeenCalledOnce();
    // D'un coup : la page a déjà bougé, il s'agit de réparer, pas de montrer un trajet.
    expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
  });

  it('ne touche à rien quand le feuillet est déjà à sa place (le navigateur l’a suivi)', () => {
    keepSectionAligned(section);
    const observer = lastResizeObserver();
    observer.notify(5937);
    observer.notify(6758);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('tolère deux pixels d’écart et pas trois', () => {
    keepSectionAligned(section);
    const observer = lastResizeObserver();
    observer.notify(5937);
    top = 18;
    observer.notify(6000);
    expect(scroll).not.toHaveBeenCalled();
    top = 19;
    observer.notify(6100);
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('ne replace rien à la notification du début de l’observation, ni quand la hauteur ne change pas', () => {
    keepSectionAligned(section);
    const observer = lastResizeObserver();
    // Au début de l'observation, la page n'a pas bougé depuis le saut : rien à réparer, même si le
    // feuillet n'est pas (ou pas encore) à sa place.
    top = 900;
    observer.notify(5937);
    expect(scroll).not.toHaveBeenCalled();
    // Une notification sans changement de hauteur (la largeur seule bouge) ne déplace rien non plus.
    observer.notify(5937);
    expect(scroll).not.toHaveBeenCalled();
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
    'cesse dès que la personne agit sur la page (%s)',
    (type) => {
      keepSectionAligned(section);
      const observer = lastResizeObserver();
      observer.notify(5937);
      window.dispatchEvent(new Event(type));
      expect(observer.disconnected).toBe(true);
      top = 837;
      observer.notify(6758);
      expect(scroll).not.toHaveBeenCalled();
    },
  );

  it('cesse après le délai, même si la personne n’a rien touché', () => {
    keepSectionAligned(section);
    const observer = lastResizeObserver();
    vi.advanceTimersByTime(ALIGN_WINDOW_MS - 1);
    expect(observer.disconnected).toBe(false);
    vi.advanceTimersByTime(1);
    expect(observer.disconnected).toBe(true);
  });

  it('un nouveau saut remplace le précédent', () => {
    keepSectionAligned(section);
    const first = lastResizeObserver();
    keepSectionAligned(section);
    const second = lastResizeObserver();
    expect(second).not.toBe(first);
    expect(first.disconnected).toBe(true);
    expect(second.disconnected).toBe(false);
    expect(FakeResizeObserver.instances).toHaveLength(2);
  });

  it('cesse quand le feuillet a quitté la page', () => {
    keepSectionAligned(section);
    const observer = lastResizeObserver();
    observer.notify(5937);
    section.remove();
    top = 837;
    observer.notify(6758);
    expect(scroll).not.toHaveBeenCalled();
    expect(observer.disconnected).toBe(true);
  });

  it('ne retient aucun écouteur de la fenêtre une fois arrêté', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    keepSectionAligned(section);
    window.dispatchEvent(new Event('wheel'));
    const removed = remove.mock.calls.map(([type]) => type);
    expect(removed).toEqual(
      expect.arrayContaining(['wheel', 'touchstart', 'pointerdown', 'keydown']),
    );
  });

  it('ne fait rien, sans erreur, quand le navigateur n’a pas d’observateur de taille', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    FakeResizeObserver.instances.length = 0;
    expect(() => keepSectionAligned(section)).not.toThrow();
    expect(FakeResizeObserver.instances).toHaveLength(0);
  });
});
