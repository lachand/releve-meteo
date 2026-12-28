import { describe, expect, it } from 'vitest';
import type { DayExtreme, Standing } from '../domain/records';
import { MISSING } from './format';
import {
  RECORDS_NOT_ENOUGH,
  RECORDS_PERIOD,
  RECORDS_SHEET_TITLE,
  extremeDate,
  extremeText,
  extremeValue,
  forecastClause,
  rankClause,
  rankPhrase,
  rankSentence,
  recordsCaveat,
  recordsTableTitle,
  samplesText,
  seriesTitle,
} from './recordsPresentation';

const NBSP = '\u00a0';

function standing(below: number, equal: number, above: number): Standing {
  const samples = below + equal + above;
  return { samples, below, equal, above, share: (below + equal / 2) / samples };
}

describe('rankPhrase', () => {
  it('dit la part des jours comparables que la valeur depasse quand elle est dans la moitie haute', () => {
    expect(rankPhrase(standing(183, 0, 27))).toBe(
      `plus élevé que celui de 87${NBSP}% des jours comparables`,
    );
  });

  it('dit la part des jours comparables plus hauts, retournee, quand la valeur est dans la moitie basse', () => {
    // 25 jours plus bas, 185 plus hauts : la valeur est plus basse que 88 % d'entre eux.
    expect(rankPhrase(standing(25, 0, 185))).toBe(
      `plus bas que celui de 88${NBSP}% des jours comparables`,
    );
  });

  it('compte les jours de valeur egale pour moitie', () => {
    // 100 plus bas, 10 egaux, 100 plus hauts : (100 + 5) / 210 = 50 %.
    expect(rankPhrase(standing(100, 10, 100))).toBe(
      `plus élevé que celui de 50${NBSP}% des jours comparables`,
    );
    // Un peu moins de la moitie : le retournement dit « plus bas ».
    expect(rankPhrase(standing(95, 10, 105))).toBe(
      `plus bas que celui de 52${NBSP}% des jours comparables`,
    );
  });

  it("n'ecrit jamais 100 % pour une valeur qui n'est pas au-dessus (ou au-dessous) de tous", () => {
    // 209 plus bas, 1 plus haut : 99,5 % arrondi a 100 : on ecrit « d'au moins 99 % ».
    expect(rankPhrase(standing(209, 0, 1))).toBe(
      `plus élevé que celui d’au moins 99${NBSP}% des jours comparables`,
    );
    expect(rankPhrase(standing(1, 0, 209))).toBe(
      `plus bas que celui d’au moins 99${NBSP}% des jours comparables`,
    );
    // Juste en dessous du seuil d'arrondi : 99 %, et pas « au moins ».
    expect(rankPhrase(standing(208, 0, 2))).toBe(
      `plus élevé que celui de 99${NBSP}% des jours comparables`,
    );
  });

  it('dit « sans exception », avec le nombre de jours, au-dessus ou au-dessous de tous', () => {
    expect(rankPhrase(standing(210, 0, 0))).toBe(
      'plus élevé que celui des 210 jours comparables, sans exception',
    );
    expect(rankPhrase(standing(0, 0, 210))).toBe(
      'plus bas que celui des 210 jours comparables, sans exception',
    );
  });

  it('une valeur egale a un seul jour et au-dessus de tous les autres n est pas « sans exception »', () => {
    expect(rankPhrase(standing(209, 1, 0))).toBe(
      `plus élevé que celui d’au moins 99${NBSP}% des jours comparables`,
    );
  });

  it('dit « identique » quand tous les jours comparables ont la meme valeur', () => {
    expect(rankPhrase(standing(0, 210, 0))).toBe('identique à celui des 210 jours comparables');
  });

  it("n'ecrit jamais 0 % ni 100 %, quel que soit le rang", () => {
    for (let below = 0; below <= 600; below += 1) {
      for (const equal of [0, 3]) {
        const text = rankPhrase(standing(below, equal, 600 - below));
        expect(text).not.toMatch(/(^|[^\d])(0|100)\u00a0%/);
      }
    }
  });
});

describe('forecastClause et rankClause et rankSentence', () => {
  it('nomme le modele qui prevoit, la valeur, la periode et la source de la comparaison', () => {
    const input = { model: 'arome', series: 'tempMax', value: 24.4 } as const;
    expect(forecastClause(input)).toBe(`AROME prévoit un maximum de 24${NBSP}°C aujourd’hui`);
    expect(rankClause(standing(183, 0, 27))).toBe(
      `plus élevé que celui de 87${NBSP}% des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation)`,
    );
    expect(rankSentence({ ...input, standing: standing(183, 0, 27) })).toBe(
      `AROME prévoit un maximum de 24${NBSP}°C aujourd’hui : plus élevé que celui de 87${NBSP}% des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation).`,
    );
  });

  it('dit « minimum » pour la serie des minima, et ecrit un moins typographique pour un gel', () => {
    expect(
      rankSentence({
        model: 'icon_d2',
        series: 'tempMin',
        value: -2.4,
        standing: standing(25, 0, 185),
      }),
    ).toBe(
      `ICON-D2 prévoit un minimum de \u22122${NBSP}°C aujourd’hui : plus bas que celui de 88${NBSP}% des jours comparables de 1991 à 2020 (réanalyse ERA5, estimation).`,
    );
  });

  it('ne dit jamais « depuis 1991 » : la serie s arrete en 2020', () => {
    expect(RECORDS_PERIOD).toBe('de 1991 à 2020');
    expect(rankClause(standing(183, 0, 27))).not.toMatch(/depuis/);
  });
});

describe('les extremes', () => {
  const extreme: DayExtreme = { value: 31.04, date: '2003-09-29' };

  it('ecrit la valeur au dixieme et le jour qui l a porte', () => {
    expect(extremeValue(extreme)).toBe(`31,0${NBSP}°C`);
    expect(extremeDate(extreme)).toBe('le 29 septembre 2003');
    expect(extremeText(extreme)).toBe(`31,0${NBSP}°C, le 29 septembre 2003`);
  });

  it('ecrit « le 1er » pour le premier du mois', () => {
    expect(extremeDate({ value: 5, date: '1996-10-01' })).toBe('le 1er octobre 1996');
    expect(extremeValue({ value: 5, date: '1996-10-01' })).toBe(`5,0${NBSP}°C`);
  });

  it('ecrit un moins typographique pour une valeur negative, et jamais « -0,0 »', () => {
    expect(extremeValue({ value: -3.2, date: '2012-02-10' })).toBe(`\u22123,2${NBSP}°C`);
    expect(extremeValue({ value: -0.04, date: '2012-02-10' })).toBe(`0,0${NBSP}°C`);
    expect(extremeValue({ value: 0, date: '2012-02-10' })).toBe(`0,0${NBSP}°C`);
  });

  it('ecrit chaque mois de l annee par son nom', () => {
    const names = [
      'janvier',
      'février',
      'mars',
      'avril',
      'mai',
      'juin',
      'juillet',
      'août',
      'septembre',
      'octobre',
      'novembre',
      'décembre',
    ];
    for (const [index, name] of names.entries()) {
      const month = String(index + 1).padStart(2, '0');
      expect(extremeDate({ value: 1, date: `2001-${month}-15` })).toBe(`le 15 ${name} 2001`);
    }
  });

  it('dit un tiret, jamais une date inventee, pour une date illisible', () => {
    expect(extremeDate({ value: 1, date: 'hier' })).toBe(MISSING);
    expect(extremeDate({ value: 1, date: '2001-13-01' })).toBe(MISSING);
    expect(extremeDate({ value: 1, date: '2001-00-01' })).toBe(MISSING);
  });
});

describe('seriesTitle, titres et RECORDS_NOT_ENOUGH', () => {
  it('nomme la serie en francais', () => {
    expect(seriesTitle('tempMax')).toBe('Maximum');
    expect(seriesTitle('tempMin')).toBe('Minimum');
  });

  it('dit la serie, le nombre de jours, la periode et la source avant les chiffres du tableau', () => {
    expect(samplesText({ samples: 210, years: 30 })).toBe('210 jours sur 30 ans');
    expect(recordsTableTitle({ series: 'tempMax', samples: 210, years: 30 })).toBe(
      'Maximum des jours comparables : 210 jours sur 30 ans, de 1991 à 2020 (réanalyse ERA5, estimation)',
    );
    expect(recordsTableTitle({ series: 'tempMin', samples: 197, years: 29 })).toBe(
      'Minimum des jours comparables : 197 jours sur 29 ans, de 1991 à 2020 (réanalyse ERA5, estimation)',
    );
  });

  it('titre le feuillet avec le nombre d annees de la serie', () => {
    expect(RECORDS_SHEET_TITLE).toBe('Rang et extrêmes du jour, sur 30 ans');
  });

  it('refuse d inventer un rang quand les jours comparables manquent', () => {
    expect(RECORDS_NOT_ENOUGH).toMatch(/rien n’est affiché/);
  });
});

describe('recordsCaveat', () => {
  const caveat = recordsCaveat();

  it('definit les jours comparables avec les memes constantes que les normales', () => {
    expect(caveat).toContain('les 7 jours autour de la date (3 de part et d’autre)');
    expect(caveat).toContain('chacune des 30 années de 1991 à 2020');
    expect(caveat).toContain('au plus 210 valeurs');
  });

  it('dit que le rang compte les egalites pour moitie et qu il est indicatif', () => {
    expect(caveat).toMatch(/compte pour moitié les jours de valeur égale/);
    expect(caveat).toMatch(/indicatif/);
  });

  it('nie le record de station dans la meme phrase que la reanalyse, et dit que la serie s arrete en 2020', () => {
    const sentences = caveat.split(/(?<=[.!?])\s+/);
    const withRecord = sentences.filter((sentence) => /record/i.test(sentence));
    expect(withRecord).toHaveLength(1);
    expect(withRecord[0]).toMatch(/réanalyse/);
    expect(withRecord[0]).toMatch(/ne sont pas des records de station/);
    expect(withRecord[0]).toMatch(/s’arrête en 2020/);
  });
});
