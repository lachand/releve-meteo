import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OPEN_SECTION_EVENT,
  PENDING_SECTION_MAX_AGE_MS,
  openSection,
  peekPendingSection,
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
