import { describe, expect, it } from 'vitest';
import cloudTypeCapabilities from '../../../tests/fixtures/live/eumetview-cloudtype-capabilities.xml?raw';
import infraredCapabilities from '../../../tests/fixtures/live/eumetview-ir105-capabilities.xml?raw';
import { squareImageArea } from '../../domain/imageArea';
import { buildImageUrl, capabilitiesUrl, parseLatestFrameTime } from './eumetview';

const LYON = { latitude: 45.75, longitude: 4.85 };

describe('capabilitiesUrl', () => {
  it('vise les capacités de la couche seule, plus légères que celles de tout le service', () => {
    expect(capabilitiesUrl('ir105_hrfi')).toBe(
      'https://view.eumetsat.int/geoserver/mtg_fd/ir105_hrfi/ows?service=WMS&version=1.3.0&request=GetCapabilities',
    );
  });
});

describe('parseLatestFrameTime', () => {
  it('lit l’instant par défaut de la dimension de temps, dans les vraies capacités de l’infrarouge', () => {
    // Capture du 13 décembre 2026 : tests/fixtures/live/eumetview-ir105-capabilities.xml.
    expect(parseLatestFrameTime(infraredCapabilities)).toBe(Date.UTC(2026, 11, 13, 15, 0));
  });

  it('lit de même celles du type de nuage, dont la dimension porte un attribut de plus', () => {
    expect(parseLatestFrameTime(cloudTypeCapabilities)).toBe(Date.UTC(2026, 11, 13, 15, 0));
  });

  it('lit un instant par défaut qui suit des attributs dans un autre ordre', () => {
    expect(
      parseLatestFrameTime(
        '<Dimension units="ISO8601" name="time" nearestValue="1" default="2026-10-01T11:30:00Z">x</Dimension>',
      ),
    ).toBe(Date.UTC(2026, 9, 1, 11, 30));
  });

  it('rend null quand la dimension ou l’instant manque ou est illisible', () => {
    expect(parseLatestFrameTime('<WMS_Capabilities/>')).toBeNull();
    expect(parseLatestFrameTime('<Dimension name="time" default="hier">x</Dimension>')).toBeNull();
    expect(
      parseLatestFrameTime('<Dimension name="elevation" default="0">x</Dimension>'),
    ).toBeNull();
  });
});

describe('buildImageUrl', () => {
  const area = squareImageArea(LYON, 400, 640);
  const at = Date.UTC(2026, 11, 13, 15, 0);

  it('demande une couche du satellite en Web Mercator, sur la zone et à l’instant donnés', () => {
    const url = new URL(
      buildImageUrl({ layer: 'ir105_hrfi', format: 'image/jpeg', time: at, area }),
    );
    expect(url.origin + url.pathname).toBe('https://view.eumetsat.int/geoserver/ows');
    expect(url.searchParams.get('service')).toBe('WMS');
    expect(url.searchParams.get('version')).toBe('1.3.0');
    expect(url.searchParams.get('request')).toBe('GetMap');
    expect(url.searchParams.get('layers')).toBe('mtg_fd:ir105_hrfi');
    expect(url.searchParams.get('styles')).toBe('');
    expect(url.searchParams.get('crs')).toBe('EPSG:3857');
    expect(url.searchParams.get('time')).toBe('2026-12-13T15:00:00Z');
    expect(url.searchParams.get('width')).toBe(String(area.width));
    expect(url.searchParams.get('height')).toBe(String(area.height));
    const [minX, minY, maxX, maxY] = (url.searchParams.get('bbox') ?? '').split(',').map(Number);
    expect(minX).toBeCloseTo(area.mercator.minX, 0);
    expect(minY).toBeCloseTo(area.mercator.minY, 0);
    expect(maxX).toBeCloseTo(area.mercator.maxX, 0);
    expect(maxY).toBeCloseTo(area.mercator.maxY, 0);
  });

  it('demande un fond transparent pour du png, et pas pour du jpeg, qui n’a pas de transparence', () => {
    const png = new URL(buildImageUrl({ layer: 'li_afa', format: 'image/png', time: at, area }));
    const jpeg = new URL(
      buildImageUrl({ layer: 'rgb_cloudtype', format: 'image/jpeg', time: at, area }),
    );
    expect(png.searchParams.get('format')).toBe('image/png');
    expect(png.searchParams.get('transparent')).toBe('true');
    expect(jpeg.searchParams.get('format')).toBe('image/jpeg');
    expect(jpeg.searchParams.get('transparent')).toBe('false');
  });
});
