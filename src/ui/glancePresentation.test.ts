import { describe, expect, it } from 'vitest';
import type { VerificationReport } from '../data/clients/verification';
import type { StationReport } from '../data/repository';
import type { CalibrationSummary } from '../domain/calibration';
import type { SelectionAudit } from '../domain/selectionAudit';
import type { StationCheck } from '../domain/stationCheck';
import type { ModelVerification } from '../domain/reliability';
import type { YesterdayReview } from '../domain/yesterdayReview';
import type { DatasetState } from './hooks/useDataset';
import { glanceBilanContent, glanceItems, glanceShareText } from './glancePresentation';
import { AUDIT_EMPTY_SENTENCE } from './selectionAuditPresentation';
import type { GlanceInput } from './glancePresentation';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

const STATION = {
  id: '07480',
  name: 'Lyon / Bron',
  latitude: 45.7,
  longitude: 4.9,
  elevation: 200,
};
const REPORT = {
  match: { station: STATION, distanceKm: 8, elevationDelta: 30 },
  records: [],
  models: null,
  previousDay: null,
  snapshots: [],
} as unknown as StationReport;

function ready<T>(value: T): DatasetState<T> {
  return { status: 'ready', value, fetchedAt: 0, stale: false };
}

const CHECK: StationCheck = {
  latest: {
    time: '2026-09-28T12:00',
    temperature: { value: 26, provenance: 'observed' },
  } as StationCheck['latest'],
  ageMinutes: 207,
  stale: false,
  gaps: [
    { model: 'icon_d2', temperature: 25.9, gap: -0.1, recentMeanGap: -0.2, recentPairs: 12 },
    { model: 'arome', temperature: 27.1, gap: 1.1, recentMeanGap: 0.9, recentPairs: 12 },
  ],
};

function verified(
  model: ModelVerification['model'],
  mae: number,
  reference: ModelVerification['reference'] = 'observed',
): ModelVerification {
  return {
    model,
    variable: 'temperature',
    leadDays: 1,
    stats: { mae, bias: 0, rmse: mae, count: 612 },
    rain: null,
    sampleCount: 612,
    status: 'ready',
    reference,
  };
}

const VERIFICATION: VerificationReport = {
  verifications: [verified('arome', 1.1), verified('icon_d2', 0.9)],
  references: [],
  observedUntil: null,
  baselines: { references: [], models: [] },
};

const YESTERDAY: YesterdayReview = {
  date: '2026-09-27',
  hours: 24,
  observedMin: 11,
  observedMax: 22,
  models: [{ model: 'icon_d2', pairs: 24, bias: 0.1, mae: 0.6, minGap: 0, maxGap: 0 }],
};

const CALIBRATION: CalibrationSummary = {
  days: 14,
  from: '2026-09-14',
  to: '2026-09-27',
  levels: [],
  graded: true,
};

const AUDIT: SelectionAudit = {
  days: [],
  compared: 12,
  notCompared: 0,
  closest: 7,
  topTwo: 10,
  meanGap: 0.3,
  retainedMeanMae: 0.9,
  fixed: [],
  conclusive: true,
};

function input(overrides: Partial<GlanceInput> = {}): GlanceInput {
  return {
    station: { state: ready(REPORT), check: CHECK, activeModel: 'icon_d2' },
    verification: ready(VERIFICATION),
    yesterday: YESTERDAY,
    calibration: CALIBRATION,
    audit: AUDIT,
    ...overrides,
  };
}

describe('glanceItems', () => {
  it('donne toujours cinq lignes, dans le même ordre, chacune renvoyant à sa section', () => {
    const items = glanceItems(input());
    expect(items.map((item) => item.key)).toEqual([
      'station',
      'verification',
      'yesterday',
      'confidence',
      'selection',
    ]);
    expect(items.map((item) => item.sectionId)).toEqual([
      'controle',
      'qui-a-vu-juste',
      'hier',
      'confiance',
      'choix',
    ]);
    expect(items.every((item) => item.status === 'ready')).toBe(true);
    // Même chargement en cours, les cinq lignes existent : la mise en page ne bouge pas.
    expect(
      glanceItems(
        input({ calibration: undefined, audit: undefined, verification: { status: 'loading' } }),
      ),
    ).toHaveLength(5);
  });

  it('dit, pour le dernier relevé, ce qui est mesuré et ce que le modèle retenu prévoyait', () => {
    const [station] = glanceItems(input());
    expect(plain(station?.text ?? '')).toBe(
      'Mesuré à Lyon / Bron à 12h : 26 °C (il y a 3 h 27). ICON-D2 donnait 25,9 °C au même endroit à la même heure (écart −0,1 °C).',
    );
  });

  it('signale un relevé ancien, et un modèle retenu sans valeur à l’heure du relevé', () => {
    const [stale] = glanceItems(
      input({
        station: { state: ready(REPORT), check: { ...CHECK, stale: true }, activeModel: 'icon_d2' },
      }),
    );
    expect(stale?.text).toContain('Relevé ancien : la station publie avec retard');
    const [noValue] = glanceItems(
      input({ station: { state: ready(REPORT), check: CHECK, activeModel: 'gfs' } }),
    );
    expect(plain(noValue?.text ?? '')).toBe(
      'Mesuré à Lyon / Bron à 12h : 26 °C (il y a 3 h 27). Le modèle retenu n’a pas de valeur au point de la station à cette heure.',
    );
  });

  it('ne compare rien quand aucun modèle n’est retenu, et le dit', () => {
    const [station] = glanceItems(
      input({ station: { state: ready(REPORT), check: CHECK, activeModel: null } }),
    );
    expect(station?.status).toBe('ready');
    expect(plain(station?.text ?? '')).toBe(
      'Mesuré à Lyon / Bron à 12h : 26 °C (il y a 3 h 27). Aucun modèle n’est retenu à cette heure : pas d’écart.',
    );
  });

  it('dit pourquoi le contrôle au réel manque, sans rien inventer', () => {
    const statuses = (station: GlanceInput['station']) => glanceItems(input({ station }))[0];
    expect(
      statuses({ state: { status: 'loading' }, check: null, activeModel: null }),
    ).toMatchObject({
      status: 'collecting',
      text: 'Lecture du dernier relevé de la station…',
    });
    expect(
      statuses({
        state: { status: 'error', failure: { kind: 'network' } },
        check: null,
        activeModel: null,
      }),
    ).toMatchObject({
      status: 'unavailable',
      text: 'Relevé de station indisponible pour l’instant.',
    });
    expect(
      statuses({ state: ready({ ...REPORT, match: null }), check: null, activeModel: null }),
    ).toMatchObject({ status: 'unavailable' });
    expect(statuses({ state: ready(REPORT), check: null, activeModel: null })).toMatchObject({
      status: 'collecting',
      text: 'La station Lyon / Bron n’a publié aucun relevé de température ces 60 dernières heures.',
    });
  });

  it('classe les modèles sur 30 jours et dit la référence : mesurée, ou réanalyse estimée', () => {
    const [, observed] = glanceItems(input());
    expect(plain(observed?.text ?? '')).toBe(
      'Sur les 30 derniers jours, ICON-D2 a été le plus juste pour la température prévue la veille : 0,9 °C d’erreur moyenne face aux mesures de la station, devant AROME (1,1 °C).',
    );
    const [, estimated] = glanceItems(
      input({
        verification: ready({
          ...VERIFICATION,
          verifications: [verified('arome', 1.1, 'estimated')],
        }),
      }),
    );
    expect(plain(estimated?.text ?? '')).toBe(
      'Sur les 30 derniers jours, AROME a été le seul modèle noté pour la température prévue la veille : 1,1 °C d’erreur moyenne face à la réanalyse ERA5 (estimée, pas une mesure).',
    );
  });

  it('ne classe pas sans mesure appariée, et dit quand la vérification est absente', () => {
    const collecting = glanceItems(
      input({
        verification: ready({
          ...VERIFICATION,
          verifications: [{ ...verified('arome', 1), status: 'collecting', stats: null }],
        }),
      }),
    )[1];
    expect(collecting).toMatchObject({ status: 'collecting' });
    expect(collecting?.text).toContain('Pas encore assez de mesures appariées');
    expect(
      glanceItems(input({ verification: { status: 'error', failure: { kind: 'network' } } }))[1],
    ).toMatchObject({ status: 'unavailable', text: 'Vérification indisponible pour l’instant.' });
    expect(glanceItems(input({ verification: { status: 'loading' } }))[1]).toMatchObject({
      status: 'collecting',
    });
  });

  it('reprend le bilan d’hier tel que l’écran le dit, ou dit ce qui manque', () => {
    const [, , yesterday] = glanceItems(input());
    expect(plain(yesterday?.text ?? '')).toContain(
      'Dimanche 27 septembre 2026, la station Lyon / Bron a mesuré de 11 °C à 22 °C. Prévu la veille, c’est ICON-D2 qui a vu le plus juste',
    );
    expect(yesterday?.label).toBe('Hier');
    // L'intitule dit « Hier » : la phrase ne le répète pas, et garde sa majuscule.
    expect(yesterday?.text.startsWith('Hier')).toBe(false);
    expect(yesterday?.text.startsWith('Dimanche')).toBe(true);
    expect(glanceItems(input({ yesterday: null }))[2]).toMatchObject({
      status: 'collecting',
      text: 'Pas encore de bilan d’hier : il faut les mesures de la station et la prévision gardée la veille.',
    });
    // Tant que la station est en lecture, le bilan d'hier l'est aussi : on ne dit pas qu'il manque.
    expect(
      glanceItems(
        input({
          yesterday: null,
          station: { state: { status: 'loading' }, check: null, activeModel: null },
        }),
      )[2],
    ).toMatchObject({ status: 'collecting', text: 'Lecture du bilan d’hier…' });
  });

  it('dit la confiance vérifiée : jamais de conclusion avant assez de jours', () => {
    const [, , , graded] = glanceItems(input());
    expect(plain(graded?.text ?? '')).toBe(
      '14 jours vérifiés (annoncé la veille, mesuré par la station) : Jusqu’ici, la confiance élevée s’est montrée plus juste que la confiance basse : le niveau annoncé dit quelque chose.',
    );
    const [, , , early] = glanceItems(
      input({ calibration: { ...CALIBRATION, days: 3, graded: null } }),
    );
    expect(early?.text).toContain('Pas encore assez de jours pour juger la confiance');
    // Pas de conclusion : la ligne attend, elle n'est pas donnée pour acquise (ni partagée).
    expect(early?.status).toBe('collecting');
    // Un seul jour s'écrit au singulier.
    const [, , , single] = glanceItems(input({ calibration: { ...CALIBRATION, days: 1 } }));
    expect(plain(single?.text ?? '')).toContain('1 jour vérifié (annoncé la veille');
    expect(glanceItems(input({ calibration: null }))[3]).toMatchObject({
      status: 'collecting',
      text: 'Pas encore de jour vérifié : ouvrez ce lieu un jour, une station mesure le lendemain.',
    });
    expect(glanceItems(input({ calibration: undefined }))[3]).toMatchObject({
      status: 'collecting',
      text: 'Lecture de la confiance vérifiée…',
    });
  });

  it('dit le choix du modèle : conclu à partir de 8 jours, sinon ce qui est compté', () => {
    const [, , , , selection] = glanceItems(input());
    expect(plain(selection?.text ?? '')).toBe(
      'Le modèle retenu a été le plus proche de la mesure 7 jours sur 12 (écart moyen avec le meilleur après coup : 0,3 °C).',
    );
    const [, , , , early] = glanceItems(
      input({ audit: { ...AUDIT, conclusive: false, compared: 4 } }),
    );
    expect(plain(early?.text ?? '')).toBe(
      'Pas encore assez de jours pour juger le choix : 4 jours comparés sur 8 nécessaires.',
    );
    expect(glanceItems(input({ audit: null }))[4]).toMatchObject({
      status: 'collecting',
      text: AUDIT_EMPTY_SENTENCE,
    });
    expect(glanceItems(input({ audit: undefined }))[4]).toMatchObject({
      status: 'collecting',
      text: 'Lecture de l’audit du choix…',
    });
  });

  it('dit chaque fois ce qui est mesuré ou prévu : la provenance est dans les mots', () => {
    // Règle 7 : toute donnée affichée porte sa provenance, vérifiée ici et pas seulement voulue.
    for (const item of glanceItems(input())) {
      expect(item.text, item.key).toMatch(/mesur|prévu|prévoy|annonc|estimée/i);
    }
  });
});

describe('glanceShareText', () => {
  it('met le lieu, la date et les lignes prêtes ; les lignes en attente ne sont pas partagées', () => {
    const text = glanceShareText({
      placeName: 'Lyon',
      dateLabel: 'lundi 28 septembre 2026',
      items: glanceItems(input({ calibration: null })),
      url: 'https://releve.example/?lat=45.7578&lon=4.832&vue=fiabilite',
    });
    expect(plain(text).split('\n')[0]).toBe('Fiabilité à Lyon, lundi 28 septembre 2026 (Relevé)');
    expect(text).toContain('Dernier relevé : Mesuré à Lyon / Bron');
    expect(text).toContain('Choix du modèle : Le modèle retenu a été le plus proche');
    expect(text).not.toContain('Confiance annoncée');
    expect(text).toContain(
      'Chaque ligne met face à face ce que les modèles avaient prévu et ce que la station a mesuré.',
    );
    expect(
      text.trimEnd().endsWith('https://releve.example/?lat=45.7578&lon=4.832&vue=fiabilite'),
    ).toBe(true);
  });
});

describe('glanceBilanContent', () => {
  const url = 'https://releve.example/?lat=45.7578&lon=4.832&vue=fiabilite';
  const dateLabel = 'lundi 28 septembre 2026';
  const items = glanceItems(input({ calibration: null }));
  const content = glanceBilanContent({ placeName: 'Lyon', dateLabel, items, url });

  it('reprend le lieu, le jour, la légende et l’adresse du bilan en texte', () => {
    expect(content.brand).toBe('Relevé');
    expect(content.heading).toBe('Fiabilité à Lyon');
    expect(content.dateLabel).toBe(dateLabel);
    expect(content.caption).toBe(
      'Chaque ligne met face à face ce que les modèles avaient prévu et ce que la station a mesuré.',
    );
    expect(content.url).toBe(url);
  });

  it('garde exactement les lignes du texte partagé : ni plus, ni moins, mêmes phrases', () => {
    const text = glanceShareText({ placeName: 'Lyon', dateLabel, items, url });
    const sharedLines = text
      .split('\n')
      .filter((line) =>
        /^(Dernier relevé|Qui a vu juste|Hier|Confiance annoncée|Choix du modèle) : /.test(line),
      );
    expect(sharedLines).toEqual(content.items.map((item) => `${item.label} : ${item.text}`));
    expect(content.items.length).toBeGreaterThan(0);
  });

  it('n’affiche pas une ligne en attente : elle ne dit rien', () => {
    expect(content.items.map((item) => item.label)).not.toContain('Confiance annoncée');
    const waiting = items.filter((item) => item.status !== 'ready');
    expect(waiting.length).toBeGreaterThan(0);
    for (const item of waiting) {
      expect(JSON.stringify(content)).not.toContain(item.text);
    }
  });

  it('garde la provenance dans les mots : ce qui est mesuré se dit « mesuré », ce qui est prévu « donnait »', () => {
    const station = content.items.find((item) => item.label === 'Dernier relevé');
    expect(station?.text).toMatch(/Mesuré à Lyon \/ Bron/);
    expect(station?.text).toMatch(/donnait/);
  });
});
