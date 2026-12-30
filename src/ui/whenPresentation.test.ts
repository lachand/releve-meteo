import { describe, expect, it } from 'vitest';
import type { Briefing } from '../domain/briefing';
import type { RainOutlookHour } from '../domain/ensemble';
import type { SwitchReason } from '../domain/modelSelection';
import type { WhenPick } from '../domain/whenPicks';
import { briefingSentence } from './briefingPresentation';
import { formatDayShort } from './format';
import { switchSentence } from './selectionExplanation';
import { whenAnswer, whenChipLabel, whenDay, whenPhrase } from './whenPresentation';
import type { WhenAnswerInput } from './whenPresentation';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

describe('whenDay', () => {
  it('dit le jour seul, avec les mots de tous les jours puis le jour de la semaine', () => {
    expect(whenDay(0, '2026-09-28T17:00')).toBe('aujourd’hui');
    expect(whenDay(1, '2026-09-29T14:00')).toBe('demain');
    expect(whenDay(2, '2026-09-30T08:00')).toBe('après-demain');
    // Le 1er octobre 2026 est un jeudi.
    expect(whenDay(3, '2026-10-01T14:00')).toBe('jeudi');
  });
});

describe('whenPhrase', () => {
  it('dit le jour avec les mots de tous les jours, puis l’heure', () => {
    expect(whenPhrase(0, '2026-09-28T17:00')).toBe('aujourd’hui 17h');
    expect(whenPhrase(1, '2026-09-29T14:00')).toBe('demain 14h');
    expect(whenPhrase(2, '2026-09-30T08:00')).toBe('après-demain 08h');
  });

  it('nomme le jour de la semaine au-delà d’après-demain', () => {
    // Le 1er octobre 2026 est un jeudi.
    expect(whenPhrase(3, '2026-10-01T14:00')).toBe('jeudi 14h');
    expect(whenPhrase(5, '2026-10-03T20:00')).toBe('samedi 20h');
  });

  it('garde les minutes quand l’heure n’est pas pile', () => {
    expect(whenPhrase(1, '2026-09-29T14:30')).toBe('demain 14h30');
  });
});

describe('whenChipLabel', () => {
  const pick = (dayOffset: number, hour: WhenPick['hour']): WhenPick => ({
    index: 1,
    dayOffset,
    hour,
  });

  it('dit « ce matin », « cet après-midi » et « ce soir » pour aujourd’hui', () => {
    expect(whenChipLabel(pick(0, 8), '2026-09-28T08:00')).toBe('Ce matin 08h');
    expect(whenChipLabel(pick(0, 14), '2026-09-28T14:00')).toBe('Cet après-midi 14h');
    expect(whenChipLabel(pick(0, 20), '2026-09-28T20:00')).toBe('Ce soir 20h');
  });

  it('dit demain, après-demain, puis le jour de la semaine, avec une majuscule', () => {
    expect(whenChipLabel(pick(1, 8), '2026-09-29T08:00')).toBe('Demain 08h');
    expect(whenChipLabel(pick(2, 14), '2026-09-30T14:00')).toBe('Après-demain 14h');
    expect(whenChipLabel(pick(3, 20), '2026-10-01T20:00')).toBe('Jeudi 20h');
  });
});

const BRIEFING: Briefing = {
  model: 'arome',
  temperature: 14.2,
  others: 4,
  meanGap: 0.8,
  maxGap: 1.4,
  confidence: 'high',
  drivers: [],
};

const AVAILABILITY: SwitchReason = {
  kind: 'availability',
  from: 'arome',
  to: 'arpege',
  leadHours: 42,
  gain: 0,
  cause: 'outOfRange',
  fromDetail: null,
  toDetail: null,
};

function answer(overrides: Partial<WhenAnswerInput> = {}) {
  return whenAnswer({
    time: '2026-09-29T14:00',
    dayOffset: 1,
    pick: null,
    point: { model: 'arome' },
    briefing: BRIEFING,
    nowModel: 'arome',
    switches: [],
    rain: undefined,
    ...overrides,
  });
}

describe('whenAnswer', () => {
  it('ouvre par l’heure demandée, puis dit la phrase du bulletin : modèle nommé, écart des autres chiffré', () => {
    const result = answer();
    expect(result.lead).toBe('Demain 14h');
    expect(result.sentence).toBe(briefingSentence(BRIEFING));
    expect(plain(result.sentence)).toContain('AROME prévoit 14 °C.');
    expect(plain(result.sentence)).toContain('Les 4 autres modèles s’en écartent de 0,8 °C');
    expect(result.covered).toBe(true);
    expect(result.transition).toBeNull();
    expect(result.rain).toBeNull();
  });

  it('met une majuscule à « aujourd’hui » comme à « demain » et nomme le jour au-delà', () => {
    expect(answer({ time: '2026-09-28T17:00', dayOffset: 0 }).lead).toBe('Aujourd’hui 17h');
    expect(answer({ time: '2026-10-01T14:00', dayOffset: 3 }).lead).toBe('Jeudi 14h');
  });

  it('reprend les mots de la pastille quand l’heure demandée en est une', () => {
    const pick: WhenPick = { index: 6, dayOffset: 0, hour: 20 };
    expect(answer({ time: '2026-09-28T20:00', dayOffset: 0, pick }).lead).toBe('Ce soir 20h');
    expect(
      answer({ time: '2026-09-29T08:00', dayOffset: 1, pick: { index: 18, dayOffset: 1, hour: 8 } })
        .lead,
    ).toBe('Demain 08h');
  });

  it('dit « aucun modèle ne couvre cette heure », sans aucune valeur, quand la cascade n’a rien', () => {
    const result = answer({ point: null, briefing: null });
    expect(plain(result.sentence)).toBe('Aucun modèle ne couvre cette heure : pas de prévision.');
    expect(result.sentence).not.toMatch(/\d/);
    expect(result.covered).toBe(false);
    expect(result.transition).toBeNull();
  });

  it('dit que le modèle retenu n’a pas de température, sans en inventer une', () => {
    const result = answer({ point: { model: 'arome' }, briefing: null });
    expect(plain(result.sentence)).toBe(
      'AROME n’a pas de température pour cette heure : pas de prévision.',
    );
    expect(result.sentence).not.toMatch(/\d/);
    expect(result.covered).toBe(false);
  });

  describe('transition de modèle', () => {
    it('la dit quand le modèle retenu à cette heure n’est plus celui d’aujourd’hui, avec la raison de chaque bascule', () => {
      const result = answer({
        point: { model: 'arpege' },
        briefing: { ...BRIEFING, model: 'arpege' },
        nowModel: 'arome',
        switches: [{ time: '2026-09-29T06:00', reason: AVAILABILITY }],
      });
      expect(result.transition?.headline).toBe(
        'À cette heure, ce n’est plus AROME qui est retenu, mais ARPEGE.',
      );
      expect(result.transition?.steps).toEqual([
        `${formatDayShort('2026-09-29')} 06h\u00a0: ${switchSentence(AVAILABILITY)}`,
      ]);
      expect(result.sentence).toContain('ARPEGE prévoit');
    });

    it('liste chaque bascule entre maintenant et cette heure, dans l’ordre', () => {
      const second: SwitchReason = { ...AVAILABILITY, from: 'arpege', to: 'ecmwf', leadHours: 100 };
      const result = answer({
        point: { model: 'ecmwf' },
        briefing: { ...BRIEFING, model: 'ecmwf' },
        nowModel: 'arome',
        switches: [
          { time: '2026-09-29T06:00', reason: AVAILABILITY },
          { time: '2026-10-01T20:00', reason: second },
        ],
      });
      expect(result.transition?.steps).toHaveLength(2);
      expect(result.transition?.steps[1]).toContain(formatDayShort('2026-10-01'));
      expect(result.transition?.steps[1]).toContain(switchSentence(second));
    });

    it('ne dit rien quand le modèle est le même, ou quand il n’y a pas de modèle actuel à comparer', () => {
      expect(answer({ nowModel: 'arome', point: { model: 'arome' } }).transition).toBeNull();
      expect(answer({ nowModel: null, point: { model: 'arpege' } }).transition).toBeNull();
    });
  });

  describe('pluie de l’ensemble', () => {
    const hour = (overrides: Partial<RainOutlookHour> = {}): RainOutlookHour => ({
      time: '2026-09-29T14:00',
      probability: 0.4,
      median: 0.2,
      p90: 1.2,
      memberCount: 30,
      ...overrides,
    });

    it('n’en dit rien quand l’ensemble n’est pas disponible', () => {
      expect(answer({ rain: undefined }).rain).toBeNull();
    });

    it('chiffre la part des scénarios qui annoncent de la pluie, et le cas défavorable plausible', () => {
      expect(plain(answer({ rain: hour() }).rain ?? '')).toBe(
        'Pluie : 40 % des 30 scénarios de l’ensemble annoncent de la pluie (0,1 mm ou plus), et 1 sur 10 atteint 1,2 mm ou plus.',
      );
    });

    it('dit « aucun scénario » pour 0 %, une valeur réelle et non une absence', () => {
      expect(plain(answer({ rain: hour({ probability: 0, p90: 0, median: 0 }) }).rain ?? '')).toBe(
        'Pluie : aucun des 30 scénarios de l’ensemble n’annonce de pluie (0,1 mm ou plus).',
      );
    });

    it('omet le cas défavorable quand il n’existe pas', () => {
      const text = plain(answer({ rain: hour({ p90: null }) }).rain ?? '');
      expect(text).toBe(
        'Pluie : 40 % des 30 scénarios de l’ensemble annoncent de la pluie (0,1 mm ou plus).',
      );
    });

    it('dit précipitations, en mm d’eau, quand l’heure demandée annonce de la neige', () => {
      for (const phase of ['snow', 'mixed', 'unknown'] as const) {
        expect(plain(answer({ rain: hour(), phase }).rain ?? '')).toBe(
          'Précipitations : 40 % des 30 scénarios de l’ensemble annoncent des précipitations (0,1 mm d’eau ou plus), et 1 sur 10 atteint 1,2 mm d’eau ou plus.',
        );
      }
      expect(
        plain(
          answer({ rain: hour({ probability: 0, p90: 0, median: 0 }), phase: 'snow' }).rain ?? '',
        ),
      ).toBe(
        'Précipitations : aucun des 30 scénarios de l’ensemble n’annonce de précipitations (0,1 mm d’eau ou plus).',
      );
      expect(plain(answer({ rain: hour({ p90: null }), phase: 'mixed' }).rain ?? '')).toBe(
        'Précipitations : 40 % des 30 scénarios de l’ensemble annoncent des précipitations (0,1 mm d’eau ou plus).',
      );
      expect(answer({ rain: null, phase: 'snow' }).rain).toBe(
        'Précipitations : pas de scénario d’ensemble pour cette heure.',
      );
    });

    it('garde les mots d’avant pour la pluie, le sec et sans phase', () => {
      const before = plain(answer({ rain: hour() }).rain ?? '');
      for (const phase of ['dry', 'rain'] as const) {
        expect(plain(answer({ rain: hour(), phase }).rain ?? '')).toBe(before);
      }
      expect(before).toContain('annoncent de la pluie (0,1 mm ou plus)');
    });

    it('dit l’absence de scénario, jamais 0 %, quand l’heure n’en a pas', () => {
      const missing = 'Pluie : pas de scénario d’ensemble pour cette heure.';
      expect(answer({ rain: null }).rain).toBe(missing);
      expect(answer({ rain: hour({ probability: null, memberCount: 0, p90: null }) }).rain).toBe(
        missing,
      );
      expect(answer({ rain: hour({ memberCount: 0 }) }).rain).toBe(missing);
      expect(missing).not.toMatch(/\d/);
    });
  });
});
