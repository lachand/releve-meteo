import { describe, expect, it } from 'vitest';
import { MISSING } from './format';
import type { SnowOutlook, SoilProfile, WaterBalance, WaterDay } from '../domain/soil';
import {
  BALANCE_FORMULA,
  ET0_NOTE,
  SNOW_NOTE,
  SOIL_MODEL_NAME,
  SOIL_SOURCE_NOTE,
  balanceCell,
  balanceSentence,
  dayLabel,
  depthLabel,
  layerLabel,
  millimetresCell,
  missingSoilSentence,
  moistureCell,
  moistureRange,
  moistureRows,
  snowSentence,
  soilNowSentence,
  soilProvision,
  temperatureCell,
  temperatureRange,
  temperatureRows,
} from './soilPresentation';

const NBSP = '\u00a0';

function profile(overrides: Partial<SoilProfile> = {}): SoilProfile {
  return {
    time: '2026-09-28T10:00',
    temperature: [
      { depthCm: 0, now: 17.26, min: 11.2, max: 19.9 },
      { depthCm: 6, now: 14.94, min: 14.1, max: 16.2 },
    ],
    moisture: [
      { fromCm: 0, toCm: 1, now: 0.31, min: 0.3, max: 0.32 },
      { fromCm: 3, toCm: 9, now: 0.334, min: 0.33, max: 0.336 },
    ],
    hasTemperature: true,
    hasMoisture: true,
    ...overrides,
  };
}

const day = (date: string, p: number | null, e: number | null): WaterDay => ({
  date,
  precipitation: p,
  et0: e,
  balance: p === null || e === null ? null : Math.round((p - e) * 10) / 10,
});

describe('cellules', () => {
  it('dit une temperature du sol au dixieme, et un tiret quand elle manque, jamais zero', () => {
    expect(temperatureCell(14.94)).toBe(`14,9${NBSP}°C`);
    expect(temperatureCell(0)).toBe(`0,0${NBSP}°C`);
    expect(temperatureCell(null)).toBe(MISSING);
  });

  it('met le signe moins typographique a une temperature negative, et jamais « -0,0 »', () => {
    expect(temperatureCell(-1.2)).toBe(`\u22121,2${NBSP}°C`);
    expect(temperatureCell(-0.04)).toBe(`0,0${NBSP}°C`);
    expect(temperatureRange(-3.4, 1.2)).toBe(`\u22123,4 à 1,2${NBSP}°C`);
    expect(temperatureRange(-3.4, -1.2)).toBe(`\u22123,4 à \u22121,2${NBSP}°C`);
    // Deux bornes qui s'arrondissent a zero sont une seule valeur, sans signe.
    expect(temperatureRange(-0.04, 0.03)).toBe(`0,0${NBSP}°C`);
  });

  it('dit une humidite du sol en part du volume, et un tiret quand elle manque', () => {
    expect(moistureCell(0.334)).toBe(`33${NBSP}%`);
    expect(moistureCell(0)).toBe(`0${NBSP}%`);
    expect(moistureCell(null)).toBe(MISSING);
  });

  it('dit la plage de 48 heures, ou une seule valeur quand creux et pic s arrondissent pareil', () => {
    expect(temperatureRange(11.2, 19.9)).toBe(`11,2 à 19,9${NBSP}°C`);
    expect(temperatureRange(16, 16.04)).toBe(`16,0${NBSP}°C`);
    expect(temperatureRange(null, 16)).toBe(MISSING);
    expect(temperatureRange(12, null)).toBe(MISSING);
    expect(moistureRange(0.3, 0.34)).toBe(`30 à 34${NBSP}%`);
    expect(moistureRange(0.331, 0.334)).toBe(`33${NBSP}%`);
    expect(moistureRange(null, null)).toBe(MISSING);
    expect(moistureRange(0.3, null)).toBe(MISSING);
  });

  it('nomme les profondeurs et les couches', () => {
    expect(depthLabel(0)).toBe(`Surface (0${NBSP}cm)`);
    expect(depthLabel(54)).toBe(`54${NBSP}cm`);
    expect(layerLabel(9, 27)).toBe(`9 à 27${NBSP}cm`);
  });

  it('dit précipitations, ET0 et bilan en millimetres, le bilan signe', () => {
    expect(millimetresCell(2.4)).toBe(`2,4${NBSP}mm`);
    expect(millimetresCell(0)).toBe(`0,0${NBSP}mm`);
    expect(millimetresCell(null)).toBe(MISSING);
    expect(balanceCell(1.2)).toBe(`+1,2${NBSP}mm`);
    expect(balanceCell(-4.8)).toBe(`\u22124,8${NBSP}mm`);
    expect(balanceCell(0)).toBe(`0,0${NBSP}mm`);
    expect(balanceCell(null)).toBe(MISSING);
  });

  it('abrege le jour', () => {
    expect(dayLabel('2026-09-28')).toBe('lun. 28');
  });
});

describe('soilNowSentence', () => {
  it('dit le sol a 6 cm et l humidite de 3 a 9 cm, maintenant', () => {
    expect(soilNowSentence(profile())).toBe(
      `Sol à 6${NBSP}cm : 14,9${NBSP}°C. Humidité de 3 à 9${NBSP}cm : 33${NBSP}% du volume.`,
    );
  });

  it('ne garde que ce qui est connu, et se tait quand rien ne l est', () => {
    const noMoisture = profile({
      moisture: [{ fromCm: 3, toCm: 9, now: null, min: null, max: null }],
    });
    expect(soilNowSentence(noMoisture)).toBe(`Sol à 6${NBSP}cm : 14,9${NBSP}°C.`);
    const noTemperature = profile({
      temperature: [{ depthCm: 6, now: null, min: null, max: null }],
    });
    expect(soilNowSentence(noTemperature)).toBe(
      `Humidité de 3 à 9${NBSP}cm : 33${NBSP}% du volume.`,
    );
    expect(soilNowSentence(profile({ temperature: [], moisture: [] }))).toBeNull();
  });
});

describe('snowSentence', () => {
  const at = (
    current: number | null,
    peak: { time: string; depth: number } | null,
  ): SnowOutlook => ({ time: '2026-09-28T10:00', current, peak });

  it('dit l absence de hauteur sans la donner pour une absence de neige', () => {
    expect(snowSentence(at(null, null))).toBe(
      `${SOIL_MODEL_NAME} ne donne pas de hauteur de neige pour ce point.`,
    );
  });

  it('dit pas de neige quand la valeur est nulle maintenant et sur sept jours', () => {
    expect(snowSentence(at(0, { time: '2026-09-28T10:00', depth: 0 }))).toBe(
      'Pas de neige au sol maintenant, ni annoncée sur les sept jours.',
    );
    // Une trace d'un demi-millimetre n'est pas de la neige a voir.
    expect(snowSentence(at(0.001, { time: '2026-09-28T11:00', depth: 0.003 }))).toBe(
      'Pas de neige au sol maintenant, ni annoncée sur les sept jours.',
    );
  });

  it('annonce la neige qui vient, avec le jour et l heure', () => {
    expect(snowSentence(at(0, { time: '2026-09-30T06:00', depth: 0.12 }))).toBe(
      `Pas de neige au sol maintenant ; jusqu’à 12${NBSP}cm mercredi 06h.`,
    );
  });

  it('dit la neige au sol, et le plus haut seulement quand il differe d au moins un centimetre', () => {
    expect(snowSentence(at(0.2, { time: '2026-09-30T06:00', depth: 0.35 }))).toBe(
      `Neige au sol : 20${NBSP}cm maintenant, jusqu’à 35${NBSP}cm mercredi 06h.`,
    );
    expect(snowSentence(at(0.2, { time: '2026-09-28T10:00', depth: 0.205 }))).toBe(
      `Neige au sol : 20${NBSP}cm maintenant.`,
    );
  });

  it('dit une hauteur actuelle non fournie, avec ou sans neige annoncee', () => {
    expect(snowSentence(at(null, { time: '2026-09-30T06:00', depth: 0.12 }))).toBe(
      `Hauteur de neige actuelle non fournie ; jusqu’à 12${NBSP}cm mercredi 06h.`,
    );
    expect(snowSentence(at(null, { time: '2026-09-28T11:00', depth: 0 }))).toBe(
      'Hauteur de neige actuelle non fournie ; pas de neige au sol annoncée sur les sept jours.',
    );
  });

  it('ne donne jamais zero centimetre pour une neige reconnue', () => {
    expect(snowSentence(at(0.005, { time: '2026-09-28T10:00', depth: 0.005 }))).toContain(
      `1${NBSP}cm`,
    );
  });
});

describe('balanceSentence', () => {
  it('dit le bilan des sept jours avec les précipitations et l ET0 qui le font', () => {
    const balance: WaterBalance = {
      days: [day('2026-09-28', 2.4, 1.2)],
      total: { precipitation: 8.1, et0: 20.4, balance: -12.3 },
    };
    expect(balanceSentence(balance)).toBe(
      `Précipitations moins ET0 sur 7${NBSP}jours : \u221212,3${NBSP}mm (précipitations 8,1${NBSP}mm, ET0 20,4${NBSP}mm).`,
    );
  });

  it('dit combien de jours sont complets quand il en manque', () => {
    const two: WaterBalance = {
      days: [day('2026-09-28', 2.4, 1.2), day('2026-09-29', 1, 1), day('2026-09-30', null, 1)],
      total: null,
    };
    expect(balanceSentence(two)).toBe(
      `Bilan précipitations moins ET0 sur 7${NBSP}jours incomplet : 2 jours sur 7 ont leurs 24${NBSP}heures.`,
    );
    const one: WaterBalance = { days: [day('2026-09-28', 2.4, 1.2)], total: null };
    expect(balanceSentence(one)).toBe(
      `Bilan précipitations moins ET0 sur 7${NBSP}jours incomplet : 1 jour sur 7 a ses 24${NBSP}heures.`,
    );
  });

  it('dit l indisponibilite quand aucun jour n est complet', () => {
    expect(balanceSentence({ days: [day('2026-09-28', null, null)], total: null })).toBe(
      `Bilan précipitations moins ET0 indisponible : ${SOIL_MODEL_NAME} ne donne pas ces valeurs pour ce point.`,
    );
    expect(balanceSentence({ days: [], total: null })).toContain('indisponible');
  });
});

describe('provision et absences', () => {
  const snow: SnowOutlook = {
    time: null,
    current: null,
    peak: { time: '2026-09-28T10:00', depth: 0 },
  };
  const none: SnowOutlook = { time: null, current: null, peak: null };
  const balance: WaterBalance = { days: [day('2026-09-28', 1, 1)], total: null };

  it('dit ce que le modele donne pour ce point', () => {
    expect(soilProvision(profile(), snow, balance)).toEqual({
      temperature: true,
      moisture: true,
      snow: true,
      water: true,
    });
    expect(
      soilProvision(profile({ hasTemperature: false, hasMoisture: false }), none, {
        days: [day('2026-09-28', null, null)],
        total: null,
      }),
    ).toEqual({ temperature: false, moisture: false, snow: false, water: false });
    // La pluie seule, ou l'ET0 seule, suffit a garder le tableau de l'eau.
    expect(
      soilProvision(profile(), snow, { days: [day('2026-09-28', 1, null)], total: null }).water,
    ).toBe(true);
    expect(
      soilProvision(profile(), snow, { days: [day('2026-09-28', null, 1)], total: null }).water,
    ).toBe(true);
  });

  it('nomme chaque quantite absente de bout en bout, et se tait quand tout est la', () => {
    expect(
      missingSoilSentence({ temperature: true, moisture: true, snow: true, water: true }),
    ).toBeNull();
    expect(
      missingSoilSentence({ temperature: true, moisture: true, snow: false, water: true }),
    ).toBe(`Non fourni par ${SOIL_MODEL_NAME} pour ce point : la hauteur de neige.`);
    expect(
      missingSoilSentence({ temperature: false, moisture: true, snow: false, water: true }),
    ).toBe(
      `Non fourni par ${SOIL_MODEL_NAME} pour ce point : la température du sol et la hauteur de neige.`,
    );
    expect(
      missingSoilSentence({ temperature: false, moisture: false, snow: false, water: false }),
    ).toBe(
      `Non fourni par ${SOIL_MODEL_NAME} pour ce point : la température du sol, l’humidité du sol, la hauteur de neige et les précipitations et l’évapotranspiration.`,
    );
  });
});

describe('lignes des tableaux', () => {
  it('donnent une cle et une etiquette par profondeur et par couche', () => {
    expect(temperatureRows(profile()).map((row) => [row.key, row.label])).toEqual([
      ['t0', `Surface (0${NBSP}cm)`],
      ['t6', `6${NBSP}cm`],
    ]);
    expect(moistureRows(profile()).map((row) => [row.key, row.label])).toEqual([
      ['m0-1', `0 à 1${NBSP}cm`],
      ['m3-9', `3 à 9${NBSP}cm`],
    ]);
  });
});

describe('textes de reserve', () => {
  it('nomment le modele, disent que ce n est pas le modele retenu et ne conseillent rien', () => {
    expect(SOIL_SOURCE_NOTE).toContain('ICON');
    expect(SOIL_SOURCE_NOTE).toContain('Ce n’est pas le modèle retenu');
    expect(SOIL_SOURCE_NOTE).toContain('indicatives');
    expect(SOIL_SOURCE_NOTE).toContain('conseil d’arrosage');
  });

  it('ecrivent la formule du bilan et ce qu est l ET0', () => {
    expect(BALANCE_FORMULA).toContain('Bilan du jour = précipitations du jour moins ET0 du jour');
    // La serie d'ICON ne dit pas ce qui tombe : la neige y est de l'eau, et la fiche le dit.
    expect(BALANCE_FORMULA).toContain('neige comprise, en équivalent eau');
    expect(BALANCE_FORMULA).toContain('somme des 7 bilans');
    expect(ET0_NOTE).toContain('FAO-56 Penman-Monteith');
    expect(ET0_NOTE).toContain('Ce n’est ni la consommation d’une culture');
  });

  it('disent le seuil de la neige que le domaine applique', () => {
    expect(SNOW_NOTE).toContain('demi-centimètre');
  });

  it('n ont ni tiret cadratin ni espace fine ni signe moins ecrit en dur', () => {
    for (const text of [SOIL_SOURCE_NOTE, BALANCE_FORMULA, ET0_NOTE, SNOW_NOTE]) {
      expect(text).not.toMatch(/[\u2013\u2014\u202f\u2212]/);
    }
  });
});
