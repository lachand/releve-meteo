import { describe, expect, it } from 'vitest';
import type {
  SeaLevelOutlook,
  TideExtreme,
  WaveComponent,
  WaveHour,
  WaveOutlook,
} from '../domain/marine';
import {
  SEA_CAVEAT,
  SEA_COMPONENTS_NOTE,
  SEA_LEVEL_NOTE,
  SEA_TIDE_TIMES_NOTE,
  SEA_WATER_NOTE,
  currentSeaSentence,
  levelCell,
  metresCell,
  missingSeaSentence,
  peakSeaSentence,
  seaComponentsSentence,
  seaLevelSentence,
  seaProvision,
  seaTemperatureSentence,
  tideExtremeText,
} from './marinePresentation';

const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');

const NONE: WaveComponent = { height: null, period: null, direction: null };

const HOUR: WaveHour & { readonly height: number } = {
  time: '2026-09-28T10:00',
  height: 0.8,
  period: 7,
  direction: 270,
  swell: { height: 0.4, period: 9, direction: 225 },
  windWave: { height: 0.5, period: 3, direction: 0 },
  seaTemperature: 15.9,
  seaLevel: 0.43,
};

const OUTLOOK: WaveOutlook = {
  current: HOUR,
  peak: { time: '2026-09-28T12:00', height: 2.1, period: 9 },
  hours: [HOUR],
};

/** La meme fenetre, dont l'heure courante change : seules `hours` servent aux nouvelles phrases. */
function outlookOf(over: Partial<WaveHour>): WaveOutlook {
  return { ...OUTLOOK, hours: [{ ...HOUR, ...over }] };
}

const LEVEL: SeaLevelOutlook = {
  current: 0.43,
  trend: 'rising',
  range: 4.87,
  significant: true,
  extremes: [],
};

describe('currentSeaSentence', () => {
  it('dit l etat de la mer, la hauteur, la periode et d ou viennent les vagues', () => {
    expect(plain(currentSeaSentence(OUTLOOK))).toBe(
      'Mer belle : vagues de 0,8 m, période 7 s, venant du O.',
    );
  });

  it('omet la periode et la direction quand elles manquent, et se tait sans hauteur', () => {
    const bare: WaveOutlook = {
      ...OUTLOOK,
      current: { ...HOUR, height: 3, period: null, direction: null },
    };
    expect(plain(currentSeaSentence(bare))).toBe('Mer forte : vagues de 3,0 m.');
    expect(currentSeaSentence({ ...OUTLOOK, current: null })).toBeNull();
  });
});

describe('peakSeaSentence', () => {
  it('dit le pic, son heure, sa periode et l etat de la mer', () => {
    expect(plain(peakSeaSentence(OUTLOOK, 48))).toBe(
      'Pic des 48 prochaines heures : 2,1 m lundi 12h, période 9 s (mer agitée).',
    );
  });

  it('omet la periode absente, et se tait sans pic', () => {
    expect(
      plain(
        peakSeaSentence(
          { ...OUTLOOK, peak: { time: '2026-09-28T12:00', height: 1, period: null } },
          48,
        ),
      ),
    ).not.toContain('période');
    expect(peakSeaSentence({ ...OUTLOOK, peak: null }, 48)).toBeNull();
  });

  it('rappelle que ce n est ni une mesure ni un avis de navigation', () => {
    expect(SEA_CAVEAT).toContain('pas une mesure de bouée');
    expect(SEA_CAVEAT).toContain('vagues-submersion');
  });
});

describe('seaComponentsSentence', () => {
  it('dit la houle et le clapot de l heure courante, chacun avec sa hauteur, sa periode et son origine', () => {
    expect(plain(seaComponentsSentence(OUTLOOK))).toBe(
      'Houle de 0,4 m, période 9 s, venant du SO ; clapot de 0,5 m, période 3 s, venant du N.',
    );
  });

  it('omet la periode et la direction qui manquent', () => {
    const sparse = outlookOf({
      swell: { height: 0.4, period: null, direction: null },
      windWave: { height: 0.5, period: 3, direction: null },
    });
    expect(plain(seaComponentsSentence(sparse))).toBe(
      'Houle de 0,4 m ; clapot de 0,5 m, période 3 s.',
    );
  });

  it('dit qu une des deux familles n est pas fournie, sans la donner pour nulle', () => {
    expect(plain(seaComponentsSentence(outlookOf({ windWave: NONE })))).toBe(
      'Houle de 0,4 m, période 9 s, venant du SO ; clapot non fourni.',
    );
    expect(plain(seaComponentsSentence(outlookOf({ swell: NONE })))).toBe(
      'Houle non fournie ; clapot de 0,5 m, période 3 s, venant du N.',
    );
  });

  it('lit un clapot de zero pour ce qu il est : une mer sans clapot, pas une donnee absente', () => {
    expect(
      plain(
        seaComponentsSentence(
          outlookOf({ windWave: { height: 0, period: null, direction: null } }),
        ),
      ),
    ).toBe('Houle de 0,4 m, période 9 s, venant du SO ; clapot de 0,0 m.');
  });

  it('se tait quand ni la houle ni le clapot ne sont connus, ou sans heure', () => {
    expect(seaComponentsSentence(outlookOf({ swell: NONE, windWave: NONE }))).toBeNull();
    expect(seaComponentsSentence({ ...OUTLOOK, hours: [] })).toBeNull();
  });

  it('parle de l heure courante meme quand la hauteur totale y manque', () => {
    const unknownTotal: WaveOutlook = { ...outlookOf({ height: null }), current: null };
    expect(plain(seaComponentsSentence(unknownTotal))).toContain('Houle de 0,4 m');
  });
});

describe('seaTemperatureSentence', () => {
  it('dit la temperature de l eau en surface, arrondie au degre', () => {
    expect(plain(seaTemperatureSentence(OUTLOOK))).toBe('Température de l’eau en surface : 16 °C.');
  });

  it('n affiche jamais « moins zero » pour une eau juste sous zero', () => {
    expect(plain(seaTemperatureSentence(outlookOf({ seaTemperature: -0.4 })))).toBe(
      'Température de l’eau en surface : 0 °C.',
    );
  });

  it('garde un signe moins typographique sous zero', () => {
    expect(plain(seaTemperatureSentence(outlookOf({ seaTemperature: -1.4 })))).toBe(
      'Température de l’eau en surface : \u22121 °C.',
    );
  });

  it('se tait quand la temperature manque : jamais zero', () => {
    expect(seaTemperatureSentence(outlookOf({ seaTemperature: null }))).toBeNull();
    expect(seaTemperatureSentence({ ...OUTLOOK, hours: [] })).toBeNull();
  });
});

describe('seaLevelSentence', () => {
  it('dit que la mer monte et le niveau actuel', () => {
    expect(plain(seaLevelSentence(LEVEL, 48))).toBe('La mer monte : niveau actuel +0,4 m.');
  });

  it('dit que la mer descend, avec un signe moins typographique', () => {
    expect(plain(seaLevelSentence({ ...LEVEL, current: -1.24, trend: 'falling' }, 48))).toBe(
      'La mer descend : niveau actuel \u22121,2 m.',
    );
  });

  it('donne le niveau sans tendance quand l heure suivante manque ou ne change rien', () => {
    expect(plain(seaLevelSentence({ ...LEVEL, trend: null }, 48))).toBe(
      'Niveau actuel de la mer : +0,4 m.',
    );
  });

  it('se tait sur le niveau actuel quand il manque, la marée restant dite par ses extrêmes', () => {
    expect(seaLevelSentence({ ...LEVEL, current: null, trend: null }, 48)).toBeNull();
  });

  it('dit sans marée sensible l écart réel, au centimètre, et la fenêtre', () => {
    const calm: SeaLevelOutlook = {
      current: -0.43,
      trend: null,
      range: 0.24,
      significant: false,
      extremes: [],
    };
    expect(plain(seaLevelSentence(calm, 48))).toBe(
      'Le niveau de la mer ne varie que de 0,24 m sur 48 heures : pas de marée sensible ici.',
    );
  });

  it('ne laisse pas un écart de 0,49 m s afficher 0,5 m, le seuil de la marée', () => {
    const edge: SeaLevelOutlook = {
      current: 0,
      trend: null,
      range: 0.49,
      significant: false,
      extremes: [],
    };
    expect(plain(seaLevelSentence(edge, 48))).toContain('0,49 m');
  });
});

describe('tideExtremeText', () => {
  const high: TideExtreme = { kind: 'high', time: '2026-12-13T15:00', level: 2.27 };
  const low: TideExtreme = { kind: 'low', time: '2026-12-13T21:00', level: -2.21 };

  it('dit la pleine mer avec son jour, son heure approximative et son niveau signé', () => {
    expect(plain(tideExtremeText(high))).toBe('Pleine mer dimanche vers 15h : +2,3 m');
  });

  it('dit la basse mer avec un signe moins typographique', () => {
    expect(plain(tideExtremeText(low))).toBe('Basse mer dimanche vers 21h : \u22122,2 m');
  });
});

describe('cases du tableau', () => {
  it('metresCell : une hauteur avec son unité, un tiret pour une valeur absente, un zéro lu comme zéro', () => {
    expect(plain(metresCell(0.4))).toBe('0,4 m');
    expect(plain(metresCell(0))).toBe('0,0 m');
    expect(metresCell(null)).toBe('–');
  });

  it('levelCell : un niveau signé avec son unité, un tiret pour une valeur absente', () => {
    expect(plain(levelCell(2.27))).toBe('+2,3 m');
    expect(plain(levelCell(-2.21))).toBe('\u22122,2 m');
    expect(plain(levelCell(0))).toBe('0,0 m');
    expect(levelCell(null)).toBe('–');
  });
});

describe('seaProvision et missingSeaSentence', () => {
  it('dit ce que le service fournit sur la fenêtre', () => {
    expect(seaProvision(OUTLOOK, LEVEL)).toEqual({
      components: true,
      temperature: true,
      level: true,
    });
    const bare = outlookOf({ swell: NONE, windWave: NONE, seaTemperature: null, seaLevel: null });
    expect(seaProvision(bare, null)).toEqual({
      components: false,
      temperature: false,
      level: false,
    });
  });

  it('compte une quantité fournie dès qu une heure de la fenêtre la donne', () => {
    const later: WaveOutlook = {
      ...OUTLOOK,
      hours: [
        { ...HOUR, swell: NONE, windWave: NONE, seaTemperature: null },
        { ...HOUR, time: '2026-09-28T11:00', swell: NONE, windWave: NONE, seaTemperature: 15.8 },
        {
          ...HOUR,
          time: '2026-09-28T12:00',
          windWave: { height: 0.2, period: null, direction: null },
        },
      ],
    };
    expect(seaProvision(later, null)).toEqual({
      components: true,
      temperature: true,
      level: false,
    });
  });

  it('énumère ce qui manque, et se tait quand tout est fourni', () => {
    expect(missingSeaSentence({ components: true, temperature: true, level: true })).toBeNull();
    expect(missingSeaSentence({ components: false, temperature: true, level: true })).toBe(
      'Non fourni par le service pour ce point : la houle et le clapot.',
    );
    expect(missingSeaSentence({ components: true, temperature: false, level: true })).toBe(
      'Non fourni par le service pour ce point : la température de l’eau.',
    );
    expect(missingSeaSentence({ components: false, temperature: false, level: false })).toBe(
      'Non fourni par le service pour ce point : la houle, le clapot, la température de l’eau et le niveau de la mer.',
    );
  });
});

describe('réserves de la mer', () => {
  it('la houle et le clapot sont définis, et leur somme n est pas la hauteur totale', () => {
    expect(SEA_COMPONENTS_NOTE).toContain('La houle vient de loin');
    expect(SEA_COMPONENTS_NOTE).toContain('Le clapot est levé par le vent');
    expect(SEA_COMPONENTS_NOTE).toContain('pas la somme');
  });

  it('la température de l eau est celle d une grille de 8 km, pas celle de la plage', () => {
    expect(SEA_WATER_NOTE).toContain('grille d’environ 8 km');
    expect(SEA_WATER_NOTE).toContain('pas la mesure d’une plage');
  });

  it('le niveau a sa référence, et ne remplace ni l annuaire des marées ni un avis de navigation', () => {
    expect(SEA_LEVEL_NOTE).toContain('niveau moyen de la mer');
    expect(SEA_LEVEL_NOTE).toContain('pas du zéro des cartes marines');
    expect(SEA_LEVEL_NOTE).toContain('annuaire des marées du SHOM');
    expect(SEA_LEVEL_NOTE).toContain('naviguer');
    // Le point de mer lu peut etre a plusieurs kilometres du port : la reserve le dit.
    expect(SEA_LEVEL_NOTE).toContain('point de mer le plus proche');
  });

  it('les heures de pleine et de basse mer sont dites à une heure près, à part de la réserve du niveau', () => {
    expect(SEA_TIDE_TIMES_NOTE).toContain('valeurs horaires');
    expect(SEA_TIDE_TIMES_NOTE).toContain('à une heure près');
    expect(SEA_LEVEL_NOTE).not.toContain('à une heure près');
  });

  it('aucune phrase ne contient de tiret long ni d espace fine', () => {
    const forbidden = [0x2014, 0x2013, 0x202f].map((code) => String.fromCharCode(code));
    const texts = [
      SEA_CAVEAT,
      SEA_COMPONENTS_NOTE,
      SEA_WATER_NOTE,
      SEA_LEVEL_NOTE,
      SEA_TIDE_TIMES_NOTE,
      plain(seaComponentsSentence(OUTLOOK)),
      plain(seaTemperatureSentence(OUTLOOK)),
      plain(seaLevelSentence(LEVEL, 48)),
      plain(missingSeaSentence({ components: false, temperature: false, level: false })),
    ];
    for (const text of texts) {
      for (const character of forbidden) {
        expect(text).not.toContain(character);
      }
    }
  });
});
