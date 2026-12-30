/*
 * Le bulletin officiel de vigilance de Meteo-France (fichier CDP_CARTE_EXTERNE.json du bucket public) et
 * la liste de dossiers du bucket, fabriques pour les essais. La structure est celle de la capture reelle
 * (tests/fixtures/live/vigilance-cdp-carte-externe.json, 28 decembre 2026), que `vigilance.test.ts` compare
 * a ce que fabrique cette aide : un changement de forme de l'une sans l'autre fait echouer un essai.
 *
 * Aide pure, sans lecture de fichier : Vitest et Playwright lisent le JSON chacun a sa facon.
 */

export const VIGILANCE_BUCKET = 'https://meteofrance.s3.sbg.io.cloud.ovh.net';

/** Un phenomene d'un domaine : ses tranches de temps, chacune avec son niveau (1 vert a 4 rouge). */
export interface VigilanceSlice {
  readonly begin: string;
  readonly end: string;
  readonly color: number;
}

/** Phenomene (« 3 » : orages) vers ses tranches de temps. Une liste vide : le service ne dit rien. */
export type VigilanceDomain = Readonly<Record<string, readonly VigilanceSlice[]>>;

export interface VigilanceBulletinInput {
  /** Heure d'emission du bulletin, ISO UTC (« 2026-09-28T14:00:00Z »). */
  readonly issued: string;
  /** Domaine (departement « 69 », littoral « 6910 ») vers ce qu'il porte, pour l'echeance J (aujourd'hui). */
  readonly today: Readonly<Record<string, VigilanceDomain>>;
  /** Idem pour J1 (demain). Absent : un demain vide. */
  readonly tomorrow?: Readonly<Record<string, VigilanceDomain>>;
}

function entries(domains: Readonly<Record<string, VigilanceDomain>>) {
  return Object.entries(domains).map(([domainId, phenomena]) => {
    const items = Object.entries(phenomena).map(([phenomenonId, slices]) => ({
      phenomenon_id: phenomenonId,
      phenomenon_max_color_id: Math.max(1, ...slices.map((slice) => slice.color)),
      timelaps_items: slices.map((slice) => ({
        begin_time: slice.begin,
        end_time: slice.end,
        color_id: slice.color,
      })),
    }));
    return {
      domain_id: domainId,
      max_color_id: Math.max(1, ...items.map((item) => item.phenomenon_max_color_id)),
      phenomenon_items: items,
    };
  });
}

/** Le document que publie Meteo-France, dans la structure de la capture reelle. */
export function bulletinDocument(input: VigilanceBulletinInput): Record<string, unknown> {
  const period = (echeance: string, domains: Readonly<Record<string, VigilanceDomain>>) => ({
    echeance,
    begin_validity_time: input.issued,
    end_validity_time: input.issued,
    text_items: { title: '', text: [] },
    timelaps: { domain_ids: entries(domains) },
    max_count_items: [],
    per_phenomenon_items: [],
  });
  return {
    product: {
      warning_type: 'vigilance',
      type_cdp: 'cdp_carte_externe',
      version_vigilance: 'V6',
      version_cdp: '1.0.0',
      update_time: input.issued,
      domain_id: 'FRA',
      global_max_color_id: '1',
      periods: [period('J', input.today), period('J1', input.tomorrow ?? {})],
    },
    meta: {
      snapshot_id: '00000000-0000-0000-0000-000000000000',
      product_datetime: input.issued.replace('Z', '+00:00'),
      generation_timestamp: input.issued.replace('Z', '+00:00'),
    },
  };
}

export interface RhoneOptions {
  /** Emission du bulletin : debut de J. Defaut : 28 septembre 2026, 14 h UTC (16 h a Paris). */
  readonly issued?: string;
  /** Fin de J, debut de J1. Defaut : le meme jour, 22 h UTC (minuit a Paris). */
  readonly middle?: string;
  /** Fin de J1. Defaut : le lendemain, 22 h UTC. */
  readonly end?: string;
  /** Niveau des orages aujourd'hui (1 vert a 4 rouge). Defaut : vert. */
  readonly storms?: number;
  /** Niveau des orages demain. Defaut : vert. */
  readonly stormsTomorrow?: number;
}

/**
 * Le Rhone (domaine « 69 »), comme la capture du 28 septembre 2026 : vent, pluie, orages, neige ou
 * verglas et canicule, tous verts, sauf les orages au niveau demande. Un departement sans littoral n'a
 * pas de domaine « 6910 ».
 */
export function rhoneBulletin(options: RhoneOptions = {}): Record<string, unknown> {
  const issued = options.issued ?? '2026-09-28T14:00:00Z';
  const middle = options.middle ?? '2026-09-28T22:00:00Z';
  const end = options.end ?? '2026-09-29T22:00:00Z';
  const domain = (from: string, to: string, storms: number): VigilanceDomain => ({
    '1': [{ begin: from, end: to, color: 1 }],
    '2': [{ begin: from, end: to, color: 1 }],
    '3': [{ begin: from, end: to, color: storms }],
    '5': [{ begin: from, end: to, color: 1 }],
    '6': [{ begin: from, end: to, color: 1 }],
  });
  return bulletinDocument({
    issued,
    today: { '69': domain(issued, middle, options.storms ?? 1) },
    tomorrow: { '69': domain(middle, end, options.stormsTomorrow ?? 1) },
  });
}

/** Un dossier de la liste : son nom (HHMMSS), et les fichiers qu'il porte (defaut : un bulletin complet). */
export type BucketFolder = string | { readonly name: string; readonly files: readonly string[] };

/** Ce que porte un dossier de bulletin complet (la carte est `CDP_CARTE_EXTERNE.json`). */
export const FULL_BULLETIN_FILES = [
  'CARTE_NATIONAL_J_J1.pdf',
  'CDP_CARTE_EXTERNE.json',
  'VIGNETTE_NATIONAL_J_500X500.png',
] as const;

/** Ce que portent certains dossiers (vus les 8 et 9 decembre 2026) : les textes de la vigilance, sans la carte. */
export const TEXTS_ONLY_FILES = ['CDP_TEXTES_VIGILANCE.json'] as const;

/**
 * La liste d'un jour du bucket (API S3, ListObjectsV2, sans delimiteur) : un `<Contents>` par fichier de
 * chaque dossier, comme le service les rend. `dayPrefix` : « data/vigilance/metropole/2026/12/28/ ».
 */
export function bucketListing(dayPrefix: string, folders: readonly BucketFolder[]): string {
  const keys = folders.flatMap((folder) => {
    const { name, files } =
      typeof folder === 'string' ? { name: folder, files: FULL_BULLETIN_FILES } : folder;
    return files.map((file) => `${dayPrefix}${name}/${file}`);
  });
  const contents = keys
    .map(
      (key) =>
        `<Contents><Key>${key}</Key><LastModified>2026-12-28T05:00:26.000Z</LastModified>` +
        `<ETag>"00000000000000000000000000000000"</ETag><Size>1000</Size>` +
        `<StorageClass>STANDARD</StorageClass></Contents>`,
    )
    .join('');
  return (
    `<?xml version='1.0' encoding='UTF-8'?>\n<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">` +
    `<Name>meteofrance</Name><Prefix>${dayPrefix}</Prefix><KeyCount>${keys.length}</KeyCount>` +
    `<MaxKeys>1000</MaxKeys><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`
  );
}
