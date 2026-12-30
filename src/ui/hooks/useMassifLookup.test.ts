import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import massifsJson from '../../../public/data/massifs-bra.json';
import { server } from '../../../tests/msw';
import { useMassifLookup } from './useMassifLookup';

const URL = 'http://localhost:3000/data/massifs-bra.json';

function serve(status = 200): { calls: () => number } {
  let calls = 0;
  server.use(
    http.get(URL, () => {
      calls += 1;
      return status === 200
        ? HttpResponse.json(massifsJson as never)
        : new HttpResponse(null, { status });
    }),
  );
  return { calls: () => calls };
}

const CHAMONIX = { latitude: 45.9237, longitude: 6.8694 };
const PARIS = { latitude: 48.8566, longitude: 2.3522 };
// Annecy est dans la region des Alpes mais dans aucun contour de massif.
const ANNECY = { latitude: 45.8992, longitude: 6.1294 };

describe('useMassifLookup', () => {
  it('ne cherche rien sans lieu, et ne lit aucun fichier', () => {
    const served = serve();
    const { result } = renderHook(() => useMassifLookup(null));
    expect(result.current).toEqual({ status: 'outside' });
    expect(served.calls()).toBe(0);
  });

  it('dit « hors massif » d’emblee pour un lieu hors des regions de montagne, sans lire le fichier', () => {
    const served = serve();
    const { result } = renderHook(() => useMassifLookup(PARIS));
    expect(result.current).toEqual({ status: 'outside' });
    expect(served.calls()).toBe(0);
  });

  it('trouve le massif d’un lieu de montagne, apres avoir lu les contours', async () => {
    const served = serve();
    const { result } = renderHook(() => useMassifLookup(CHAMONIX));
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current.status).toBe('found'));
    expect(result.current.status === 'found' && result.current.massif).toMatchObject({
      id: 3,
      name: 'Mont-Blanc',
      zone: 'Alpes du Nord',
    });
    expect(served.calls()).toBe(1);
  });

  it('dit « hors massif » pour un lieu des Alpes que aucun contour ne couvre', async () => {
    serve();
    const { result } = renderHook(() => useMassifLookup(ANNECY));
    await waitFor(() => expect(result.current).toEqual({ status: 'outside' }));
  });

  it('dit les contours indisponibles quand le fichier ne se lit pas, et reessaie au lieu suivant', async () => {
    serve(500);
    const { result, rerender } = renderHook(({ place }) => useMassifLookup(place), {
      initialProps: { place: CHAMONIX },
    });
    await waitFor(() => expect(result.current).toEqual({ status: 'unavailable' }));
    serve();
    rerender({ place: { latitude: 45.1885, longitude: 5.7245 } });
    await waitFor(() => expect(result.current.status).toBe('found'));
  });

  it('passe d’un massif a « hors massif » des que l’on change de lieu, sans attendre', async () => {
    serve();
    const { result, rerender } = renderHook(({ place }) => useMassifLookup(place), {
      initialProps: { place: CHAMONIX as { latitude: number; longitude: number } | null },
    });
    await waitFor(() => expect(result.current.status).toBe('found'));
    rerender({ place: PARIS });
    expect(result.current).toEqual({ status: 'outside' });
    rerender({ place: null });
    expect(result.current).toEqual({ status: 'outside' });
  });

  it('ne retient pas le resultat d’un lieu quitte avant la fin de la lecture', async () => {
    serve();
    const { result, rerender } = renderHook(({ place }) => useMassifLookup(place), {
      initialProps: { place: CHAMONIX as { latitude: number; longitude: number } | null },
    });
    rerender({ place: PARIS });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(result.current).toEqual({ status: 'outside' });
  });
});
