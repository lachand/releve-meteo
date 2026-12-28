import { describe, expect, it } from 'vitest';
import type { AvalancheBulletin } from '../domain/avalanche';
import type { Massif } from '../domain/massif';
import { avalancheView } from './avalancheView';
import type { DatasetState } from './hooks/useDataset';
import type { MassifLookup } from './hooks/useMassifLookup';

const MASSIF: Massif = { id: 3, name: 'Mont-Blanc', zone: 'Alpes du Nord', rings: [] };
const FOUND: MassifLookup = { status: 'found', massif: MASSIF };
const IDLE: DatasetState<AvalancheBulletin> = { status: 'idle' };
const LOADING: DatasetState<AvalancheBulletin> = { status: 'loading' };

describe('avalancheView', () => {
  it('ne montre rien hors massif, ni pendant la lecture des contours', () => {
    expect(avalancheView({ status: 'outside' }, true, IDLE)).toBeNull();
    expect(avalancheView({ status: 'loading' }, true, IDLE)).toBeNull();
    expect(avalancheView({ status: 'outside' }, false, IDLE)).toBeNull();
  });

  it('dit les contours indisponibles, avec ou sans cle', () => {
    expect(avalancheView({ status: 'unavailable' }, true, IDLE)).toEqual({
      kind: 'outlines-unavailable',
    });
    expect(avalancheView({ status: 'unavailable' }, false, IDLE)).toEqual({
      kind: 'outlines-unavailable',
    });
  });

  it('dans un massif sans cle : le massif, et rien d’autre a lire', () => {
    expect(avalancheView(FOUND, false, IDLE)).toEqual({ kind: 'no-key', massif: MASSIF });
  });

  it('dans un massif avec une cle : le massif et l’etat de lecture du bulletin', () => {
    expect(avalancheView(FOUND, true, LOADING)).toEqual({
      kind: 'bulletin',
      massif: MASSIF,
      state: LOADING,
    });
    const failed: DatasetState<AvalancheBulletin> = {
      status: 'error',
      failure: { kind: 'network' },
    };
    expect(avalancheView(FOUND, true, failed)).toEqual({
      kind: 'bulletin',
      massif: MASSIF,
      state: failed,
    });
  });
});
