/*
 * Mises a jour de l'application Android, sans magasin d'applications. L'APK de debug est publiee sur la
 * pre-publication « apk-latest » de GitHub, et les notes de cette publication disent quelle version
 * elle est (scripts/apk-notes.sh les ecrit, tests/apkNotes.test.ts garde l'accord des deux cotes). Son
 * empreinte SHA-256 vient de GitHub lui-meme, qui la calcule sur la piece envoyee.
 * L'application lit ces notes, compare le numero de version a celui qu'Android lui donne, et propose
 * le telechargement quand le numero publie est strictement plus grand.
 *
 * Trois regles de prudence :
 *   - des notes qui ne disent pas leur version ne proposent rien (et ne disent pas « a jour » non plus) ;
 *   - on ne propose jamais de revenir en arriere ;
 *   - « Plus tard » masque le bandeau pour une version, pas pour les suivantes.
 */

/**
 * Par ou l'application a ete distribuee. « direct » : l'APK de GitHub, qui ne se met pas a jour seule et
 * dont les mises a jour sont proposees par ce module. « play » : Google Play, qui met l'application a
 * jour lui-meme ; Google Play interdit a une application de se mettre a jour par une autre voie, et
 * ses utilisateurs ne doivent jamais se voir proposer un fichier a telecharger ailleurs.
 */
export type AppChannel = 'direct' | 'play';

export interface ApkVersion {
  /** Le numero croissant qu'Android compare (versionCode), un entier de 1 a 2 100 000 000. */
  readonly code: number;
  /** Le nom affiche, « 0.1.14 ». Le numero en tient lieu quand Android n'en donne pas. */
  readonly name: string;
}

/** Ce que les notes de la publication disent de l'APK qu'elle porte. */
export interface PublishedApk {
  readonly version: ApkVersion;
  /** Les premiers caracteres du commit (7 a 40, minuscules), ou null quand les notes n'en disent rien. */
  readonly commit: string | null;
}

export type UpdateState =
  /** La publication ne dit pas sa version : rien n'est propose, et « a jour » serait un mensonge. */
  | 'unknown'
  /** Aucune version plus recente que l'installee n'est publiee. */
  | 'current'
  | 'available';

export interface UpdateOffer {
  readonly state: UpdateState;
  /** La version publiee quand elle est plus recente que l'installee, sinon null. */
  readonly newer: PublishedApk | null;
  /** Le bandeau : seulement une mise a jour disponible que l'utilisateur n'a pas repoussee. */
  readonly showBanner: boolean;
}

/** Le plus grand versionCode qu'Android accepte. */
const MAX_VERSION_CODE = 2_100_000_000;

const VERSION = /Version\s*:\s*(\d+(?:\.\d+){1,3})\s*\(code\s+(\d+)\)/;
const COMMIT = /Commit\s*:\s*([0-9a-f]{7,40})\b/i;
const DIGEST = /^sha256:([0-9a-f]{64})$/i;

function isVersionCode(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_VERSION_CODE;
}

/**
 * Les notes de la publication, lues. null quand elles ne disent pas une version valide : le commit,
 * lui, n'est qu'un detail, absent ou mal forme il reste null sans rien casser.
 */
export function parseApkNotes(notes: unknown): PublishedApk | null {
  if (typeof notes !== 'string') {
    return null;
  }
  const match = VERSION.exec(notes);
  const name = match?.[1];
  const code = Number(match?.[2]);
  if (name === undefined || !isVersionCode(code)) {
    return null;
  }
  return {
    version: { code, name },
    commit: COMMIT.exec(notes)?.[1]?.toLowerCase() ?? null,
  };
}

/**
 * L'empreinte SHA-256 de l'APK, telle que GitHub la calcule a l'envoi de la piece (`digest` :
 * « sha256:<64 hexadecimaux> »), en minuscules. null quand GitHub ne la donne pas : elle n'est alors
 * pas affichee, jamais reconstituee.
 */
export function parseAssetDigest(digest: unknown): string | null {
  return typeof digest === 'string' ? (DIGEST.exec(digest)?.[1]?.toLowerCase() ?? null) : null;
}

/**
 * La version installee, lue dans le texte que le pont de l'application rend :
 * `{"versionCode":12,"versionName":"0.1.12"}`. null quand le texte est vide, illisible ou sans numero
 * valide ; sans nom, le numero en tient lieu.
 */
export function parseInstalledVersion(text: unknown): ApkVersion | null {
  if (typeof text !== 'string') {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const { versionCode, versionName } = raw as { versionCode?: unknown; versionName?: unknown };
  if (typeof versionCode !== 'number' || !isVersionCode(versionCode)) {
    return null;
  }
  const name = typeof versionName === 'string' ? versionName.trim() : '';
  return { code: versionCode, name: name === '' ? String(versionCode) : name };
}

/**
 * Le canal de distribution, lu dans le texte que le pont de l'application rend :
 * `{"versionCode":12,"versionName":"0.1.12","channel":"direct"}`. null quand le texte est vide, illisible,
 * sans canal, ou avec un canal que ce code ne connait pas : l'appelant ne propose alors rien (refus par
 * defaut, jamais un canal devine). La valeur doit etre exactement « direct » ou « play ».
 */
export function parseInstalledChannel(text: unknown): AppChannel | null {
  if (typeof text !== 'string') {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const { channel } = raw as { channel?: unknown };
  return channel === 'direct' || channel === 'play' ? channel : null;
}

/**
 * Ce qu'il faut dire et montrer. `postponedCode` est le numero de la derniere version que
 * l'utilisateur a repoussee (« Plus tard »), ou null.
 */
export function updateOffer(input: {
  readonly installed: ApkVersion;
  readonly published: PublishedApk | null;
  readonly postponedCode: number | null;
}): UpdateOffer {
  const { installed, published, postponedCode } = input;
  if (published === null) {
    return { state: 'unknown', newer: null, showBanner: false };
  }
  if (published.version.code <= installed.code) {
    return { state: 'current', newer: null, showBanner: false };
  }
  return {
    state: 'available',
    newer: published,
    showBanner: postponedCode === null || published.version.code > postponedCode,
  };
}
