import { describe, expect, it } from 'vitest';
import type { PrecipitationPhase } from '../domain/precipitationPhase';
import { formatCompact } from './format';
import {
  MIXED_LABEL,
  SNOW_WATER_NOTE,
  conditionLabel,
  cumulPhrase,
  precipitationComplement,
  precipitationHeading,
  precipitationNoun,
  precipitationReadingLabel,
  rainNoticeSubject,
  rainNoticeTitle,
  snowHeightPhrase,
  stripRowLabel,
  waterAmountPhrase,
  waterUnit,
  wetHoursPhrase,
  wetNoun,
  wetPartitive,
} from './precipitationPresentation';

const PHASES: readonly PrecipitationPhase[] = ['dry', 'rain', 'snow', 'mixed', 'unknown'];

describe('precipitationNoun et precipitationHeading', () => {
  it('nomment ce qui tombe, sans dire pluie quand la phase n est pas connue', () => {
    expect(PHASES.map(precipitationNoun)).toEqual([
      'pluie',
      'pluie',
      'neige',
      'pluie et neige mêlées',
      'précipitations',
    ]);
    expect(PHASES.map(precipitationHeading)).toEqual([
      'Pluie',
      'Pluie',
      'Neige',
      'Pluie et neige',
      'Précipitations',
    ]);
  });
});

describe('precipitationReadingLabel', () => {
  it('garde Pluie pour la pluie et le sec, et dit Précipitations dans tous les autres cas', () => {
    expect(PHASES.map(precipitationReadingLabel)).toEqual([
      'Pluie',
      'Pluie',
      'Précipitations',
      'Précipitations',
      'Précipitations',
    ]);
  });
});

describe('stripRowLabel', () => {
  it('garde Pluie tant que rien d autre que de la pluie ou du sec n est annonce', () => {
    expect(stripRowLabel([])).toBe('Pluie');
    expect(stripRowLabel(['dry', 'rain', 'dry'])).toBe('Pluie');
  });

  it('dit Précip. des qu une heure est de la neige, un melange ou une phase inconnue', () => {
    expect(stripRowLabel(['dry', 'snow'])).toBe('Précip.');
    expect(stripRowLabel(['rain', 'mixed'])).toBe('Précip.');
    expect(stripRowLabel(['rain', 'unknown'])).toBe('Précip.');
  });
});

describe('wetNoun et wetPartitive : le mot d une probabilite d ensemble, qui ne dit pas sa phase', () => {
  it('garde pluie tant que la prevision n annonce que de la pluie ou du sec', () => {
    expect(PHASES.map(wetNoun)).toEqual([
      'pluie',
      'pluie',
      'précipitations',
      'précipitations',
      'précipitations',
    ]);
  });

  it('en donne la tournure « annoncent de la pluie » ou « annoncent des précipitations »', () => {
    expect(PHASES.map(wetPartitive)).toEqual([
      'de la pluie',
      'de la pluie',
      'des précipitations',
      'des précipitations',
      'des précipitations',
    ]);
  });
});

describe('precipitationComplement', () => {
  it('dit ce qui tombe apres « cumul de » ou « heures de » : pluie, neige, pluie et de neige', () => {
    expect(PHASES.map(precipitationComplement)).toEqual([
      'pluie',
      'pluie',
      'neige',
      'pluie et de neige',
      'précipitations',
    ]);
  });
});

describe('waterUnit', () => {
  it('garde « mm » tant que tout est de la pluie ou du sec', () => {
    expect(waterUnit([])).toBe('mm');
    expect(waterUnit(['dry', 'rain', 'dry'])).toBe('mm');
  });

  it('dit « mm d eau » des qu une neige, un melange ou une phase inconnue s y trouve', () => {
    expect(waterUnit(['dry', 'snow'])).toBe('mm d’eau');
    expect(waterUnit(['rain', 'mixed'])).toBe('mm d’eau');
    expect(waterUnit(['unknown'])).toBe('mm d’eau');
  });
});

describe('wetHoursPhrase', () => {
  it('garde la phrase d avant pour la pluie et change le mot pour le reste', () => {
    expect(wetHoursPhrase(2, 'rain')).toBe('2 h de pluie');
    expect(wetHoursPhrase(6, 'snow')).toBe('6 h de neige');
    expect(wetHoursPhrase(6, 'mixed')).toBe('6 h de pluie et de neige');
    expect(wetHoursPhrase(6, 'unknown')).toBe('6 h de précipitations');
  });

  it('range un jour sans phase de pluie sous le mot pluie, comme avant', () => {
    expect(wetHoursPhrase(1, 'dry')).toBe('1 h de pluie');
  });
});

describe('conditionLabel', () => {
  it('rend l etiquette du code de temps quand rien ne la contredit', () => {
    expect(conditionLabel(61, 'rain')).toBe('Pluie légère');
    expect(conditionLabel(73, 'snow')).toBe('Neige');
    expect(conditionLabel(3, 'dry')).toBe('Couvert');
  });

  it('dit pluie et neige melees quand les quantites le disent, meme si le code dit autre chose', () => {
    expect(MIXED_LABEL).toBe('Pluie et neige mêlées');
    expect(conditionLabel(61, 'mixed')).toBe(MIXED_LABEL);
    expect(conditionLabel(71, 'mixed')).toBe(MIXED_LABEL);
    expect(conditionLabel(null, 'mixed')).toBe(MIXED_LABEL);
  });

  it('ne rend rien sans code ni melange', () => {
    expect(conditionLabel(null, 'unknown')).toBeNull();
    expect(conditionLabel(42, 'rain')).toBeNull();
  });
});

describe('waterAmountPhrase', () => {
  it('garde la phrase d avant pour la pluie', () => {
    expect(waterAmountPhrase({ waterMm: 2.4, snowCm: 0, phase: 'rain' })).toBe(
      '2,4\u00a0mm de pluie',
    );
    expect(waterAmountPhrase({ waterMm: 2.4, snowCm: null, phase: 'dry' })).toBe(
      '2,4\u00a0mm de pluie',
    );
  });

  it('dit la neige en centimetres, avec l eau qu elle donne fondue', () => {
    expect(waterAmountPhrase({ waterMm: 2.1, snowCm: 1.47, phase: 'snow' })).toBe(
      '1,5\u00a0cm de neige (2,1\u00a0mm d’eau)',
    );
    expect(waterAmountPhrase({ waterMm: 14, snowCm: 9.8, phase: 'snow' })).toBe(
      '9,8\u00a0cm de neige (14,0\u00a0mm d’eau)',
    );
  });

  it('dit la neige sans inventer de hauteur quand le modele n en donne pas', () => {
    expect(waterAmountPhrase({ waterMm: 2.1, snowCm: null, phase: 'snow' })).toBe(
      'de la neige (2,1\u00a0mm d’eau)',
    );
  });

  it('n ecrit pas 0 cm de neige', () => {
    expect(waterAmountPhrase({ waterMm: 2.1, snowCm: 0.04, phase: 'snow' })).toBe(
      'de la neige (2,1\u00a0mm d’eau)',
    );
  });

  it('dit l eau d un melange, et la part de neige quand elle est connue', () => {
    expect(waterAmountPhrase({ waterMm: 3.2, snowCm: 2, phase: 'mixed' })).toBe(
      '3,2\u00a0mm d’eau, pluie et neige mêlées (dont 2\u00a0cm de neige)',
    );
    expect(waterAmountPhrase({ waterMm: 3.2, snowCm: null, phase: 'mixed' })).toBe(
      '3,2\u00a0mm d’eau, pluie et neige mêlées',
    );
    expect(waterAmountPhrase({ waterMm: 3.2, snowCm: 0, phase: 'mixed' })).toBe(
      '3,2\u00a0mm d’eau, pluie et neige mêlées',
    );
  });

  it('dit precipitations quand la phase est inconnue', () => {
    expect(waterAmountPhrase({ waterMm: 1.2, snowCm: null, phase: 'unknown' })).toBe(
      '1,2\u00a0mm de précipitations',
    );
  });
});

describe('snowHeightPhrase', () => {
  it('dit la hauteur de neige fraiche en centimetres, arrondie au dixieme', () => {
    expect(snowHeightPhrase(4.9)).toBe('4,9\u00a0cm de neige');
    expect(snowHeightPhrase(1.47)).toBe('1,5\u00a0cm de neige');
    expect(snowHeightPhrase(12)).toBe('12\u00a0cm de neige');
  });

  it('ne dit rien d une hauteur inconnue, ni de moins de 0,1 cm', () => {
    expect(snowHeightPhrase(null)).toBeNull();
    expect(snowHeightPhrase(0)).toBeNull();
    expect(snowHeightPhrase(0.04)).toBeNull();
    expect(snowHeightPhrase(0.05)).toBe('0,1\u00a0cm de neige');
  });
});

describe('cumulPhrase', () => {
  it('garde le cumul nu de la pluie, comme dans les notifications d avant', () => {
    expect(cumulPhrase({ waterMm: 3.2, snowCm: 0, phase: 'rain' })).toBe('3,2\u00a0mm');
    expect(cumulPhrase({ waterMm: 2, snowCm: null, phase: 'dry' })).toBe('2,0\u00a0mm');
  });

  it('dit le reste comme waterAmountPhrase', () => {
    expect(cumulPhrase({ waterMm: 2.1, snowCm: 1.47, phase: 'snow' })).toBe(
      '1,5\u00a0cm de neige (2,1\u00a0mm d’eau)',
    );
    expect(cumulPhrase({ waterMm: 3.2, snowCm: 2, phase: 'mixed' })).toBe(
      '3,2\u00a0mm d’eau, pluie et neige mêlées (dont 2\u00a0cm de neige)',
    );
    expect(cumulPhrase({ waterMm: 1.2, snowCm: null, phase: 'unknown' })).toBe(
      '1,2\u00a0mm de précipitations',
    );
  });

  it('suit le formateur demande : le widget ecrit 2 mm, pas 2,0 mm', () => {
    expect(cumulPhrase({ waterMm: 2, snowCm: 0, phase: 'rain' }, formatCompact)).toBe('2\u00a0mm');
    expect(waterAmountPhrase({ waterMm: 2, snowCm: 0, phase: 'rain' }, formatCompact)).toBe(
      '2\u00a0mm de pluie',
    );
    expect(waterAmountPhrase({ waterMm: 2, snowCm: 1.4, phase: 'snow' }, formatCompact)).toBe(
      '1,4\u00a0cm de neige (2\u00a0mm d’eau)',
    );
  });
});

describe('rainNoticeSubject et rainNoticeTitle', () => {
  it('annoncent ce qui est attendu avec le bon mot', () => {
    expect(PHASES.map(rainNoticeSubject)).toEqual([
      'Pluie attendue',
      'Pluie attendue',
      'Neige attendue',
      'Pluie et neige mêlées attendues',
      'Précipitations attendues',
    ]);
    expect(PHASES.map(rainNoticeTitle)).toEqual([
      'Pluie à venir',
      'Pluie à venir',
      'Neige à venir',
      'Pluie et neige à venir',
      'Précipitations à venir',
    ]);
  });
});

describe('SNOW_WATER_NOTE', () => {
  it('dit que les millimetres sont de l eau, que la neige se compte en centimetres, et le rapport fixe', () => {
    expect(SNOW_WATER_NOTE).toContain('millimètres d’eau');
    expect(SNOW_WATER_NOTE).toContain('équivalent eau');
    expect(SNOW_WATER_NOTE).toContain('centimètres');
    expect(SNOW_WATER_NOTE).toContain('0,7');
  });
});
