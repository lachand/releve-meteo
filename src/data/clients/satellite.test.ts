import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import cloudTypeCapabilities from '../../../tests/fixtures/live/eumetview-cloudtype-capabilities.xml?raw';
import infraredCapabilities from '../../../tests/fixtures/live/eumetview-ir105-capabilities.xml?raw';
import { server } from '../../../tests/msw';
import { satelliteArea } from '../../domain/satellite';
import { fetchSatelliteFrames } from './satellite';

const INFRARED_URL = 'https://view.eumetsat.int/geoserver/mtg_fd/ir105_hrfi/ows';
const CLOUD_TYPE_URL = 'https://view.eumetsat.int/geoserver/mtg_fd/rgb_cloudtype/ows';
const LYON = { latitude: 45.76, longitude: 4.84 };

/** La capture réelle du 13 décembre 2026 (dernière image : 15 h 00 UTC), avec un autre « default ». */
function capabilitiesAt(capture: string, iso: string): string {
  return capture.replace('default="2026-12-13T15:00:00Z"', `default="${iso}"`);
}

describe('fetchSatelliteFrames', () => {
  it('rend les treize images des deux dernières heures de l’infrarouge, la dernière étant la dernière publiée', async () => {
    server.use(http.get(INFRARED_URL, () => HttpResponse.text(infraredCapabilities)));
    const result = await fetchSatelliteFrames('infrared', LYON);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { value } = result;
    expect(value.product).toBe('infrared');
    expect(value.latest).toBe(Date.UTC(2026, 11, 13, 15, 0));
    expect(value.frames).toHaveLength(13);
    expect(value.frames.at(-1)?.time).toBe(Date.UTC(2026, 11, 13, 15, 0));
    expect(value.frames[0]?.time).toBe(Date.UTC(2026, 11, 13, 13, 0));
    expect(value.withheld).toBe(0);
    expect(value.sunElevation).toBeNull();
    expect(value.area).toEqual(satelliteArea(LYON));

    const url = new URL(value.frames.at(-1)?.imageUrl ?? '');
    expect(url.searchParams.get('layers')).toBe('mtg_fd:ir105_hrfi');
    expect(url.searchParams.get('format')).toBe('image/jpeg');
    expect(url.searchParams.get('time')).toBe('2026-12-13T15:00:00Z');
    expect(url.searchParams.get('width')).toBe(String(value.area.width));
  });

  it('demande les images du type de nuage à la couche en couleurs, en plein jour toutes', async () => {
    server.use(
      http.get(CLOUD_TYPE_URL, () =>
        HttpResponse.text(capabilitiesAt(cloudTypeCapabilities, '2026-06-21T10:00:00Z')),
      ),
    );
    const result = await fetchSatelliteFrames('cloudType', LYON);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.frames).toHaveLength(13);
    expect(result.value.withheld).toBe(0);
    expect(result.value.sunElevation).toBeCloseTo(59.56, 1);
    expect(new URL(result.value.frames[0]?.imageUrl ?? '').searchParams.get('layers')).toBe(
      'mtg_fd:rgb_cloudtype',
    );
  });

  it('ne demande aucune image du type de nuage la nuit, et le dit sans échec', async () => {
    server.use(
      http.get(CLOUD_TYPE_URL, () =>
        HttpResponse.text(capabilitiesAt(cloudTypeCapabilities, '2026-12-13T03:00:00Z')),
      ),
    );
    const result = await fetchSatelliteFrames('cloudType', LYON);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.frames).toEqual([]);
    expect(result.value.withheld).toBe(13);
    expect(result.value.sunElevation).toBeLessThan(0);
    // La dernière image publiée reste connue : c'est elle qui dit l'âge du satellite.
    expect(result.value.latest).toBe(Date.UTC(2026, 11, 13, 3, 0));
  });

  it('retire du type de nuage les images du crépuscule et garde les autres', async () => {
    server.use(http.get(CLOUD_TYPE_URL, () => HttpResponse.text(cloudTypeCapabilities)));
    const result = await fetchSatelliteFrames('cloudType', LYON);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    // 13 décembre, 15 h 00 UTC à Lyon : le soleil est à 6,7 degrés, les dernières images sont retirées.
    expect(result.value.frames.length + result.value.withheld).toBe(13);
    expect(result.value.withheld).toBeGreaterThan(0);
    expect(result.value.frames.at(-1)?.time).toBeLessThan(result.value.latest);
  });

  it('dit une réponse sans instant, et propage un échec réseau', async () => {
    server.use(http.get(INFRARED_URL, () => HttpResponse.text('<WMS_Capabilities/>')));
    const malformed = await fetchSatelliteFrames('infrared', LYON);
    expect(malformed).toMatchObject({ ok: false, failure: { kind: 'malformed' } });
    expect(malformed.ok ? '' : JSON.stringify(malformed.failure)).toContain('ir105_hrfi');

    server.use(http.get(INFRARED_URL, () => HttpResponse.error()));
    const network = await fetchSatelliteFrames('infrared', LYON);
    expect(network).toMatchObject({ ok: false, failure: { kind: 'network' } });
  });
});
