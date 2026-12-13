import { describe, expect, it } from 'vitest';
import { SKY_COVERS } from '../domain/aerodromes';
import { describeWeather, skyPhrase, visibilityPhrase } from './metarPresentation';

/*
 * Les mots du bulletin d'aerodrome : le METAR dit « -RA BR OVC012 », la page dit ce que cela signifie,
 * en francais, sans jargon. Ce que la page ne sait pas decoder, elle le dit au lieu de le taire.
 */

describe('describeWeather', () => {
  it('ne rend rien sans temps present : l absence de groupe est un temps sans phenomene', () => {
    expect(describeWeather(null)).toEqual([]);
    expect(describeWeather('')).toEqual([]);
    expect(describeWeather('   ')).toEqual([]);
  });

  it('dit la precipitation et son intensite', () => {
    expect(describeWeather('RA')).toEqual(['pluie']);
    expect(describeWeather('-RA')).toEqual(['pluie faible']);
    expect(describeWeather('+RA')).toEqual(['pluie intense']);
    expect(describeWeather('-DZ')).toEqual(['bruine faible']);
    expect(describeWeather('SN')).toEqual(['neige']);
    expect(describeWeather('+SN')).toEqual(['neige intense']);
    expect(describeWeather('GS')).toEqual(['grésil']);
  });

  it('decoupe plusieurs groupes, dans l ordre du bulletin', () => {
    expect(describeWeather('-RA BR')).toEqual(['pluie faible', 'brume']);
    expect(describeWeather('-DZ -RA')).toEqual(['bruine faible', 'pluie faible']);
    expect(describeWeather('  -RA   BR ')).toEqual(['pluie faible', 'brume']);
  });

  it('dit les obscurcissements', () => {
    expect(describeWeather('BR')).toEqual(['brume']);
    expect(describeWeather('FG')).toEqual(['brouillard']);
    expect(describeWeather('HZ')).toEqual(['brume sèche']);
    expect(describeWeather('FU')).toEqual(['fumée']);
    expect(describeWeather('BCFG')).toEqual(['bancs de brouillard']);
    expect(describeWeather('MIFG')).toEqual(['brouillard mince']);
    expect(describeWeather('PRFG')).toEqual(['brouillard partiel']);
    expect(describeWeather('FZFG')).toEqual(['brouillard givrant']);
  });

  it('accorde l intensite des averses, qui sont plurielles', () => {
    expect(describeWeather('SHRA')).toEqual(['averses de pluie']);
    expect(describeWeather('-SHRA')).toEqual(['averses de pluie faibles']);
    expect(describeWeather('+SHSN')).toEqual(['averses de neige intenses']);
    expect(describeWeather('SH')).toEqual(['averses']);
  });

  it('dit l orage, avec ce qui tombe', () => {
    expect(describeWeather('TS')).toEqual(['orage']);
    expect(describeWeather('TSRA')).toEqual(['orage avec pluie']);
    expect(describeWeather('+TSRA')).toEqual(['orage avec pluie intense']);
    expect(describeWeather('TSGR')).toEqual(['orage avec grêle']);
  });

  it('dit la pluie et la bruine verglaçantes', () => {
    expect(describeWeather('FZRA')).toEqual(['pluie verglaçante']);
    expect(describeWeather('-FZDZ')).toEqual(['bruine verglaçante faible']);
  });

  it('dit ce qui est a proximite, sans le confondre avec ce qui tombe sur l aerodrome', () => {
    expect(describeWeather('VCSH')).toEqual(['averses à proximité']);
    expect(describeWeather('VCTS')).toEqual(['orage à proximité']);
    expect(describeWeather('VCFG')).toEqual(['brouillard à proximité']);
  });

  it('associe deux phenomenes d un meme groupe', () => {
    expect(describeWeather('RASN')).toEqual(['pluie et neige']);
    expect(describeWeather('-RASN')).toEqual(['pluie et neige faible']);
  });

  it('dit qu il ne sait pas decoder plutot que de taire ou d inventer', () => {
    expect(describeWeather('XX')).toEqual(['phénomène non décodé (XX)']);
    expect(describeWeather('-RA ZZQ')).toEqual(['pluie faible', 'phénomène non décodé (ZZQ)']);
    expect(describeWeather('RAXX')).toEqual(['phénomène non décodé (RAXX)']);
  });

  it('n ecrit ni tiret long ni caractere de controle', () => {
    for (const code of ['-RA BR', 'TSRA', 'FZFG', 'VCSH', 'XX']) {
      for (const phrase of describeWeather(code)) {
        for (const dash of [0x2013, 0x2014]) {
          expect(phrase).not.toContain(String.fromCharCode(dash));
        }
      }
    }
  });
});

describe('visibilityPhrase', () => {
  it('dit dix kilometres ou plus pour le plafond du bulletin', () => {
    expect(visibilityPhrase(10000)).toBe('10 km ou plus');
  });

  it('dit les kilometres avec une decimale au plus, et les metres sous le kilometre', () => {
    expect(visibilityPhrase(4300)).toBe('4,3 km');
    expect(visibilityPhrase(9000)).toBe('9 km');
    expect(visibilityPhrase(1000)).toBe('1 km');
    expect(visibilityPhrase(1500)).toBe('1,5 km');
    expect(visibilityPhrase(800)).toBe('800 m');
    expect(visibilityPhrase(350)).toBe('350 m');
  });

  it('ne dit pas zero : en dessous de cinquante metres, le bulletin ne mesure plus', () => {
    expect(visibilityPhrase(0)).toBe('moins de 50 m');
  });
});

describe('skyPhrase', () => {
  it('dit chaque couverture connue', () => {
    expect(skyPhrase('FEW')).toBe('quelques nuages');
    expect(skyPhrase('SCT')).toBe('nuages épars');
    expect(skyPhrase('BKN')).toBe('ciel très nuageux');
    expect(skyPhrase('OVC')).toBe('ciel couvert');
    expect(skyPhrase('OVX')).toBe('ciel obscurci');
    expect(skyPhrase('CLR')).toBe('ciel dégagé');
    expect(skyPhrase('SKC')).toBe('ciel dégagé');
    expect(skyPhrase('NSC')).toBe('pas de nuage significatif');
    expect(skyPhrase('NCD')).toBe('aucun nuage détecté');
    expect(skyPhrase('CAVOK')).toBe('ciel et visibilité dégagés (CAVOK)');
  });

  it('ne laisse aucune couverture du domaine sans phrase', () => {
    for (const cover of SKY_COVERS) {
      expect(skyPhrase(cover).length).toBeGreaterThan(5);
    }
  });
});
