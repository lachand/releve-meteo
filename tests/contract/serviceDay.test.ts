import { describe, expect, it } from 'vitest';
import { localIsoFromUtc } from '../../src/domain/time';
import { serviceToday } from './serviceDay';

/*
 * Le jour que les services connaissent est celui de l'horloge UTC. Entre minuit a Paris et minuit UTC
 * (une heure l'hiver, deux l'ete), la date de Paris est deja celle de demain : y demander la fin d'une
 * periode a l'archive d'Open-Meteo est refuse (HTTP 400), et le controle de contrat rougit pour rien.
 */

const parisDay = (utcMs: number): string => localIsoFromUtc(utcMs).slice(0, 10);

describe('serviceToday', () => {
  it('donne la date UTC, pas celle de Paris, apres minuit a Paris (hiver)', () => {
    const ms = Date.UTC(2026, 11, 28, 23, 30);
    // Le piege : a 23 h 30 UTC, il est 0 h 30 le lendemain a Paris.
    expect(parisDay(ms)).toBe('2026-12-29');
    expect(serviceToday(ms)).toBe('2026-12-28');
  });

  it('donne la date UTC apres minuit a Paris, deux heures plus tot l\u2019ete', () => {
    const ms = Date.UTC(2026, 6, 14, 22, 30);
    expect(parisDay(ms)).toBe('2026-07-15');
    expect(serviceToday(ms)).toBe('2026-07-14');
  });

  it('passe a la date suivante a minuit UTC, a la minute', () => {
    expect(serviceToday(Date.UTC(2026, 11, 28, 23, 59))).toBe('2026-12-28');
    expect(serviceToday(Date.UTC(2026, 11, 29, 0, 0))).toBe('2026-12-29');
  });

  it('tient a la fin d\u2019une annee, quand Paris est deja dans la suivante', () => {
    const ms = Date.UTC(2026, 11, 31, 23, 30);
    expect(parisDay(ms)).toBe('2027-01-01');
    expect(serviceToday(ms)).toBe('2026-12-31');
  });

  it('s\u2019accorde avec Paris le reste de la journee', () => {
    const ms = Date.UTC(2026, 11, 28, 12, 0);
    expect(serviceToday(ms)).toBe(parisDay(ms));
  });
});
