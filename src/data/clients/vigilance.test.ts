import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { problemsAgainst, shapeOf } from '../../../tests/contract/shape';
import {
  TEXTS_ONLY_FILES,
  VIGILANCE_BUCKET,
  bucketListing,
  bulletinDocument,
  rhoneBulletin,
} from '../../../tests/fixtures/vigilance';
import type { BucketFolder } from '../../../tests/fixtures/vigilance';
import captureRaw from '../../../tests/fixtures/live/vigilance-cdp-carte-externe.json?raw';
import orangeRaw from '../../../tests/fixtures/live/vigilance-cdp-orange-2026-12-09.json?raw';
import listingRaw from '../../../tests/fixtures/live/vigilance-bucket-list.xml?raw';
import { server } from '../../../tests/msw';
import { summarizeVigilance } from '../../domain/vigilance';
import {
  buildBulletinUrl,
  buildListUrl,
  dayPrefix,
  fetchVigilance,
  latestBulletinFolder,
  mapVigilance,
} from './vigilance';

const CAPTURE: unknown = JSON.parse(captureRaw);
const ORANGE: unknown = JSON.parse(orangeRaw);

describe('dossiers du bucket officiel de Meteo-France', () => {
  it('range les bulletins par jour UTC, comme le bucket, quel que soit le fuseau de l appareil', () => {
    // Auckland est a UTC+13 en decembre : un calcul en heure locale donnerait le 29 pour le premier instant.
    vi.stubEnv('TZ', 'Pacific/Auckland');
    try {
      // Garde-fou : sans ce fuseau effectif, l'essai ne prouverait rien.
      expect(new Date('2026-12-28T23:59:59Z').getDate()).toBe(29);
      expect(dayPrefix(Date.parse('2026-12-28T23:59:59Z'))).toBe(
        'data/vigilance/metropole/2026/12/28/',
      );
      expect(dayPrefix(Date.parse('2026-12-29T00:00:00Z'))).toBe(
        'data/vigilance/metropole/2026/12/29/',
      );
      expect(dayPrefix(Date.parse('2027-01-05T08:00:00Z'))).toBe(
        'data/vigilance/metropole/2027/01/05/',
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('liste un jour avec une requete S3 (ListObjectsV2), sans delimiteur : les fichiers de chaque dossier', () => {
    const url = new URL(buildListUrl(Date.parse('2026-12-28T08:57:00Z')));
    expect(url.origin).toBe('https://meteofrance.s3.sbg.io.cloud.ovh.net');
    expect(url.pathname).toBe('/');
    expect(url.searchParams.get('list-type')).toBe('2');
    expect(url.searchParams.get('prefix')).toBe('data/vigilance/metropole/2026/12/28/');
    // Sans delimiteur, la liste dit quels fichiers portent les dossiers (certains n'ont pas la carte).
    expect(url.searchParams.has('delimiter')).toBe(false);
  });

  it('nomme le fichier du bulletin dans son dossier', () => {
    expect(buildBulletinUrl('data/vigilance/metropole/2026/12/28/050004/')).toBe(
      'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/vigilance/metropole/2026/12/28/050004/CDP_CARTE_EXTERNE.json',
    );
  });

  it('prend le dernier dossier qui porte la carte, dans la liste reelle du 9 decembre 2026', () => {
    // Ce jour-la, sept dossiers : deux (060007 et 110005) ne portent que les textes de la vigilance.
    expect(listingRaw).toContain('060007/CDP_TEXTES_VIGILANCE.json');
    expect(listingRaw).not.toContain('060007/CDP_CARTE_EXTERNE.json');
    expect(latestBulletinFolder(listingRaw)).toEqual({
      ok: true,
      value: 'data/vigilance/metropole/2026/12/09/150118/',
    });
  });

  it('saute le dossier de textes seuls qui porte le plus grand nom, dans la liste reelle du 9 decembre', () => {
    // On retire de la liste reelle les trois derniers bulletins du jour : le plus grand nom est alors
    // 110005, un dossier de textes seuls, et le dernier bulletin a carte est celui de 09 h 00.
    const earlier = listingRaw.replace(
      /<Contents><Key>[^<]*\/(?:111229|130217|150118)\/[^<]*<\/Key>.*?<\/Contents>/g,
      '',
    );
    expect(earlier).toContain('110005/CDP_TEXTES_VIGILANCE.json');
    expect(earlier).not.toMatch(/111229|130217|150118/);
    expect(latestBulletinFolder(earlier)).toEqual({
      ok: true,
      value: 'data/vigilance/metropole/2026/12/09/090059/',
    });
  });

  it('ignore un dossier plus recent qui ne porte que les textes : la carte du dossier d avant fait foi', () => {
    const day = 'data/vigilance/metropole/2026/12/28/';
    const xml = bucketListing(day, ['050004', { name: '150100', files: TEXTS_ONLY_FILES }]);
    expect(latestBulletinFolder(xml)).toEqual({ ok: true, value: `${day}050004/` });
  });

  it('prend le plus recent quel que soit l ordre, et ignore ce qui n est pas un dossier de bulletin', () => {
    const day = 'data/vigilance/metropole/2026/12/28/';
    const map = ['CDP_CARTE_EXTERNE.json'];
    const folders: BucketFolder[] = [
      '150018',
      { name: 'brouillon', files: map },
      '050004',
      '092310',
      { name: '15001', files: map },
      { name: '1500180', files: map },
      // La carte d'un sous-dossier n'est pas celle du bulletin.
      { name: '160000/archive', files: map },
    ];
    expect(latestBulletinFolder(bucketListing(day, folders))).toEqual({
      ok: true,
      value: `${day}150018/`,
    });
  });

  it('ignore un bulletin d un autre rangement du bucket, meme plus recent', () => {
    const day = 'data/vigilance/metropole/2026/12/28/';
    const elsewhere = bucketListing('data/vigilance/outremer/2026/12/28/', ['235959']);
    const contents = elsewhere.match(/<Contents>.*<\/Contents>/)?.[0] ?? '';
    expect(contents).toContain('/outremer/');
    const xml = bucketListing(day, ['050004']).replace(
      '</ListBucketResult>',
      `${contents}</ListBucketResult>`,
    );
    expect(latestBulletinFolder(xml)).toEqual({ ok: true, value: `${day}050004/` });
  });

  it('dit qu un jour sans carte est vide, sans en deduire une erreur', () => {
    const day = 'data/vigilance/metropole/2026/12/28/';
    expect(latestBulletinFolder(bucketListing(day, []))).toEqual({ ok: true, value: null });
    const texts = bucketListing(day, [{ name: '000100', files: TEXTS_ONLY_FILES }]);
    expect(latestBulletinFolder(texts)).toEqual({ ok: true, value: null });
  });

  it('refuse une page qui n est pas une liste du bucket, comme celle d un portail captif', () => {
    for (const text of ['', '<html><body>Connexion au Wi-Fi</body></html>', '{"liste":[]}']) {
      expect(latestBulletinFolder(text)).toMatchObject({
        ok: false,
        failure: { kind: 'malformed', detail: 'liste de bulletins illisible' },
      });
    }
  });

  it('refuse une liste tronquee : le dernier dossier pourrait manquer', () => {
    const day = 'data/vigilance/metropole/2026/12/28/';
    const truncated = bucketListing(day, ['050004']).replace(
      '<IsTruncated>false</IsTruncated>',
      '<IsTruncated>true</IsTruncated>',
    );
    expect(latestBulletinFolder(truncated)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed' },
    });
  });
});

describe('mapVigilance, bulletin reel du 28 decembre 2026', () => {
  it('lit un Rhone tout vert : les phenomenes du jour et de demain, sans littoral', () => {
    const result = mapVigilance(CAPTURE, '69');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { periods, issuedUtcMs, department } = result.value;
    expect(department).toBe('69');
    // « product_datetime » de l'emission, pas l'heure de generation du fichier.
    expect(issuedUtcMs).toBe(Date.parse('2026-12-28T05:00:00Z'));
    expect(new Set(periods.map((p) => p.phenomenon))).toEqual(
      new Set(['wind', 'rain', 'thunderstorm', 'snowIce', 'cold']),
    );
    expect(periods.every((p) => p.level === 1 && !p.coastal)).toBe(true);
    // Aujourd'hui (des 05 h UTC) et demain (des 23 h UTC) : les deux echeances sont lues.
    expect(periods.some((p) => p.beginUtcMs === Date.parse('2026-12-28T05:00:00Z'))).toBe(true);
    expect(periods.some((p) => p.beginUtcMs === Date.parse('2026-12-28T23:00:00Z'))).toBe(true);
    // Les crues n'ont aucune tranche de temps : rien n'est invente a leur place.
    expect(periods.some((p) => p.phenomenon === 'flood')).toBe(false);
  });

  it('lit le vent jaune des Bouches-du-Rhone avec l heure ou il commence, et leur littoral', () => {
    const result = mapVigilance(CAPTURE, '13');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const yellow = result.value.periods.filter((p) => p.level === 2);
    expect(yellow).toEqual([
      {
        phenomenon: 'wind',
        level: 2,
        beginUtcMs: Date.parse('2026-12-28T14:00:00Z'),
        endUtcMs: Date.parse('2026-12-28T23:00:00Z'),
        coastal: false,
      },
      {
        phenomenon: 'wind',
        level: 2,
        beginUtcMs: Date.parse('2026-12-28T23:00:00Z'),
        endUtcMs: Date.parse('2026-12-29T02:00:00Z'),
        coastal: false,
      },
    ]);
    const coastal = result.value.periods.filter((p) => p.coastal);
    expect(coastal.length).toBeGreaterThan(0);
    expect(coastal.every((p) => p.phenomenon === 'waves')).toBe(true);
  });

  it('lit la Corse, dont le code contient une lettre, avec les avalanches de son bulletin', () => {
    const result = mapVigilance(CAPTURE, '2A');
    expect(result.ok && result.value.periods.some((p) => p.phenomenon === 'avalanche')).toBe(true);
    expect(result.ok && result.value.periods.some((p) => p.coastal)).toBe(true);
  });

  it('rend un echec pour un departement absent du bulletin, sans heriter du total national', () => {
    // Le domaine « FRA » (total national) est jaune en vent : un departement absent n'en herite pas.
    expect(mapVigilance(CAPTURE, '38')).toMatchObject({
      ok: false,
      failure: { kind: 'malformed', detail: 'vigilance sans periode lisible pour 38' },
    });
  });

  it('lit le Finistere avec son littoral, sans les avalanches de la Corse ni le vent des Bouches-du-Rhone', () => {
    const result = mapVigilance(CAPTURE, '29');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.periods.some((p) => p.coastal)).toBe(true);
    expect(result.value.periods.some((p) => p.phenomenon === 'avalanche')).toBe(false);
    expect(result.value.periods.every((p) => p.level === 1)).toBe(true);
  });
});

describe('mapVigilance, bulletin reel orange du 9 decembre 2026', () => {
  // Neige-verglas de 11 h UTC : orange puis jaune dans les Vosges (88) et en Haute-Saone (70), jaune
  // d'une heure dans le Rhone (69). Le fichier est le bulletin de 11 h 12 UTC, reduit a ces domaines.
  const issued = Date.parse('2026-12-09T11:00:00Z');

  it('lit l orange des Vosges avec ses heures, puis le jaune qui lui succede', () => {
    const result = mapVigilance(ORANGE, '88');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.issuedUtcMs).toBe(issued);
    const snow = result.value.periods.filter((p) => p.phenomenon === 'snowIce' && p.level > 1);
    expect(snow).toEqual([
      {
        phenomenon: 'snowIce',
        level: 3,
        beginUtcMs: issued,
        endUtcMs: Date.parse('2026-12-09T15:00:00Z'),
        coastal: false,
      },
      {
        phenomenon: 'snowIce',
        level: 2,
        beginUtcMs: Date.parse('2026-12-09T15:00:00Z'),
        endUtcMs: Date.parse('2026-12-09T23:00:00Z'),
        coastal: false,
      },
    ]);
  });

  it('en tire la synthese : orange avant la fin de ses heures, jaune seul apres', () => {
    const result = mapVigilance(ORANGE, '88');
    if (!result.ok) throw new Error('bulletin illisible');
    const noon = summarizeVigilance(result.value, new Date('2026-12-09T12:00:00Z'));
    expect(noon.maxLevel).toBe(3);
    expect(noon.stale).toBe(false);
    expect(noon.warnings.map((w) => [w.phenomenon, w.level])).toEqual([
      ['snowIce', 3],
      ['snowIce', 2],
    ]);
    const evening = summarizeVigilance(result.value, new Date('2026-12-09T16:00:00Z'));
    expect(evening.maxLevel).toBe(2);
    expect(evening.warnings.map((w) => [w.phenomenon, w.level])).toEqual([['snowIce', 2]]);
  });

  it('lit l orange plus court de la Haute-Saone, et le jaune d une heure du Rhone', () => {
    const saone = mapVigilance(ORANGE, '70');
    const rhone = mapVigilance(ORANGE, '69');
    if (!saone.ok || !rhone.ok) throw new Error('bulletin illisible');
    expect(
      saone.value.periods.filter((p) => p.level === 3).map((p) => [p.beginUtcMs, p.endUtcMs]),
    ).toEqual([[issued, Date.parse('2026-12-09T13:00:00Z')]]);
    expect(
      rhone.value.periods
        .filter((p) => p.level > 1)
        .map((p) => [p.phenomenon, p.level, p.endUtcMs - p.beginUtcMs]),
    ).toEqual([['snowIce', 2, 60 * 60 * 1000]]);
  });
});

describe('mapVigilance, robustesse', () => {
  const slice = {
    begin_time: '2026-09-28T14:00:00Z',
    end_time: '2026-09-28T22:00:00Z',
    color_id: 3,
  };

  /** Un bulletin reduit a un domaine et un phenomene, que les cas ci-dessous abiment un champ a la fois. */
  function raw(
    parts: {
      readonly items?: unknown;
      readonly phenomenonId?: unknown;
      readonly domainId?: unknown;
      readonly issued?: unknown;
    } = {},
  ) {
    return {
      product: {
        periods: [
          {
            timelaps: {
              domain_ids: [
                {
                  domain_id: 'domainId' in parts ? parts.domainId : '69',
                  phenomenon_items: [
                    {
                      phenomenon_id: 'phenomenonId' in parts ? parts.phenomenonId : '3',
                      timelaps_items: 'items' in parts ? parts.items : [slice],
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
      meta: { product_datetime: 'issued' in parts ? parts.issued : '2026-09-28T14:00:00+00:00' },
    };
  }

  const EXPECTED = [
    {
      phenomenon: 'thunderstorm',
      level: 3,
      beginUtcMs: Date.parse('2026-09-28T14:00:00Z'),
      endUtcMs: Date.parse('2026-09-28T22:00:00Z'),
      coastal: false,
    },
  ];

  it('lit un bulletin bien forme', () => {
    const result = mapVigilance(raw(), '69');
    expect(result.ok && result.value.periods).toEqual(EXPECTED);
    expect(result.ok && result.value.issuedUtcMs).toBe(Date.parse('2026-09-28T14:00:00Z'));
  });

  it('ecarte une tranche illisible, sans la completer', () => {
    const result = mapVigilance(
      raw({
        items: [
          slice,
          { ...slice, color_id: 7 },
          { ...slice, color_id: '3' },
          { ...slice, color_id: null },
          { ...slice, begin_time: 'hier' },
          { ...slice, begin_time: 12 },
          { ...slice, end_time: null },
          { ...slice, end_time: undefined },
          null,
          'tranche',
        ],
      }),
      '69',
    );
    expect(result.ok && result.value.periods).toEqual(EXPECTED);
  });

  it('refuse un phenomene inconnu ou ecrit autrement que le bulletin officiel', () => {
    for (const phenomenonId of ['42', 'orages', '', 3, null, undefined]) {
      expect(mapVigilance(raw({ phenomenonId }), '69').ok).toBe(false);
    }
  });

  it('refuse le domaine d un autre departement, ou un code qui n est pas du texte', () => {
    for (const domainId of ['38', '6910', '691', '', 69, null, undefined]) {
      const expected = domainId === '6910';
      expect(mapVigilance(raw({ domainId }), '69').ok).toBe(expected);
    }
    expect(mapVigilance(raw({ domainId: '6910' }), '69')).toMatchObject({
      ok: true,
      value: { periods: [{ coastal: true }] },
    });
  });

  it('refuse un bulletin sans heure d emission lisible', () => {
    for (const issued of ['hier', 12, null, undefined]) {
      expect(mapVigilance(raw({ issued }), '69')).toMatchObject({
        ok: false,
        failure: { kind: 'malformed', detail: "vigilance sans heure d'emission" },
      });
    }
    const noMeta = { product: raw().product };
    expect(mapVigilance(noMeta, '69').ok).toBe(false);
  });

  it('refuse un document sans echeance ou sans tranche lisible', () => {
    expect(mapVigilance({ product: { periods: [] }, meta: raw().meta }, '69').ok).toBe(false);
    expect(mapVigilance({ product: {}, meta: raw().meta }, '69').ok).toBe(false);
    expect(mapVigilance({ product: null, meta: raw().meta }, '69').ok).toBe(false);
    expect(mapVigilance({ oops: true }, '69').ok).toBe(false);
    expect(mapVigilance(null, '69').ok).toBe(false);
    expect(mapVigilance('texte', '69').ok).toBe(false);
    expect(mapVigilance(raw({ items: [] }), '69')).toMatchObject({
      ok: false,
      failure: { kind: 'malformed', detail: 'vigilance sans periode lisible pour 69' },
    });
    expect(mapVigilance(raw({ items: 'aucune' }), '69').ok).toBe(false);
  });

  it('ecarte une echeance ou un domaine mal forme sans abandonner les autres', () => {
    const good = raw();
    const document = {
      ...good,
      product: {
        periods: [
          null,
          { timelaps: null },
          { timelaps: { domain_ids: 'aucun' } },
          { timelaps: { domain_ids: [null, { domain_id: '69', phenomenon_items: 'aucun' }] } },
          {
            timelaps: {
              domain_ids: [{ domain_id: '69', phenomenon_items: [null, { phenomenon_id: '3' }] }],
            },
          },
          ...good.product.periods,
        ],
      },
    };
    const result = mapVigilance(document, '69');
    expect(result.ok && result.value.periods).toEqual(EXPECTED);
  });
});

describe('les aides de test decrivent la forme reelle du bulletin', () => {
  it('ne mettent aucune cle ni aucun type que la capture du 28 decembre n a pas', () => {
    const built = bulletinDocument({
      issued: '2026-12-28T05:00:00Z',
      today: {
        '13': { '1': [{ begin: '2026-12-28T05:00:00Z', end: '2026-12-28T23:00:00Z', color: 2 }] },
        '1310': { '9': [{ begin: '2026-12-28T05:00:00Z', end: '2026-12-28T23:00:00Z', color: 1 }] },
      },
      tomorrow: { '13': { '1': [] } },
    });
    expect(problemsAgainst(shapeOf(built), shapeOf(CAPTURE))).toEqual([]);
    expect(problemsAgainst(shapeOf(rhoneBulletin()), shapeOf(CAPTURE))).toEqual([]);
  });

  it('se lisent comme le bulletin reel', () => {
    const result = mapVigilance(rhoneBulletin({ storms: 3 }), '69');
    expect(result.ok && result.value.periods.filter((p) => p.level === 3)).toEqual([
      {
        phenomenon: 'thunderstorm',
        level: 3,
        beginUtcMs: Date.parse('2026-09-28T14:00:00Z'),
        endUtcMs: Date.parse('2026-09-28T22:00:00Z'),
        coastal: false,
      },
    ]);
  });
});

describe('fetchVigilance', () => {
  // 09 h 57 a Paris : le bulletin de 06 h est le dernier.
  const NOW = Date.parse('2026-12-28T08:57:00Z');
  const TODAY = 'data/vigilance/metropole/2026/12/28/';
  const YESTERDAY = 'data/vigilance/metropole/2026/12/27/';

  /** Ce que le bucket sait : jour (prefixe) vers dossiers publies. Enregistre chaque requete recue. */
  function bucket(
    days: Readonly<Record<string, readonly BucketFolder[]>>,
    document: unknown = CAPTURE,
  ) {
    const requests: string[] = [];
    server.use(
      http.get(`${VIGILANCE_BUCKET}/`, ({ request }) => {
        const url = new URL(request.url);
        const prefix = url.searchParams.get('prefix') ?? '';
        requests.push(`liste ${prefix}`);
        return new HttpResponse(bucketListing(prefix, days[prefix] ?? []), {
          headers: { 'content-type': 'application/xml' },
        });
      }),
      http.get(`${VIGILANCE_BUCKET}/data/vigilance/*`, ({ request }) => {
        requests.push(`fichier ${request.url.slice(VIGILANCE_BUCKET.length + 1)}`);
        return HttpResponse.json(document as Record<string, unknown>);
      }),
    );
    return requests;
  }

  it('liste le jour, puis lit le fichier du dernier bulletin et rend le departement', async () => {
    const requests = bucket({ [TODAY]: ['050004'] });
    const result = await fetchVigilance('13', NOW);
    expect(result.ok && result.value.department).toBe('13');
    expect(result.ok && result.value.issuedUtcMs).toBe(Date.parse('2026-12-28T05:00:00Z'));
    expect(requests).toEqual([`liste ${TODAY}`, `fichier ${TODAY}050004/CDP_CARTE_EXTERNE.json`]);
  });

  it('choisit le plus recent des dossiers du jour, y compris un bulletin hors horaire', async () => {
    const requests = bucket({ [TODAY]: ['050004', '082310', '150018'] });
    await fetchVigilance('69', NOW);
    expect(requests).toEqual([`liste ${TODAY}`, `fichier ${TODAY}150018/CDP_CARTE_EXTERNE.json`]);
  });

  it('saute un dossier plus recent sans carte : le bulletin complet d avant reste le dernier', async () => {
    const requests = bucket({ [TODAY]: ['050004', { name: '082200', files: TEXTS_ONLY_FILES }] });
    const result = await fetchVigilance('69', NOW);
    expect(result.ok).toBe(true);
    expect(requests).toEqual([`liste ${TODAY}`, `fichier ${TODAY}050004/CDP_CARTE_EXTERNE.json`]);
  });

  it('retombe sur la veille quand le jour n a pas encore de bulletin (juste apres minuit UTC)', async () => {
    const requests = bucket({ [YESTERDAY]: ['050004', '150018'] });
    const result = await fetchVigilance('69', Date.parse('2026-12-28T00:20:00Z'));
    expect(result.ok).toBe(true);
    expect(requests).toEqual([
      `liste ${TODAY}`,
      `liste ${YESTERDAY}`,
      `fichier ${YESTERDAY}150018/CDP_CARTE_EXTERNE.json`,
    ]);
  });

  it('ne remonte pas plus loin que la veille : pas de vieux bulletin presente comme celui du jour', async () => {
    const requests = bucket({ 'data/vigilance/metropole/2026/12/26/': ['050004'] });
    const result = await fetchVigilance('69', NOW);
    expect(result).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(requests).toEqual([`liste ${TODAY}`, `liste ${YESTERDAY}`]);
  });

  it('propage un echec de la liste, sans lire de fichier', async () => {
    let files = 0;
    server.use(
      http.get(`${VIGILANCE_BUCKET}/`, () => new HttpResponse(null, { status: 404 })),
      http.get(`${VIGILANCE_BUCKET}/data/vigilance/*`, () => {
        files += 1;
        return HttpResponse.json({});
      }),
    );
    expect(await fetchVigilance('69', NOW)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed', detail: 'HTTP 404' },
    });
    expect(files).toBe(0);
  });

  it('refuse une page de portail captif servie a la place de la liste, sans lire de fichier', async () => {
    let files = 0;
    server.use(
      http.get(`${VIGILANCE_BUCKET}/`, () =>
        HttpResponse.text('<html><body>Connexion au Wi-Fi</body></html>'),
      ),
      http.get(`${VIGILANCE_BUCKET}/data/vigilance/*`, () => {
        files += 1;
        return HttpResponse.json({});
      }),
    );
    expect(await fetchVigilance('69', NOW)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed', detail: 'liste de bulletins illisible' },
    });
    expect(files).toBe(0);
  });

  it('propage un echec du fichier du bulletin', async () => {
    server.use(
      http.get(`${VIGILANCE_BUCKET}/`, ({ request }) => {
        const prefix = new URL(request.url).searchParams.get('prefix') ?? '';
        return new HttpResponse(bucketListing(prefix, ['050004']));
      }),
      http.get(
        `${VIGILANCE_BUCKET}/data/vigilance/*`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    expect(await fetchVigilance('69', NOW)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed', detail: 'HTTP 404' },
    });
  });

  it('ne telecharge le bulletin national qu une fois pour plusieurs departements', async () => {
    const requests = bucket({ [TODAY]: ['050004'] });
    const rhone = await fetchVigilance('69', NOW);
    const bouches = await fetchVigilance('13', NOW);
    expect(rhone.ok && bouches.ok).toBe(true);
    expect(rhone.ok && rhone.value.periods.every((p) => p.level === 1)).toBe(true);
    expect(bouches.ok && bouches.value.periods.some((p) => p.level === 2)).toBe(true);
    // La liste, minuscule, est relue a chaque fois : c'est elle qui dit qu'un bulletin est paru.
    expect(requests.filter((request) => request.startsWith('liste'))).toHaveLength(2);
    expect(requests.filter((request) => request.startsWith('fichier'))).toHaveLength(1);
  });

  it('partage aussi un telechargement encore en cours', async () => {
    const requests = bucket({ [TODAY]: ['050004'] });
    const results = await Promise.all([
      fetchVigilance('69', NOW),
      fetchVigilance('13', NOW),
      fetchVigilance('29', NOW),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(requests.filter((request) => request.startsWith('fichier'))).toHaveLength(1);
  });

  it('ne garde pas un echec : le telechargement suivant repart', async () => {
    let files = 0;
    server.use(
      http.get(`${VIGILANCE_BUCKET}/`, ({ request }) => {
        const prefix = new URL(request.url).searchParams.get('prefix') ?? '';
        return new HttpResponse(bucketListing(prefix, ['050004']));
      }),
      http.get(`${VIGILANCE_BUCKET}/data/vigilance/*`, () => {
        files += 1;
        return files === 1
          ? new HttpResponse(null, { status: 404 })
          : HttpResponse.json(CAPTURE as Record<string, unknown>);
      }),
    );
    expect((await fetchVigilance('69', NOW)).ok).toBe(false);
    expect((await fetchVigilance('69', NOW)).ok).toBe(true);
    expect(files).toBe(2);
  });

  it('telecharge a nouveau quand un nouveau bulletin est paru', async () => {
    const days: Record<string, readonly BucketFolder[]> = { [TODAY]: ['050004'] };
    const requests = bucket(days);
    await fetchVigilance('69', NOW);
    days[TODAY] = ['050004', '150018'];
    // Dix minutes plus tard : la copie est encore valable, mais ce n'est plus le dernier dossier.
    await fetchVigilance('69', NOW + 10 * 60 * 1000);
    expect(requests.filter((request) => request.startsWith('fichier'))).toEqual([
      `fichier ${TODAY}050004/CDP_CARTE_EXTERNE.json`,
      `fichier ${TODAY}150018/CDP_CARTE_EXTERNE.json`,
    ]);
  });

  it('ne garde pas la copie plus d une heure, meme pour un dossier inchange', async () => {
    const requests = bucket({ [TODAY]: ['050004'] });
    await fetchVigilance('69', NOW);
    await fetchVigilance('69', NOW + 59 * 60 * 1000);
    expect(requests.filter((request) => request.startsWith('fichier'))).toHaveLength(1);
    await fetchVigilance('69', NOW + 61 * 60 * 1000);
    expect(requests.filter((request) => request.startsWith('fichier'))).toHaveLength(2);
  });

  it('lit l heure par defaut sur l horloge de l appareil', async () => {
    const requests = bucket({});
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(NOW);
      await fetchVigilance('69');
    } finally {
      vi.useRealTimers();
    }
    expect(requests).toEqual([`liste ${TODAY}`, `liste ${YESTERDAY}`]);
  });

  it('refuse un bulletin sans echeance : un echec, jamais un departement vert', async () => {
    bucket({ [TODAY]: ['050004'] }, { product: { periods: [] }, meta: {} });
    expect(await fetchVigilance('69', NOW)).toMatchObject({
      ok: false,
      failure: { kind: 'malformed' },
    });
  });
});
