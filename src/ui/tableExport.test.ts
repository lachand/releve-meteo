import { describe, expect, it } from 'vitest';
import type { DailyValues, HourlyValues } from '../../tests/factories';
import { dailyPoint, hourlyPoint } from '../../tests/factories';
import type { BlendedDay } from '../domain/dailyBlend';
import type { EnsembleDay } from '../domain/ensemble';
import type { BlendedPoint } from '../domain/modelCascade';
import type { ModelId, Place } from '../domain/types';
import type { HourlyColumn } from './hourlyColumns';
import type { ExportContext } from './tableExport';
import { csvCell, dailyTable, hourlyTable } from './tableExport';

const LYON: Place = {
  id: '45.7640:4.8357',
  name: 'Lyon',
  latitude: 45.764,
  longitude: 4.8357,
  elevation: 173,
  admin: 'Rhône',
  alias: null,
};

// 28 septembre 2026, heure d'ete : 11 h 27 UTC = 13 h 27 a Paris, 12 h 40 UTC = 14 h 40.
const CONTEXT: ExportContext = {
  place: LYON,
  forecastAt: Date.UTC(2026, 8, 28, 11, 27),
  exportedAt: Date.UTC(2026, 8, 28, 12, 40),
  windUnit: 'kmh',
};

const EOL = '\r\n';
const BOM = '\uFEFF';

function column(
  time: string,
  values: HourlyValues = {},
  model: ModelId = 'arome',
  filledFrom: BlendedPoint['filledFrom'] = {},
): HourlyColumn {
  return {
    index: 0,
    time,
    point: { ...hourlyPoint(time, values), model, filledFrom },
    newDay: false,
    transition: false,
  };
}

function day(
  date: string,
  values: DailyValues = {},
  model: ModelId = 'arome',
  filledFrom: BlendedDay['filledFrom'] = {},
): BlendedDay {
  return { ...dailyPoint(date, values), model, filledFrom };
}

function ensembleDay(date: string, extra: Partial<EnsembleDay> = {}): EnsembleDay {
  return {
    date,
    tempMax: null,
    tempMin: null,
    precipitation: null,
    rainProbability: null,
    heavyRainProbability: null,
    frostProbability: null,
    gustProbability: null,
    memberCount: 51,
    ...extra,
  };
}

/** Lignes du fichier : sans le BOM, sans la fin de ligne finale. */
function linesOf(content: string): string[] {
  expect(content.startsWith(BOM)).toBe(true);
  expect(content.endsWith(EOL)).toBe(true);
  return content.slice(BOM.length, -EOL.length).split(EOL);
}

/** Un lecteur CSV minimal (RFC 4180) : rend les cellules d'une ligne, guillemets compris. */
function cellsOf(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line.charAt(i);
    if (quoted) {
      if (char === '"' && line.charAt(i + 1) === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

/** Les commentaires (lignes « # ») puis l'en-tete des colonnes puis les lignes de donnees. */
function parts(content: string) {
  const lines = linesOf(content);
  const comments = lines.filter((line) => line.startsWith('#'));
  const rest = lines.filter((line) => !line.startsWith('#'));
  const [header = '', ...rows] = rest;
  return { comments, header: cellsOf(header), rows: rows.map(cellsOf) };
}

/** Une ligne de donnees lue colonne par colonne : { nom_de_colonne: cellule }. */
function record(content: string, index = 0): Record<string, string> {
  const { header, rows } = parts(content);
  const row = rows[index] ?? [];
  return Object.fromEntries(header.map((name, i) => [name, row[i] ?? '<absente>']));
}

describe('csvCell', () => {
  it('laisse un texte simple tel quel, et une cellule vide vide', () => {
    expect(csvCell('Peu nuageux')).toBe('Peu nuageux');
    expect(csvCell('')).toBe('');
    expect(csvCell('2026-09-28T14:00')).toBe('2026-09-28T14:00');
  });

  it('entoure de guillemets ce qui contient une virgule, un guillemet ou un saut de ligne', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('dit "oui"')).toBe('"dit ""oui"""');
    expect(csvCell('une\nligne')).toBe('"une\nligne"');
    expect(csvCell('une\rligne')).toBe('"une\rligne"');
  });

  it('se relit a l identique avec un lecteur CSV', () => {
    const awkward = ['a,b', 'dit "oui"', 'x,"y",z', ''];
    expect(cellsOf(awkward.map(csvCell).join(','))).toEqual(awkward);
  });
});

describe('hourlyTable : le fichier', () => {
  it('est du CSV en UTF-8 avec BOM, fins de ligne CRLF, une ligne finale terminee', () => {
    const { content } = hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1);
    expect(content.startsWith(BOM)).toBe(true);
    expect(content.endsWith(EOL)).toBe(true);
    // Aucun saut de ligne seul : tout est CRLF.
    expect(content.replace(/\r\n/gu, '')).not.toMatch(/[\r\n]/u);
  });

  it("nomme le fichier d'apres le lieu et le jour de Paris", () => {
    expect(hourlyTable([], CONTEXT, 1).name).toBe('releve-horaire-lyon-2026-09-28.csv');
    expect(hourlyTable([], CONTEXT, 3).name).toBe('releve-3-heures-lyon-2026-09-28.csv');
    // 23 h 30 UTC un 28 decembre : il est deja 0 h 30 le 29 a Paris.
    const lateNight = { ...CONTEXT, exportedAt: Date.UTC(2026, 11, 28, 23, 30) };
    expect(hourlyTable([], lateNight, 1).name).toBe('releve-horaire-lyon-2026-12-29.csv');
  });

  it("dit d'abord l'attribution d'Open-Meteo, avant toute donnee", () => {
    const { content } = hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1);
    const lines = linesOf(content);
    const firstData = lines.findIndex((line) => !line.startsWith('#'));
    const header = lines.slice(0, firstData).join(EOL);
    expect(header).toContain('Open-Meteo.com (https://open-meteo.com/)');
    expect(header).toContain('CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)');
    expect(firstData).toBeGreaterThan(0);
    // La toute premiere ligne dit ce qu'est le fichier.
    expect(lines[0]).toBe('# Relevé : prévision heure par heure');
  });

  it("dit le lieu, l'instant de la prevision et celui du fichier, en heure de Paris", () => {
    const { comments } = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1).content);
    expect(comments).toContain('# Lieu : Lyon (173 m ; latitude 45.764 ; longitude 4.836)');
    expect(comments).toContain(
      '# Prévision lue le 2026-09-28 à 13:27 ; fichier créé le 2026-09-28 à 14:40 (heure de Paris)',
    );
  });

  it('prefere le nom que l utilisateur a donne au lieu', () => {
    const named = { ...CONTEXT, place: { ...LYON, alias: 'Chez Anne' } };
    const { comments } = parts(hourlyTable([], named, 1).content);
    expect(comments.some((line) => line.startsWith('# Lieu : Chez Anne ('))).toBe(true);
    expect(hourlyTable([], named, 1).name).toBe('releve-horaire-chez-anne-2026-09-28.csv');
  });

  it('ne laisse ni virgule ni guillemet dans un commentaire, meme avec un nom de lieu qui en a', () => {
    const awkward = { ...CONTEXT, place: { ...LYON, name: 'Saint-Étienne, "Loire"\nNord' } };
    const { comments, header } = parts(
      hourlyTable([column('2026-09-28T14:00')], awkward, 1).content,
    );
    for (const line of comments) {
      expect(line).not.toMatch(/[,"\r\n]/u);
    }
    expect(comments.some((line) => line.startsWith("# Lieu : Saint-Étienne; 'Loire' Nord ("))).toBe(
      true,
    );
    // Les commentaires ne changent pas le nombre de colonnes du tableau.
    expect(header.length).toBeGreaterThan(10);
  });

  it("n'ecrit ni tiret cadratin, ni tiret demi-cadratin, ni espace insecable", () => {
    const { content } = hourlyTable(
      [column('2026-09-28T14:00', { weatherCode: 95 }, 'ecmwf')],
      CONTEXT,
      3,
    );
    expect(content).not.toMatch(/[\u2014\u2013\u00a0\u202f\u2212]/u);
    const daily = dailyTable([day('2026-09-28')], [ensembleDay('2026-09-28')], CONTEXT).content;
    expect(daily).not.toMatch(/[\u2014\u2013\u00a0\u202f\u2212]/u);
  });
});

describe('hourlyTable : les colonnes', () => {
  it("ecrit, dans l'ordre, ce que montre le releve puis le modele, les complements et les provenances", () => {
    const { header } = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1).content);
    expect(header).toEqual([
      'heure',
      'temps',
      'code_wmo',
      'temperature_c',
      'pluie_mm',
      'probabilite_pluie_pct',
      'vent_kmh',
      'rafales_kmh',
      'vent_direction_deg',
      'modele',
      'complete_par',
      'provenance_temperature',
      'provenance_pluie',
      'provenance_probabilite_pluie',
      'provenance_vent',
      'provenance_rafales',
      'provenance_vent_direction',
    ]);
  });

  it('chaque ligne a autant de cellules que l en-tete', () => {
    const columns = [
      column('2026-09-28T14:00'),
      column('2026-09-28T15:00', { temperature: null, weatherCode: null }, 'arpege', {
        windGust: 'icon_eu',
      }),
      column('2026-09-28T16:00', { precipitationProbability: 40 }),
    ];
    const { header, rows } = parts(hourlyTable(columns, CONTEXT, 1).content);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toHaveLength(header.length);
    }
  });

  it('ecrit une heure de releve complete, valeur par valeur', () => {
    const content = hourlyTable(
      [column('2026-09-28T14:00', { precipitationProbability: 40 })],
      CONTEXT,
      1,
    ).content;
    expect(record(content)).toEqual({
      heure: '2026-09-28T14:00',
      temps: 'Peu nuageux',
      code_wmo: '1',
      temperature_c: '14',
      pluie_mm: '0',
      probabilite_pluie_pct: '40',
      vent_kmh: '10',
      rafales_kmh: '20',
      vent_direction_deg: '180',
      modele: 'AROME',
      complete_par: '',
      provenance_temperature: 'forecast',
      provenance_pluie: 'forecast',
      provenance_probabilite_pluie: 'forecast',
      provenance_vent: 'forecast',
      provenance_rafales: 'forecast',
      provenance_vent_direction: 'forecast',
    });
  });

  it("ecrit une valeur absente par une cellule vide, jamais par 0, et sans provenance qu'elle n'a pas", () => {
    const content = hourlyTable(
      [
        column('2026-09-28T14:00', {
          temperature: null,
          precipitation: null,
          windSpeed: null,
          windGust: null,
          windDirection: null,
          weatherCode: null,
        }),
      ],
      CONTEXT,
      1,
    ).content;
    expect(record(content)).toEqual({
      heure: '2026-09-28T14:00',
      temps: '',
      code_wmo: '',
      temperature_c: '',
      pluie_mm: '',
      probabilite_pluie_pct: '',
      vent_kmh: '',
      rafales_kmh: '',
      vent_direction_deg: '',
      modele: 'AROME',
      complete_par: '',
      provenance_temperature: '',
      provenance_pluie: '',
      provenance_probabilite_pluie: '',
      provenance_vent: '',
      provenance_rafales: '',
      provenance_vent_direction: '',
    });
  });

  it('distingue une pluie nulle (0) d une pluie absente (vide)', () => {
    const dry = record(
      hourlyTable([column('2026-09-28T14:00', { precipitation: 0 })], CONTEXT, 1).content,
    );
    const unknown = record(
      hourlyTable([column('2026-09-28T14:00', { precipitation: null })], CONTEXT, 1).content,
    );
    expect(dry['pluie_mm']).toBe('0');
    expect(unknown['pluie_mm']).toBe('');
  });

  it('arrondit au dixieme (au degre pour la direction, au pour cent pour la probabilite) sans -0', () => {
    const content = hourlyTable(
      [
        column('2026-09-28T14:00', {
          temperature: 14.26,
          precipitation: 0.04,
          windSpeed: 12.34,
          windGust: 33.36,
          windDirection: 183.4,
          precipitationProbability: 33.6,
        }),
        column('2026-09-28T15:00', { temperature: -0.04, precipitation: 0.06 }),
        column('2026-09-28T16:00', { temperature: -3.26, windDirection: 359.6 }),
      ],
      CONTEXT,
      1,
    ).content;
    expect(record(content, 0)).toMatchObject({
      temperature_c: '14.3',
      pluie_mm: '0',
      vent_kmh: '12.3',
      rafales_kmh: '33.4',
      vent_direction_deg: '183',
      probabilite_pluie_pct: '34',
    });
    expect(record(content, 1)).toMatchObject({ temperature_c: '0', pluie_mm: '0.1' });
    // 359,6 degres est le nord : la direction reste dans [0, 360[.
    expect(record(content, 2)).toMatchObject({ temperature_c: '-3.3', vent_direction_deg: '0' });
  });

  it("ecrit le vent dans l'unite choisie par l'utilisateur, et la nomme dans la colonne", () => {
    const knots = { ...CONTEXT, windUnit: 'kt' as const };
    const { header } = parts(hourlyTable([column('2026-09-28T14:00')], knots, 1).content);
    expect(header).toContain('vent_kt');
    expect(header).toContain('rafales_kt');
    expect(header).not.toContain('vent_kmh');
    const row = record(hourlyTable([column('2026-09-28T14:00')], knots, 1).content);
    // 10 km/h = 5,4 kt ; 20 km/h = 10,8 kt.
    expect(row['vent_kt']).toBe('5.4');
    expect(row['rafales_kt']).toBe('10.8');
    const { comments } = parts(hourlyTable([column('2026-09-28T14:00')], knots, 1).content);
    expect(comments.some((line) => line.includes('vent et rafales en kt'))).toBe(true);
  });

  it("dit que les millimetres de pluie sont des millimetres d'eau, neige comprise en equivalent eau", () => {
    const hourly = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1).content).comments;
    const unitsHourly = hourly.find((line) => line.includes('Unités')) ?? '';
    expect(unitsHourly).toContain("pluie en mm d'eau (la neige y est comptée en équivalent eau)");
    const daily = parts(dailyTable([day('2026-09-28')], null, CONTEXT).content).comments;
    const unitsDaily = daily.find((line) => line.includes('Unités')) ?? '';
    expect(unitsDaily).toContain("pluie en mm d'eau (la neige y est comptée en équivalent eau)");
  });

  it("garde le code de temps d'un temps que l'application ne sait pas nommer, sans inventer d'etiquette", () => {
    const row = record(
      hourlyTable([column('2026-09-28T14:00', { weatherCode: 999 })], CONTEXT, 1).content,
    );
    expect(row['code_wmo']).toBe('999');
    expect(row['temps']).toBe('');
  });
});

describe('hourlyTable : la provenance', () => {
  it('reprend, colonne par colonne, la provenance que porte chaque mesure', () => {
    const point = hourlyPoint('2026-09-28T14:00');
    const mixed: HourlyColumn = {
      index: 0,
      time: '2026-09-28T14:00',
      point: {
        ...point,
        temperature: { value: 14, provenance: 'observed' },
        precipitation: { value: 0.2, provenance: 'estimated' },
        windSpeed: { value: 10, provenance: 'forecast' },
        model: 'arome',
        filledFrom: {},
      },
      newDay: false,
      transition: false,
    };
    const row = record(hourlyTable([mixed], CONTEXT, 1).content);
    expect(row['provenance_temperature']).toBe('observed');
    expect(row['provenance_pluie']).toBe('estimated');
    expect(row['provenance_vent']).toBe('forecast');
  });

  it('explique les trois mots de provenance et la colonne modele dans le commentaire', () => {
    const { comments } = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1).content);
    const text = comments.join('\n');
    expect(text).toContain('forecast = prévision');
    expect(text).toContain('estimated = estimation');
    expect(text).toContain('observed = observation');
    expect(text).toContain('modele');
    expect(text).toContain('complete_par');
  });

  it("nomme le modele de chaque heure, et le laisse changer d'une ligne a l'autre sans le lisser", () => {
    const content = hourlyTable(
      [column('2026-09-28T14:00', {}, 'arome'), column('2026-09-28T15:00', {}, 'arpege')],
      CONTEXT,
      1,
    ).content;
    expect(record(content, 0)['modele']).toBe('AROME');
    expect(record(content, 1)['modele']).toBe('ARPEGE');
  });

  it("nomme, dans complete_par, le modele qui a fourni une valeur que le modele retenu n'a pas", () => {
    const content = hourlyTable(
      [
        column('2026-09-28T14:00', {}, 'arome', {
          precipitation: 'icon_eu',
          windGust: 'ecmwf',
          weatherCode: 'icon_eu',
          // Une valeur qui n'est pas dans le tableau : elle n'y est pas nommee.
          pressure: 'gfs',
        }),
      ],
      CONTEXT,
      1,
    ).content;
    expect(record(content)['complete_par']).toBe(
      'temps=ICON-EU;pluie_mm=ICON-EU;rafales_kmh=ECMWF IFS',
    );
  });

  it("n'ecrit les producteurs et licences que des modeles presents dans le fichier", () => {
    const aromeOnly = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1).content).comments;
    expect(aromeOnly).toContain('# Modèles présents : AROME (Météo-France)');
    expect(aromeOnly).toContain('# Licences des modèles : Météo-France Licence Ouverte Etalab 2.0');
    expect(aromeOnly.join('\n')).not.toContain('ECMWF');

    const several = parts(
      hourlyTable(
        [
          column('2026-09-28T14:00', {}, 'arome', { precipitation: 'ecmwf' }),
          column('2026-09-28T15:00', {}, 'icon_eu'),
          column('2026-09-28T16:00', {}, 'gfs'),
        ],
        CONTEXT,
        1,
      ).content,
    ).comments;
    // Dans l'ordre du catalogue, un producteur une seule fois.
    expect(several).toContain(
      '# Modèles présents : AROME (Météo-France) ; ICON-EU (DWD) ; ECMWF IFS (ECMWF) ; GFS (NOAA)',
    );
    expect(several).toContain(
      "# Licences des modèles : Météo-France Licence Ouverte Etalab 2.0 ; DWD CC BY 4.0 ; ECMWF CC BY 4.0 (contient des données de l'ECMWF) ; NOAA domaine public",
    );
  });
});

describe('hourlyTable : le pas', () => {
  it("dit que la pluie d'un pas de plus d'une heure est celle de l'heure indiquee, pas un cumul", () => {
    const hourly = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 1).content).comments;
    expect(hourly.join('\n')).not.toContain('pas un cumul');
    const threeHours = parts(hourlyTable([column('2026-09-28T14:00')], CONTEXT, 3).content);
    expect(threeHours.comments).toContain('# Relevé : prévision toutes les 3 heures');
    expect(threeHours.comments).toContain(
      "# Pluie : celle de l'heure indiquée (pas un cumul sur 3 heures)",
    );
  });
});

describe('dailyTable', () => {
  it("nomme le fichier d'apres le lieu et le jour de Paris, et titre la prevision", () => {
    const table = dailyTable([day('2026-09-28')], null, CONTEXT);
    expect(table.name).toBe('releve-jours-lyon-2026-09-28.csv');
    expect(linesOf(table.content)[0]).toBe('# Relevé : prévision jour par jour');
  });

  it("dit l'attribution d'Open-Meteo avant les donnees", () => {
    const { comments } = parts(dailyTable([day('2026-09-28')], null, CONTEXT).content);
    const text = comments.join('\n');
    expect(text).toContain('Open-Meteo.com (https://open-meteo.com/)');
    expect(text).toContain('CC BY 4.0');
  });

  it("ecrit, dans l'ordre, les colonnes de la liste des jours, l'ensemble, puis les provenances", () => {
    const { header } = parts(dailyTable([day('2026-09-28')], null, CONTEXT).content);
    expect(header).toEqual([
      'date',
      'temps',
      'code_wmo',
      'temperature_min_c',
      'temperature_max_c',
      'pluie_mm',
      'heures_de_pluie',
      'rafale_max_kmh',
      'vent_direction_dominante_deg',
      'modele',
      'proba_pluie_ensemble_pct',
      'proba_gel_ensemble_pct',
      'proba_rafales_fortes_ensemble_pct',
      'membres_ensemble',
      'complete_par',
      'provenance_temperature_min',
      'provenance_temperature_max',
      'provenance_pluie',
      'provenance_heures_de_pluie',
      'provenance_rafale_max',
      'provenance_vent_direction',
      'provenance_ensemble',
    ]);
  });

  it('ecrit une journee complete, ensemble compris', () => {
    const content = dailyTable(
      [day('2026-09-28', { precipitationSum: 3.46, precipitationHours: 4 }, 'arpege')],
      [
        ensembleDay('2026-09-28', {
          rainProbability: 0.4,
          frostProbability: 0.02,
          gustProbability: 0.256,
        }),
      ],
      CONTEXT,
    ).content;
    expect(record(content)).toEqual({
      date: '2026-09-28',
      temps: 'Peu nuageux',
      code_wmo: '1',
      temperature_min_c: '12',
      temperature_max_c: '22',
      pluie_mm: '3.5',
      heures_de_pluie: '4',
      rafale_max_kmh: '30',
      vent_direction_dominante_deg: '220',
      modele: 'ARPEGE',
      proba_pluie_ensemble_pct: '40',
      proba_gel_ensemble_pct: '2',
      proba_rafales_fortes_ensemble_pct: '26',
      membres_ensemble: '51',
      complete_par: '',
      provenance_temperature_min: 'forecast',
      provenance_temperature_max: 'forecast',
      provenance_pluie: 'forecast',
      provenance_heures_de_pluie: 'forecast',
      provenance_rafale_max: 'forecast',
      provenance_vent_direction: 'forecast',
      provenance_ensemble: 'forecast',
    });
  });

  it("laisse vides les colonnes de l'ensemble quand il manque, et ne dit pas 0 pour une valeur absente", () => {
    const content = dailyTable(
      [
        day('2026-09-28', {
          tempMax: null,
          tempMin: null,
          precipitationSum: null,
          precipitationHours: null,
          windGustMax: null,
          windDirectionDominant: null,
          weatherCode: null,
        }),
      ],
      null,
      CONTEXT,
    ).content;
    const row = record(content);
    for (const name of Object.keys(row).filter((key) => key !== 'date' && key !== 'modele')) {
      expect(row[name], name).toBe('');
    }
    expect(row['date']).toBe('2026-09-28');
    expect(row['modele']).toBe('AROME');
  });

  it("n'ecrit les colonnes d'ensemble que pour les jours que l'ensemble couvre", () => {
    const content = dailyTable(
      [day('2026-09-28'), day('2026-09-29')],
      [ensembleDay('2026-09-29', { rainProbability: 0.1 })],
      CONTEXT,
    ).content;
    expect(record(content, 0)['membres_ensemble']).toBe('');
    expect(record(content, 0)['provenance_ensemble']).toBe('');
    expect(record(content, 1)['proba_pluie_ensemble_pct']).toBe('10');
    expect(record(content, 1)['provenance_ensemble']).toBe('forecast');
  });

  it("garde une probabilité d'ensemble absente (null) vide, et une probabilité nulle a 0", () => {
    const content = dailyTable(
      [day('2026-09-28')],
      [ensembleDay('2026-09-28', { rainProbability: 0, frostProbability: null })],
      CONTEXT,
    ).content;
    const row = record(content);
    expect(row['proba_pluie_ensemble_pct']).toBe('0');
    expect(row['proba_gel_ensemble_pct']).toBe('');
  });

  it("ecrit la rafale dans l'unite choisie et reprend la provenance de chaque mesure", () => {
    const knots = { ...CONTEXT, windUnit: 'kt' as const };
    const estimated = day('2026-09-27', { provenance: 'estimated' });
    const content = dailyTable([estimated], null, knots).content;
    const row = record(content);
    // 30 km/h = 16,2 kt.
    expect(row['rafale_max_kt']).toBe('16.2');
    expect(row['provenance_temperature_min']).toBe('estimated');
    expect(row['provenance_pluie']).toBe('estimated');
    expect(row['provenance_rafale_max']).toBe('estimated');
  });

  it('nomme le modele qui a complete une valeur absente du modele retenu', () => {
    const content = dailyTable(
      [
        day('2026-09-28', {}, 'arome', {
          weatherCode: 'icon_eu',
          windGustMax: 'icon_eu',
          // Hors tableau : n'est pas nomme.
          uvIndexMax: 'gfs',
        }),
      ],
      null,
      CONTEXT,
    ).content;
    expect(record(content)['complete_par']).toBe('temps=ICON-EU;rafale_max_kmh=ICON-EU');
    const comments = parts(content).comments;
    expect(comments).toContain('# Modèles présents : AROME (Météo-France) ; ICON-EU (DWD)');
  });

  it("nomme l'ensemble ECMWF et sa licence seulement quand une probabilite en vient", () => {
    const withEnsemble = parts(
      dailyTable(
        [day('2026-09-28')],
        [ensembleDay('2026-09-28', { rainProbability: 0.2 })],
        CONTEXT,
      ).content,
    ).comments;
    expect(withEnsemble).toContain(
      '# Modèles présents : AROME (Météo-France) ; ensemble ECMWF (ECMWF)',
    );
    expect(withEnsemble).toContain(
      "# Licences des modèles : Météo-France Licence Ouverte Etalab 2.0 ; ECMWF CC BY 4.0 (contient des données de l'ECMWF)",
    );
    // Un ensemble sans aucune probabilite ce jour-la n'a fourni aucune valeur : pas nomme.
    const empty = parts(
      dailyTable([day('2026-09-28')], [ensembleDay('2026-09-28')], CONTEXT).content,
    ).comments;
    expect(empty).toContain('# Modèles présents : AROME (Météo-France)');
    expect(empty.join('\n')).not.toContain('ensemble ECMWF (ECMWF)');
  });

  it("explique les probabilites d'ensemble et le seuil de rafale forte", () => {
    const { comments } = parts(
      dailyTable([day('2026-09-28')], [ensembleDay('2026-09-28')], CONTEXT).content,
    );
    const text = comments.join('\n');
    expect(text).toContain('ensemble ECMWF');
    expect(text).toContain('60 km/h et plus');
    expect(text).toContain('Cellule vide : valeur absente');
  });

  it('chaque ligne a autant de cellules que l en-tete', () => {
    const { header, rows } = parts(
      dailyTable(
        [day('2026-09-28'), day('2026-09-29', { tempMax: null })],
        [ensembleDay('2026-09-28')],
        CONTEXT,
      ).content,
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toHaveLength(header.length);
    }
  });
});
