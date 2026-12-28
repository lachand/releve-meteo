import { describe, expect, it } from 'vitest';
import { RAIN_CALIBRATION, rainReliability } from '../domain/rainCalibration';
import type { RainOutcome, RainRecord, RainReliability } from '../domain/rainCalibration';
import { addLocalDays } from '../domain/time';
import { MISSING, formatLongDate } from './format';
import {
  RAIN_CAPTION,
  RAIN_EMPTY,
  RAIN_NOTE,
  rainBinAnnounced,
  rainBinLabel,
  rainBinObserved,
  rainBinProvenance,
  rainBinReading,
  rainHeadline,
  rainPendingLine,
  rainSourceLine,
  rainVerdict,
  rainVerdictProvenance,
} from './rainCalibrationPresentation';

function dateOf(index: number): string {
  return addLocalDays('2026-08-01T12:00', index).slice(0, 10);
}

function settled(
  index: number,
  probability: number,
  wet: boolean,
  source: RainOutcome['source'] = 'station',
): RainRecord {
  return {
    date: dateOf(index),
    probability,
    issuedAt: 1,
    outcome: { wet, mm: wet ? 3 : 0, source },
  };
}

/** `count` jours annonces a `probability`, dont `wet` pluvieux (les premiers). */
function series(
  start: number,
  count: number,
  probability: number,
  wet: number,
  source: RainOutcome['source'] = 'station',
): RainRecord[] {
  return Array.from({ length: count }, (_, i) => settled(start + i, probability, i < wet, source));
}

/** Le texte avec des espaces simples : les nombres et leurs unites sont lies par une espace insecable. */
function plain(text: string | null): string | null {
  return text === null ? null : text.replace(/\u00a0/g, ' ');
}

function summaryOf(records: readonly RainRecord[]): RainReliability {
  const summary = rainReliability(records);
  if (summary === null) {
    throw new Error('aucun jour');
  }
  return summary;
}

describe('rainBinLabel', () => {
  it('dit la tranche de probabilite annoncee, des deux extremes au milieu', () => {
    const bins = summaryOf([settled(0, 0.5, true)]).bins;
    expect(bins.map(rainBinLabel)).toEqual([
      'Moins de 10 %',
      '10 à 30 %',
      '30 à 50 %',
      '50 à 70 %',
      '70 à 90 %',
      '90 % et plus',
    ]);
  });
});

describe('rainBinObserved', () => {
  it('dit les jours pluvieux sur les jours de la tranche, avec leur part', () => {
    const bin = summaryOf(series(0, 9, 0.6, 2)).bins[3];
    expect(bin && plain(rainBinObserved(bin))).toBe('2 jours sur 9 (22 %)');
  });

  it('accorde un seul jour, et rend une valeur absente quand aucun jour n a ete annonce ainsi', () => {
    const summary = summaryOf([settled(0, 0.6, true)]);
    expect(summary.bins[3] && plain(rainBinObserved(summary.bins[3]))).toBe('1 jour sur 1 (100 %)');
    // Une part sans jour n'existe pas : jamais « 0 % », qui dirait qu'il n'a jamais plu.
    expect(summary.bins[0] && rainBinObserved(summary.bins[0])).toBe(MISSING);
  });
});

describe('rainBinAnnounced', () => {
  it('dit la probabilite annoncee en moyenne sur les jours de la tranche, ou une valeur absente', () => {
    const summary = summaryOf([settled(0, 0.55, true), settled(1, 0.65, false)]);
    expect(summary.bins[3] && rainBinAnnounced(summary.bins[3])).toBe('60 %');
    expect(summary.bins[0] && rainBinAnnounced(summary.bins[0])).toBe(MISSING);
  });
});

describe('rainBinReading', () => {
  const reading = (wet: number, count: number): string => {
    const bin = summaryOf(series(0, count, 0.6, wet)).bins[3];
    return bin === undefined ? '' : (plain(rainBinReading(bin)) ?? '');
  };

  it('ne lit pas une tranche avant assez de jours, et dit combien il en faut', () => {
    expect(reading(3, 3)).toBe(`en collecte : 3 jours sur ${RAIN_CALIBRATION.minDaysPerBin}`);
    expect(reading(1, 1)).toBe(`en collecte : 1 jour sur ${RAIN_CALIBRATION.minDaysPerBin}`);
  });

  it('dit coherente, plus pluvieuse ou plus seche qu annonce', () => {
    expect(reading(6, 10)).toBe('cohérent avec ce qui était annoncé');
    expect(reading(10, 10)).toBe('il a plu plus souvent qu’annoncé');
    expect(reading(0, 10)).toBe('il a plu moins souvent qu’annoncé');
  });

  it('dit qu une tranche sans jour n a rien a lire', () => {
    const bin = summaryOf([settled(0, 0.6, true)]).bins[0];
    expect(bin && rainBinReading(bin)).toBe('aucun jour');
  });
});

describe('rainBinProvenance', () => {
  it('est observee quand la station a tranche chaque jour, estimee des qu un jour vient de la reanalyse', () => {
    const station = summaryOf(series(0, 3, 0.6, 1)).bins[3];
    expect(station && rainBinProvenance(station)).toBe('observed');
    const mixed = summaryOf([...series(0, 2, 0.6, 1), settled(2, 0.6, false, 'reanalysis')])
      .bins[3];
    expect(mixed && rainBinProvenance(mixed)).toBe('estimated');
  });
});

describe('rainHeadline', () => {
  it('dit depuis quand et combien de jours, et ce qui est compare', () => {
    const text = plain(rainHeadline(summaryOf(series(0, 14, 0.5, 5)))) ?? '';
    expect(text).toContain(
      `Depuis le ${formatLongDate(dateOf(0))}, 14 jours vérifiés sur cet appareil`,
    );
    expect(text).toContain('la part des membres de l’ensemble qui prévoient au moins 1 mm');
  });

  it('accorde un seul jour, et dit qu aucun jour n est encore verifie', () => {
    expect(plain(rainHeadline(summaryOf([settled(0, 0.5, true)])))).toContain('1 jour vérifié sur');
    const none = summaryOf([{ date: dateOf(0), probability: 0.5, issuedAt: 1 }]);
    expect(rainHeadline(none)).toBe('Aucun jour annoncé n’est encore vérifié sur cet appareil.');
  });
});

describe('rainPendingLine', () => {
  const waiting = (count: number): RainRecord[] =>
    Array.from({ length: count }, (_, i) => ({
      date: dateOf(100 + i),
      probability: 0.4,
      issuedAt: 1,
    }));

  it('dit les jours qui attendent leur verification, et pourquoi', () => {
    const text = plain(rainPendingLine(summaryOf([...series(0, 2, 0.5, 1), ...waiting(3)])));
    expect(text).toBe(
      '3 jours annoncés attendent encore leur vérification : la station n’a pas assez mesuré, ou la réanalyse ERA5 ne publie un jour qu’avec environ cinq jours de retard.',
    );
  });

  it('accorde un seul jour, et se tait sans jour en attente', () => {
    expect(plain(rainPendingLine(summaryOf([...series(0, 2, 0.5, 1), ...waiting(1)])))).toMatch(
      /^1 jour annoncé attend encore sa vérification/,
    );
    expect(rainPendingLine(summaryOf(series(0, 2, 0.5, 1)))).toBeNull();
  });
});

describe('rainVerdict', () => {
  // 40 jours annonces a 50 % : 20 pluvieux attendus, ecart type de racine de 10.
  const verdict = (wet: number): string =>
    plain(rainVerdict(summaryOf(series(0, 40, 0.5, wet)))) ?? '';

  it('ne conclut pas avant assez de jours, et dit ce qu il en manque', () => {
    expect(plain(rainVerdict(summaryOf(series(0, 12, 0.5, 6))))).toBe(
      `Pas encore assez de jours pour juger les probabilités : il en faut ${RAIN_CALIBRATION.minDays}, dont ${RAIN_CALIBRATION.minUncertainDays} annoncés entre 10 et 90 %. Il y en a 12, dont 12.`,
    );
    expect(plain(rainVerdict(summaryOf(series(0, 40, 0.05, 2))))).toContain(
      'Il y en a 40, dont 0.',
    );
  });

  it('dit coherent un total de jours pluvieux proche de l attendu, avec les deux nombres', () => {
    expect(verdict(20)).toBe(
      'Sur 40 jours, 20 ont été pluvieux, pour 20,0 attendus d’après les probabilités annoncées : le total colle à ce qui était annoncé.',
    );
  });

  it('dit qu il a plu plus souvent ou moins souvent qu annonce', () => {
    expect(verdict(30)).toBe(
      'Sur 40 jours, 30 ont été pluvieux, pour 20,0 attendus d’après les probabilités annoncées : il a plu plus souvent qu’annoncé.',
    );
    expect(verdict(10)).toBe(
      'Sur 40 jours, 10 ont été pluvieux, pour 20,0 attendus d’après les probabilités annoncées : il a plu moins souvent qu’annoncé.',
    );
  });
});

describe('rainVerdictProvenance', () => {
  it('ne porte aucune provenance tant que la phrase ne conclut pas : elle n affirme rien', () => {
    expect(rainVerdictProvenance(summaryOf(series(0, 12, 0.5, 6)))).toBeNull();
  });

  it('est observee quand la station a tranche chaque jour, estimee des qu un jour vient de la reanalyse', () => {
    expect(rainVerdictProvenance(summaryOf(series(0, 40, 0.5, 20)))).toBe('observed');
    const mixed = [...series(0, 39, 0.5, 20), ...series(39, 1, 0.5, 1, 'reanalysis')];
    expect(rainVerdictProvenance(summaryOf(mixed))).toBe('estimated');
  });
});

describe('rainSourceLine', () => {
  it('se tait sans jour tranche', () => {
    const none = summaryOf([{ date: dateOf(0), probability: 0.5, issuedAt: 1 }]);
    expect(rainSourceLine(none)).toBeNull();
  });

  it('dit que chaque jour vient de la station', () => {
    expect(plain(rainSourceLine(summaryOf(series(0, 5, 0.5, 2))))).toBe(
      'Chaque jour est tranché d’après la pluie mesurée par la station.',
    );
  });

  it('dit que chaque jour vient de la reanalyse, et que c est une estimation', () => {
    expect(plain(rainSourceLine(summaryOf(series(0, 5, 0.5, 2, 'reanalysis'))))).toBe(
      'Chaque jour est tranché d’après la réanalyse ERA5, une estimation sur une maille d’environ 30 km, pas une mesure.',
    );
  });

  it('distingue les deux quand les jours viennent des deux', () => {
    const mixed = [...series(0, 4, 0.5, 2), ...series(4, 2, 0.5, 1, 'reanalysis')];
    expect(plain(rainSourceLine(summaryOf(mixed)))).toBe(
      '4 jours tranchés d’après la station, 2 d’après la réanalyse ERA5, une estimation sur une maille d’environ 30 km, pas une mesure.',
    );
    const single = [...series(0, 1, 0.5, 1), ...series(1, 3, 0.5, 1, 'reanalysis')];
    expect(plain(rainSourceLine(summaryOf(single)))).toBe(
      '1 jour tranché d’après la station, 3 d’après la réanalyse ERA5, une estimation sur une maille d’environ 30 km, pas une mesure.',
    );
  });
});

describe('textes fixes', () => {
  it('disent ce qu est une probabilite annoncee et ce que vaut un jour pluvieux', () => {
    expect(RAIN_NOTE).toContain('au moins 1 mm');
    expect(RAIN_NOTE).toContain('vers 24 h avant midi');
    expect(RAIN_NOTE).toContain(`${RAIN_CALIBRATION.maxDays} jours au plus`);
    expect(RAIN_EMPTY).toContain('n’affirme pas ses probabilités avant de les avoir vérifiées');
  });

  it('nomment le tableau en une phrase courte : un lecteur d ecran la redit a chaque entree', () => {
    expect(RAIN_CAPTION).toBe('Probabilité de pluie annoncée la veille, face aux jours pluvieux');
  });
});
