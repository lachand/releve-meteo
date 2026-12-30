import { describe, expect, it } from 'vitest';
import { buildHourlyTimeline, hourlyPoint } from '../../tests/factories';
import type { AlertPoint } from './alerts';
import type { EnsembleHourly } from './ensemble';
import {
  NO_SLOT_THRESHOLDS,
  SLOTS,
  findSlots,
  hasWeatherThreshold,
  readSlotThresholds,
  slotAgreement,
} from './slots';
import type { Slot } from './slots';
import { localIsoFromUtc } from './time';
import type { LocalIsoHour, ModelId, SlotThresholds } from './types';

// Lundi 28 septembre 2026, 0 h locale : l'index 0 est minuit, l'heure courante est l'index 10 (10 h).
const TIMELINE = buildHourlyTimeline('2026-09-28T00:00', 120);
const NOW_INDEX = 10;

interface Hour {
  readonly rain?: number | null;
  readonly snow?: number | null;
  readonly code?: number | null;
  readonly gust?: number | null;
  readonly temperature?: number | null;
  readonly model?: ModelId;
  readonly filledFrom?: AlertPoint['filledFrom'];
}

/** Points de la timeline ; `hour(i)` surcharge l'index i (defaut : sec, 10 km/h de rafales, 14 °C, AROME). */
function pointsOf(
  hour: (index: number) => Hour = () => ({}),
  timeline: readonly LocalIsoHour[] = TIMELINE,
): AlertPoint[] {
  return timeline.map((time, index) => {
    const over = hour(index);
    return {
      ...hourlyPoint(time, {
        precipitation: 'rain' in over ? (over.rain ?? null) : 0,
        snowfall: 'snow' in over ? (over.snow ?? null) : 0,
        weatherCode: 'code' in over ? (over.code ?? null) : 1,
        windGust: 'gust' in over ? (over.gust ?? null) : 10,
        temperature: 'temperature' in over ? (over.temperature ?? null) : 14,
      }),
      model: over.model ?? 'arome',
      ...(over.filledFrom === undefined ? {} : { filledFrom: over.filledFrom }),
    };
  });
}

function limits(over: Partial<SlotThresholds>): SlotThresholds {
  return { ...NO_SLOT_THRESHOLDS, ...over };
}

function readySlots(
  points: readonly (AlertPoint | null)[],
  thresholds: SlotThresholds,
  nowIndex = NOW_INDEX,
): readonly Slot[] {
  const result = findSlots({ points, nowIndex, thresholds });
  if (result.status !== 'ready') {
    throw new Error(`recherche non prete : ${result.status}`);
  }
  return result.slots;
}

describe('readSlotThresholds', () => {
  it('lit ce qui n est pas un objet comme « aucun seuil »', () => {
    for (const value of [undefined, null, 4, 'texte', [1, 2], true]) {
      expect(readSlotThresholds(value)).toEqual(NO_SLOT_THRESHOLDS);
    }
  });

  it('garde des seuils complets et valides', () => {
    expect(
      readSlotThresholds({
        rainMaxMm: 0.2,
        gustMaxKmh: 40,
        tempMinC: 8,
        tempMaxC: 22,
        hours: { fromHour: 9, toHour: 18 },
      }),
    ).toEqual({
      rainMaxMm: 0.2,
      gustMaxKmh: 40,
      tempMinC: 8,
      tempMaxC: 22,
      hours: { fromHour: 9, toHour: 18 },
    });
  });

  it('ecarte un seuil qui n est pas un nombre fini ou qui sort de ses bornes, sans toucher aux autres', () => {
    const read = readSlotThresholds({
      rainMaxMm: -1,
      gustMaxKmh: 301,
      tempMinC: Number.NaN,
      tempMaxC: '20',
      hours: { fromHour: 9, toHour: 18 },
    });
    expect(read).toEqual({ ...NO_SLOT_THRESHOLDS, hours: { fromHour: 9, toHour: 18 } });
    expect(readSlotThresholds({ rainMaxMm: 51 }).rainMaxMm).toBeNull();
    expect(readSlotThresholds({ rainMaxMm: Number.POSITIVE_INFINITY }).rainMaxMm).toBeNull();
    expect(readSlotThresholds({ tempMinC: -61 }).tempMinC).toBeNull();
    expect(readSlotThresholds({ tempMaxC: 61 }).tempMaxC).toBeNull();
  });

  it('accepte les bornes extremes et zero (aucune pluie, aucun vent)', () => {
    expect(readSlotThresholds({ rainMaxMm: 0, gustMaxKmh: 0 })).toMatchObject({
      rainMaxMm: 0,
      gustMaxKmh: 0,
    });
    expect(readSlotThresholds({ rainMaxMm: 50, gustMaxKmh: 300 })).toMatchObject({
      rainMaxMm: 50,
      gustMaxKmh: 300,
    });
    expect(readSlotThresholds({ tempMinC: -60, tempMaxC: 60 })).toMatchObject({
      tempMinC: -60,
      tempMaxC: 60,
    });
  });

  it('arrondit le bruit des conversions (noeuds) et ne rend jamais un zero negatif', () => {
    const read = readSlotThresholds({
      rainMaxMm: 0.2549,
      gustMaxKmh: 46.304,
      tempMinC: -0.04,
      tempMaxC: 21.96,
    });
    expect(read).toMatchObject({ rainMaxMm: 0.25, gustMaxKmh: 46.3, tempMaxC: 22 });
    expect(Object.is(read.tempMinC, 0)).toBe(true);
  });

  it('ecarte les deux bornes de temperature quand le minimum depasse le maximum', () => {
    expect(readSlotThresholds({ tempMinC: 20, tempMaxC: 10, rainMaxMm: 1 })).toEqual({
      ...NO_SLOT_THRESHOLDS,
      rainMaxMm: 1,
    });
    // Un minimum egal au maximum dit une temperature exacte : c'est une plage, pas une erreur.
    expect(readSlotThresholds({ tempMinC: 10, tempMaxC: 10 })).toMatchObject({
      tempMinC: 10,
      tempMaxC: 10,
    });
  });

  it('ecarte une plage d heures illisible ou trop courte pour un creneau', () => {
    const hours = (value: unknown) => readSlotThresholds({ hours: value }).hours;
    expect(hours({ fromHour: 8, toHour: 8 })).toBeNull();
    expect(hours({ fromHour: 8.5, toHour: 10 })).toBeNull();
    expect(hours({ fromHour: -1, toHour: 10 })).toBeNull();
    expect(hours({ fromHour: 8, toHour: 24 })).toBeNull();
    expect(hours('9 a 18')).toBeNull();
    // Une heure seule ne fait pas un creneau de SLOTS.minHours heures.
    expect(hours({ fromHour: 8, toHour: 9 })).toBeNull();
    expect(hours({ fromHour: 23, toHour: 0 })).toBeNull();
    expect(hours({ fromHour: 8, toHour: 10 })).toEqual({ fromHour: 8, toHour: 10 });
    // Une plage qui passe minuit garde sa duree reelle : 22 h a minuit fait deux heures, 22 h a 6 h huit.
    expect(hours({ fromHour: 22, toHour: 0 })).toEqual({ fromHour: 22, toHour: 0 });
    expect(hours({ fromHour: 22, toHour: 6 })).toEqual({ fromHour: 22, toHour: 6 });
  });
});

describe('hasWeatherThreshold', () => {
  it('demande au moins un seuil de pluie, de rafales ou de temperature', () => {
    expect(hasWeatherThreshold(NO_SLOT_THRESHOLDS)).toBe(false);
    expect(hasWeatherThreshold(limits({ hours: { fromHour: 9, toHour: 18 } }))).toBe(false);
    expect(hasWeatherThreshold(limits({ rainMaxMm: 0 }))).toBe(true);
    expect(hasWeatherThreshold(limits({ gustMaxKmh: 0 }))).toBe(true);
    expect(hasWeatherThreshold(limits({ tempMinC: 0 }))).toBe(true);
    expect(hasWeatherThreshold(limits({ tempMaxC: 0 }))).toBe(true);
  });
});

describe('findSlots : ce qui empeche de chercher', () => {
  it('ne cherche rien sans seuil meteo, meme avec des heures', () => {
    const result = findSlots({
      points: pointsOf(),
      nowIndex: NOW_INDEX,
      thresholds: limits({ hours: { fromHour: 9, toHour: 18 } }),
    });
    expect(result).toEqual({ status: 'unset' });
  });

  it('dit « indisponible » sans heure courante ou sans prevision', () => {
    expect(
      findSlots({ points: pointsOf(), nowIndex: -1, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toEqual({ status: 'unavailable' });
    expect(
      findSlots({
        points: TIMELINE.map(() => null),
        nowIndex: NOW_INDEX,
        thresholds: limits({ rainMaxMm: 0.2 }),
      }),
    ).toEqual({ status: 'unavailable' });
  });
});

describe('findSlots : la fenetre et la duree', () => {
  it('commence a l heure qui suit maintenant et s arrete 72 heures plus tard', () => {
    const slots = readySlots(pointsOf(), limits({ rainMaxMm: 0.2 }));
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      startIndex: NOW_INDEX + 1,
      endIndex: NOW_INDEX + 72,
      start: TIMELINE[NOW_INDEX + 1],
      hours: 72,
    });
    // Le creneau finit a l'heure qui suit la derniere heure utilisable.
    expect(slots[0]?.end).toBe(TIMELINE[NOW_INDEX + 73]);
    expect(slots[0]?.last).toBe(TIMELINE[NOW_INDEX + 72]);
    expect(slots[0]?.times).toHaveLength(72);
  });

  it('s arrete a la fin de la cascade quand elle couvre moins de 72 heures', () => {
    const points = pointsOf().map((point, index) => (index > NOW_INDEX + 20 ? null : point));
    const slots = readySlots(points, limits({ rainMaxMm: 0.2 }));
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({ startIndex: NOW_INDEX + 1, endIndex: NOW_INDEX + 20 });
  });

  it('dit combien d heures ont ete verifiees : 72, ou moins quand la cascade s arrete avant', () => {
    const thresholds = limits({ rainMaxMm: 0.2 });
    expect(findSlots({ points: pointsOf(), nowIndex: NOW_INDEX, thresholds })).toMatchObject({
      status: 'ready',
      horizonHours: 72,
    });
    const short = pointsOf().map((point, index) => (index > NOW_INDEX + 20 ? null : point));
    expect(findSlots({ points: short, nowIndex: NOW_INDEX, thresholds })).toMatchObject({
      status: 'ready',
      horizonHours: 20,
    });
  });

  it('ne compte pas l heure courante', () => {
    const slots = readySlots(
      pointsOf((index) => ({ rain: index === NOW_INDEX ? 5 : 0 })),
      limits({ rainMaxMm: 0.2 }),
    );
    expect(slots[0]?.startIndex).toBe(NOW_INDEX + 1);
  });

  it('ne rend aucun creneau quand rien ne respecte les seuils', () => {
    expect(
      readySlots(
        pointsOf(() => ({ rain: 3 })),
        limits({ rainMaxMm: 0.2 }),
      ),
    ).toEqual([]);
  });

  it('exige SLOTS.minHours heures de suite : une heure seule n est pas un creneau', () => {
    expect(SLOTS.minHours).toBe(2);
    const wet = (index: number): Hour => ({ rain: index === 20 || index === 22 ? 0 : 3 });
    // Heures 20 et 22 seches, mais separees par la 21 : deux fois une heure.
    expect(readySlots(pointsOf(wet), limits({ rainMaxMm: 0.2 }))).toEqual([]);
    const pair = readySlots(
      pointsOf((index) => ({ rain: index === 20 || index === 21 ? 0 : 3 })),
      limits({ rainMaxMm: 0.2 }),
    );
    expect(pair).toHaveLength(1);
    expect(pair[0]).toMatchObject({ startIndex: 20, endIndex: 21, hours: 2 });
  });

  it('liste plusieurs creneaux dans l ordre du temps', () => {
    const slots = readySlots(
      pointsOf((index) => ({ rain: index >= 30 && index < 34 ? 2 : 0 })),
      limits({ rainMaxMm: 0.2 }),
    );
    expect(slots.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 29],
      [34, NOW_INDEX + 72],
    ]);
  });
});

describe('findSlots : les seuils', () => {
  it('compare la pluie, avec la borne comprise', () => {
    const rain = (index: number): Hour => ({ rain: index === 20 ? 0.3 : index === 21 ? 0.2 : 0 });
    const slots = readySlots(pointsOf(rain), limits({ rainMaxMm: 0.2 }));
    // 0,3 mm coupe ; 0,2 mm (le seuil) passe.
    expect(slots.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 19],
      [21, NOW_INDEX + 72],
    ]);
  });

  it('accepte « aucune pluie » (seuil a zero) et refuse la moindre goutte', () => {
    const slots = readySlots(
      pointsOf((index) => ({ rain: index === 30 ? 0.1 : 0 })),
      limits({ rainMaxMm: 0 }),
    );
    expect(slots.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 29],
      [31, NOW_INDEX + 72],
    ]);
  });

  it('compare les rafales, avec la borne comprise', () => {
    const slots = readySlots(
      pointsOf((index) => ({ gust: index === 20 ? 41 : index === 21 ? 40 : 10 })),
      limits({ gustMaxKmh: 40 }),
    );
    expect(slots.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 19],
      [21, NOW_INDEX + 72],
    ]);
  });

  it('compare la temperature a un minimum, un maximum ou une plage, bornes comprises', () => {
    const temperature = (index: number): Hour => ({
      temperature:
        index === 20 ? 7.9 : index === 21 ? 8 : index === 30 ? 22 : index === 31 ? 22.1 : 15,
    });
    const both = readySlots(pointsOf(temperature), limits({ tempMinC: 8, tempMaxC: 22 }));
    expect(both.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 19],
      [21, 30],
      [32, NOW_INDEX + 72],
    ]);
    const onlyMin = readySlots(pointsOf(temperature), limits({ tempMinC: 8 }));
    expect(onlyMin.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 19],
      [21, NOW_INDEX + 72],
    ]);
    const onlyMax = readySlots(pointsOf(temperature), limits({ tempMaxC: 22 }));
    expect(onlyMax.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 30],
      [32, NOW_INDEX + 72],
    ]);
  });

  it('exige tous les seuils a la fois', () => {
    const slots = readySlots(
      pointsOf((index) => ({
        rain: index === 20 ? 1 : 0,
        gust: index === 25 ? 80 : 10,
        temperature: index === 30 ? 2 : 14,
      })),
      limits({ rainMaxMm: 0.2, gustMaxKmh: 40, tempMinC: 5 }),
    );
    expect(slots.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 19],
      [21, 24],
      [26, 29],
      [31, NOW_INDEX + 72],
    ]);
  });

  it('ne compte jamais une valeur absente comme bonne : elle coupe le creneau', () => {
    const rainMissing = readySlots(
      pointsOf((index) => ({ rain: index === 20 ? null : 0 })),
      limits({ rainMaxMm: 0.2 }),
    );
    expect(rainMissing.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 19],
      [21, NOW_INDEX + 72],
    ]);
    const gustMissing = readySlots(
      pointsOf((index) => ({ gust: index === 20 ? null : 10 })),
      limits({ gustMaxKmh: 40 }),
    );
    expect(gustMissing).toHaveLength(2);
    const temperatureMissing = readySlots(
      pointsOf((index) => ({ temperature: index === 20 ? null : 14 })),
      limits({ tempMinC: 0 }),
    );
    expect(temperatureMissing).toHaveLength(2);
    const temperatureMissingMax = readySlots(
      pointsOf((index) => ({ temperature: index === 20 ? null : 14 })),
      limits({ tempMaxC: 30 }),
    );
    expect(temperatureMissingMax).toHaveLength(2);
  });

  it('ignore une grandeur sans seuil, meme absente', () => {
    const slots = readySlots(
      pointsOf(() => ({ gust: null, temperature: null })),
      limits({ rainMaxMm: 0.2 }),
    );
    expect(slots).toHaveLength(1);
    expect(slots[0]?.hours).toBe(72);
  });

  it('coupe le creneau quand la prevision n a plus de point', () => {
    const points = pointsOf().map((point, index) => (index === 25 ? null : point));
    const slots = readySlots(points, limits({ rainMaxMm: 0.2 }));
    expect(slots.map((slot) => [slot.startIndex, slot.endIndex])).toEqual([
      [NOW_INDEX + 1, 24],
      [26, NOW_INDEX + 72],
    ]);
  });
});

describe('findSlots : la plage d heures', () => {
  it('ne garde que les heures de la plage, bornes : debut compris, fin exclue', () => {
    const slots = readySlots(
      pointsOf(),
      limits({ rainMaxMm: 0.2, hours: { fromHour: 9, toHour: 18 } }),
    );
    // Aujourd'hui, la plage de 9 h a 18 h est entamee a 11 h (l'heure qui suit maintenant) ; ensuite un
    // creneau par jour, le dernier coupe a 10 h le 1er octobre : la fenetre s'arrete 72 heures apres 10 h.
    expect(slots.map((slot) => [slot.start, slot.end, slot.hours])).toEqual([
      ['2026-09-28T11:00', '2026-09-28T18:00', 7],
      ['2026-09-29T09:00', '2026-09-29T18:00', 9],
      ['2026-09-30T09:00', '2026-09-30T18:00', 9],
      ['2026-10-01T09:00', '2026-10-01T11:00', 2],
    ]);
  });

  it('garde une plage qui passe minuit en un seul creneau', () => {
    const slots = readySlots(
      pointsOf(),
      limits({ rainMaxMm: 0.2, hours: { fromHour: 22, toHour: 6 } }),
    );
    expect(slots[0]).toMatchObject({
      start: '2026-09-28T22:00',
      end: '2026-09-29T06:00',
      hours: 8,
    });
    expect(slots[1]).toMatchObject({ start: '2026-09-29T22:00', hours: 8 });
  });

  it('coupe un creneau aux bornes de la plage meme quand le temps est beau', () => {
    const slots = readySlots(
      pointsOf((index) => ({ rain: index === 33 ? 4 : 0 })),
      limits({ rainMaxMm: 0.2, hours: { fromHour: 9, toHour: 18 } }),
    );
    // Le 29 a 9 h = index 33 : la pluie de cette heure la retire, le creneau commence a 10 h.
    expect(slots[1]).toMatchObject({ start: '2026-09-29T10:00', hours: 8 });
  });
});

describe('findSlots : le modele de chaque creneau', () => {
  it('nomme un seul modele quand il ne change pas', () => {
    const slots = readySlots(pointsOf(), limits({ rainMaxMm: 0.2 }));
    expect(slots[0]?.segments).toEqual([
      { model: 'arome', start: TIMELINE[NOW_INDEX + 1], hours: 72 },
    ]);
    expect(slots[0]?.filledBy).toEqual([]);
  });

  it('montre la bascule de modele a l heure ou elle a lieu', () => {
    const slots = readySlots(
      pointsOf((index) => ({ model: index < 30 ? 'arome' : index < 50 ? 'icon_d2' : 'arpege' })),
      limits({ rainMaxMm: 0.2 }),
    );
    expect(slots[0]?.segments).toEqual([
      { model: 'arome', start: TIMELINE[NOW_INDEX + 1], hours: 19 },
      { model: 'icon_d2', start: TIMELINE[30], hours: 20 },
      { model: 'arpege', start: TIMELINE[50], hours: NOW_INDEX + 72 - 49 },
    ]);
  });

  it('nomme le modele qui a complete une grandeur testee, pas les autres', () => {
    const slots = readySlots(
      pointsOf((index) =>
        index >= 20 && index < 24
          ? { filledFrom: { precipitation: 'icon_d2', windGust: 'arpege', temperature: 'gfs' } }
          : {},
      ),
      limits({ rainMaxMm: 0.2, tempMinC: 0 }),
    );
    // Les rafales n'ont pas de seuil : le modele qui les complete n'est pas cite.
    expect(slots[0]?.filledBy).toEqual(['icon_d2', 'gfs']);
  });

  it('cite une seule fois un modele qui complete plusieurs heures ou plusieurs grandeurs', () => {
    const slots = readySlots(
      pointsOf((index) =>
        index >= 20 && index < 24
          ? { filledFrom: { precipitation: 'icon_d2', windGust: 'icon_d2' } }
          : {},
      ),
      limits({ rainMaxMm: 0.2, gustMaxKmh: 40 }),
    );
    expect(slots[0]?.filledBy).toEqual(['icon_d2']);
  });
});

describe('findSlots : les valeurs du creneau', () => {
  it('donne les extremes des seules grandeurs qui ont un seuil', () => {
    const slots = readySlots(
      pointsOf((index) => ({
        rain: index % 3 === 0 ? 0.1 : 0,
        gust: 10 + (index % 7),
        temperature: 10 + (index % 5),
      })),
      limits({ rainMaxMm: 0.2, tempMinC: 5 }),
    );
    expect(slots[0]?.values).toEqual({
      rainMaxMm: 0.1,
      rainPhase: 'rain',
      gustMaxKmh: null,
      tempMinC: 10,
      tempMaxC: 14,
    });
    const withGust = readySlots(
      pointsOf((index) => ({ gust: 10 + (index % 7) })),
      limits({ gustMaxKmh: 40, tempMaxC: 30 }),
    );
    expect(withGust[0]?.values).toEqual({
      rainMaxMm: null,
      rainPhase: null,
      gustMaxKmh: 16,
      tempMinC: 14,
      tempMaxC: 14,
    });
  });
});

describe('findSlots : ce qui tombe pendant le creneau', () => {
  const phaseOf = (hour: (index: number) => Hour): Slot['values']['rainPhase'] | undefined =>
    readySlots(pointsOf(hour), limits({ rainMaxMm: 0.5 }))[0]?.values.rainPhase;

  it('dit sec, pluie ou neige d apres ce que le modele annonce sur les heures du creneau', () => {
    expect(phaseOf(() => ({ rain: 0 }))).toBe('dry');
    expect(phaseOf(() => ({ rain: 0.3, snow: 0, code: 61 }))).toBe('rain');
    // 0,3 mm d'eau pour 0,21 cm de neige : toute l'eau est tombee en neige (0,7 cm par mm).
    expect(phaseOf(() => ({ rain: 0.3, snow: 0.21, code: 71 }))).toBe('snow');
  });

  it('dit melange des qu un creneau compte des heures de pluie et des heures de neige', () => {
    expect(
      phaseOf((index) =>
        index % 2 === 0 ? { rain: 0.3, snow: 0, code: 61 } : { rain: 0.3, snow: 0.21, code: 71 },
      ),
    ).toBe('mixed');
  });

  it('dit inconnue quand une heure mouillee ne dit pas ce qui tombe, jamais pluie', () => {
    expect(phaseOf(() => ({ rain: 0.3, snow: null, code: null }))).toBe('unknown');
  });

  it('ne dit rien de ce qui tombe quand la pluie n a pas de seuil', () => {
    const slots = readySlots(pointsOf(), limits({ gustMaxKmh: 40 }));
    expect(slots[0]?.values.rainPhase).toBeNull();
  });
});

describe('findSlots : changements d heure', () => {
  // Le 29 mars 2026, la nuit n'a que 23 heures : 01 h puis 03 h. L'index d'une timeline vaut une heure reelle.
  const SPRING_START = Date.UTC(2026, 2, 28, 21, 0); // 28 mars 22 h locale (UTC+1)
  const spring = Array.from({ length: 100 }, (_, i) =>
    localIsoFromUtc(SPRING_START + i * 3_600_000),
  );

  it('compte les heures reelles et dit l heure qui suit apres le saut de 2 h a 3 h', () => {
    expect(spring[3]).toBe('2026-03-29T01:00');
    expect(spring[4]).toBe('2026-03-29T03:00');
    const points = pointsOf((index) => ({ rain: index === 4 ? 2 : 0 }), spring);
    const slots = readySlots(points, limits({ rainMaxMm: 0.2 }), 0);
    // Index 1 a 3 (23 h, 0 h, 1 h) : trois heures reelles ; l'heure qui suit 01 h est 03 h.
    expect(slots[0]).toMatchObject({
      start: '2026-03-28T23:00',
      end: '2026-03-29T03:00',
      hours: 3,
    });
  });

  it('compte 25 heures reelles pour la nuit ou l heure est repetee', () => {
    const autumnStart = Date.UTC(2026, 9, 24, 21, 0); // 24 octobre 23 h locale (UTC+2)
    const autumn = Array.from({ length: 100 }, (_, i) =>
      localIsoFromUtc(autumnStart + i * 3_600_000),
    );
    const points = pointsOf(() => ({}), autumn);
    const slots = readySlots(
      points,
      limits({ rainMaxMm: 0.2, hours: { fromHour: 0, toHour: 6 } }),
      0,
    );
    // De minuit a 6 h le 25 octobre : 7 heures reelles (l'heure de 2 h a 3 h est vecue deux fois).
    expect(slots[0]).toMatchObject({ start: '2026-10-25T00:00', hours: 7 });
  });
});

describe('slotAgreement', () => {
  const SLOT_TIMES = TIMELINE.slice(20, 24);
  const slot: Slot = {
    startIndex: 20,
    endIndex: 23,
    start: SLOT_TIMES[0] ?? '',
    last: SLOT_TIMES[3] ?? '',
    end: TIMELINE[24] ?? '',
    hours: 4,
    times: SLOT_TIMES,
    segments: [{ model: 'arome', start: SLOT_TIMES[0] ?? '', hours: 4 }],
    filledBy: [],
    values: { rainMaxMm: null, rainPhase: null, gustMaxKmh: null, tempMinC: null, tempMaxC: null },
  };

  /** Un ensemble de `count` membres sur toute la timeline ; `value` surcharge (membre, heure) par variable. */
  function ensembleOf(
    count: number,
    value: (
      member: number,
      index: number,
    ) => { rain?: number | null; gust?: number | null; temperature?: number | null } = () => ({}),
    withGust = true,
  ): EnsembleHourly {
    const members = Array.from({ length: count }, (_, member) => member);
    const column = (field: 'rain' | 'gust' | 'temperature', fallback: number) =>
      members.map((member) =>
        TIMELINE.map((_, index) => {
          const over = value(member, index);
          return field in over ? (over[field] ?? null) : fallback;
        }),
      );
    return {
      timeline: TIMELINE,
      temperature: column('temperature', 14),
      precipitation: column('rain', 0),
      windGust: withGust ? column('gust', 10) : [],
    };
  }

  it('compte les membres qui respectent les seuils a chaque heure du creneau', () => {
    const ensemble = ensembleOf(12, (member, index) => ({
      rain: member < 3 && index === 22 ? 1.5 : 0,
    }));
    expect(slotAgreement({ ensemble, slot, thresholds: limits({ rainMaxMm: 0.2 }) })).toEqual({
      agree: 9,
      members: 12,
      total: 12,
    });
  });

  it('compte un membre en desaccord des qu une seule heure franchit un seuil', () => {
    const ensemble = ensembleOf(10, (member, index) => ({
      rain: member === 0 && index === 23 ? 1 : 0,
      gust: member === 1 && index === 20 ? 90 : 10,
      temperature: member === 2 && index === 21 ? -3 : 14,
    }));
    const thresholds = limits({ rainMaxMm: 0.2, gustMaxKmh: 40, tempMinC: 0, tempMaxC: 30 });
    expect(slotAgreement({ ensemble, slot, thresholds })).toEqual({
      agree: 7,
      members: 10,
      total: 10,
    });
    // Une heure hors du creneau ne compte pas.
    const outside = ensembleOf(10, (member, index) => ({
      rain: member === 0 && index === 24 ? 5 : 0,
    }));
    expect(
      slotAgreement({ ensemble: outside, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toMatchObject({ agree: 10 });
  });

  it('applique les bornes hautes de temperature et les bornes comprises', () => {
    const ensemble = ensembleOf(10, (member) => ({
      temperature: member === 0 ? 30.1 : member === 1 ? 30 : 14,
      rain: member === 2 ? 0.2 : 0,
      gust: member === 3 ? 40 : 10,
    }));
    const thresholds = limits({ rainMaxMm: 0.2, gustMaxKmh: 40, tempMaxC: 30 });
    expect(slotAgreement({ ensemble, slot, thresholds })).toMatchObject({ agree: 9, members: 10 });
  });

  it('ecarte un membre dont une valeur manque et qui ne franchit rien : il pourrait dire oui ou non', () => {
    const ensemble = ensembleOf(14, (member, index) => ({
      rain: member < 2 && index === 21 ? null : 0,
    }));
    expect(slotAgreement({ ensemble, slot, thresholds: limits({ rainMaxMm: 0.2 }) })).toEqual({
      agree: 12,
      members: 12,
      total: 14,
    });
  });

  it('compte en desaccord un membre qui franchit un seuil meme s il lui manque une valeur ailleurs', () => {
    const ensemble = ensembleOf(11, (member, index) => ({
      rain: member === 0 ? (index === 20 ? 3 : index === 22 ? null : 0) : 0,
    }));
    expect(slotAgreement({ ensemble, slot, thresholds: limits({ rainMaxMm: 0.2 }) })).toEqual({
      agree: 10,
      members: 11,
      total: 11,
    });
  });

  it('ignore une grandeur sans seuil, meme absente chez les membres', () => {
    const ensemble = ensembleOf(10, () => ({ gust: null, temperature: null }));
    expect(slotAgreement({ ensemble, slot, thresholds: limits({ rainMaxMm: 0.2 }) })).toEqual({
      agree: 10,
      members: 10,
      total: 10,
    });
  });

  it('ne donne pas de part sous SLOTS.minMembers membres comptes', () => {
    expect(SLOTS.minMembers).toBe(10);
    const few = ensembleOf(9);
    expect(
      slotAgreement({ ensemble: few, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toBeNull();
    const mostlyMissing = ensembleOf(14, (member) => ({ rain: member < 5 ? null : 0 }));
    expect(
      slotAgreement({ ensemble: mostlyMissing, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toBeNull();
  });

  it('ne donne rien sans ensemble', () => {
    expect(
      slotAgreement({ ensemble: null, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toBeNull();
  });

  it('ne donne rien quand l ensemble n a pas les rafales demandees', () => {
    const ensemble = ensembleOf(12, () => ({}), false);
    expect(slotAgreement({ ensemble, slot, thresholds: limits({ gustMaxKmh: 40 }) })).toBeNull();
    // Sans seuil de rafales, leur absence ne gene pas.
    expect(slotAgreement({ ensemble, slot, thresholds: limits({ rainMaxMm: 0.2 }) })).toMatchObject(
      {
        agree: 12,
      },
    );
  });

  it('ne donne rien quand une heure du creneau n est pas dans la prevision de l ensemble', () => {
    const shifted: EnsembleHourly = {
      ...ensembleOf(12),
      timeline: TIMELINE.map((time, index) => (index === 22 ? '2030-01-01T00:00' : time)),
    };
    expect(
      slotAgreement({ ensemble: shifted, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toBeNull();
  });

  it('ne donne rien quand l ensemble a deux fois l etiquette d une heure du creneau (heure repetee)', () => {
    const base = ensembleOf(12);
    const duplicated: EnsembleHourly = {
      ...base,
      timeline: base.timeline.map((time, index) => (index === 40 ? (TIMELINE[22] ?? '') : time)),
    };
    expect(
      slotAgreement({ ensemble: duplicated, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toBeNull();
  });

  it('ne donne rien pour un creneau qui contient deux fois la meme heure murale', () => {
    const repeated: Slot = { ...slot, times: [...SLOT_TIMES.slice(0, 3), SLOT_TIMES[2] ?? ''] };
    expect(
      slotAgreement({
        ensemble: ensembleOf(12),
        slot: repeated,
        thresholds: limits({ rainMaxMm: 0.2 }),
      }),
    ).toBeNull();
  });

  it('retrouve les heures du creneau par leur etiquette, meme quand l ensemble commence ailleurs', () => {
    const base = ensembleOf(12, (member, index) => ({
      rain: member === 0 && index === 22 ? 2 : 0,
    }));
    const offset = 5;
    const shifted: EnsembleHourly = {
      timeline: base.timeline.slice(offset),
      temperature: base.temperature.map((row) => row.slice(offset)),
      precipitation: base.precipitation.map((row) => row.slice(offset)),
      windGust: base.windGust.map((row) => row.slice(offset)),
    };
    expect(
      slotAgreement({ ensemble: shifted, slot, thresholds: limits({ rainMaxMm: 0.2 }) }),
    ).toEqual({ agree: 11, members: 12, total: 12 });
  });

  it('prend pour total le plus grand nombre de membres des series', () => {
    const base = ensembleOf(12);
    const uneven: EnsembleHourly = { ...base, temperature: base.temperature.slice(0, 11) };
    expect(slotAgreement({ ensemble: uneven, slot, thresholds: limits({ tempMinC: 0 }) })).toEqual({
      agree: 11,
      members: 11,
      total: 12,
    });
  });
});
