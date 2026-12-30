import { describe, expect, it } from 'vitest';
import type {
  BaselineTable,
  CollectingErrorLine,
  CollectingRainLine,
  ErrorTable,
  RainTable,
  ReadyErrorLine,
  ReadyRainLine,
} from '../domain/baselines';
import {
  SAMPLE_NOTE,
  collectingText,
  errorCells,
  rainCells,
  rainDaysText,
  tableNotes,
  tableTitle,
  tableUnit,
} from './baselinePresentation';

/** Les phrases ecrivent des espaces insecables (« : », « ... ») : on les compare a plat. */
const plain = (text: string | null): string | null =>
  text === null ? null : text.replace(/\u00a0/g, ' ');

const ready = (over: Partial<ReadyErrorLine> = {}): ReadyErrorLine => ({
  kind: 'tempMax',
  status: 'ready',
  days: 24,
  model: 1.2,
  persistence: 2.1,
  normal: 3.4,
  reason: null,
  ...over,
});

const collecting = (over: Partial<CollectingErrorLine> = {}): CollectingErrorLine => ({
  kind: 'tempMax',
  status: 'collecting',
  days: 7,
  model: null,
  persistence: null,
  normal: null,
  reason: 'few-days',
  ...over,
});

const readyRain = (over: Partial<ReadyRainLine> = {}): ReadyRainLine => ({
  kind: 'rain',
  status: 'ready',
  days: 28,
  rainyDays: 9,
  model: 24,
  persistence: 20,
  majority: { case: 'dry', correct: 19 },
  reason: null,
  ...over,
});

const collectingRain = (over: Partial<CollectingRainLine> = {}): CollectingRainLine => ({
  kind: 'rain',
  status: 'collecting',
  days: 12,
  rainyDays: 2,
  model: null,
  persistence: null,
  majority: null,
  reason: 'few-cases',
  ...over,
});

describe('tableTitle et tableUnit', () => {
  it('nomme chaque grandeur comparee, et son unite', () => {
    expect(tableTitle('tempMax')).toBe('Température maximale du jour');
    expect(tableTitle('tempMin')).toBe('Température minimale du jour');
    expect(tableTitle('wind')).toBe('Vent moyen du jour');
    expect(plain(tableTitle('rain'))).toBe('Pluie : jours de pluie ou secs bien annoncés');
    expect(tableUnit('tempMax')).toBe('°C');
    expect(tableUnit('tempMin')).toBe('°C');
    expect(tableUnit('wind')).toBe('km/h');
  });
});

describe('errorCells', () => {
  it('ecrit les trois erreurs a une decimale et marque la plus basse', () => {
    expect(errorCells(ready())).toEqual({
      model: '1,2',
      persistence: '2,1',
      normal: '3,4',
      best: ['model'],
    });
  });

  it('marque la veille quand elle fait mieux que le modele : le chiffre le dit, rien ne le cache', () => {
    expect(errorCells(ready({ model: 2.6, persistence: 1.9, normal: 3.4 }))?.best).toEqual([
      'persistence',
    ]);
    expect(errorCells(ready({ model: 4, persistence: 3, normal: 1.1 }))?.best).toEqual(['normal']);
  });

  it('marque toutes les colonnes a egalite sur ce que l ecran affiche', () => {
    // 1,24 et 1,21 s'ecrivent tous deux « 1,2 » : deux chiffres identiques, deux colonnes marquees.
    const cells = errorCells(ready({ model: 1.24, persistence: 1.21, normal: 3 }));
    expect(cells?.best).toEqual(['model', 'persistence']);
  });

  it('laisse la normale absente quand elle ne s applique pas (le vent, ou le climat pas charge)', () => {
    const cells = errorCells(ready({ kind: 'wind', normal: null }));
    expect(cells).toEqual({ model: '1,2', persistence: '2,1', normal: null, best: ['model'] });
  });

  it('ne donne aucune cellule en collecte', () => {
    expect(errorCells(collecting())).toBeNull();
  });
});

describe('collectingText', () => {
  it('dit combien de jours sont comparables et combien il en faut', () => {
    expect(plain(collectingText(collecting({ days: 7 })))).toBe(
      'en collecte : 7 jours comparables sur 10 au moins',
    );
    expect(plain(collectingText(collecting({ days: 1 })))).toBe(
      'en collecte : 1 jour comparable sur 10 au moins',
    );
    expect(plain(collectingText(collecting({ days: 0 })))).toBe(
      'en collecte : 0 jour comparable sur 10 au moins',
    );
    // Typographie : l'espace avant les deux-points est insecable.
    expect(collectingText(collecting())).toContain('collecte\u00a0:');
  });

  it('dit quel cas de pluie manque', () => {
    expect(plain(collectingText(collectingRain({ days: 12, rainyDays: 2 })))).toBe(
      'en collecte : 2 jours de pluie et 10 jours secs sur 12, il en faut 3 au moins de chaque',
    );
    expect(plain(collectingText(collectingRain({ days: 11, rainyDays: 10 })))).toBe(
      'en collecte : 10 jours de pluie et 1 jour sec sur 11, il en faut 3 au moins de chaque',
    );
    expect(plain(collectingText(collectingRain({ days: 11, rainyDays: 1 })))).toBe(
      'en collecte : 1 jour de pluie et 10 jours secs sur 11, il en faut 3 au moins de chaque',
    );
  });

  it('dit les jours comparables d une pluie en collecte pour trop peu de jours', () => {
    const line = collectingRain({ days: 6, rainyDays: 2, reason: 'few-days' });
    expect(plain(collectingText(line))).toBe('en collecte : 6 jours comparables sur 10 au moins');
  });

  it('ne dit rien d une ligne prete', () => {
    expect(collectingText(ready())).toBeNull();
    expect(collectingText(readyRain())).toBeNull();
  });
});

describe('rainCells et rainDaysText', () => {
  it('compte les jours bien annonces, « N sur M », pour le modele et les deux regles', () => {
    const cells = rainCells(readyRain());
    expect(cells).toMatchObject({ model: '24 sur 28', persistence: '20 sur 28', best: ['model'] });
    expect(plain(cells?.majority ?? null)).toBe('« sec » : 19 sur 28');
  });

  it('nomme « pluie » quand la pluie est la situation la plus frequente', () => {
    const cells = rainCells(readyRain({ majority: { case: 'rain', correct: 17 }, rainyDays: 17 }));
    expect(plain(cells?.majority ?? null)).toBe('« pluie » : 17 sur 28');
  });

  it('marque le plus haut compte, et toutes les colonnes a egalite', () => {
    expect(rainCells(readyRain({ model: 18, persistence: 20 }))?.best).toEqual(['persistence']);
    expect(rainCells(readyRain({ model: 19, persistence: 15 }))?.best).toEqual([
      'model',
      'majority',
    ]);
  });

  it('ne donne aucune cellule en collecte', () => {
    expect(rainCells(collectingRain())).toBeNull();
  });

  it('dit les jours comparables et, dedans, les jours de pluie', () => {
    expect(rainDaysText(readyRain())).toBe('28 (dont 9 de pluie)');
    expect(rainDaysText(collectingRain({ days: 12, rainyDays: 1 }))).toBe('12 (dont 1 de pluie)');
    expect(rainDaysText(collectingRain({ days: 0, rainyDays: 0 }))).toBe('0 (dont 0 de pluie)');
  });
});

const WINDOW = { startDate: '2026-08-29', endDate: '2026-09-27' };

const errorTable = (over: Partial<ErrorTable> = {}): ErrorTable => ({
  kind: 'tempMax',
  provenance: 'observed',
  window: WINDOW,
  normal: 'ready',
  rows: [],
  ...over,
});

const rainTable = (): RainTable => ({
  kind: 'rain',
  provenance: 'estimated',
  window: WINDOW,
  rows: [],
});

describe('tableNotes', () => {
  it('dit d ou vient la normale, et qu elle est une estimation', () => {
    const notes = tableNotes(errorTable());
    expect(notes).toHaveLength(1);
    expect(plain(notes[0] ?? null)).toContain('moyenne 1991-2020 des maximales');
    expect(plain(notes[0] ?? null)).toContain('réanalyse ERA5');
    expect(plain(notes[0] ?? null)).toContain('une estimation, jamais une mesure');
    expect(plain(tableNotes(errorTable({ kind: 'tempMin' }))[0] ?? null)).toContain(
      'moyenne 1991-2020 des minimales',
    );
  });

  it('dit que la normale n est pas chargee, et que les deux autres colonnes se comparent quand meme', () => {
    const notes = tableNotes(errorTable({ normal: 'unavailable' }));
    expect(notes.map(plain)).toEqual([
      'La normale de ce lieu n’est pas chargée pour l’instant : le modèle et « demain comme aujourd’hui » restent comparés.',
    ]);
  });

  it('dit que le vent n a pas de normale', () => {
    const notes = tableNotes(errorTable({ kind: 'wind', normal: 'none' }));
    expect(notes.map(plain)).toEqual([
      'Pas de normale pour le vent : l’application n’en charge pas, seule « demain comme aujourd’hui » sert de règle.',
    ]);
  });

  it('dit le seuil du jour de pluie, et que la regle de reference connait les jours qu elle devine', () => {
    const notes: readonly string[] = tableNotes(rainTable());
    expect(notes).toHaveLength(2);
    expect(plain(notes[0] ?? null)).toBe(
      'Un jour est « de pluie » à partir de 1 mm sur la journée.',
    );
    expect(plain(notes[1] ?? null)).toContain('connaît d’avance les jours qu’elle devine');
    expect(plain(notes[1] ?? null)).toContain('à égalité, elle dit « sec »');
  });

  it('prend n importe quel tableau', () => {
    const tables: readonly BaselineTable[] = [errorTable(), rainTable()];
    expect(tables.every((table) => tableNotes(table).length > 0)).toBe(true);
  });
});

describe('SAMPLE_NOTE', () => {
  it('dit la limite de l echantillon, l echeance comparee et la regle du jour', () => {
    const note = plain(SAMPLE_NOTE) ?? '';
    expect(note).toContain('au plus 30 jours');
    expect(note).toContain('quelques jours de plus ou de moins');
    expect(note).toContain('22 heures');
    expect(note).toContain('J+1');
    expect(note).toContain('pas heure par heure');
  });

  it('n ecrit aucun tiret cadratin', () => {
    expect(SAMPLE_NOTE).not.toContain('\u2014');
  });
});
