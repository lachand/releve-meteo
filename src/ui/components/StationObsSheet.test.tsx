import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_SENSORS,
  FIXTURE_STATIONS,
  hourlyJson,
  stationListCsv,
} from '../../../tests/fixtures/stationObs';
import { server } from '../../../tests/msw';
import { buildStationListUrl } from '../../data/clients/stationObs';
import { deleteDbForTests } from '../../data/cache/db';
import { resetDiagnosticsForTests } from '../../data/cache/diagnostics';
import { resetMemoryDatasetStore } from '../../data/cache/datasetStore';
import { apiKeyFingerprint } from '../../data/cache/preferences';
import { getStationObs } from '../../data/repository';
import type { Place } from '../../domain/types';
import type { StationObsAccess } from '../stationObsView';
import { STATION_OBS_NO_KEY } from '../stationObsPresentation';
import { StationObsSheet } from './StationObsSheet';

/*
 * Le bloc lu de bout en bout : le vrai depot, le vrai client, des reponses CONSTRUITES A LA MAIN d'apres la
 * documentation de Météo-France (tests/fixtures/stationObs.ts). Ce qu'il prouve : qui est lu, quand, avec quelle
 * cle et ou elle part, et ce que l'ecran en dit. Pas ce que le service repond en vrai.
 */

const KEY = 'cle-secrete-abcdef-123456';
const HORAIRE = 'https://public-api.meteofrance.fr/public/DPObs/v2/station/horaire';
const CAPTURED_AT = new Date('2026-09-28T13:27:00Z');
const recent = CAPTURED_AT.getTime() - 30 * 60_000;
const [BRON] = FIXTURE_STATIONS as readonly [(typeof FIXTURE_STATIONS)[number]];

const lyon: Place = {
  id: '45.7578:4.8320',
  name: 'Lyon',
  latitude: 45.7578,
  longitude: 4.832,
  elevation: 170,
  admin: 'Rhône',
  alias: null,
};

function keyed(): StationObsAccess {
  return {
    kind: 'key',
    fingerprint: apiKeyFingerprint(KEY),
    load: (place) => getStationObs(place, KEY),
  };
}

/** Sert la liste et la mesure ; note chaque demande (adresse et en-tete de cle). */
function serve(status: { list?: number; hourly?: number } = {}) {
  const seen: { readonly url: string; readonly apikey: string | null }[] = [];
  server.use(
    http.get(buildStationListUrl(), ({ request }) => {
      seen.push({ url: request.url, apikey: request.headers.get('apikey') });
      return status.list === undefined
        ? new HttpResponse(stationListCsv())
        : new HttpResponse(null, { status: status.list });
    }),
    http.get(HORAIRE, ({ request }) => {
      seen.push({ url: request.url, apikey: request.headers.get('apikey') });
      return status.hourly === undefined
        ? new HttpResponse(hourlyJson(BRON, recent, ALL_SENSORS))
        : new HttpResponse(null, { status: status.hourly });
    }),
  );
  return seen;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(CAPTURED_AT);
  localStorage.removeItem('meteo-fr:diagnostics');
  resetDiagnosticsForTests();
  await deleteDbForTests();
  resetMemoryDatasetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('StationObsSheet', () => {
  it('sans cle, ne demande rien a Météo-France et offre les reglages', () => {
    const seen = serve();
    const onOpenSettings = vi.fn();
    render(
      <StationObsSheet
        place={lyon}
        now={CAPTURED_AT}
        access={{ kind: 'no-key' }}
        onOpenSettings={onOpenSettings}
      />,
    );
    expect(screen.getByText(STATION_OBS_NO_KEY)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Régler la clé' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([]);
  });

  it('avec une cle, lit la station la plus proche et montre sa mesure en provenance « observed »', async () => {
    const seen = serve();
    const { container } = render(
      <StationObsSheet place={lyon} now={CAPTURED_AT} access={keyed()} onOpenSettings={vi.fn()} />,
    );
    expect(await screen.findByText(/LYON-BRON \(station 69029001\)/)).toBeInTheDocument();
    expect(screen.getByText(/15,6.°C/)).toBeInTheDocument();
    expect(container.querySelectorAll('[data-donnee]:not([data-provenance])')).toHaveLength(0);
    expect(container.querySelectorAll('[data-provenance="observed"]').length).toBeGreaterThan(4);
    // Deux lectures : la liste, puis la mesure de la plus proche station.
    expect(seen).toHaveLength(2);
  });

  it('envoie la cle dans l’en-tete apikey seulement, et aucune position, vers l’API de Météo-France', async () => {
    const seen = serve();
    render(
      <StationObsSheet place={lyon} now={CAPTURED_AT} access={keyed()} onOpenSettings={vi.fn()} />,
    );
    await screen.findByText(/LYON-BRON/);
    for (const request of seen) {
      expect(request.apikey).toBe(KEY);
      expect(request.url).not.toContain(KEY);
      expect(request.url.startsWith('https://public-api.meteofrance.fr/public/DPObs/v2/')).toBe(
        true,
      );
      expect(request.url).not.toMatch(/45\.75|4\.83/);
    }
  });

  it('dit l’abonnement manquant (403) et offre les reglages', async () => {
    serve({ list: 403 });
    const onOpenSettings = vi.fn();
    render(
      <StationObsSheet
        place={lyon}
        now={CAPTURED_AT}
        access={keyed()}
        onOpenSettings={onOpenSettings}
      />,
    );
    expect(await screen.findByText(/réponse 403/)).toBeInTheDocument();
    expect(screen.getByText(/« Données d’observation »/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Régler la clé' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('dit qu’aucune station n’est dans le rayon, sans lire de mesure', async () => {
    const seen = serve();
    const paris: Place = { ...lyon, id: '48.8566:2.3522', latitude: 48.8566, longitude: 2.3522 };
    render(
      <StationObsSheet place={paris} now={CAPTURED_AT} access={keyed()} onOpenSettings={vi.fn()} />,
    );
    await waitFor(() =>
      expect(screen.getByText(/Aucune station du réseau de Météo-France/)).toBeInTheDocument(),
    );
    expect(seen).toHaveLength(1);
  });

  it('lit de nouveau une mesure d’un autre lieu, sans relire la liste nationale', async () => {
    const seen = serve();
    const { rerender } = render(
      <StationObsSheet place={lyon} now={CAPTURED_AT} access={keyed()} onOpenSettings={vi.fn()} />,
    );
    await screen.findByText(/LYON-BRON/);
    const other: Place = { ...lyon, id: '45.7600:4.8400', latitude: 45.76, longitude: 4.84 };
    rerender(
      <StationObsSheet place={other} now={CAPTURED_AT} access={keyed()} onOpenSettings={vi.fn()} />,
    );
    await waitFor(() =>
      expect(seen.filter((request) => request.url.includes('horaire'))).toHaveLength(2),
    );
    expect(seen.filter((request) => request.url.endsWith('liste-stations'))).toHaveLength(1);
  });
});
