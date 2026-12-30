import { describe, expect, it } from 'vitest';
import type { NowcastSummary } from '../domain/nowcast';
import { nowcastSentence, nowcastSourceLine } from './nowcastPresentation';

describe('nowcastSentence', () => {
  it('signale l indisponibilite du nowcast', () => {
    const summary: NowcastSummary = { kind: 'unavailable' };
    expect(nowcastSentence(summary)).toBe('Pluie à courte échéance indisponible.');
  });

  it('annonce une periode seche jusqu a l horizon, arrondi au quart d heure', () => {
    const summary: NowcastSummary = { kind: 'dry', horizonMinutes: 125 };
    expect(nowcastSentence(summary)).toBe('Pas de pluie attendue d’ici 2 h.');
  });

  it('annonce une pluie a venir dans un delai', () => {
    const summary: NowcastSummary = { kind: 'starting', inMinutes: 25, peakMm: 1.4 };
    expect(nowcastSentence(summary)).toBe('Pluie dans 25 min, jusqu’à 1,4 mm par quart d’heure.');
  });

  it('annonce une pluie qui commence maintenant (delai nul ou negatif)', () => {
    const summary: NowcastSummary = { kind: 'starting', inMinutes: 0, peakMm: 0.8 };
    expect(nowcastSentence(summary)).toBe('La pluie commence, jusqu’à 0,8 mm par quart d’heure.');
  });

  it('annonce une pluie en cours sans accalmie identifiee sur deux heures', () => {
    const summary: NowcastSummary = { kind: 'ongoing', stopsInMinutes: null, peakMm: 2.1 };
    expect(nowcastSentence(summary)).toBe(
      'Il pleut, sans accalmie annoncée sur deux heures (jusqu’à 2,1 mm par quart d’heure).',
    );
  });

  it('annonce la fin prevue d une pluie en cours', () => {
    const summary: NowcastSummary = { kind: 'ongoing', stopsInMinutes: 40, peakMm: 1.9 };
    expect(nowcastSentence(summary)).toBe('Il pleut ; fin prévue dans 40 min.');
  });
});

describe('nowcastSentence : ce qui tombe, d apres la prevision horaire du modele retenu', () => {
  const starting: NowcastSummary = { kind: 'starting', inMinutes: 25, peakMm: 1.4 };
  const startingNow: NowcastSummary = { kind: 'starting', inMinutes: 0, peakMm: 0.8 };
  const open: NowcastSummary = { kind: 'ongoing', stopsInMinutes: null, peakMm: 2.1 };
  const stops: NowcastSummary = { kind: 'ongoing', stopsInMinutes: 40, peakMm: 1.9 };
  const dry: NowcastSummary = { kind: 'dry', horizonMinutes: 125 };

  it('garde les phrases d avant pour la pluie, le sec et la phase par defaut', () => {
    expect(nowcastSentence(starting, 'rain')).toBe(
      'Pluie dans 25 min, jusqu’à 1,4 mm par quart d’heure.',
    );
    expect(nowcastSentence(stops, 'rain')).toBe('Il pleut ; fin prévue dans 40 min.');
    expect(nowcastSentence(dry, 'dry')).toBe('Pas de pluie attendue d’ici 2 h.');
  });

  it('dit la neige, et compte en millimetres d eau', () => {
    expect(nowcastSentence({ kind: 'unavailable' }, 'snow')).toBe(
      'Neige à courte échéance indisponible.',
    );
    expect(nowcastSentence(dry, 'snow')).toBe('Pas de neige attendue d’ici 2 h.');
    expect(nowcastSentence(starting, 'snow')).toBe(
      'Neige dans 25 min, jusqu’à 1,4 mm d’eau par quart d’heure.',
    );
    expect(nowcastSentence(startingNow, 'snow')).toBe(
      'La neige commence, jusqu’à 0,8 mm d’eau par quart d’heure.',
    );
    expect(nowcastSentence(open, 'snow')).toBe(
      'Il neige, sans accalmie annoncée sur deux heures (jusqu’à 2,1 mm d’eau par quart d’heure).',
    );
    expect(nowcastSentence(stops, 'snow')).toBe('Il neige ; fin prévue dans 40 min.');
  });

  it('dit le melange de la pluie et de la neige', () => {
    expect(nowcastSentence({ kind: 'unavailable' }, 'mixed')).toBe(
      'Pluie et neige à courte échéance indisponibles.',
    );
    expect(nowcastSentence(dry, 'mixed')).toBe('Pas de précipitations attendues d’ici 2 h.');
    expect(nowcastSentence(starting, 'mixed')).toBe(
      'Pluie et neige mêlées dans 25 min, jusqu’à 1,4 mm d’eau par quart d’heure.',
    );
    expect(nowcastSentence(startingNow, 'mixed')).toBe(
      'Pluie et neige mêlées dès maintenant, jusqu’à 0,8 mm d’eau par quart d’heure.',
    );
    expect(nowcastSentence(open, 'mixed')).toBe(
      'Pluie et neige mêlées, sans accalmie annoncée sur deux heures (jusqu’à 2,1 mm d’eau par quart d’heure).',
    );
    expect(nowcastSentence(stops, 'mixed')).toBe('Pluie et neige mêlées ; fin prévue dans 40 min.');
  });

  it('dit « précipitations » quand la prevision horaire ne dit pas ce qui tombe', () => {
    expect(nowcastSentence({ kind: 'unavailable' }, 'unknown')).toBe(
      'Précipitations à courte échéance indisponibles.',
    );
    expect(nowcastSentence(dry, 'unknown')).toBe('Pas de précipitations attendues d’ici 2 h.');
    expect(nowcastSentence(starting, 'unknown')).toBe(
      'Précipitations dans 25 min, jusqu’à 1,4 mm d’eau par quart d’heure.',
    );
    expect(nowcastSentence(startingNow, 'unknown')).toBe(
      'Des précipitations commencent, jusqu’à 0,8 mm d’eau par quart d’heure.',
    );
    expect(nowcastSentence(open, 'unknown')).toBe(
      'Précipitations en cours, sans accalmie annoncée sur deux heures (jusqu’à 2,1 mm d’eau par quart d’heure).',
    );
    expect(nowcastSentence(stops, 'unknown')).toBe(
      'Précipitations en cours ; fin prévue dans 40 min.',
    );
  });
});

describe('nowcastSourceLine', () => {
  it('garde la ligne d avant pour la pluie et pour le sec', () => {
    expect(nowcastSourceLine('dry')).toBe('AROME 1,3 km, pas de 15 min');
    expect(nowcastSourceLine('rain')).toBe('AROME 1,3 km, pas de 15 min');
  });

  it('dit que le quart d heure ne donne que l eau, et d où vient le mot neige ou mélange', () => {
    for (const phase of ['snow', 'mixed'] as const) {
      expect(nowcastSourceLine(phase)).toBe(
        'AROME 1,3 km, pas de 15 min. Le quart d’heure ne donne que l’eau tombée, neige comprise : ce qui tombe se lit dans la prévision horaire du modèle retenu.',
      );
    }
  });

  it('dit que la prévision horaire ne dit pas si c est de la pluie ou de la neige', () => {
    expect(nowcastSourceLine('unknown')).toBe(
      'AROME 1,3 km, pas de 15 min. Le quart d’heure ne donne que l’eau tombée, neige comprise, et la prévision horaire ne dit pas si c’est de la pluie ou de la neige.',
    );
  });
});
