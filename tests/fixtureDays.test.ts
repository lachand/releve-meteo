import { describe, expect, it } from 'vitest';
import { DAY_MS, FIXTURE_DAY, daysSinceFixture, parisDate } from './e2e/fixtureDays';

/** Le decompte d'avant : en jours UTC. Garde ici pour montrer ce qu'il se trompait. */
const utcDays = (nowMs: number) => Math.floor((nowMs - FIXTURE_DAY) / DAY_MS);

describe('daysSinceFixture', () => {
  it('vaut 0 le jour des reponses enregistrees, à toute heure de ce jour à Paris', () => {
    expect(daysSinceFixture(Date.parse('2026-09-28T00:30:00Z'))).toBe(0);
    expect(daysSinceFixture(Date.parse('2026-09-28T12:00:00Z'))).toBe(0);
    // 21 h 59 UTC en été = 23 h 59 à Paris : encore le 28.
    expect(daysSinceFixture(Date.parse('2026-09-28T21:59:59Z'))).toBe(0);
  });

  it('passe au jour suivant à minuit de Paris, pas à minuit UTC (hiver : 23 h UTC)', () => {
    expect(daysSinceFixture(Date.parse('2026-12-12T22:59:59Z'))).toBe(75);
    expect(daysSinceFixture(Date.parse('2026-12-12T23:00:00Z'))).toBe(76);
    expect(daysSinceFixture(Date.parse('2026-12-12T23:59:59Z'))).toBe(76);
    expect(daysSinceFixture(Date.parse('2026-12-13T00:00:00Z'))).toBe(76);
    expect(daysSinceFixture(Date.parse('2026-12-13T22:59:59Z'))).toBe(76);
  });

  it('passe au jour suivant à minuit de Paris, pas à minuit UTC (été : 22 h UTC)', () => {
    expect(daysSinceFixture(Date.parse('2026-07-14T21:59:59Z'))).toBe(-76);
    expect(daysSinceFixture(Date.parse('2026-07-14T22:00:00Z'))).toBe(-75);
  });

  it('se trompait d’un jour en comptant en jours UTC, une heure par jour', () => {
    const justAfterParisMidnight = Date.parse('2026-12-12T23:30:00Z');
    expect(parisDate(justAfterParisMidnight)).toBe('2026-12-13');
    expect(utcDays(justAfterParisMidnight)).toBe(75);
    expect(daysSinceFixture(justAfterParisMidnight)).toBe(76);
  });

  it('suit les changements d’heure sans sauter ni répéter un jour', () => {
    // Passage à l'heure d'hiver : dimanche 25 octobre 2026 (3 h -> 2 h à Paris).
    expect(daysSinceFixture(Date.parse('2026-10-24T21:59:59Z'))).toBe(26);
    expect(daysSinceFixture(Date.parse('2026-10-24T22:00:00Z'))).toBe(27);
    expect(daysSinceFixture(Date.parse('2026-10-25T22:59:59Z'))).toBe(27);
    expect(daysSinceFixture(Date.parse('2026-10-25T23:00:00Z'))).toBe(28);
  });
});
