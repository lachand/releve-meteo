import { describe, it } from 'vitest';
import { fetchLightningFrames } from '../../src/data/clients/lightning';
import { fetchRadarFrames } from '../../src/data/clients/rainviewer';
import { LYON, check, expectOk } from './support';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function fetchPng(source: string, url: string): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new Error(`[injoignable] ${source} : image non reçue`);
  }
  if (response.status >= 500 || response.status === 429) {
    throw new Error(`[injoignable] ${source} : HTTP ${response.status}`);
  }
  check(source, response.ok, `HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  check(
    source,
    PNG_SIGNATURE.every((byte, index) => bytes[index] === byte),
    `${response.headers.get('content-type') ?? 'type inconnu'} au lieu d'une image PNG`,
  );
  return bytes;
}

/** Largeur et hauteur d'un PNG, lues dans son en-tête IHDR. */
function pngSize(bytes: Uint8Array): { readonly width: number; readonly height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe('RainViewer : radar de pluie (api.rainviewer.com)', () => {
  it('publie des images observées récentes et une tuile lisible', async () => {
    const frames = expectOk('radar', await fetchRadarFrames());
    const observed = frames.filter((frame) => frame.provenance === 'observed');
    check('radar', observed.length >= 6, `${observed.length} images observées seulement`);
    const latest = observed.at(-1);
    check('radar', latest !== undefined, 'aucune image observée');
    const ageMinutes = (Date.now() / 1000 - (latest?.time ?? 0)) / 60;
    // Un radar qui n'avance plus répond toujours : on dit l'âge de sa dernière image.
    check('radar', ageMinutes < 60, `dernière image vieille de ${Math.round(ageMinutes)} minutes`);
    const template = latest?.tileUrlTemplate ?? '';
    check(
      'radar',
      ['{z}', '{x}', '{y}'].every((part) => template.includes(part)),
      'gabarit de tuile sans {z}/{x}/{y}',
    );
    // La tuile qui couvre la France au zoom 6 (le plafond de l'API gratuite est le zoom 7).
    const tile = await fetchPng(
      'radar (tuile)',
      template.replace('{z}', '6').replace('{x}', '32').replace('{y}', '22'),
    );
    check('radar (tuile)', pngSize(tile).width > 0, 'image vide');
  });
});

describe('EUMETSAT : éclairs du satellite MTG (view.eumetsat.int)', () => {
  it('publie une image récente de la zone, à la taille demandée', async () => {
    const result = expectOk('éclairs', await fetchLightningFrames(LYON, undefined, { count: 2 }));
    check('éclairs', result.frames.length === 2, `${result.frames.length} images au lieu de 2`);
    const latest = result.frames.at(-1);
    check('éclairs', latest !== undefined, 'aucune image');
    // Le temps de la dernière image vient des capacités du service : il doit être récent.
    const ageMinutes = (Date.now() - (latest?.time ?? 0)) / 60_000;
    check(
      'éclairs',
      ageMinutes < 180,
      `dernière image vieille de ${Math.round(ageMinutes)} minutes`,
    );
    const image = pngSize(await fetchPng('éclairs (image)', latest?.imageUrl ?? ''));
    check(
      'éclairs (image)',
      image.width === result.area.width && image.height === result.area.height,
      `${image.width}x${image.height} au lieu de ${result.area.width}x${result.area.height}`,
    );
  });
});
