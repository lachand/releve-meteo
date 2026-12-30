import { describe, expect, it } from 'vitest';
import {
  WELCOME_CALCULATED,
  WELCOME_CARDS,
  afterClosing,
  allWelcomeIds,
  focusAfterClosing,
  openCards,
} from './welcomePresentation';

describe('WELCOME_CARDS', () => {
  it('compte trois cartes, dans l’ordre de la page « Lire » : observe, estime, prevu', () => {
    expect(WELCOME_CARDS.map((card) => card.id)).toEqual(['observe', 'estime', 'prevu']);
    expect(WELCOME_CARDS.map((card) => card.label)).toEqual(['Observé', 'Estimé', 'Prévu']);
  });

  it('encode chaque etiquette comme la table de DESIGN.md 5 : pleine, creuse, aucune', () => {
    expect(WELCOME_CARDS.map((card) => card.mark)).toEqual(['observed', 'estimated', 'forecast']);
  });

  it('renvoie chaque lien « Lire » a l’ancre de la page « Lire » qui porte le meme nom', () => {
    expect(WELCOME_CARDS.map((card) => card.readHref)).toEqual([
      '/lire.html#observe',
      '/lire.html#estime',
      '/lire.html#prevu',
    ]);
    expect(WELCOME_CALCULATED.readHref).toBe('/lire.html#calcule');
  });

  it('dit « Lire » en premier dans le nom de chaque lien (le mot visible fait partie du nom)', () => {
    for (const card of WELCOME_CARDS) {
      expect(card.readName.startsWith('Lire ')).toBe(true);
      expect(card.readName).toContain(card.label);
    }
    expect(WELCOME_CALCULATED.readName.startsWith('Lire ')).toBe(true);
  });

  it('nomme la carte fermee dans le nom de chaque bouton, sans le mot « carte » (la carte, c’est la carte du temps)', () => {
    for (const card of WELCOME_CARDS) {
      expect(card.closeName).toBe(`Fermer l’explication « ${card.label} »`);
      expect(card.closeName).not.toContain('carte');
    }
  });

  it('garantit en une phrase ce que l’etiquette ne fait jamais', () => {
    const [observed, estimated, forecast] = WELCOME_CARDS;
    expect(observed?.sentence).toContain('mesure réelle');
    expect(estimated?.sentence).toContain('jamais une mesure');
    expect(forecast?.sentence).toContain('Jamais présenté comme une mesure');
  });

  it('n’emploie ni tiret long ni espace insecable, et l’apostrophe typographique', () => {
    const texts = [
      ...WELCOME_CARDS.flatMap((card) => [
        card.label,
        card.sentence,
        card.readName,
        card.closeName,
      ]),
      WELCOME_CALCULATED.sentence,
      WELCOME_CALCULATED.readName,
    ];
    for (const text of texts) {
      expect(text).not.toMatch(/[\u2014\u2013\u00a0\u202f]/);
      expect(text).not.toContain("'");
    }
  });

  it('dit, dans une note, que « calculé » ne sert qu’à l’astronomie', () => {
    expect(WELCOME_CALCULATED.sentence).toContain('« calculé »');
    expect(WELCOME_CALCULATED.sentence).toContain('lune');
    expect(WELCOME_CALCULATED.sentence).toContain('crépuscules');
  });
});

describe('openCards', () => {
  it('montre les trois cartes sur un appareil neuf', () => {
    expect(openCards([]).map((card) => card.id)).toEqual(['observe', 'estime', 'prevu']);
  });

  it('retire les cartes fermees et garde l’ordre des autres', () => {
    expect(openCards(['estime']).map((card) => card.id)).toEqual(['observe', 'prevu']);
    expect(openCards(['prevu', 'observe']).map((card) => card.id)).toEqual(['estime']);
  });

  it('ne montre plus rien quand les trois sont fermees', () => {
    expect(openCards(['observe', 'estime', 'prevu'])).toEqual([]);
  });

  it('ignore un identifiant inconnu, gardé par une autre version', () => {
    expect(openCards(['autre', 'observe']).map((card) => card.id)).toEqual(['estime', 'prevu']);
  });
});

describe('afterClosing', () => {
  it('ajoute la carte fermee a la fin de la liste', () => {
    expect(afterClosing([], 'estime')).toEqual(['estime']);
    expect(afterClosing(['estime'], 'observe')).toEqual(['estime', 'observe']);
  });

  it('ne l’ajoute pas deux fois', () => {
    expect(afterClosing(['estime'], 'estime')).toEqual(['estime']);
  });
});

describe('allWelcomeIds', () => {
  it('liste les trois identifiants, pour « Tout fermer »', () => {
    expect(allWelcomeIds()).toEqual(['observe', 'estime', 'prevu']);
  });
});

describe('focusAfterClosing', () => {
  const open = WELCOME_CARDS;
  const only = (...ids: readonly string[]) => WELCOME_CARDS.filter((card) => ids.includes(card.id));

  it('donne le focus a la carte qui prend la place de celle qu’on ferme', () => {
    expect(focusAfterClosing(open, 'observe')).toBe('estime');
    expect(focusAfterClosing(open, 'estime')).toBe('prevu');
  });

  it('donne le focus a la nouvelle derniere carte quand on ferme la derniere', () => {
    expect(focusAfterClosing(open, 'prevu')).toBe('estime');
  });

  it('ne donne le focus a aucune carte quand il n’en reste plus', () => {
    expect(focusAfterClosing(only('estime'), 'estime')).toBeNull();
    expect(focusAfterClosing([], 'estime')).toBeNull();
  });

  it('retombe sur la premiere carte restante si l’identifiant n’etait pas ouvert', () => {
    expect(focusAfterClosing(only('estime', 'prevu'), 'observe')).toBe('estime');
  });
});
