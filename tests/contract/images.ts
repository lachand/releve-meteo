/*
 * Lecture minimale d'une image pour les controles de contrat : sa signature et sa taille, sans
 * decoder un seul pixel. Un service d'images qui tombe repond souvent une page d'erreur avec un
 * statut 200 : seule la signature dit si c'est bien une image.
 */

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

const PNG_SIGNATURE: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE: readonly number[] = [0xff, 0xd8, 0xff];

/** Octets de code des segments « cadre » (SOF) d'un JPEG ; 0xC4, 0xC8 et 0xCC n'en sont pas. */
const JPEG_FRAME_MARKERS: ReadonlySet<number> = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

export function isPng(bytes: Uint8Array): boolean {
  return startsWith(bytes, PNG_SIGNATURE);
}

export function isJpeg(bytes: Uint8Array): boolean {
  return startsWith(bytes, JPEG_SIGNATURE);
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Largeur et hauteur d'un PNG, lues dans son en-tete IHDR ; null si ce n'est pas un PNG entier. */
export function pngSize(bytes: Uint8Array): ImageSize | null {
  if (!isPng(bytes) || bytes.length < 24) {
    return null;
  }
  const view = viewOf(bytes);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/**
 * Largeur et hauteur d'un JPEG, lues dans son segment « cadre ». Les segments se suivent : un octet
 * 0xFF, un code, puis leur longueur sur deux octets (ces deux octets compris). null si le fichier
 * n'est pas un JPEG, s'il est tronque avant le cadre, ou si un segment n'est pas ou il devrait etre.
 */
export function jpegSize(bytes: Uint8Array): ImageSize | null {
  if (!isJpeg(bytes)) {
    return null;
  }
  const view = viewOf(bytes);
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) {
      return null;
    }
    const marker = view.getUint8(offset + 1);
    if (marker === 0xff) {
      // Octet de remplissage : permis avant tout code.
      offset += 1;
      continue;
    }
    if (JPEG_FRAME_MARKERS.has(marker)) {
      // Apres le code et la longueur : precision (1 octet), hauteur puis largeur (2 octets chacune).
      return offset + 9 <= view.byteLength
        ? { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) }
        : null;
    }
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
}
