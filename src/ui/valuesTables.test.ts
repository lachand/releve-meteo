import { describe, expect, it } from 'vitest';
import type { ComparisonHour } from '../domain/dayDigest';
import type { RainOutlookHour, TemperatureSpaghetti } from '../domain/ensemble';
import type { SolarOutlook } from '../domain/solarOutlook';
import { MISSING } from './format';
import {
  nowcastValues,
  placeComparisonValues,
  rainOutlookValues,
  reliabilityHistoryValues,
  solarValues,
  spaghettiValues,
} from './valuesTables';

/*
 * Les tableaux « Voir les valeurs » des graphiques qui n'en avaient pas : ce que le tracé dessine,
 * en chiffres, avec la provenance dans la légende. Une valeur absente reste « – », jamais 0.
 */

const NBSP = ' ';

describe('spaghettiValues', () => {
  const spaghetti: TemperatureSpaghetti = {
    times: ['2026-09-28T10:00', '2026-09-28T11:00', '2026-09-28T12:00'],
    members: [
      [14, 15, null],
      [16, null, null],
      [15, 17, null],
    ],
    median: [15, 16, null],
    p10: [14.2, 15.1, null],
    p90: [15.8, 16.9, null],
    widest: null,
  };

  it('donne, heure par heure, la médiane, les neuf membres sur dix et les extrêmes', () => {
    const data = spaghettiValues(spaghetti);
    expect(data.caption).toBe(
      'Température de l’ensemble ECMWF, heure par heure sur 3 heures (prévue) : médiane, neuf membres sur dix et extrêmes des 3 membres',
    );
    expect(data.columns).toEqual([
      'Heure',
      'Médiane',
      'Neuf membres sur dix, au moins',
      'Neuf membres sur dix, au plus',
      'Membre le plus froid',
      'Membre le plus chaud',
    ]);
    expect(data.rows[0]).toEqual({
      key: '2026-09-28T10:00',
      header: 'lundi 10h',
      cells: [`15,0${NBSP}°C`, `14,2${NBSP}°C`, `15,8${NBSP}°C`, `14,0${NBSP}°C`, `16,0${NBSP}°C`],
    });
    expect(data.rows[1]?.cells.slice(3)).toEqual([`15,0${NBSP}°C`, `17,0${NBSP}°C`]);
  });

  it('ecrit les temperatures negatives avec le vrai signe moins, et sans signe un zero arrondi', () => {
    const frozen: TemperatureSpaghetti = {
      times: ['2026-12-28T06:00'],
      members: [[-3.4], [-1.2], [-0.04]],
      median: [-1.2],
      p10: [-3.1],
      p90: [-0.04],
      widest: null,
    };
    expect(spaghettiValues(frozen).rows[0]?.cells).toEqual([
      `\u22121,2${NBSP}°C`,
      `\u22123,1${NBSP}°C`,
      `0,0${NBSP}°C`,
      `\u22123,4${NBSP}°C`,
      `0,0${NBSP}°C`,
    ]);
  });

  it('laisse un tiret pour une heure sans membre, jamais zéro', () => {
    const data = spaghettiValues(spaghetti);
    expect(data.rows[2]?.cells).toEqual([MISSING, MISSING, MISSING, MISSING, MISSING]);
  });
});

describe('rainOutlookValues', () => {
  const hours: readonly RainOutlookHour[] = [
    { time: '2026-09-28T10:00', probability: 0.3, median: 0.2, p90: 1.4, memberCount: 51 },
    { time: '2026-09-28T11:00', probability: 0, median: 0, p90: 0, memberCount: 51 },
    { time: '2026-09-28T12:00', probability: null, median: null, p90: null, memberCount: 0 },
  ];

  it('dit la part des membres qui annoncent de la pluie et les cumuls probables', () => {
    const data = rainOutlookValues(hours, 51);
    expect(data.caption).toBe(
      'Probabilité de pluie heure par heure sur 3 heures, ensemble ECMWF de 51 membres (prévue)',
    );
    expect(data.rows[0]?.cells).toEqual(['30 %', `0,2${NBSP}mm`, `1,4${NBSP}mm`]);
    // Zéro annoncé par les membres est une valeur : 0 %, pas un trou.
    expect(data.rows[1]?.cells).toEqual(['0 %', `0,0${NBSP}mm`, `0,0${NBSP}mm`]);
  });

  it('laisse un tiret pour une heure sans aucun membre', () => {
    expect(rainOutlookValues(hours, 51).rows[2]?.cells).toEqual([MISSING, MISSING, MISSING]);
  });
});

describe('solarValues', () => {
  const outlook: SolarOutlook = {
    hours: [
      { time: '2026-09-28T11:00', kw: 2.4 },
      { time: '2026-09-28T12:00', kw: null },
    ],
    days: [],
    models: ['arome'],
  };

  it('donne la puissance estimée heure par heure et dit que c’est une estimation', () => {
    const data = solarValues(outlook, 4.5);
    expect(data.caption).toBe(
      'Puissance solaire estimée heure par heure sur 48 heures, pour 4,5 kWc (estimation, pas une mesure)',
    );
    expect(data.columns).toEqual(['Heure', 'Puissance estimée']);
    expect(data.rows[0]).toEqual({
      key: '2026-09-28T11:00',
      header: 'lundi 11h',
      cells: [`2,4${NBSP}kW`],
    });
  });

  it('laisse un tiret pour une heure sans rayonnement connu, pas une barre à zéro', () => {
    expect(solarValues(outlook, 4.5).rows[1]?.cells).toEqual([MISSING]);
  });
});

describe('placeComparisonValues', () => {
  const hours = (model: ComparisonHour['model'], temperature: number | null): ComparisonHour[] => [
    { time: '2026-09-28T10:00', temperature, precipitation: 0, model },
    { time: '2026-09-28T11:00', temperature: null, precipitation: null, model },
  ];
  const first = { name: 'Lyon', hours: hours('arome', 14.2) };
  const second = { name: 'Brest', hours: hours('arpege', 11) };

  it('met les deux lieux côte à côte avec le modèle de chacun, en prévu', () => {
    const data = placeComparisonValues('temperature', first, second);
    expect(data.caption).toBe('Température, Lyon et Brest, 48 heures (prévue)');
    expect(data.columns).toEqual(['Heure', 'Lyon', 'Modèle de Lyon', 'Brest', 'Modèle de Brest']);
    expect(data.rows[0]?.cells).toEqual([`14,2${NBSP}°C`, 'AROME', `11,0${NBSP}°C`, 'ARPEGE']);
  });

  it('lit la pluie en millimètres, et un tiret pour une valeur absente', () => {
    const data = placeComparisonValues('rain', first, second);
    expect(data.caption).toBe('Pluie par heure, Lyon et Brest, 48 heures (prévue)');
    expect(data.rows[0]?.cells[0]).toBe(`0,0${NBSP}mm`);
    expect(data.rows[1]?.cells[0]).toBe(MISSING);
  });

  it('ne dit pas de modèle pour une heure que le second lieu n’a pas', () => {
    const lone = { name: 'Brest', hours: [] };
    expect(placeComparisonValues('temperature', first, lone).rows[0]?.cells).toEqual([
      `14,2${NBSP}°C`,
      'AROME',
      MISSING,
      MISSING,
    ]);
  });
});

describe('reliabilityHistoryValues', () => {
  it('donne l’erreur de chaque modèle chaque jour, un trou pour un jour sans assez de mesures', () => {
    const data = reliabilityHistoryValues([
      { model: 'arome', daily: [{ date: '2026-09-27', mae: 0.8, count: 24 }] },
      {
        model: 'gfs',
        daily: [
          { date: '2026-09-26', mae: 1.9, count: 24 },
          { date: '2026-09-27', mae: 1.1, count: 24 },
        ],
      },
    ]);
    expect(data.caption).toBe(
      'Erreur absolue moyenne de la température prévue la veille, jour par jour et par modèle, face à la station (prévue contre mesurée)',
    );
    expect(data.columns).toEqual(['Jour', 'AROME', 'GFS']);
    expect(data.rows.map((row) => row.header)).toEqual(['26 septembre', '27 septembre']);
    expect(data.rows[0]?.cells).toEqual([MISSING, `1,9${NBSP}°C`]);
    expect(data.rows[1]?.cells).toEqual([`0,8${NBSP}°C`, `1,1${NBSP}°C`]);
  });
});

describe('nowcastValues', () => {
  it('donne la pluie de chaque quart d’heure, un tiret pour un pas sans valeur', () => {
    const data = nowcastValues([
      { time: '2026-09-28T10:00', value: 0 },
      { time: '2026-09-28T10:15', value: 0.4 },
      { time: '2026-09-28T10:30', value: null },
    ]);
    expect(data.caption).toBe('Pluie au quart d’heure sur deux heures (prévue, AROME 1,3 km)');
    expect(data.columns).toEqual(['Heure', 'Pluie']);
    expect(data.rows.map((row) => [row.header, ...row.cells])).toEqual([
      ['10h', `0${NBSP}mm`],
      ['10h15', `0,4${NBSP}mm`],
      ['10h30', MISSING],
    ]);
  });
});
