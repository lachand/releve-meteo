import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NO_SLOT_THRESHOLDS } from '../../domain/slots';
import type { AlertRule, Place, SlotThresholds } from '../../domain/types';
import {
  addAlert,
  addFavourite,
  apiKeyFingerprint,
  observationsApiKey,
  defaultPreferences,
  reorderFavourites,
  removeFavourite,
  readPreferences,
  removeAlert,
  resetMemoryPreferencesForTests,
  setAlertPause,
  setAlias,
  setApiKey,
  setDirection,
  setPeakKwp,
  setQuickReading,
  setRefreshHours,
  setSlotThresholds,
  setTheme,
  setWindUnit,
  toggleAlert,
  validApiKey,
  writePreferences,
} from './preferences';

const virieu: Place = {
  id: '45.4840:5.4759',
  name: 'Virieu',
  latitude: 45.484,
  longitude: 5.4759,
  elevation: 415,
  admin: 'Isère',
  alias: null,
};

const golfeDuMorbihan: Place = {
  id: '47.5700:-2.8000',
  name: 'Golfe du Morbihan',
  latitude: 47.57,
  longitude: -2.8,
  elevation: 5,
  admin: 'Morbihan',
  alias: null,
};

beforeEach(() => {
  localStorage.clear();
  resetMemoryPreferencesForTests();
});

describe('readPreferences', () => {
  it('retourne les preferences par defaut sans entree stockee', () => {
    expect(readPreferences()).toEqual(defaultPreferences());
  });

  it('relit ce qui a ete ecrit', () => {
    const withFavourite = addFavourite(defaultPreferences(), virieu).preferences;
    writePreferences(withFavourite);
    expect(readPreferences()).toEqual(withFavourite);
  });

  it('retourne les defauts sur un JSON corrompu, sans planter', () => {
    localStorage.setItem('meteo-fr:prefs', '{not json');
    expect(readPreferences()).toEqual(defaultPreferences());
  });

  it('retourne les defauts sur une version inconnue', () => {
    localStorage.setItem('meteo-fr:prefs', JSON.stringify({ version: 2, favourites: [] }));
    expect(readPreferences()).toEqual(defaultPreferences());
  });
});

describe('addFavourite', () => {
  it('ajoute un lieu et signale le tout premier favori', () => {
    const result = addFavourite(defaultPreferences(), virieu);
    expect(result.preferences.favourites).toEqual([virieu]);
    expect(result.wasFirstFavourite).toBe(true);
  });

  it('ne signale pas premier favori pour un deuxieme lieu', () => {
    const afterFirst = addFavourite(defaultPreferences(), virieu).preferences;
    const result = addFavourite(afterFirst, golfeDuMorbihan);
    expect(result.preferences.favourites).toEqual([virieu, golfeDuMorbihan]);
    expect(result.wasFirstFavourite).toBe(false);
  });

  it('est idempotent sur un lieu deja favori', () => {
    const afterFirst = addFavourite(defaultPreferences(), virieu).preferences;
    const result = addFavourite(afterFirst, virieu);
    expect(result.preferences.favourites).toEqual([virieu]);
    expect(result.wasFirstFavourite).toBe(false);
  });
});

describe('removeFavourite', () => {
  it('retire un lieu par id', () => {
    const withTwo = addFavourite(
      addFavourite(defaultPreferences(), virieu).preferences,
      golfeDuMorbihan,
    ).preferences;
    const result = removeFavourite(withTwo, virieu.id);
    expect(result.favourites).toEqual([golfeDuMorbihan]);
  });
});

describe('reorderFavourites', () => {
  it('applique le nouvel ordre', () => {
    const withTwo = addFavourite(
      addFavourite(defaultPreferences(), virieu).preferences,
      golfeDuMorbihan,
    ).preferences;
    const result = reorderFavourites(withTwo, [golfeDuMorbihan.id, virieu.id]);
    expect(result.favourites).toEqual([golfeDuMorbihan, virieu]);
  });

  it('ignore un id inconnu', () => {
    const withOne = addFavourite(defaultPreferences(), virieu).preferences;
    const result = reorderFavourites(withOne, ['inconnu', virieu.id]);
    expect(result.favourites).toEqual([virieu]);
  });
});

describe('setAlias', () => {
  it('modifie uniquement le favori vise', () => {
    const withTwo = addFavourite(
      addFavourite(defaultPreferences(), virieu).preferences,
      golfeDuMorbihan,
    ).preferences;
    const result = setAlias(withTwo, virieu.id, 'Chez mamie');
    expect(result.favourites[0]?.alias).toBe('Chez mamie');
    expect(result.favourites[1]?.alias).toBeNull();
  });
});

describe('setWindUnit et setTheme', () => {
  it('changent uniquement le champ vise', () => {
    const base = defaultPreferences();
    const withKt = setWindUnit(base, 'kt');
    expect(withKt.units).toEqual({ temperature: 'C', wind: 'kt' });
    const withDark = setTheme(withKt, 'dark');
    expect(withDark.theme).toBe('dark');
    expect(withDark.units.wind).toBe('kt');
  });
});

describe('setApiKey', () => {
  it('stocke la cle sous la bonne entree sans toucher aux autres', () => {
    const result = setApiKey(defaultPreferences(), 'infoclimat', 'abc123abc');
    expect(result.apiKeys).toEqual({
      meteofrance: null,
      meteofranceObservations: null,
      infoclimat: 'abc123abc',
    });
  });

  it('garde la cle de Meteo-France sans espaces autour, et l efface avec null', () => {
    const withKey = setApiKey(defaultPreferences(), 'meteofrance', '  eyJhbGciOi.payload.sig  ');
    expect(withKey.apiKeys.meteofrance).toBe('eyJhbGciOi.payload.sig');
    expect(setApiKey(withKey, 'meteofrance', null).apiKeys.meteofrance).toBeNull();
  });

  it('ne garde jamais une cle illisible : elle vaut null, pas une chaine vide', () => {
    expect(setApiKey(defaultPreferences(), 'meteofrance', '   ').apiKeys.meteofrance).toBeNull();
    expect(
      setApiKey(defaultPreferences(), 'meteofrance', 'une cle').apiKeys.meteofrance,
    ).toBeNull();
  });
});

describe('setApiKey : la cle des observations de Meteo-France', () => {
  it('a sa propre entree, distincte de celle du bulletin d avalanche', () => {
    const withBulletin = setApiKey(defaultPreferences(), 'meteofrance', 'cle-du-bulletin-1');
    const both = setApiKey(withBulletin, 'meteofranceObservations', 'cle-des-observations-2');
    expect(both.apiKeys).toEqual({
      meteofrance: 'cle-du-bulletin-1',
      meteofranceObservations: 'cle-des-observations-2',
      infoclimat: null,
    });
    // Effacer l'une ne touche pas l'autre.
    const bulletinOnly = setApiKey(both, 'meteofranceObservations', null);
    expect(bulletinOnly.apiKeys.meteofrance).toBe('cle-du-bulletin-1');
    expect(bulletinOnly.apiKeys.meteofranceObservations).toBeNull();
  });

  it('nettoie la cle saisie et refuse une cle illisible', () => {
    const base = defaultPreferences();
    expect(
      setApiKey(base, 'meteofranceObservations', '  abcdef123456\n').apiKeys
        .meteofranceObservations,
    ).toBe('abcdef123456');
    expect(
      setApiKey(base, 'meteofranceObservations', 'une cle').apiKeys.meteofranceObservations,
    ).toBeNull();
  });
});

describe('observationsApiKey : la cle qui ouvre l API des observations', () => {
  const keys = { meteofrance: null, meteofranceObservations: null, infoclimat: null };

  it('prend la cle des observations quand elle existe', () => {
    expect(
      observationsApiKey({
        ...keys,
        meteofrance: 'cle-du-bulletin-1',
        meteofranceObservations: 'cle-des-observations-2',
      }),
    ).toBe('cle-des-observations-2');
  });

  it('retombe sur la cle du bulletin quand il n y en a pas : une seule application souscrite aux deux', () => {
    expect(observationsApiKey({ ...keys, meteofrance: 'cle-du-bulletin-1' })).toBe(
      'cle-du-bulletin-1',
    );
  });

  it('ne rend rien sans aucune cle, et ne tire rien de la cle d un autre service', () => {
    expect(observationsApiKey(keys)).toBeNull();
    expect(observationsApiKey({ ...keys, infoclimat: 'cle-infoclimat-3' })).toBeNull();
  });
});

describe('validApiKey', () => {
  it('rend la cle sans les espaces ou retours a la ligne d un copier-coller', () => {
    expect(validApiKey('  abcdef123456  ')).toBe('abcdef123456');
    expect(validApiKey('abcdef123456\n')).toBe('abcdef123456');
    expect(validApiKey('eyJ4NXQiOiJZVEE.eyJzdWIiOiJh-_b.c2ln+bmF0/dXJl==')).toBe(
      'eyJ4NXQiOiJZVEE.eyJzdWIiOiJh-_b.c2ln+bmF0/dXJl==',
    );
  });

  it('refuse ce qui ne peut pas etre une cle : vide, trop court, espace ou caractere hors ASCII au milieu', () => {
    const refused: unknown[] = [
      '',
      '   ',
      'abc',
      'cle avec espace',
      'cle\navec retour',
      'clé-accentuée-123',
      'cle-\u2014-tiret-123',
      'x'.repeat(4097),
      null,
      undefined,
      42,
      {},
    ];
    for (const value of refused) {
      expect(validApiKey(value), String(value)).toBeNull();
    }
  });

  it('accepte la longueur d une vraie cle (un jeton de plusieurs centaines de caracteres)', () => {
    const long = 'a'.repeat(1200);
    expect(validApiKey(long)).toBe(long);
    expect(validApiKey('a'.repeat(4096))).toBe('a'.repeat(4096));
    expect(validApiKey('a'.repeat(8))).toBe('a'.repeat(8));
    expect(validApiKey('a'.repeat(7))).toBeNull();
  });
});

describe('apiKeyFingerprint', () => {
  it('donne la meme empreinte courte a la meme cle, et une autre a une autre cle', () => {
    const first = apiKeyFingerprint('cle-meteofrance-1234');
    expect(first).toMatch(/^[0-9a-f]{8}$/);
    expect(apiKeyFingerprint('cle-meteofrance-1234')).toBe(first);
    expect(apiKeyFingerprint('cle-meteofrance-1235')).not.toBe(first);
  });

  it('ne laisse pas lire la cle : elle ne sert qu’a recharger un jeu quand la cle change', () => {
    const key = 'cle-meteofrance-1234';
    expect(apiKeyFingerprint(key)).not.toContain(key);
    expect(apiKeyFingerprint(key).length).toBe(8);
  });
});

describe('cle d API relue du stockage', () => {
  function store(apiKeys: unknown): void {
    const base = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify({ ...base, apiKeys }));
  }

  it('lit comme sans cle un enregistrement d avant la cle de Meteo-France', () => {
    store({ vigilance: null, infoclimat: null });
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: null,
      meteofranceObservations: null,
      infoclimat: null,
    });
  });

  it('lit comme sans cle un enregistrement sans entree du tout', () => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({ version: 1, favourites: [], units: { temperature: 'C', wind: 'kmh' } }),
    );
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: null,
      meteofranceObservations: null,
      infoclimat: null,
    });
  });

  it('garde une cle enregistree', () => {
    store({ meteofrance: 'abcdef123456', meteofranceObservations: null, infoclimat: null });
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: 'abcdef123456',
      meteofranceObservations: null,
      infoclimat: null,
    });
  });

  it('lit comme sans cle des observations un enregistrement d avant cette cle', () => {
    store({ meteofrance: 'abcdef123456', infoclimat: null });
    expect(readPreferences().apiKeys.meteofranceObservations).toBeNull();
    expect(readPreferences().apiKeys.meteofrance).toBe('abcdef123456');
  });

  it('garde la cle des observations enregistree, a cote de celle du bulletin', () => {
    store({
      meteofrance: 'abcdef123456',
      meteofranceObservations: 'ghijkl7890123',
      infoclimat: null,
    });
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: 'abcdef123456',
      meteofranceObservations: 'ghijkl7890123',
      infoclimat: null,
    });
  });

  it('ecarte une cle des observations abimee sans toucher a celle du bulletin', () => {
    store({ meteofrance: 'abcdef123456', meteofranceObservations: 'cle avec espace' });
    expect(readPreferences().apiKeys.meteofranceObservations).toBeNull();
    expect(readPreferences().apiKeys.meteofrance).toBe('abcdef123456');
    store({ meteofranceObservations: 42 });
    expect(readPreferences().apiKeys.meteofranceObservations).toBeNull();
  });

  it('ecarte une cle abimee dans le stockage au lieu de l envoyer a un service', () => {
    store({ meteofrance: 'cle avec espace', infoclimat: 12 });
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: null,
      meteofranceObservations: null,
      infoclimat: null,
    });
    store('pas un objet');
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: null,
      meteofranceObservations: null,
      infoclimat: null,
    });
    store(null);
    expect(readPreferences().apiKeys).toEqual({
      meteofrance: null,
      meteofranceObservations: null,
      infoclimat: null,
    });
  });
});

describe('repli memoire quand localStorage est indisponible', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    // @ts-expect-error simule un environnement sans localStorage (mode prive strict)
    delete globalThis.localStorage;
    resetMemoryPreferencesForTests();
  });

  afterEach(() => {
    globalThis.localStorage = originalLocalStorage;
    resetMemoryPreferencesForTests();
  });

  it('reste fonctionnel sans localStorage', () => {
    const withFavourite = addFavourite(defaultPreferences(), virieu).preferences;
    writePreferences(withFavourite);
    expect(readPreferences()).toEqual(withFavourite);
  });
});

describe('alertes', () => {
  const frost: AlertRule = {
    id: 'gel',
    placeId: virieu.id,
    variable: 'temperature',
    comparator: 'lt',
    threshold: 2,
    enabled: true,
  };

  it('ajoute, desactive puis retire une regle', () => {
    const added = addAlert(defaultPreferences(), frost);
    expect(added.alerts).toEqual([frost]);
    const toggled = toggleAlert(added, 'gel');
    expect(toggled.alerts[0]?.enabled).toBe(false);
    expect(removeAlert(toggled, 'gel').alerts).toEqual([]);
  });

  it('relit les regles enregistrees et ecarte une regle mal formee', () => {
    const stored = {
      ...defaultPreferences(),
      alerts: [frost, { id: 'x', placeId: virieu.id, variable: 'neige', comparator: 'gt' }],
    };
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(stored));
    expect(readPreferences().alerts).toEqual([frost]);
  });

  it('relit une regle d ecart entre modeles, et ecarte un type inconnu', () => {
    const spread: AlertRule = { ...frost, id: 'ecart', comparator: 'gt', kind: 'spread' };
    const value: AlertRule = { ...frost, id: 'valeur', kind: 'value' };
    const stored = {
      ...defaultPreferences(),
      alerts: [frost, spread, value, { ...frost, id: 'inconnu', kind: 'autre' }],
    };
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(stored));
    // Une regle sans `kind` (enregistree avant l'alerte d'ecart) reste une regle de valeur.
    expect(readPreferences().alerts).toEqual([frost, spread, value]);
  });

  it('relit une regle en probabilite, et ecarte un pourcentage absent ou hors de 1 a 100', () => {
    const proba: AlertRule = { ...frost, id: 'proba', kind: 'probability', probability: 40 };
    const stored = {
      ...defaultPreferences(),
      alerts: [
        proba,
        { ...proba, id: 'sans', probability: undefined },
        { ...proba, id: 'zero', probability: 0 },
        { ...proba, id: 'trop', probability: 101 },
        { ...proba, id: 'texte', probability: '40' },
      ],
    };
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(stored));
    expect(readPreferences().alerts).toEqual([proba]);
  });

  it('relit une regle d air, de pollens ou d UV, et ecarte une grandeur ou un sens invalide', () => {
    const air: AlertRule = {
      id: 'uv',
      kind: 'air',
      placeId: virieu.id,
      variable: 'uv',
      comparator: 'gt',
      threshold: 7,
      enabled: true,
    };
    const stored = {
      ...defaultPreferences(),
      alerts: [
        air,
        // Un UV « sous » un seuil n'existe pas ; ni une temperature rangee parmi les regles d'air.
        { ...air, id: 'sous', comparator: 'lt' },
        { ...air, id: 'autre', variable: 'temperature' },
        // Et une grandeur d'air sur une regle de valeur est refusee.
        { ...frost, id: 'melange', variable: 'pollen' },
      ],
    };
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(stored));
    expect(readPreferences().alerts).toEqual([air]);
  });

  it('vaut une liste vide quand le champ manque dans un enregistrement ancien', () => {
    const { alerts: _omitted, ...withoutAlerts } = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(withoutAlerts));
    expect(readPreferences().alerts).toEqual([]);
  });

  describe('plage d heures et pause', () => {
    const scheduled: AlertRule = {
      ...frost,
      id: 'nuit',
      hours: { fromHour: 22, toHour: 7 },
      pausedUntilUtcMs: Date.parse('2026-12-14T06:00:00Z'),
    };

    function readBack(alerts: unknown[]): readonly AlertRule[] {
      localStorage.setItem('meteo-fr:prefs', JSON.stringify({ ...defaultPreferences(), alerts }));
      return readPreferences().alerts;
    }

    it('relit une plage et une pause valides, telles quelles', () => {
      expect(readBack([scheduled])).toEqual([scheduled]);
    });

    it('garde la regle d avant ces champs, sans rien lui ajouter', () => {
      const [rule] = readBack([frost]);
      expect(rule).toEqual(frost);
      expect(rule).not.toHaveProperty('hours');
      expect(rule).not.toHaveProperty('pausedUntilUtcMs');
    });

    it('retire une plage illisible mais garde la regle, et sa pause', () => {
      const equal = { ...scheduled, id: 'egales', hours: { fromHour: 7, toHour: 7 } };
      const outOfRange = { ...scheduled, id: 'hors', hours: { fromHour: 7, toHour: 24 } };
      const text = { ...scheduled, id: 'texte', hours: '7-22' };
      const fractional = { ...scheduled, id: 'frac', hours: { fromHour: 7.5, toHour: 22 } };
      const read = readBack([equal, outOfRange, text, fractional]);
      expect(read.map((rule) => rule.id)).toEqual(['egales', 'hors', 'texte', 'frac']);
      for (const rule of read) {
        expect(rule).not.toHaveProperty('hours');
        expect(rule.pausedUntilUtcMs).toBe(scheduled.pausedUntilUtcMs);
      }
    });

    it('retire une pause illisible mais garde la regle, et sa plage', () => {
      const asText = { ...scheduled, id: 'texte', pausedUntilUtcMs: 'demain' };
      // JSON ne sait pas ecrire NaN ni l'infini : ils reviennent en null.
      const infinite = { ...scheduled, id: 'infinie', pausedUntilUtcMs: Number.POSITIVE_INFINITY };
      const read = readBack([asText, infinite]);
      expect(read.map((rule) => rule.id)).toEqual(['texte', 'infinie']);
      for (const rule of read) {
        expect(rule).not.toHaveProperty('pausedUntilUtcMs');
        expect(rule.hours).toEqual(scheduled.hours);
      }
    });

    it('retire les deux champs quand ils sont illisibles, ou garde l un sans l autre', () => {
      const bothBad = { ...frost, id: 'deux', hours: 'tout', pausedUntilUtcMs: 'jamais' };
      const onlyBadPause = { ...frost, id: 'pause', pausedUntilUtcMs: null };
      const onlyBadHours = {
        ...frost,
        id: 'plage',
        hours: { fromHour: -1, toHour: 3 },
        pausedUntilUtcMs: scheduled.pausedUntilUtcMs,
      };
      const [two, pause, hours] = readBack([bothBad, onlyBadPause, onlyBadHours]);
      expect(two).toEqual({ ...frost, id: 'deux' });
      expect(pause).toEqual({ ...frost, id: 'pause' });
      expect(hours).toEqual({
        ...frost,
        id: 'plage',
        pausedUntilUtcMs: scheduled.pausedUntilUtcMs,
      });
    });
  });
});

describe('setAlertPause', () => {
  const rule: AlertRule = {
    id: 'gel',
    placeId: virieu.id,
    variable: 'temperature',
    comparator: 'lt',
    threshold: 2,
    enabled: true,
    hours: { fromHour: 22, toHour: 7 },
  };
  const other: AlertRule = { ...rule, id: 'autre', hours: undefined };
  const until = Date.parse('2026-12-14T06:00:00Z');

  it('met la regle visee en pause, sans toucher ni aux autres ni a ses autres champs', () => {
    const base = addAlert(addAlert(defaultPreferences(), rule), other);
    const paused = setAlertPause(base, 'gel', until);
    expect(paused.alerts[0]).toEqual({ ...rule, pausedUntilUtcMs: until });
    expect(paused.alerts[1]).toEqual(other);
  });

  it('la reprend : le champ disparait, la regle redevient celle d avant', () => {
    const paused = setAlertPause(addAlert(defaultPreferences(), rule), 'gel', until);
    const resumed = setAlertPause(paused, 'gel', null);
    expect(resumed.alerts[0]).toEqual(rule);
    expect(resumed.alerts[0]).not.toHaveProperty('pausedUntilUtcMs');
  });

  it('ne change rien pour une regle inconnue', () => {
    const base = addAlert(defaultPreferences(), rule);
    expect(setAlertPause(base, 'inconnue', until).alerts).toEqual(base.alerts);
  });

  it('survit a une ecriture suivie d une relecture', () => {
    writePreferences(setAlertPause(addAlert(defaultPreferences(), rule), 'gel', until));
    expect(readPreferences().alerts[0]).toEqual({ ...rule, pausedUntilUtcMs: until });
  });
});

describe('setPeakKwp', () => {
  it('enregistre une puissance crete valide, arrondie au dixieme', () => {
    expect(setPeakKwp(defaultPreferences(), 3.04).solar).toEqual({ peakKwp: 3 });
    expect(setPeakKwp(defaultPreferences(), 6.26).solar).toEqual({ peakKwp: 6.3 });
  });

  it('retombe a null pour une valeur absente, nulle, negative, infinie ou demesuree', () => {
    const base = setPeakKwp(defaultPreferences(), 3);
    for (const invalid of [null, 0, -2, Number.NaN, Number.POSITIVE_INFINITY, 101]) {
      expect(setPeakKwp(base, invalid).solar).toEqual({ peakKwp: null });
    }
  });

  it('ne touche a aucun autre champ', () => {
    const base = setTheme(defaultPreferences(), 'dark');
    expect(setPeakKwp(base, 3).theme).toBe('dark');
  });
});

describe('readPreferences, puissance crete', () => {
  it('ecarte une puissance illisible ou une section solaire absente', () => {
    const stored = { ...defaultPreferences(), solar: { peakKwp: 'beaucoup' } };
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(stored));
    expect(readPreferences().solar).toEqual({ peakKwp: null });
    const { solar: _solar, ...withoutSolar } = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(withoutSolar));
    expect(readPreferences().solar).toEqual({ peakKwp: null });
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({ ...defaultPreferences(), solar: { peakKwp: 4.5 } }),
    );
    expect(readPreferences().solar).toEqual({ peakKwp: 4.5 });
  });
});

describe('lecture rapide', () => {
  it('est desactivee par defaut, et se regle sans toucher au reste', () => {
    expect(defaultPreferences().display).toEqual({ quick: false });
    const quick = setQuickReading(setTheme(defaultPreferences(), 'dark'), true);
    expect(quick.display.quick).toBe(true);
    expect(quick.theme).toBe('dark');
    expect(setQuickReading(quick, false).display.quick).toBe(false);
  });

  it('se relit, et vaut lecture complete pour un enregistrement ancien ou illisible', () => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify(setQuickReading(defaultPreferences(), true)),
    );
    expect(readPreferences().display.quick).toBe(true);
    const { display: _omitted, ...old } = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(old));
    expect(readPreferences().display.quick).toBe(false);
    localStorage.setItem('meteo-fr:prefs', JSON.stringify({ ...old, display: { quick: 'oui' } }));
    expect(readPreferences().display.quick).toBe(false);
  });
});

describe('direction visuelle', () => {
  it('est le carnet par defaut, et se regle sans toucher au reste', () => {
    expect(defaultPreferences().direction).toBe('carnet');
    const consoleDirection = setDirection(
      setQuickReading(setTheme(defaultPreferences(), 'dark'), true),
      'console',
    );
    expect(consoleDirection.direction).toBe('console');
    expect(consoleDirection.theme).toBe('dark');
    expect(consoleDirection.display.quick).toBe(true);
    expect(setDirection(consoleDirection, 'carnet').direction).toBe('carnet');
    // Les autres reglages ne touchent pas non plus a la direction.
    expect(setTheme(consoleDirection, 'light').direction).toBe('console');
    expect(setQuickReading(consoleDirection, false).direction).toBe('console');
  });

  it('se relit, et vaut le carnet pour un enregistrement ancien ou illisible', () => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify(setDirection(defaultPreferences(), 'lisible')),
    );
    expect(readPreferences().direction).toBe('lisible');
    // Un enregistrement d'avant les directions n'a pas de `direction` : le carnet, l'aspect d'origine.
    const { direction: _omitted, ...old } = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(old));
    expect(readPreferences().direction).toBe('carnet');
    for (const unreadable of ['neon', 3, null, ['ciel'], { id: 'ciel' }]) {
      localStorage.setItem('meteo-fr:prefs', JSON.stringify({ ...old, direction: unreadable }));
      expect(readPreferences().direction).toBe('carnet');
    }
  });
});

describe('actualisation automatique', () => {
  it('est toutes les heures par defaut, et se regle sans toucher au reste', () => {
    expect(defaultPreferences().refresh).toEqual({ hours: 1 });
    const two = setRefreshHours(setTheme(defaultPreferences(), 'dark'), 2);
    expect(two.refresh.hours).toBe(2);
    expect(two.theme).toBe('dark');
    expect(setRefreshHours(two, 0).refresh.hours).toBe(0);
  });

  it('se relit, jamais coupee par erreur : un enregistrement ancien ou illisible vaut toutes les heures', () => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify(setRefreshHours(defaultPreferences(), 0)),
    );
    expect(readPreferences().refresh.hours).toBe(0);
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify(setRefreshHours(defaultPreferences(), 2)),
    );
    expect(readPreferences().refresh.hours).toBe(2);
    const { refresh: _omitted, ...old } = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(old));
    expect(readPreferences().refresh.hours).toBe(1);
    for (const bad of [{ hours: 'oui' }, { hours: 3 }, { hours: null }, 'texte', null, 7]) {
      localStorage.setItem('meteo-fr:prefs', JSON.stringify({ ...old, refresh: bad }));
      expect(readPreferences().refresh.hours).toBe(1);
    }
  });

  it('refuse un rythme hors des trois permis', () => {
    expect(setRefreshHours(defaultPreferences(), 5 as unknown as 1).refresh.hours).toBe(1);
  });
});

describe('seuils de « Quand ? »', () => {
  const WRITTEN: SlotThresholds = {
    rainMaxMm: 0.2,
    gustMaxKmh: 40,
    tempMinC: 8,
    tempMaxC: 22,
    hours: { fromHour: 9, toHour: 18 },
  };

  it('sont vides par defaut, se reglent sans toucher au reste et se relisent', () => {
    expect(defaultPreferences().slots).toEqual(NO_SLOT_THRESHOLDS);
    const written = setSlotThresholds(setTheme(defaultPreferences(), 'dark'), WRITTEN);
    expect(written.slots).toEqual(WRITTEN);
    expect(written.theme).toBe('dark');
    writePreferences(written);
    expect(readPreferences().slots).toEqual(WRITTEN);
    expect(setSlotThresholds(written, NO_SLOT_THRESHOLDS).slots).toEqual(NO_SLOT_THRESHOLDS);
  });

  it('ecartent ce qui est illisible : un enregistrement ancien ou abime vaut aucun seuil', () => {
    const { slots: _omitted, ...old } = defaultPreferences();
    localStorage.setItem('meteo-fr:prefs', JSON.stringify(old));
    expect(readPreferences().slots).toEqual(NO_SLOT_THRESHOLDS);
    for (const bad of [
      'texte',
      null,
      7,
      { rainMaxMm: 'beaucoup' },
      { tempMinC: 30, tempMaxC: 10 },
    ]) {
      localStorage.setItem('meteo-fr:prefs', JSON.stringify({ ...old, slots: bad }));
      expect(readPreferences().slots).toEqual(NO_SLOT_THRESHOLDS);
    }
    // Un seuil lisible reste quand un autre est abime.
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({ ...old, slots: { rainMaxMm: 0.5, gustMaxKmh: -3 } }),
    );
    expect(readPreferences().slots).toEqual({ ...NO_SLOT_THRESHOLDS, rainMaxMm: 0.5 });
  });

  it('refusent un seuil hors bornes au moment de l ecrire', () => {
    const written = setSlotThresholds(defaultPreferences(), { ...WRITTEN, rainMaxMm: 900 });
    expect(written.slots.rainMaxMm).toBeNull();
    expect(written.slots.gustMaxKmh).toBe(40);
  });
});
