import { describe, expect, it } from 'vitest';
import { isJpeg, isPng, jpegSize, pngSize } from './images';

/*
 * Les controles de contrat des images (radar, eclairs, satellite) lisent la signature et la taille
 * de ce que le service renvoie. Un service qui tombe repond souvent une page d'erreur avec un statut
 * 200 : sans la signature, elle passerait pour une image.
 */

function bytesOf(...parts: readonly (number | readonly number[])[]): Uint8Array {
  return Uint8Array.from(parts.flat());
}

function u16(value: number): number[] {
  return [value >> 8, value & 0xff];
}

function u32(value: number): number[] {
  return [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = [0x49, 0x48, 0x44, 0x52];
const SOI = [0xff, 0xd8];

function png(width: number, height: number): Uint8Array {
  return bytesOf(PNG_SIGNATURE, u32(13), IHDR, u32(width), u32(height), [8, 6, 0, 0, 0]);
}

/** Un segment d'application (APP0) de 14 octets de contenu, comme en met tout fichier JFIF. */
const APP0 = [0xff, 0xe0, ...u16(16), ...new Array<number>(14).fill(0)];

/** Un segment « cadre » : precision, hauteur, largeur, trois composantes. */
function frame(marker: number, width: number, height: number): number[] {
  return [
    0xff,
    marker,
    ...u16(17),
    8,
    ...u16(height),
    ...u16(width),
    3,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1,
  ];
}

describe('isPng et pngSize', () => {
  it('reconnaissent un PNG et lisent sa taille dans l en-tete IHDR', () => {
    const image = png(640, 512);
    expect(isPng(image)).toBe(true);
    expect(pngSize(image)).toEqual({ width: 640, height: 512 });
  });

  it('ne prennent pas une page d erreur pour une image, meme avec un statut 200', () => {
    const page = new TextEncoder().encode('<html><body>Service indisponible</body></html>');
    expect(isPng(page)).toBe(false);
    expect(pngSize(page)).toBeNull();
  });

  it('refusent un PNG tronque avant la fin de son en-tete', () => {
    expect(pngSize(png(10, 10).subarray(0, 20))).toBeNull();
    expect(pngSize(new Uint8Array())).toBeNull();
  });
});

describe('isJpeg et jpegSize', () => {
  it('reconnaissent un JPEG et lisent sa taille dans le segment cadre', () => {
    const image = bytesOf(SOI, APP0, frame(0xc0, 640, 512), [0xff, 0xd9]);
    expect(isJpeg(image)).toBe(true);
    expect(jpegSize(image)).toEqual({ width: 640, height: 512 });
  });

  it('lit aussi un JPEG progressif, et saute les tables de Huffman (0xC4) sans les prendre pour un cadre', () => {
    const huffman = [0xff, 0xc4, ...u16(5), 0, 0, 0];
    const image = bytesOf(SOI, APP0, huffman, frame(0xc2, 800, 600));
    expect(jpegSize(image)).toEqual({ width: 800, height: 600 });
  });

  it('saute les octets de remplissage entre deux segments', () => {
    const image = bytesOf(SOI, [0xff, 0xff], APP0, frame(0xc0, 320, 200));
    expect(jpegSize(image)).toEqual({ width: 320, height: 200 });
  });

  it('ne prennent pas une page d erreur ni un PNG pour un JPEG', () => {
    const page = new TextEncoder().encode('<html><body>Erreur</body></html>');
    expect(isJpeg(page)).toBe(false);
    expect(jpegSize(page)).toBeNull();
    expect(isJpeg(png(10, 10))).toBe(false);
    expect(jpegSize(png(10, 10))).toBeNull();
  });

  it('refusent un JPEG sans segment cadre, tronque, ou dont les segments sont decales', () => {
    // Fin de fichier avant tout segment cadre.
    expect(jpegSize(bytesOf(SOI, APP0))).toBeNull();
    // Segment cadre coupe en plein milieu.
    expect(jpegSize(bytesOf(SOI, frame(0xc0, 640, 512).slice(0, 6)))).toBeNull();
    // Un octet qui n'ouvre pas un segment : le fichier n'est plus lisible.
    expect(jpegSize(bytesOf(SOI, APP0, [0x00, 0xc0], frame(0xc0, 640, 512).slice(2)))).toBeNull();
    expect(jpegSize(new Uint8Array())).toBeNull();
  });
});
