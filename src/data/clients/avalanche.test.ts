import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bulletinStatus } from '../../domain/avalanche';
import apiMontBlancRaw from '../../../tests/fixtures/live/avalanche-bra-api-mont-blanc.xml?raw';
import belledonneRaw from '../../../tests/fixtures/live/avalanche-bra-belledonne.xml?raw';
import chartreuseRaw from '../../../tests/fixtures/live/avalanche-bra-chartreuse.xml?raw';
import hauteBigorreRaw from '../../../tests/fixtures/live/avalanche-bra-haute-bigorre.xml?raw';
import montBlancRaw from '../../../tests/fixtures/live/avalanche-bra-mont-blanc.xml?raw';
import { server } from '../../../tests/msw';
import { AVALANCHE_API_URL, buildAvalancheUrl, fetchAvalanche, mapAvalanche } from './avalanche';

/*
 * Les quatre bulletins sont des captures reelles du 26 decembre 2026 (archive ouverte de Meteo-France,
 * tests/fixtures/live/README.md) : Haute-Bigorre (deux tranches, avec evolution), Chartreuse (un seul indice),
 * Mont-Blanc (toutes les expositions), Belledonne (un commentaire sur la rose des pentes). Les cas
 * degrades sont ces memes textes dont on modifie une valeur, pas du XML ecrit a la main. Une cinquieme capture est
 * la reponse de l'API a cle elle-meme (28 decembre 2026), qui prouve que le service rend le meme document.
 */

const HAUTE_BIGORRE = 66;
const CHARTREUSE = 7;
const MONT_BLANC = 3;
const BELLEDONNE = 8;

function mapped(xml: string, massifId: number) {
  const result = mapAvalanche(xml, massifId);
  if (!result.ok) {
    throw new Error(`lecture refusee : ${JSON.stringify(result.failure)}`);
  }
  return result.value;
}

function edit(xml: string, from: string | RegExp, to: string): string {
  const out = xml.replace(from, to);
  expect(out, `la modification de ${String(from)} n'a rien change`).not.toBe(xml);
  return out;
}

describe('mapAvalanche : bulletin reel de la Haute-Bigorre (deux tranches, avec evolution)', () => {
  const bulletin = mapped(hauteBigorreRaw, HAUTE_BIGORRE);

  it('date le bulletin comme Meteo-France : heure murale de Paris, puis instant UTC', () => {
    expect(bulletin.massifId).toBe(66);
    expect(bulletin.issuedWall).toBe('2026-12-26T16:00:00');
    expect(bulletin.issuedUtcMs).toBe(Date.parse('2026-12-26T15:00:00Z'));
    expect(bulletin.validUntilWall).toBe('2026-12-27T18:00:00');
    expect(bulletin.validUntilUtcMs).toBe(Date.parse('2026-12-27T17:00:00Z'));
    expect(bulletin.amended).toBe(false);
  });

  it('garde les deux tranches, leur evolution et la phrase du bulletin', () => {
    expect(bulletin.bands).toEqual([
      { scope: { kind: 'below', altitudeM: 2200 }, index: 2, evolution: 1 },
      { scope: { kind: 'above', altitudeM: 2200 }, index: 3, evolution: 2 },
    ]);
    expect(bulletin.maxIndex).toBe(3);
    expect(bulletin.riskComment).toBe(
      'Au-dessus de 2200m indice de risque marqué évoluant en limité, plus bas indice de risque limité évoluant en faible.',
    );
  });

  it('lit la rose des pentes dans l’ordre de la rose, sans commentaire quand il est vide', () => {
    expect(bulletin.slopes).toEqual({ orientations: ['N', 'NE'], comment: null });
  });

  it('cite les departs spontanes, les declenchements et leur resume tels quels', () => {
    expect(bulletin.spontaneous).toBe('en neige récente puis en neige humide.');
    expect(bulletin.triggered).toBe(
      "plaques peu épaisses en formation sur plaques plus anciennes en nord et nord-est d'altitude.",
    );
    expect(bulletin.summary).toBe(
      "Départs spontanés : en neige récente puis en neige humide.\nDéclenchements skieurs : plaques peu épaisses en formation sur plaques plus anciennes en nord et nord-est d'altitude.",
    );
  });

  it('donne la tendance du lendemain avec son jour, son libelle et son commentaire', () => {
    expect(bulletin.nextDay.dateWall).toBe('2026-12-28T00:00:00');
    expect(bulletin.nextDay.maxIndex).toBe(2);
    expect(bulletin.nextDay.label).toBe('Indice de risque limité');
    expect(bulletin.nextDay.comment).toMatch(/^Risque en baisse sous 2200m, limité au-dessus/);
  });

  it('separe le titre de la situation avalancheuse de son texte', () => {
    expect(bulletin.stability.title).toBe('PETITES CHUTES DE NEIGE VENTÉES, PUIS PLUIE.');
    expect(bulletin.stability.text).toMatch(/^Déclenchements provoqués : déclenchement aisé/);
    expect(bulletin.stability.text).not.toContain('PETITES CHUTES DE NEIGE');
  });

  it('cite la qualite de la neige, et n’invente aucun avis de fort risque', () => {
    expect(bulletin.snowQuality).toMatch(/^Enneigement : enneigement correct/);
    expect(bulletin.notice).toBeNull();
  });
});

describe('mapAvalanche : les autres captures reelles', () => {
  it('Chartreuse : un seul indice pour tout le massif, aucune rose des pentes', () => {
    const bulletin = mapped(chartreuseRaw, CHARTREUSE);
    expect(bulletin.bands).toEqual([{ scope: { kind: 'massif' }, index: 1, evolution: null }]);
    expect(bulletin.maxIndex).toBe(1);
    expect(bulletin.riskComment).toBe('Indice de risque faible.');
    expect(bulletin.slopes).toEqual({ orientations: [], comment: null });
    expect(bulletin.nextDay.maxIndex).toBe(1);
    expect(bulletin.nextDay.label).toBe('Indice de risque faible');
  });

  it('Mont-Blanc : deux tranches sans evolution, toutes les expositions, texte avec espaces insecables', () => {
    const bulletin = mapped(montBlancRaw, MONT_BLANC);
    expect(bulletin.bands).toEqual([
      { scope: { kind: 'below', altitudeM: 2000 }, index: 1, evolution: null },
      { scope: { kind: 'above', altitudeM: 2000 }, index: 2, evolution: null },
    ]);
    expect(bulletin.slopes.orientations).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
    // « Observables : » porte une espace insecable dans le bulletin d'origine : le texte la garde.
    const text = `${bulletin.stability.text ?? ''}${bulletin.snowQuality ?? ''}`;
    expect(text).toContain('\u00a0');
  });

  it('Belledonne : le commentaire du bulletin sur la rose des pentes est repris', () => {
    const bulletin = mapped(belledonneRaw, BELLEDONNE);
    expect(bulletin.slopes).toEqual({
      orientations: ['N', 'NE', 'E', 'W', 'NW'],
      comment: 'accumulations / vent',
    });
  });
});

/** Chemins d'elements et noms d'attributs d'un document : sa forme, sans ses valeurs. */
function shapeOf(xml: string): string[] {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  const shape = new Set<string>();
  const walk = (element: Element, path: string) => {
    const here = `${path}/${element.tagName}`;
    shape.add(here);
    for (const attribute of Array.from(element.attributes)) {
      shape.add(`${here}@${attribute.name}`);
    }
    for (const child of Array.from(element.children)) {
      walk(child, here);
    }
  };
  walk(root, '');
  return [...shape].sort();
}

describe('mapAvalanche : la reponse reelle de l’API a cle (Mont-Blanc, lue le 28 decembre 2026 a 14 h 40 UTC)', () => {
  const bulletin = mapped(apiMontBlancRaw, MONT_BLANC);

  it('lit le bulletin en vigueur ce jour-la : emis le 27 a 16 h, valable jusqu’au 28 a 18 h, heure de Paris', () => {
    expect(bulletin.massifId).toBe(3);
    expect(bulletin.issuedWall).toBe('2026-12-27T16:00:00');
    expect(bulletin.issuedUtcMs).toBe(Date.parse('2026-12-27T15:00:00Z'));
    expect(bulletin.validUntilWall).toBe('2026-12-28T18:00:00');
    expect(bulletin.validUntilUtcMs).toBe(Date.parse('2026-12-28T17:00:00Z'));
    expect(bulletin.amended).toBe(false);
    expect(bulletin.bands).toEqual([
      { scope: { kind: 'below', altitudeM: 2000 }, index: 1, evolution: null },
      { scope: { kind: 'above', altitudeM: 2000 }, index: 2, evolution: null },
    ]);
    expect(bulletin.nextDay.maxIndex).toBe(2);
  });

  it('est en vigueur au moment de la lecture, et ne l’est plus a l’echeance', () => {
    expect(bulletinStatus(bulletin.validUntilUtcMs, Date.parse('2026-12-28T14:40:58Z'))).toBe(
      'valid',
    );
    expect(bulletinStatus(bulletin.validUntilUtcMs, Date.parse('2026-12-28T17:00:00Z'))).toBe(
      'expired',
    );
  });

  it('a exactement la forme de l’archive ouverte pour le meme massif : le service rend le meme document', () => {
    expect(shapeOf(apiMontBlancRaw)).toEqual(shapeOf(montBlancRaw));
  });
});

describe('mapAvalanche : ce qui n’est pas un bulletin lisible n’en est pas un', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuse proprement un environnement dont le lecteur XML leve une erreur', () => {
    vi.stubGlobal(
      'DOMParser',
      class {
        parseFromString(): never {
          throw new Error('lecteur indisponible');
        }
      },
    );
    expect(mapAvalanche(hauteBigorreRaw, HAUTE_BIGORRE)).toEqual({
      ok: false,
      failure: { kind: 'malformed', detail: 'réponse illisible (XML)' },
    });
  });

  function malformed(xml: string, massifId = HAUTE_BIGORRE): string {
    const result = mapAvalanche(xml, massifId);
    expect(result.ok, 'devait etre refuse').toBe(false);
    if (result.ok) {
      return '';
    }
    expect(result.failure.kind).toBe('malformed');
    return result.failure.kind === 'malformed' ? result.failure.detail : '';
  }

  it('refuse un texte qui n’est pas du XML, une page HTML ou du JSON', () => {
    expect(malformed('')).toMatch(/XML/);
    expect(malformed('pas du xml du tout')).toMatch(/XML/);
    expect(malformed('{"code":"900902","message":"Missing Credentials"}')).toMatch(/XML/);
    expect(malformed('<html><body>Portail captif</body></html>')).toMatch(/bulletin/);
  });

  it('refuse un document d’un autre produit que le bulletin d’estimation du risque', () => {
    expect(malformed(edit(hauteBigorreRaw, 'TYPEBULLETIN="BRA"', 'TYPEBULLETIN="BSH"'))).toMatch(
      /bulletin/,
    );
  });

  it('refuse le bulletin d’un autre massif que celui demande, au lieu de le montrer', () => {
    expect(malformed(chartreuseRaw, HAUTE_BIGORRE)).toMatch(/massif/);
    expect(malformed(hauteBigorreRaw, CHARTREUSE)).toMatch(/massif/);
  });

  it('refuse un indice de risque absent ou hors de 1 a 5, sans jamais le ramener a un risque faible', () => {
    for (const bad of ['', '0', '6', '7', 'fort', '2.5']) {
      expect(
        malformed(edit(hauteBigorreRaw, 'RISQUE1="2"', `RISQUE1="${bad}"`)),
        `RISQUE1 = « ${bad} »`,
      ).toMatch(/indice/);
    }
    expect(malformed(edit(hauteBigorreRaw, /<RISQUE\b[^>]*\/>/, ''))).toMatch(/indice/);
  });

  it('refuse une seconde tranche ou une evolution illisibles : un risque a moitie lu n’est pas montre', () => {
    expect(malformed(edit(hauteBigorreRaw, 'RISQUE2="3"', 'RISQUE2="9"'))).toMatch(/indice/);
    expect(malformed(edit(hauteBigorreRaw, 'EVOLURISQUE1="1"', 'EVOLURISQUE1="x"'))).toMatch(
      /évolution/,
    );
  });

  it('refuse un bulletin dont l’heure d’emission ou l’echeance est illisible', () => {
    expect(
      malformed(edit(hauteBigorreRaw, 'DATEBULLETIN="2026-12-26T16:00:00"', 'DATEBULLETIN="hier"')),
    ).toMatch(/date/);
    const noEnd = edit(
      edit(hauteBigorreRaw, ' DATEECHEANCE="2026-12-27T18:00:00"', ''),
      ' DATEVALIDITE="2026-12-27T18:00:00"',
      '',
    );
    expect(malformed(noEnd)).toMatch(/échéance/);
  });
});

describe('mapAvalanche : tranches, echeance et textes', () => {
  it('prend l’echeance la plus proche quand le bulletin en donne deux differentes', () => {
    const earlier = edit(
      hauteBigorreRaw,
      'DATEVALIDITE="2026-12-27T18:00:00"',
      'DATEVALIDITE="2026-12-27T12:00:00"',
    );
    const bulletin = mapped(earlier, HAUTE_BIGORRE);
    expect(bulletin.validUntilWall).toBe('2026-12-27T12:00:00');
    expect(bulletin.validUntilUtcMs).toBe(Date.parse('2026-12-27T11:00:00Z'));
  });

  it('se contente de l’une des deux echeances quand l’autre manque', () => {
    const onlyValidity = edit(hauteBigorreRaw, ' DATEECHEANCE="2026-12-27T18:00:00"', '');
    expect(mapped(onlyValidity, HAUTE_BIGORRE).validUntilWall).toBe('2026-12-27T18:00:00');
    const onlyDeadline = edit(hauteBigorreRaw, ' DATEVALIDITE="2026-12-27T18:00:00"', '');
    expect(mapped(onlyDeadline, HAUTE_BIGORRE).validUntilWall).toBe('2026-12-27T18:00:00');
  });

  it('reconnait une distinction geographique (est/ouest, sud/nord) comme le dit la notice officielle', () => {
    const geographic = edit(
      edit(edit(hauteBigorreRaw, 'LOC1="&lt;2200"', 'LOC1="E"'), 'LOC2="&gt;2200"', 'LOC2="O"'),
      'ALTITUDE="2200"',
      'ALTITUDE=""',
    );
    expect(mapped(geographic, HAUTE_BIGORRE).bands.map((band) => band.scope)).toEqual([
      { kind: 'direction', side: 'E' },
      { kind: 'direction', side: 'O' },
    ]);
    const southNorth = edit(edit(geographic, 'LOC1="E"', 'LOC1="S"'), 'LOC2="O"', 'LOC2="N"');
    expect(mapped(southNorth, HAUTE_BIGORRE).bands.map((band) => band.scope)).toEqual([
      { kind: 'direction', side: 'S' },
      { kind: 'direction', side: 'N' },
    ]);
  });

  it('cite telle quelle une localisation qu’il ne sait pas lire, sans la deviner', () => {
    const odd = edit(hauteBigorreRaw, 'LOC1="&lt;2200"', 'LOC1="vers le col"');
    expect(mapped(odd, HAUTE_BIGORRE).bands[0]?.scope).toEqual({
      kind: 'unknown',
      raw: 'vers le col',
    });
    // Une altitude qui contredit le seuil de la localisation n'est pas arbitree : citee, pas choisie.
    const contradictory = edit(hauteBigorreRaw, 'ALTITUDE="2200"', 'ALTITUDE="2400"');
    expect(mapped(contradictory, HAUTE_BIGORRE).bands.map((band) => band.scope)).toEqual([
      { kind: 'unknown', raw: '<2200' },
      { kind: 'unknown', raw: '>2200' },
    ]);
    // Deux indices sans aucune localisation : on ne sait pas lequel vaut ou.
    const unlocated = edit(
      edit(hauteBigorreRaw, 'LOC1="&lt;2200"', 'LOC1=""'),
      'LOC2="&gt;2200"',
      'LOC2=""',
    );
    expect(mapped(unlocated, HAUTE_BIGORRE).bands.map((band) => band.scope)).toEqual([
      { kind: 'unknown', raw: '' },
      { kind: 'unknown', raw: '' },
    ]);
  });

  it('donne un indice maximal absent plutot qu’un indice invente quand le bulletin ne le donne pas', () => {
    const noMax = edit(hauteBigorreRaw, 'RISQUEMAXI="3"', 'RISQUEMAXI=""');
    expect(mapped(noMax, HAUTE_BIGORRE).maxIndex).toBeNull();
    const noMaxTomorrow = edit(hauteBigorreRaw, 'RISQUEMAXIJ2="2"', 'RISQUEMAXIJ2=""');
    expect(mapped(noMaxTomorrow, HAUTE_BIGORRE).nextDay.maxIndex).toBeNull();
  });

  it('signale un amendement et reprend l’avis de fort risque quand le bulletin en porte un', () => {
    const amended = edit(hauteBigorreRaw, 'AMENDEMENT="false"', 'AMENDEMENT="true"');
    expect(mapped(amended, HAUTE_BIGORRE).amended).toBe(true);
    const warned = edit(hauteBigorreRaw, '<AVIS/>', "<AVIS>fort risque d'avalanche</AVIS>");
    expect(mapped(warned, HAUTE_BIGORRE).notice).toBe("fort risque d'avalanche");
  });

  it('rend des textes absents ou vides en null, jamais en chaine vide', () => {
    const bare = edit(
      edit(
        edit(chartreuseRaw, /<STABILITE>[\s\S]*<\/STABILITE>/, ''),
        /<QUALITE>[\s\S]*<\/QUALITE>/,
        '',
      ),
      /<PENTE\b[^>]*\/>/,
      '',
    );
    const bulletin = mapped(bare, CHARTREUSE);
    expect(bulletin.stability).toEqual({ title: null, text: null });
    expect(bulletin.snowQuality).toBeNull();
    expect(bulletin.slopes).toEqual({ orientations: [], comment: null });
  });

  it('lit le texte entier de la situation quand le bulletin n’a pas de texte sans titre', () => {
    const noBody = edit(hauteBigorreRaw, /<TEXTESANSTITRE>[\s\S]*?<\/TEXTESANSTITRE>/, '');
    const bulletin = mapped(noBody, HAUTE_BIGORRE);
    expect(bulletin.stability.title).toBe('PETITES CHUTES DE NEIGE VENTÉES, PUIS PLUIE.');
    expect(bulletin.stability.text).toMatch(/^Déclenchements provoqués : déclenchement aisé/);
    expect(bulletin.stability.text).not.toMatch(/^PETITES CHUTES/);
  });

  it('ne garde pas deux fois le titre : un texte qui n’est que le titre n’a pas de corps', () => {
    const onlyTitle = edit(
      edit(hauteBigorreRaw, /<TEXTESANSTITRE>[\s\S]*?<\/TEXTESANSTITRE>/, ''),
      /(<STABILITE>[\s\S]*?)<TEXTE>[\s\S]*?<\/TEXTE>/,
      '$1<TEXTE>PETITES CHUTES DE NEIGE VENTÉES, PUIS PLUIE.</TEXTE>',
    );
    expect(mapped(onlyTitle, HAUTE_BIGORRE).stability).toEqual({
      title: 'PETITES CHUTES DE NEIGE VENTÉES, PUIS PLUIE.',
      text: null,
    });
  });

  it('garde le texte entier quand il ne reprend pas le titre, au lieu de couper n’importe ou', () => {
    const otherTitle = edit(
      edit(hauteBigorreRaw, /<TEXTESANSTITRE>[\s\S]*?<\/TEXTESANSTITRE>/, ''),
      /<TITRE>[\s\S]*?<\/TITRE>/,
      '<TITRE>UN AUTRE TITRE</TITRE>',
    );
    const bulletin = mapped(otherTitle, HAUTE_BIGORRE);
    expect(bulletin.stability.title).toBe('UN AUTRE TITRE');
    expect(bulletin.stability.text).toMatch(/^PETITES CHUTES DE NEIGE VENTÉES, PUIS PLUIE\./);
  });

  it('ne garde rien d’un indicateur qui n’est pas explicitement vrai dans la rose des pentes', () => {
    const odd = edit(hauteBigorreRaw, 'NE="true"', 'NE="peut-etre"');
    expect(mapped(odd, HAUTE_BIGORRE).slopes.orientations).toEqual(['N']);
  });
});

describe('buildAvalancheUrl', () => {
  it('vise l’API des bulletins d’avalanche de Meteo-France, sans cle dans l’adresse', () => {
    expect(AVALANCHE_API_URL).toBe('https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA');
    expect(buildAvalancheUrl(66)).toBe(
      'https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA?id-massif=66&format=xml',
    );
  });
});

describe('fetchAvalanche', () => {
  const KEY = 'cle-secrete-abcdef-123456';
  const URL = buildAvalancheUrl(HAUTE_BIGORRE).split('?')[0] ?? '';

  it('envoie la cle dans l’en-tete apikey, jamais dans l’adresse, et lit le bulletin', async () => {
    const seen: { apikey: string | null; url: string }[] = [];
    server.use(
      http.get(URL, ({ request }) => {
        seen.push({ apikey: request.headers.get('apikey'), url: request.url });
        return new HttpResponse(hauteBigorreRaw, {
          headers: { 'Content-Type': 'application/xml' },
        });
      }),
    );
    const result = await fetchAvalanche(HAUTE_BIGORRE, KEY, { retries: 0 });
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.massifId).toBe(66);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.apikey).toBe(KEY);
    expect(seen[0]?.url).not.toContain(KEY);
    expect(new globalThis.URL(seen[0]?.url ?? '').searchParams.get('id-massif')).toBe('66');
  });

  it('rend une cle refusee comme un echec HTTP 401 ou 403, sans reessayer, et sans jamais citer la cle', async () => {
    for (const status of [401, 403]) {
      let calls = 0;
      server.use(
        http.get(URL, () => {
          calls += 1;
          return HttpResponse.json({ code: '900901', message: 'Invalid Credentials' }, { status });
        }),
      );
      const result = await fetchAvalanche(HAUTE_BIGORRE, KEY);
      expect(result).toEqual({
        ok: false,
        failure: { kind: 'malformed', detail: `HTTP ${status}` },
      });
      expect(calls).toBe(1);
      expect(JSON.stringify(result)).not.toContain(KEY);
    }
  });

  it('rend l’absence de bulletin (404), la limite de debit (429) et une panne (500) pour ce qu’elles sont', async () => {
    server.use(http.get(URL, () => new HttpResponse(null, { status: 404 })));
    expect(await fetchAvalanche(HAUTE_BIGORRE, KEY)).toEqual({
      ok: false,
      failure: { kind: 'malformed', detail: 'HTTP 404' },
    });
    server.use(
      http.get(
        URL,
        () => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '30' } }),
      ),
    );
    expect(await fetchAvalanche(HAUTE_BIGORRE, KEY, { retries: 0 })).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterMs: 30000 },
    });
    server.use(http.get(URL, () => new HttpResponse(null, { status: 500 })));
    expect(await fetchAvalanche(HAUTE_BIGORRE, KEY, { retries: 0 })).toEqual({
      ok: false,
      failure: { kind: 'server_error', status: 500 },
    });
  });

  it('rend une reponse en 200 qui n’est pas un bulletin comme une reponse illisible', async () => {
    server.use(http.get(URL, () => new HttpResponse('<html>Portail</html>')));
    const result = await fetchAvalanche(HAUTE_BIGORRE, KEY, { retries: 0 });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.failure.kind).toBe('malformed');
    expect(JSON.stringify(result)).not.toContain(KEY);
  });

  it('rend un echec reseau sans citer la cle', async () => {
    server.use(http.get(URL, () => HttpResponse.error()));
    const result = await fetchAvalanche(HAUTE_BIGORRE, KEY, { retries: 0 });
    expect(result).toEqual({ ok: false, failure: { kind: 'network' } });
  });
});
