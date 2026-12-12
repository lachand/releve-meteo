import { describe, it } from 'vitest';
import { request } from '../../src/data/clients/http';
import { buildVigilanceUrl, mapVigilance } from '../../src/data/clients/vigilance';
import { check, expectOk, expectSameShape } from './support';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Météo-France : vigilance (jeu public d’Opendatasoft)', () => {
  it('donne les périodes du Rhône, avec la forme attendue et un bulletin récent', async () => {
    const raw = expectOk('vigilance', await request<unknown>(buildVigilanceUrl('69')));
    expectSameShape('vigilance', raw, 'vigilance-rhone.json');
    const bulletin = expectOk('vigilance (lecture)', mapVigilance(raw, '69'));
    check('vigilance', bulletin.periods.length > 0, 'aucune période');
    check(
      'vigilance',
      bulletin.periods.every((period) => period.endUtcMs > period.beginUtcMs),
      'une période finit avant de commencer',
    );
    // Un jeu qui cesse d'être rafraîchi répond toujours, avec des données anciennes : sans cette
    // vérification, la vigilance d'il y a un mois passerait pour celle d'aujourd'hui.
    const ageDays = (Date.now() - bulletin.issuedUtcMs) / DAY_MS;
    check('vigilance', ageDays < 3, `bulletin vieux de ${ageDays.toFixed(1)} jours`);
  });
});
