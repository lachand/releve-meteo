import { describe, expect, it } from 'vitest';
import { hourlyPoint } from '../../tests/factories';
import { ALERT_HORIZON_HOURS, evaluateAlerts } from './alerts';
import type { AlertPoint } from './alerts';
import type { ModelId, WeatherAlertRule } from './types';

// 15 h 27 locale le 28 septembre 2026.
const NOW = new Date('2026-09-28T13:27:00Z');

function point(
  time: string,
  values: { temperature?: number | null; precipitation?: number | null; windGust?: number | null },
  model: ModelId = 'arome',
): AlertPoint {
  return { ...hourlyPoint(time, values), model };
}

function rule(overrides: Partial<WeatherAlertRule> = {}): WeatherAlertRule {
  return {
    id: 'r1',
    placeId: 'lyon',
    variable: 'temperature',
    comparator: 'lt',
    threshold: 2,
    enabled: true,
    ...overrides,
  };
}

const HOURS = [
  point('2026-09-28T15:00', { temperature: 9, precipitation: 0, windGust: 20 }),
  point('2026-09-28T16:00', { temperature: 5, precipitation: 0.2, windGust: 35 }),
  point('2026-09-29T04:00', { temperature: 1.5, precipitation: 0, windGust: 30 }, 'arpege'),
  point('2026-09-29T05:00', { temperature: 0.4, precipitation: 0, windGust: 25 }, 'arpege'),
  point('2026-09-29T06:00', { temperature: 1.2, precipitation: 4.2, windGust: 64 }, 'arpege'),
  point('2026-09-29T07:00', { temperature: 3, precipitation: 6.8, windGust: 71 }, 'arpege'),
];

describe('evaluateAlerts', () => {
  it("trouve la premiere heure ou la regle est franchie et l'extreme atteint, avec le modele", () => {
    const [hit] = evaluateAlerts({ rules: [rule()], placeId: 'lyon', points: HOURS, now: NOW });
    expect(hit).toMatchObject({
      first: { time: '2026-09-29T04:00', value: 1.5, model: 'arpege' },
      extreme: { time: '2026-09-29T05:00', value: 0.4, model: 'arpege' },
      hours: 3,
    });
  });

  it('laisse les regles d ecart entre modeles a spreadAlerts', () => {
    const hits = evaluateAlerts({
      rules: [rule({ kind: 'spread', comparator: 'gt', threshold: 0 })],
      placeId: 'lyon',
      points: HOURS,
      now: NOW,
    });
    expect(hits).toEqual([]);
  });

  it('compare la pluie horaire et les rafales au-dessus du seuil', () => {
    const hits = evaluateAlerts({
      rules: [
        rule({ id: 'pluie', variable: 'precipitation', comparator: 'gt', threshold: 5 }),
        rule({ id: 'vent', variable: 'wind', comparator: 'gt', threshold: 60 }),
      ],
      placeId: 'lyon',
      points: HOURS,
      now: NOW,
    });
    expect(hits.map((hit) => [hit.rule.id, hit.first.time, hit.extreme.value])).toEqual([
      ['pluie', '2026-09-29T07:00', 6.8],
      ['vent', '2026-09-29T06:00', 71],
    ]);
  });

  it("ignore les heures passees, l'heure en cours comprise tant qu'elle n'est pas echue", () => {
    const hits = evaluateAlerts({
      rules: [rule({ comparator: 'gt', threshold: 8 })],
      placeId: 'lyon',
      points: HOURS,
      now: NOW,
    });
    // 15 h est passee (15 h 27) : seule une heure a venir peut declencher.
    expect(hits).toEqual([]);
  });

  it("n'evalue ni les regles desactivees, ni celles d'un autre lieu", () => {
    const hits = evaluateAlerts({
      rules: [rule({ enabled: false }), rule({ id: 'ailleurs', placeId: 'brest' })],
      placeId: 'lyon',
      points: HOURS,
      now: NOW,
    });
    expect(hits).toEqual([]);
  });

  it('nomme le modele qui a fourni la valeur quand le champ a ete complete', () => {
    const completed: AlertPoint = {
      ...point('2026-09-28T20:00', { windGust: 80 }),
      filledFrom: { windGust: 'icon_d2' },
    };
    const [hit] = evaluateAlerts({
      rules: [rule({ variable: 'wind', comparator: 'gt', threshold: 60 })],
      placeId: 'lyon',
      points: [completed],
      now: NOW,
    });
    expect(hit?.first.model).toBe('icon_d2');
  });

  it("ne declenche jamais sur une valeur absente : null n'est pas zero", () => {
    const hits = evaluateAlerts({
      rules: [rule({ variable: 'precipitation', comparator: 'lt', threshold: 0.1 })],
      placeId: 'lyon',
      points: [point('2026-09-28T18:00', { precipitation: null })],
      now: NOW,
    });
    expect(hits).toEqual([]);
  });

  it(`s'arrete a l'horizon de ${ALERT_HORIZON_HOURS} heures`, () => {
    const hits = evaluateAlerts({
      rules: [rule()],
      placeId: 'lyon',
      points: [point('2026-10-02T06:00', { temperature: -3 })],
      now: NOW,
    });
    expect(hits).toEqual([]);
  });
});

describe('evaluateAlerts, pause et plage horaire', () => {
  const evaluate = (r: WeatherAlertRule) =>
    evaluateAlerts({ rules: [r], placeId: 'lyon', points: HOURS, now: NOW });

  it('ne dit rien d’une règle en pause, même franchie', () => {
    expect(evaluate(rule({ pausedUntilUtcMs: NOW.getTime() + 3600 * 1000 }))).toEqual([]);
  });

  it('reprend dès la fin de la pause', () => {
    expect(evaluate(rule({ pausedUntilUtcMs: NOW.getTime() }))).toHaveLength(1);
    expect(evaluate(rule({ pausedUntilUtcMs: NOW.getTime() - 1 }))).toHaveLength(1);
  });

  it('ne laisse pas une règle désactivée revenir par une pause échue', () => {
    expect(evaluate(rule({ enabled: false, pausedUntilUtcMs: NOW.getTime() - 1 }))).toEqual([]);
  });

  it('ne compte que les heures de la plage : première heure, extrême et durée', () => {
    // Le gel de 4 h, 5 h et 6 h : seule la plage 5 h à 7 h compte (5 h et 6 h).
    const [hit] = evaluate(rule({ threshold: 1.6, hours: { fromHour: 5, toHour: 7 } }));
    expect(hit).toMatchObject({
      first: { time: '2026-09-29T05:00' },
      extreme: { time: '2026-09-29T05:00', value: 0.4 },
      hours: 2,
    });
  });

  it('ne dit rien quand tout le franchissement tombe hors de la plage', () => {
    // Le gel est de 4 h à 6 h ; la plage de jour ne le voit pas.
    expect(evaluate(rule({ hours: { fromHour: 7, toHour: 22 } }))).toEqual([]);
  });

  it('lit une plage qui passe minuit', () => {
    const points = [
      point('2026-09-28T21:00', { temperature: -1 }),
      point('2026-09-28T23:00', { temperature: -2 }),
      point('2026-09-29T02:00', { temperature: -3 }),
      point('2026-09-29T09:00', { temperature: -4 }),
    ];
    const [hit] = evaluateAlerts({
      rules: [rule({ threshold: 0, hours: { fromHour: 22, toHour: 7 } })],
      placeId: 'lyon',
      points,
      now: NOW,
    });
    expect(hit).toMatchObject({
      first: { time: '2026-09-28T23:00' },
      extreme: { time: '2026-09-29T02:00', value: -3 },
      hours: 2,
    });
  });

  it('garde la valeur absente à part : hors plage ou absente, jamais un zéro', () => {
    const hits = evaluateAlerts({
      rules: [rule({ comparator: 'lt', threshold: 1, hours: { fromHour: 5, toHour: 7 } })],
      placeId: 'lyon',
      points: [point('2026-09-29T05:00', { temperature: null })],
      now: NOW,
    });
    expect(hits).toEqual([]);
  });
});
