import { describe, it } from 'vitest';
import { capabilitiesUrl } from '../../src/data/clients/eumetview';
import { fetchLightningFrames } from '../../src/data/clients/lightning';
import { fetchRadarFrames } from '../../src/data/clients/rainviewer';
import { fetchSatelliteFrames } from '../../src/data/clients/satellite';
import { SATELLITE, SATELLITE_PRODUCTS } from '../../src/domain/satellite';
import { isJpeg, isPng, jpegSize, pngSize } from './images';
import { LYON, check, expectOk, note } from './support';

/** Une image unie pese quelques ko (3 ko constates pour un type de nuage de nuit), une vraie, de 24 a 70 ko. */
const MIN_IMAGE_BYTES = 8_000;

async function fetchBytes(
  source: string,
  url: string,
): Promise<{ readonly bytes: Uint8Array; readonly contentType: string }> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new Error(`[injoignable] ${source} : réponse non reçue`);
  }
  if (response.status >= 500 || response.status === 429) {
    throw new Error(`[injoignable] ${source} : HTTP ${response.status}`);
  }
  check(source, response.ok, `HTTP ${response.status}`);
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') ?? 'type inconnu',
  };
}

async function fetchPng(source: string, url: string): Promise<Uint8Array> {
  const { bytes, contentType } = await fetchBytes(source, url);
  check(source, isPng(bytes), `${contentType} au lieu d'une image PNG`);
  return bytes;
}

async function fetchJpeg(source: string, url: string): Promise<Uint8Array> {
  const { bytes, contentType } = await fetchBytes(source, url);
  check(source, isJpeg(bytes), `${contentType} au lieu d'une image JPEG`);
  return bytes;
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
    check('radar (tuile)', (pngSize(tile)?.width ?? 0) > 0, 'image vide');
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
      image?.width === result.area.width && image.height === result.area.height,
      `${image?.width}x${image?.height} au lieu de ${result.area.width}x${result.area.height}`,
    );
  });
});

describe('EUMETSAT : satellite MTG, images des nuages (view.eumetsat.int)', () => {
  for (const product of SATELLITE_PRODUCTS) {
    it(`${product.layer} : publie des images récentes, toutes les 10 minutes, à la taille demandée`, async () => {
      const source = `satellite (${product.layer})`;
      // La boucle de l'application suppose un pas de 10 minutes : le service dit le sien dans ses capacites.
      const { bytes: capabilities } = await fetchBytes(source, capabilitiesUrl(product.layer));
      check(
        source,
        /\/PT10M\s*<\/Dimension>/.test(new TextDecoder().decode(capabilities)),
        'le pas des images n’est plus de 10 minutes',
      );

      const result = expectOk(source, await fetchSatelliteFrames(product.id, LYON));
      // Le temps de la derniere image vient des capacites du service : il doit etre recent, jamais futur.
      const ageMinutes = (Date.now() - result.latest) / 60_000;
      check(
        source,
        ageMinutes >= -1,
        `dernière image datée de ${Math.round(-ageMinutes)} minutes dans le futur`,
      );
      const latest = result.frames.at(-1);
      if (latest === undefined) {
        // Un produit en lumiere du jour n'a rien a montrer de nuit : le soleil est trop bas pour l'image. Sa
        // derniere image publiee est alors celle du coucher du soleil sur le disque : plus vieille que trois
        // heures, c'est normal (216 minutes vues sur la CI a 1 h 28 UTC), et ne dit rien du service. La
        // fraicheur ne se juge que quand une image est montrable, ou pour un produit qui vaut de nuit.
        check(source, product.needsSunlight, 'aucune image pour un produit qui vaut de nuit');
        note(`${source} : soleil trop bas à Lyon pour la dernière image, image non vérifiée`);
        return;
      }
      check(
        source,
        ageMinutes < 180,
        `dernière image vieille de ${Math.round(ageMinutes)} minutes`,
      );
      check(
        source,
        result.frames.length + result.withheld === SATELLITE.frames,
        `${result.frames.length} images et ${result.withheld} écartées au lieu de ${SATELLITE.frames}`,
      );
      const bytes = await fetchJpeg(`${source} (image)`, latest.imageUrl);
      const size = jpegSize(bytes);
      check(
        `${source} (image)`,
        size?.width === result.area.width && size.height === result.area.height,
        `${size?.width}x${size?.height} au lieu de ${result.area.width}x${result.area.height}`,
      );
      check(
        `${source} (image)`,
        bytes.length >= MIN_IMAGE_BYTES,
        `image de ${bytes.length} octets : vide ou unie`,
      );
    });
  }
});
