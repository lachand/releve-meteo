import { describe, expect, it } from 'vitest';
import { dailyPoint, hourlyPoint } from '../../tests/factories';
import {
  MIXED_SNOW_SHARE,
  SNOW_CM_PER_MM_WATER,
  WET_MIN_MM,
  classifyPrecipitation,
  phaseInputOfDay,
  phaseInputOfPoint,
  summarizePrecipitation,
  upcomingPhase,
} from './precipitationPhase';
import type { PhaseInput } from './precipitationPhase';

function hour(
  precipitationMm: number | null,
  snowfallCm: number | null,
  weatherCode: number | null,
) {
  return { precipitationMm, snowfallCm, weatherCode } satisfies PhaseInput;
}

describe('constantes', () => {
  it('reprennent la regle documentee par Open-Meteo : 0,7 cm de neige par mm d eau', () => {
    expect(SNOW_CM_PER_MM_WATER).toBe(0.7);
  });

  it('comptent une heure mouillee a partir de 0,1 mm, comme l ensemble', () => {
    expect(WET_MIN_MM).toBe(0.1);
  });

  it('disent melange entre 10 % et 90 % de l eau tombee en neige', () => {
    expect(MIXED_SNOW_SHARE).toEqual({ min: 0.1, max: 0.9 });
  });
});

describe('classifyPrecipitation : une heure (ou un jour) sans eau', () => {
  it('est seche sous 0,1 mm, quel que soit le code de temps', () => {
    expect(classifyPrecipitation(hour(0, 0, 61))).toEqual({
      phase: 'dry',
      snowShare: null,
      basis: null,
    });
    expect(classifyPrecipitation(hour(0.09, 0, 73)).phase).toBe('dry');
  });

  it('ne l est plus des 0,1 mm', () => {
    expect(classifyPrecipitation(hour(0.1, 0, 61)).phase).toBe('rain');
  });

  it('ne dit rien d une heure sans cumul ni code de precipitation', () => {
    expect(classifyPrecipitation(hour(null, null, null))).toEqual({
      phase: 'unknown',
      snowShare: null,
      basis: null,
    });
    expect(classifyPrecipitation(hour(null, 1.4, 3)).phase).toBe('unknown');
  });
});

describe('classifyPrecipitation : d apres les quantites annoncees', () => {
  it('dit pluie quand aucune neige n est annoncee', () => {
    expect(classifyPrecipitation(hour(2, 0, 61))).toEqual({
      phase: 'rain',
      snowShare: 0,
      basis: 'amounts',
    });
  });

  it('dit neige quand toute l eau tombe en neige (0,7 cm pour 1 mm)', () => {
    expect(classifyPrecipitation(hour(1, 0.7, 71))).toEqual({
      phase: 'snow',
      snowShare: 1,
      basis: 'amounts',
    });
  });

  it('plafonne la part de neige a 1 quand la neige annoncee depasse le cumul', () => {
    const reading = classifyPrecipitation(hour(1, 3, 73));
    expect(reading.snowShare).toBe(1);
    expect(reading.phase).toBe('snow');
  });

  it('dit melange quand la moitie de l eau tombe en neige', () => {
    const reading = classifyPrecipitation(hour(2, 0.7, 61));
    expect(reading.snowShare).toBeCloseTo(0.5, 10);
    expect(reading.phase).toBe('mixed');
    expect(reading.basis).toBe('amounts');
  });

  it('dit melange quand le code dit neige et les quantites un melange', () => {
    expect(classifyPrecipitation(hour(2, 0.7, 71)).phase).toBe('mixed');
  });

  it('coupe a 90 % pour la neige et a 10 % pour la pluie, bornes comprises', () => {
    // 6,3 cm = 9 mm d eau sur 10 mm : 90 %. 0,7 cm = 1 mm d eau sur 10 mm : 10 %.
    expect(classifyPrecipitation(hour(10, 6.3, null)).phase).toBe('snow');
    expect(classifyPrecipitation(hour(10, 0.7, null)).phase).toBe('rain');
    // Un cran en dedans : melange.
    expect(classifyPrecipitation(hour(10, 6.2, null)).phase).toBe('mixed');
    expect(classifyPrecipitation(hour(10, 0.8, null)).phase).toBe('mixed');
  });

  it('ne laisse pas l arrondi de la division decider d une borne', () => {
    // 5,67 cm sur 9 mm valent exactement 90 % en decimal, mais 0,8999999999999999 en virgule flottante.
    expect(classifyPrecipitation(hour(9, 5.67, null)).phase).toBe('snow');
    // 0,07 cm sur 1 mm valent exactement 10 % en decimal, mais 0,10000000000000002 en virgule flottante.
    expect(classifyPrecipitation(hour(1, 0.07, null)).phase).toBe('rain');
  });

  it('suit les quantites quand le code de temps est neutre ou absent', () => {
    expect(classifyPrecipitation(hour(1, 0.7, 3)).phase).toBe('snow');
    expect(classifyPrecipitation(hour(1, 0.7, null)).phase).toBe('snow');
    expect(classifyPrecipitation(hour(1, 0, 3)).phase).toBe('rain');
    expect(classifyPrecipitation(hour(1, 0, null)).phase).toBe('rain');
  });

  it('dit melange quand le code dit pluie et les quantites neige', () => {
    expect(classifyPrecipitation(hour(1, 0.7, 63)).phase).toBe('mixed');
  });

  it('dit melange quand le code dit neige et les quantites pluie', () => {
    expect(classifyPrecipitation(hour(1, 0, 73)).phase).toBe('mixed');
  });

  it('ne compte pas une neige negligeable devant le cumul', () => {
    // 0,1 cm de neige = 0,14 mm d eau sur 5 mm : moins de 3 %.
    expect(classifyPrecipitation(hour(5, 0.1, 61)).phase).toBe('rain');
  });
});

describe('classifyPrecipitation : d apres le code de temps seul', () => {
  const NO_SNOW_VALUE = null;

  it.each([71, 73, 75, 77, 85, 86])('dit neige pour le code %i', (code) => {
    expect(classifyPrecipitation(hour(1, NO_SNOW_VALUE, code))).toEqual({
      phase: 'snow',
      snowShare: null,
      basis: 'code',
    });
  });

  it.each([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99])(
    'dit pluie pour le code %i',
    (code) => {
      expect(classifyPrecipitation(hour(1, NO_SNOW_VALUE, code))).toEqual({
        phase: 'rain',
        snowShare: null,
        basis: 'code',
      });
    },
  );

  it.each([0, 1, 2, 3, 45, 48])('ne dit rien du code %i quand il y a de l eau', (code) => {
    expect(classifyPrecipitation(hour(1, NO_SNOW_VALUE, code)).phase).toBe('unknown');
  });

  it('lit le code meme quand le cumul manque, sans inventer de quantite', () => {
    expect(classifyPrecipitation(hour(null, null, 73))).toEqual({
      phase: 'snow',
      snowShare: null,
      basis: 'code',
    });
    expect(classifyPrecipitation(hour(null, 0.7, 61)).phase).toBe('rain');
  });

  it('ignore la neige annoncee quand le cumul manque', () => {
    expect(classifyPrecipitation(hour(null, 2, 3)).phase).toBe('unknown');
  });

  it('ne reconnait pas un code inconnu', () => {
    expect(classifyPrecipitation(hour(1, null, 42)).phase).toBe('unknown');
  });
});

describe('summarizePrecipitation : plusieurs heures', () => {
  it('ne dit rien d une fenetre vide', () => {
    expect(summarizePrecipitation([])).toEqual({ waterMm: null, snowCm: null, phase: 'unknown' });
  });

  it('dit sec quand aucune heure n est mouillee, et garde les zeros mesures', () => {
    expect(summarizePrecipitation([hour(0, 0, 1), hour(0, 0, 3)])).toEqual({
      waterMm: 0,
      snowCm: 0,
      phase: 'dry',
    });
  });

  it('additionne l eau et dit pluie quand toutes les heures mouillees sont de la pluie', () => {
    const summary = summarizePrecipitation([hour(1.2, 0, 61), hour(0, 0, 3), hour(0.8, 0, 63)]);
    expect(summary.phase).toBe('rain');
    expect(summary.waterMm).toBeCloseTo(2, 10);
    expect(summary.snowCm).toBe(0);
  });

  it('additionne la neige et dit neige quand toutes les heures mouillees sont de la neige', () => {
    const summary = summarizePrecipitation([hour(1, 0.7, 71), hour(2, 1.4, 73), hour(0, 0, 3)]);
    expect(summary.phase).toBe('snow');
    expect(summary.waterMm).toBeCloseTo(3, 10);
    expect(summary.snowCm).toBeCloseTo(2.1, 10);
  });

  it('dit melange quand la pluie et la neige se suivent', () => {
    expect(summarizePrecipitation([hour(1, 0, 61), hour(1, 0.7, 71)]).phase).toBe('mixed');
  });

  it('dit melange quand une heure l est deja', () => {
    expect(summarizePrecipitation([hour(2, 0.7, 61), hour(0, 0, 3)]).phase).toBe('mixed');
  });

  it('ne tranche pas quand une heure mouillee n a pas de phase connue', () => {
    expect(summarizePrecipitation([hour(1, 0.7, 71), hour(1, null, 3)]).phase).toBe('unknown');
    expect(summarizePrecipitation([hour(1, 0, 61), hour(1, null, 3)]).phase).toBe('unknown');
  });

  it('dit melange meme avec une heure sans phase connue, la pluie et la neige etant deja la', () => {
    expect(summarizePrecipitation([hour(1, 0, 61), hour(1, 0.7, 71), hour(1, null, 3)]).phase).toBe(
      'mixed',
    );
  });

  it('saute une heure sans cumul ni code, comme le fait deja le cumul des alertes', () => {
    const summary = summarizePrecipitation([hour(null, null, null), hour(1, 0.7, 71)]);
    expect(summary).toEqual({ waterMm: 1, snowCm: 0.7, phase: 'snow' });
  });

  it('ne dit pas sec quand aucune heure n a de valeur', () => {
    expect(summarizePrecipitation([hour(null, null, null)])).toEqual({
      waterMm: null,
      snowCm: null,
      phase: 'unknown',
    });
    expect(summarizePrecipitation([hour(null, null, 3), hour(null, 0.7, 45)]).phase).toBe(
      'unknown',
    );
  });

  it('laisse null un total sans aucune valeur, jamais zero', () => {
    expect(summarizePrecipitation([hour(null, null, 73), hour(null, null, null)])).toEqual({
      waterMm: null,
      snowCm: null,
      phase: 'snow',
    });
  });

  it('laisse la neige a null quand aucune heure n en annonce, et garde l eau', () => {
    expect(summarizePrecipitation([hour(1, null, 61), hour(2, null, 63)])).toEqual({
      waterMm: 3,
      snowCm: null,
      phase: 'rain',
    });
  });
});

describe('phaseInputOfPoint et phaseInputOfDay', () => {
  it('lisent le cumul, la neige et le code d une heure, sans rien remplacer par zero', () => {
    const point = hourlyPoint('2026-12-30T14:00', {
      precipitation: 1.5,
      snowfall: null,
      weatherCode: 71,
    });
    expect(phaseInputOfPoint(point)).toEqual({
      precipitationMm: 1.5,
      snowfallCm: null,
      weatherCode: 71,
    });
  });

  it('lisent la somme, la neige et le code d un jour', () => {
    const day = dailyPoint('2026-12-30', {
      precipitationSum: 7,
      snowfallSum: 4.9,
      weatherCode: 73,
    });
    expect(phaseInputOfDay(day)).toEqual({
      precipitationMm: 7,
      snowfallCm: 4.9,
      weatherCode: 73,
    });
    expect(classifyPrecipitation(phaseInputOfDay(day)).phase).toBe('snow');
  });
});

describe('upcomingPhase : ce qui tombe dans les prochaines heures d un lieu', () => {
  // Lundi 28 septembre 2026, 10 h 12 locales : l heure courante (10 h) compte, celle d avant non.
  const NOW = new Date('2026-09-28T08:12:00Z');
  const at = (
    time: string,
    precipitation: number | null,
    snowfall: number | null,
    weatherCode: number | null,
  ) => hourlyPoint(time, { precipitation, snowfall, weatherCode });

  it('dit pluie quand les heures de la fenetre n ont que de la pluie', () => {
    const points = [at('2026-09-28T10:00', 1, 0, 61), at('2026-09-28T11:00', 0.4, 0, 61)];
    expect(upcomingPhase(points, NOW, 3)).toBe('rain');
  });

  it('dit sec quand rien ne tombe', () => {
    const points = [at('2026-09-28T10:00', 0, 0, 1), at('2026-09-28T11:00', 0, 0, 1)];
    expect(upcomingPhase(points, NOW, 3)).toBe('dry');
  });

  it('ne compte pas une heure au-dela de l horizon, ni une heure deja passee', () => {
    const points = [
      at('2026-09-28T07:00', 1.4, 1, 73),
      at('2026-09-28T10:00', 0, 0, 1),
      at('2026-09-28T14:00', 1.4, 1, 73),
    ];
    expect(upcomingPhase(points, NOW, 2)).toBe('dry');
    expect(upcomingPhase(points, NOW, 6)).toBe('snow');
  });

  it('garde l heure courante, commencee a 10 h pour un maintenant de 10 h 12', () => {
    expect(upcomingPhase([at('2026-09-28T10:00', 1.4, 1, 73)], NOW, 1)).toBe('snow');
  });

  it('dit melange quand la pluie et la neige se suivent dans la fenetre', () => {
    const points = [at('2026-09-28T10:00', 1, 0, 61), at('2026-09-28T12:00', 1.4, 1, 73)];
    expect(upcomingPhase(points, NOW, 4)).toBe('mixed');
  });

  it('ne tranche pas quand une heure mouillee n a pas de phase connue', () => {
    expect(upcomingPhase([at('2026-09-28T10:00', 1, null, null)], NOW, 3)).toBe('unknown');
  });

  it('saute une heure absente, et ne dit pas sec quand aucune heure ne couvre la fenetre', () => {
    expect(upcomingPhase([null, at('2026-09-28T10:00', 1.4, 1, 73), null], NOW, 3)).toBe('snow');
    expect(upcomingPhase([null, null], NOW, 3)).toBe('unknown');
    expect(upcomingPhase([], NOW, 3)).toBe('unknown');
  });
});
