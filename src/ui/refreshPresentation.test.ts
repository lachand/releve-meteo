import { describe, expect, it } from 'vitest';
import type { RefreshRecord } from '../domain/refresh';
import {
  REFRESH_LABELS,
  REFRESH_QUOTA_SENTENCE,
  closedAppSentence,
  lastRefreshSentence,
  openPageSentence,
  refreshPlatform,
} from './refreshPresentation';

const record = (change: Partial<RefreshRecord> = {}): RefreshRecord => ({
  // Lundi 28 septembre 2026, 15 h 27 a Paris, avec les minutes que dit formatDayHour.
  atMs: Date.parse('2026-09-28T13:27:00Z'),
  source: 'android',
  tried: 3,
  ok: 3,
  limited: false,
  ...change,
});

describe('REFRESH_LABELS', () => {
  it('nomme les trois choix, « jamais » en toutes lettres', () => {
    expect(REFRESH_LABELS).toEqual({
      1: 'Toutes les heures',
      2: 'Toutes les 2 heures',
      0: 'Jamais',
    });
  });
});

describe('refreshPlatform', () => {
  it('reconnait l application Android avant tout', () => {
    expect(refreshPlatform({ android: true, watchStatus: 'unsupported' })).toBe('android');
    expect(refreshPlatform({ android: true, watchStatus: 'on' })).toBe('android');
  });

  it('un navigateur dont la veille tourne se reveille a son rythme', () => {
    expect(refreshPlatform({ android: false, watchStatus: 'on' })).toBe('browser-background');
    expect(refreshPlatform({ android: false, watchStatus: 'collecting' })).toBe(
      'browser-background',
    );
  });

  it('sans veille active, rien ne tourne application fermee', () => {
    for (const status of [null, 'unsupported', 'blocked', 'needs-install', 'off'] as const) {
      expect(refreshPlatform({ android: false, watchStatus: status })).toBe('browser-open-only');
    }
  });
});

describe('openPageSentence', () => {
  it('dit le rythme et les conditions d une relecture ecran ouvert', () => {
    expect(openPageSentence(1)).toBe(
      'Relevé ouvert, la prévision du lieu affiché est relue toutes les heures, tant que l’écran est visible et le réseau disponible.',
    );
    expect(openPageSentence(2)).toBe(
      'Relevé ouvert, la prévision du lieu affiché est relue toutes les 2 heures, tant que l’écran est visible et le réseau disponible.',
    );
  });

  it('coupee, la prevision n est relue qu a l ouverture d un lieu', () => {
    expect(openPageSentence(0)).toBe(
      'Relevé ouvert, la prévision n’est relue qu’à l’ouverture d’un lieu, quand sa copie a plus d’une heure.',
    );
  });
});

describe('closedAppSentence', () => {
  it('Android : le rythme, qui choisit le moment, et ce qui le retarde', () => {
    const sentence = closedAppSentence(2, 'android');
    expect(sentence).toContain('toutes les 2 heures');
    expect(sentence).toContain('Android choisit le moment');
    expect(sentence).toContain('économie d’énergie');
    expect(sentence).toContain('cinq lieux au plus');
    expect(closedAppSentence(1, 'android')).toContain('toutes les heures');
  });

  it('Android coupe : rien n est relu, widgets et alertes comprises', () => {
    expect(closedAppSentence(0, 'android')).toBe(
      'Application fermée : rien n’est relu. Les widgets et les alertes ne se mettent à jour qu’à l’ouverture de l’application ou quand vous le demandez.',
    );
  });

  it('navigateur avec veille : c est lui qui decide, souvent bien moins que demande', () => {
    const sentence = closedAppSentence(1, 'browser-background');
    expect(sentence).toContain('le navigateur réveille Relevé quand il le décide');
    expect(sentence).toContain('12 heures ou plus');
    expect(sentence).not.toContain('toutes les heures');
  });

  it('navigateur avec veille, actualisation coupee : la veille ne lit que pour les alertes', () => {
    expect(closedAppSentence(0, 'browser-background')).toBe(
      'Application fermée : la prévision n’est pas relue à l’avance. La veille ne la lit que pour évaluer vos alertes.',
    );
  });

  it('navigateur sans veille : rien, et ce qui le permettrait', () => {
    for (const hours of [0, 1, 2] as const) {
      expect(closedAppSentence(hours, 'browser-open-only')).toBe(
        'Application fermée : rien, ce navigateur ne le permet pas. Chrome et Edge le permettent, une fois Relevé installé et la veille activée plus bas.',
      );
    }
  });
});

describe('lastRefreshSentence', () => {
  it('ne dit rien de faux quand rien n a eu lieu', () => {
    expect(lastRefreshSentence(null)).toBe('Aucune actualisation en arrière-plan pour l’instant.');
  });

  it('dit l heure, qui l a menee, et combien de lieux', () => {
    expect(lastRefreshSentence(record())).toBe(
      'Dernière actualisation en arrière-plan : lundi 15h27 (widgets Android), 3 lieux relus.',
    );
    expect(lastRefreshSentence(record({ source: 'service-worker', tried: 1, ok: 1 }))).toBe(
      'Dernière actualisation en arrière-plan : lundi 15h27 (navigateur), 1 lieu relu.',
    );
  });

  it('dit les lieux qui n ont pas repondu, sans les compter comme relus', () => {
    expect(lastRefreshSentence(record({ ok: 2 }))).toBe(
      'Dernière actualisation en arrière-plan : lundi 15h27 (widgets Android), 2 lieux relus sur 3 : les autres n’ont pas répondu.',
    );
    expect(lastRefreshSentence(record({ ok: 1, tried: 3 }))).toContain('1 lieu relu sur 3');
  });

  it('dit aucun lieu, jamais zero lieu, avec la raison', () => {
    expect(lastRefreshSentence(record({ ok: 0, tried: 2 }))).toBe(
      'Dernière actualisation en arrière-plan : lundi 15h27 (widgets Android), aucun lieu relu : le service n’a pas répondu.',
    );
    expect(lastRefreshSentence(record({ ok: 0, tried: 1, limited: true }))).toBe(
      'Dernière actualisation en arrière-plan : lundi 15h27 (widgets Android), aucun lieu relu : le service gratuit a demandé d’attendre (quota atteint).',
    );
  });

  it('dit la limite d appels meme quand une partie des lieux a ete lue', () => {
    expect(lastRefreshSentence(record({ ok: 2, tried: 3, limited: true }))).toBe(
      'Dernière actualisation en arrière-plan : lundi 15h27 (widgets Android), 2 lieux relus sur 3 : le service gratuit a demandé d’attendre (quota atteint).',
    );
  });
});

describe('REFRESH_QUOTA_SENTENCE', () => {
  it('dit que chaque lecture compte pour le quota gratuit et que Relevé s arrete quand on le lui demande', () => {
    expect(REFRESH_QUOTA_SENTENCE).toContain('quota gratuit d’Open-Meteo');
    expect(REFRESH_QUOTA_SENTENCE).toContain('s’arrête');
  });
});
