import { describe, expect, it } from 'vitest';
import {
  MISSING,
  compassPoint,
  formatCompact,
  formatDayHour,
  formatDayMonth,
  formatDayShort,
  formatDuration,
  formatHour,
  formatInteger,
  formatLongDate,
  formatOneDecimal,
  formatPercent,
  formatTemperature,
  formatWeekday,
  localDateOf,
  withTypographicMinus,
} from './format';

describe('formatOneDecimal', () => {
  it('formate une decimale a la francaise', () => {
    expect(formatOneDecimal(3.5)).toBe('3,5');
    expect(formatOneDecimal(0)).toBe('0,0');
    expect(formatOneDecimal(-2.5)).toBe('\u22122,5');
  });

  it('retourne MISSING pour null, jamais 0', () => {
    expect(formatOneDecimal(null)).toBe(MISSING);
  });
});

describe('formatInteger', () => {
  it('arrondit a l entier', () => {
    expect(formatInteger(70)).toBe('70');
    expect(formatInteger(17.6)).toBe('18');
  });

  it('evite l affichage -0 pour une valeur arrondie a zero', () => {
    expect(formatInteger(-0.4)).toBe('0');
  });

  it('retourne MISSING pour null', () => {
    expect(formatInteger(null)).toBe(MISSING);
  });
});

describe('formatCompact', () => {
  it('affiche au plus une decimale, sans zero superflu', () => {
    expect(formatCompact(0.4)).toBe('0,4');
    expect(formatCompact(12)).toBe('12');
    expect(formatCompact(3.5)).toBe('3,5');
  });

  it('retourne MISSING pour null', () => {
    expect(formatCompact(null)).toBe(MISSING);
  });
});

describe('formatTemperature', () => {
  it('arrondit au degre avec le signe moins typographique (U+2212)', () => {
    expect(formatTemperature(-3.2)).toBe('−3');
    expect(formatTemperature(-3.2)).not.toContain('-'); // pas le trait d'union ASCII
  });

  it('n affiche jamais -0 pour une valeur negative arrondie a zero', () => {
    expect(formatTemperature(-0.4)).toBe('0');
    expect(formatTemperature(0.4)).toBe('0');
  });

  it('retourne un entier positif sans signe', () => {
    expect(formatTemperature(14.6)).toBe('15');
    expect(formatTemperature(0)).toBe('0');
  });

  it('retourne MISSING pour null', () => {
    expect(formatTemperature(null)).toBe(MISSING);
  });
});

describe('formatPercent', () => {
  it('convertit une proportion [0, 1] en pourcentage entier', () => {
    expect(formatPercent(0.5)).toBe('50 %');
    expect(formatPercent(0)).toBe('0 %');
    expect(formatPercent(1)).toBe('100 %');
  });

  it('retourne MISSING pour null', () => {
    expect(formatPercent(null)).toBe(MISSING);
  });
});

describe('formatHour', () => {
  it('omet les minutes rondes', () => {
    expect(formatHour('2026-08-17T14:00')).toBe('14h');
  });

  it('affiche les minutes non rondes', () => {
    expect(formatHour('2026-08-17T14:05')).toBe('14h05');
    expect(formatHour('2026-08-17T09:45')).toBe('09h45');
  });

  it('retourne la chaine telle quelle si le format est invalide', () => {
    expect(formatHour('not-a-date')).toBe('not-a-date');
  });
});

describe('formatDayShort', () => {
  it('rend jour abrege et quantieme', () => {
    expect(formatDayShort('2026-08-17')).toBe('lun. 17');
  });
});

describe('formatWeekday', () => {
  it('rend le jour de la semaine en toutes lettres', () => {
    expect(formatWeekday('2026-08-17')).toBe('lundi');
  });
});

describe('formatDayMonth', () => {
  it('rend le quantieme et le mois', () => {
    expect(formatDayMonth('2026-08-17')).toBe('17 août');
  });
});

describe('formatLongDate', () => {
  it('rend la date complete', () => {
    expect(formatLongDate('2026-08-17')).toBe('lundi 17 août 2026');
  });
});

describe('formatDayHour', () => {
  it('combine le jour de semaine et l heure', () => {
    expect(formatDayHour('2026-08-17T14:05')).toBe('lundi 14h05');
    expect(formatDayHour('2026-08-17T14:00')).toBe('lundi 14h');
  });
});

describe('compassPoint', () => {
  it('associe un angle a son point cardinal', () => {
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(90)).toBe('E');
    expect(compassPoint(180)).toBe('S');
    expect(compassPoint(270)).toBe('O');
  });

  it('boucle sur les angles negatifs', () => {
    expect(compassPoint(-10)).toBe('N');
  });

  it('boucle au-dela de 360 degres', () => {
    expect(compassPoint(360)).toBe('N');
    expect(compassPoint(404)).toBe('NE');
  });

  it('arrondit au point cardinal le plus proche, au bord du secteur', () => {
    expect(compassPoint(22)).toBe('N');
    expect(compassPoint(23)).toBe('NE');
  });

  it('retourne MISSING pour null, jamais un point par defaut', () => {
    expect(compassPoint(null)).toBe(MISSING);
  });
});

describe('formatDuration', () => {
  it('affiche les minutes seules sous une heure', () => {
    expect(formatDuration(25)).toBe('25 min');
  });

  it('affiche heures et minutes au-dela d une heure', () => {
    expect(formatDuration(75)).toBe('1 h 15');
    expect(formatDuration(65)).toBe('1 h 05');
  });

  it('omet les minutes quand la duree est un nombre rond d heures', () => {
    expect(formatDuration(60)).toBe('1 h');
  });

  it('rembourre les minutes a deux chiffres', () => {
    expect(formatDuration(125)).toBe('2 h 05');
  });
});

describe('localDateOf', () => {
  it('rend la date locale Europe/Paris, qui peut differer de la date UTC', () => {
    // 23h15 UTC un soir d'hiver = 00h15 heure de Paris (UTC+1) le lendemain.
    expect(localDateOf(new Date('2026-01-14T23:15:00Z'))).toBe('2026-01-15');
  });

  it('applique le decalage ete (UTC+2) juste apres le passage a l heure d ete', () => {
    // Bascule d'heure d'ete 2026 : dimanche 29 mars a 01h00 UTC (02h00 -> 03h00).
    // A 22h30 UTC ce jour-la, Paris est deja a UTC+2 : 00h30 le 30 mars.
    // Un decalage fige a UTC+1 donnerait a tort le 29 mars.
    expect(localDateOf(new Date('2026-03-29T22:30:00Z'))).toBe('2026-03-30');
  });

  it('applique le decalage hiver (UTC+1) juste apres le passage a l heure d hiver', () => {
    // Bascule d'heure d'hiver 2026 : dimanche 25 octobre a 01h00 UTC (03h00 -> 02h00).
    // A 22h30 UTC ce jour-la, Paris est deja revenu a UTC+1 : 23h30 le 25 octobre.
    // Un decalage fige a UTC+2 donnerait a tort le 26 octobre.
    expect(localDateOf(new Date('2026-10-25T22:30:00Z'))).toBe('2026-10-25');
  });
});

// Signes : `Intl` ecrit le moins francais avec un trait d'union (« -2,5 ») et garde le signe d'un arrondi
// a zero (« -0,0 »). DESIGN.md veut le vrai signe moins (U+2212), et jamais « -0 ».
describe('signe moins typographique des formateurs de nombres', () => {
  const MINUS = '\u2212';

  it('formatOneDecimal : le vrai signe moins, jamais de trait d union', () => {
    expect(formatOneDecimal(-2.5)).toBe(`${MINUS}2,5`);
    expect(formatOneDecimal(-12)).toBe(`${MINUS}12,0`);
    expect(formatOneDecimal(-0.06)).toBe(`${MINUS}0,1`);
    expect(formatOneDecimal(-2.5)).not.toContain('-');
  });

  it('formatOneDecimal : un negatif arrondi a zero n a pas de signe', () => {
    expect(formatOneDecimal(-0.04)).toBe('0,0');
    expect(formatOneDecimal(-0)).toBe('0,0');
  });

  it('formatInteger : le vrai signe moins, et pas de signe pour -0', () => {
    expect(formatInteger(-3.4)).toBe(`${MINUS}3`);
    expect(formatInteger(-17.6)).toBe(`${MINUS}18`);
    expect(formatInteger(-0.4)).toBe('0');
    expect(formatInteger(-0)).toBe('0');
    expect(formatInteger(-3.4)).not.toContain('-');
  });

  it('formatInteger : le signe ne se confond pas avec la separation des milliers', () => {
    // fr-FR separe les milliers par une espace fine insecable (U+202F) : le moins reste devant.
    expect(formatInteger(-1234)).toBe(`${MINUS}1\u202f234`);
  });

  it('formatCompact : le vrai signe moins, au plus une decimale', () => {
    expect(formatCompact(-3.2)).toBe(`${MINUS}3,2`);
    expect(formatCompact(-12)).toBe(`${MINUS}12`);
    expect(formatCompact(-3.2)).not.toContain('-');
  });

  it('formatCompact : un negatif arrondi a zero n a pas de signe', () => {
    expect(formatCompact(-0.04)).toBe('0');
    expect(formatCompact(-0)).toBe('0');
  });

  it('un positif, zero et null ne changent pas', () => {
    expect(formatOneDecimal(2.5)).toBe('2,5');
    expect(formatInteger(0)).toBe('0');
    expect(formatCompact(0)).toBe('0');
    expect(formatOneDecimal(null)).toBe(MISSING);
    expect(formatInteger(null)).toBe(MISSING);
    expect(formatCompact(null)).toBe(MISSING);
  });
});

describe('withTypographicMinus', () => {
  const MINUS = '\u2212';

  it('remplace le trait d union initial par le vrai signe moins', () => {
    expect(withTypographicMinus('-2,5')).toBe(`${MINUS}2,5`);
    expect(withTypographicMinus('-1\u202f013')).toBe(`${MINUS}1\u202f013`);
  });

  it('laisse un texte sans signe, ou avec le vrai signe, tel quel', () => {
    expect(withTypographicMinus('2,5')).toBe('2,5');
    expect(withTypographicMinus(`${MINUS}2,5`)).toBe(`${MINUS}2,5`);
    expect(withTypographicMinus('')).toBe('');
  });

  it('retire le signe d un zero, quelle que soit son ecriture', () => {
    expect(withTypographicMinus('-0')).toBe('0');
    expect(withTypographicMinus('-0,0')).toBe('0,0');
    expect(withTypographicMinus(`${MINUS}0,00`)).toBe('0,00');
  });

  it('garde le signe d un nombre qui n est pas zero, meme tres petit', () => {
    expect(withTypographicMinus('-0,1')).toBe(`${MINUS}0,1`);
    expect(withTypographicMinus('-0,001')).toBe(`${MINUS}0,001`);
    expect(withTypographicMinus('-10')).toBe(`${MINUS}10`);
  });

  it('ne touche qu au signe de tete, et seulement quand il precede un nombre', () => {
    expect(withTypographicMinus('12-3')).toBe('12-3');
    expect(withTypographicMinus('-\u221e')).toBe(`${MINUS}\u221e`);
  });
});
