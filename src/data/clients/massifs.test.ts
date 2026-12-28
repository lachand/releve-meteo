import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import massifsJson from '../../../public/data/massifs-bra.json';
import { server } from '../../../tests/msw';
import { loadMassifs, resetMassifsForTests } from './massifs';

const URL = 'http://localhost:3000/data/massifs-bra.json';

afterEach(() => {
  resetMassifsForTests();
});

function serve(body: unknown, status = 200): { calls: () => number } {
  let calls = 0;
  server.use(
    http.get(URL, () => {
      calls += 1;
      return HttpResponse.json(body as never, { status });
    }),
  );
  return { calls: () => calls };
}

describe('loadMassifs', () => {
  it('lit le fichier des contours livre avec l’application : 35 massifs, une seule lecture', async () => {
    const served = serve(massifsJson);
    const first = await loadMassifs();
    const second = await loadMassifs();
    expect(first.ok).toBe(true);
    expect(first.ok && first.value).toHaveLength(35);
    expect(first.ok && first.value.find((massif) => massif.id === 66)?.name).toBe('Haute-Bigorre');
    expect(second).toEqual(first);
    expect(served.calls()).toBe(1);
  });

  it('partage une lecture en cours entre deux demandes simultanees', async () => {
    const served = serve(massifsJson);
    await Promise.all([loadMassifs(), loadMassifs(), loadMassifs()]);
    expect(served.calls()).toBe(1);
  });

  it('ne garde pas un echec : hors ligne la premiere fois, la demande suivante relit le fichier', async () => {
    server.use(http.get(URL, () => HttpResponse.error()));
    const failed = await loadMassifs();
    expect(failed).toEqual({ ok: false, failure: { kind: 'network' } });
    serve(massifsJson);
    const retried = await loadMassifs();
    expect(retried.ok).toBe(true);
  });

  it('refuse un fichier qui n’a pas la forme attendue au lieu d’en lire une partie', async () => {
    const good = (massifsJson as unknown as { massifs: Record<string, unknown>[] }).massifs[0];
    expect(good).toBeDefined();
    const broken: readonly (readonly [string, unknown])[] = [
      ['pas un objet', 'texte'],
      ['sans liste', { massifs: null }],
      ['liste vide', { massifs: [] }],
      ['massif nul', { massifs: [null] }],
      ['massif qui est un nombre', { massifs: [42] }],
      ['massif sans numero', { massifs: [{ ...good, id: 'trois' }] }],
      ['numero hors bulletin', { massifs: [{ ...good, id: 0 }] }],
      ['massif sans nom', { massifs: [{ ...good, name: '' }] }],
      ['zone inconnue', { massifs: [{ ...good, zone: 'Vosges' }] }],
      ['sans contour', { massifs: [{ ...good, rings: [] }] }],
      ['contour trop court', { massifs: [{ ...good, rings: [[[5, 45]]] }] }],
      [
        'coordonnee illisible',
        {
          massifs: [
            {
              ...good,
              rings: [
                [
                  [5, 45],
                  [6, 45],
                  [6, null],
                  [5, 45],
                ],
              ],
            },
          ],
        },
      ],
      [
        'contour non ferme',
        {
          massifs: [
            {
              ...good,
              rings: [
                [
                  [5, 45],
                  [6, 45],
                  [6, 46],
                  [5, 46],
                ],
              ],
            },
          ],
        },
      ],
      ['numero en double', { massifs: [good, good] }],
    ];
    for (const [label, body] of broken) {
      resetMassifsForTests();
      serve(body);
      const result = await loadMassifs();
      expect(result.ok, label).toBe(false);
      expect(!result.ok && result.failure.kind, label).toBe('malformed');
    }
  });
});
