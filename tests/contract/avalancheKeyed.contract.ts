// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { fetchAvalanche } from '../../src/data/clients/avalanche';
import { httpStatusOf } from '../../src/data/clients/http';
import { bulletinStatus } from '../../src/domain/avalanche';
import { UNREACHABLE, check, expectOk, note } from './support';

/*
 * Bulletin d'avalanche de Meteo-France (K2), lu avec une vraie cle : la seule facon de voir si le format
 * du bulletin a change. Elle n'est lue QUE dans la variable d'environnement METEOFRANCE_API_KEY (un secret
 * du depot, facultatif : sans lui ce controle est ignore, et jamais rouge). Elle n'est jamais ecrite, ni
 * dans un message, ni dans un rapport. Un seul appel, et seulement au controle hebdomadaire ou lance a la
 * main : jamais sur une PR, pour ne pas entamer le quota de la cle de son proprietaire a chaque envoi.
 *
 * Hors saison (le service ne sert alors aucun bulletin : 404 « no matching blob », mesure sur un massif
 * inconnu) ce controle ne casse pas : il le dit, simplement. Il ne casse que sur un vrai bulletin que le
 * code de l'application ne sait plus lire.
 */

const SOURCE = 'bulletin d’avalanche (API de Météo-France, avec clé)';
const KEY = process.env.METEOFRANCE_API_KEY ?? '';
// Jamais sur une PR : chaque envoi de la branche rappellerait l'API avec la cle du proprietaire, dont le quota
// est le sien. Le controle hebdomadaire (ou lance a la main) suffit : un seul appel par semaine.
const ON_PULL_REQUEST = process.env.GITHUB_EVENT_NAME === 'pull_request';
// Le Mont-Blanc : le massif qu'utilise aussi l'essai de la cle dans les reglages.
const MASSIF_ID = 3;

describe.skipIf(KEY.trim() === '' || ON_PULL_REQUEST)(
  'Météo-France : bulletin d’avalanche, lu avec une clé',
  () => {
    it('donne le bulletin du Mont-Blanc en saison, que le code de l’application sait lire', async () => {
      const result = await fetchAvalanche(MASSIF_ID, KEY.trim(), { retries: 0 });
      if (!result.ok) {
        const status = httpStatusOf(result.failure);
        // Pas de bulletin a servir : hors saison, ou pas encore emis. Ce n'est pas une rupture.
        if (status === 404) {
          note(
            `${SOURCE} : aucun bulletin servi pour le Mont-Blanc (hors saison ?), rien à comparer.`,
          );
          return;
        }
        // Une cle refusee ou expiree : on ne peut rien verifier, et il faut que cela se voie.
        if (status === 401 || status === 403) {
          throw new Error(
            `${UNREACHABLE} ${SOURCE} : la clé du dépôt est refusée (HTTP ${status}) : en créer une autre sur le portail`,
          );
        }
      }
      const bulletin = expectOk(SOURCE, result);
      check(
        SOURCE,
        bulletin.massifId === MASSIF_ID,
        `le bulletin est celui du massif ${bulletin.massifId}`,
      );
      check(SOURCE, bulletin.bands.length > 0, 'aucune tranche d’altitude lue');
      check(
        SOURCE,
        bulletin.maxIndex !== null && bulletin.maxIndex >= 1 && bulletin.maxIndex <= 5,
        'indice maximal absent ou hors de 1 à 5',
      );
      check(
        SOURCE,
        bulletin.validUntilUtcMs > bulletin.issuedUtcMs,
        'le bulletin finit avant d’être émis',
      );
      const now = Date.now();
      note(
        `${SOURCE} : indice maximal ${String(bulletin.maxIndex)}, émis ${new Date(bulletin.issuedUtcMs).toISOString()}, ${bulletinStatus(bulletin.validUntilUtcMs, now) === 'valid' ? 'en vigueur' : 'périmé (non renouvelé)'}.`,
      );
    });
  },
);
