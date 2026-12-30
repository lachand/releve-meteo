import { describe, expect, it } from 'vitest';
import type { DryWindow } from '../domain/dryWindow';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { dryWindowSentence, dryWindowTitle } from './dryWindowPresentation';

describe('dryWindowSentence', () => {
  it('annonce la plus longue fenetre, sa duree et le modele', () => {
    const window: DryWindow = {
      status: 'window',
      start: '2026-09-28T14:00',
      end: '2026-09-28T18:00',
      hours: 4,
      models: ['arome'],
    };
    expect(dryWindowSentence(window)).toBe(
      'Meilleur créneau sec : de 14h à 18h (4 h), selon AROME.',
    );
  });

  it('dit sec toute la fin de journee, et nomme les modeles qui se relaient', () => {
    const window: DryWindow = {
      status: 'all-day',
      start: '2026-09-28T10:00',
      end: '2026-09-28T20:00',
      hours: 10,
      models: ['arome', 'icon_eu'],
    };
    expect(dryWindowSentence(window)).toBe(
      'Sec jusqu’à la nuit, de 10h à 20h, selon AROME, puis ICON-EU.',
    );
  });

  it('accorde une fenetre d une seule heure minute : jamais annoncee, mais phrase sure', () => {
    const window: DryWindow = {
      status: 'window',
      start: '2026-09-28T14:00',
      end: '2026-09-28T15:00',
      hours: 1,
      models: ['gfs'],
    };
    expect(dryWindowSentence(window)).toBe('Meilleur créneau sec : de 14h à 15h (1 h), selon GFS.');
  });

  it('dit qu il n y a pas de creneau sec plutot que de se taire', () => {
    expect(dryWindowSentence({ status: 'none', reason: 'wet-or-windy' })).toBe(
      'Pas de créneau sec de 2 heures d’ici ce soir : pluie ou rafales.',
    );
  });
});

describe('dryWindowSentence, selon ce qui tombe', () => {
  const none: DryWindow = { status: 'none', reason: 'wet-or-windy' };

  it('garde « pluie ou rafales » pour la pluie et pour le sec, et la phrase d avant par defaut', () => {
    for (const phase of ['dry', 'rain'] as const) {
      expect(dryWindowSentence(none, phase)).toBe(
        'Pas de créneau sec de 2 heures d’ici ce soir : pluie ou rafales.',
      );
    }
  });

  it('dit « précipitations ou rafales » quand il neige, que c est un mélange ou que la phase est inconnue', () => {
    for (const phase of ['snow', 'mixed', 'unknown'] as const) {
      expect(dryWindowSentence(none, phase)).toBe(
        'Pas de créneau sec de 2 heures d’ici ce soir : précipitations ou rafales.',
      );
    }
  });

  it('ne change pas la phrase d un créneau trouvé', () => {
    const window: DryWindow = {
      status: 'window',
      start: '2026-09-28T14:00',
      end: '2026-09-28T18:00',
      hours: 4,
      models: ['arome'],
    };
    const phases: readonly PrecipitationPhase[] = ['dry', 'rain', 'snow', 'mixed', 'unknown'];
    for (const phase of phases) {
      expect(dryWindowSentence(window, phase)).toBe(
        'Meilleur créneau sec : de 14h à 18h (4 h), selon AROME.',
      );
    }
  });
});

describe('dryWindowTitle', () => {
  it('garde « Sortir sans pluie » tant que rien d autre que de la pluie n est annoncé', () => {
    expect(dryWindowTitle('dry')).toBe('Sortir sans pluie');
    expect(dryWindowTitle('rain')).toBe('Sortir sans pluie');
  });

  it('dit « Sortir sans précipitations » quand il neige, que c est un mélange ou que la phase est inconnue', () => {
    expect(dryWindowTitle('snow')).toBe('Sortir sans précipitations');
    expect(dryWindowTitle('mixed')).toBe('Sortir sans précipitations');
    expect(dryWindowTitle('unknown')).toBe('Sortir sans précipitations');
  });
});
