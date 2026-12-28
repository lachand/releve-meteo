/*
 * Bulletin d'estimation du risque d'avalanche (BRA) de Meteo-France, par massif : un produit expertise,
 * redige par des previsionnistes avec les observateurs du reseau nivo-meteorologique, pas une sortie de
 * modele. L'application le CITE tel que publie, avec son heure d'emission et son echeance : elle ne le
 * resume pas, n'en tire aucun verdict et ne lui donne aucune couleur de danger.
 */

/** Indice de risque de l'echelle europeenne : 1 faible, 2 limite, 3 marque, 4 fort, 5 tres fort. */
export type AvalancheIndex = 1 | 2 | 3 | 4 | 5;

export function isAvalancheIndex(value: unknown): value is AvalancheIndex {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

/**
 * Le nom de chaque indice. Meteo-France l'ecrit lui-meme dans son bulletin (« Indice de risque limite »
 * pour le lendemain, « risque marque evoluant en risque limite » dans le commentaire) : on ne l'invente pas.
 */
export const AVALANCHE_INDEX_NAMES: Readonly<Record<AvalancheIndex, string>> = {
  1: 'faible',
  2: 'limité',
  3: 'marqué',
  4: 'fort',
  5: 'très fort',
};

/** Orientations d'une pente, dans le sens des aiguilles d'une montre en partant du nord. */
export const SLOPE_ORIENTATIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type SlopeOrientation = (typeof SLOPE_ORIENTATIONS)[number];
export type SlopeFlags = Readonly<Record<SlopeOrientation, boolean>>;

/** Les orientations signalees par le bulletin (la rose des pentes), dans l'ordre de la rose. */
export function slopeOrientations(flags: SlopeFlags): SlopeOrientation[] {
  return SLOPE_ORIENTATIONS.filter((orientation) => flags[orientation]);
}

/** Ou une tranche du bulletin s'applique : tout le massif, sous ou au-dessus d'une altitude, ou une exposition. */
export type AvalancheScope =
  | { readonly kind: 'massif' }
  | { readonly kind: 'below'; readonly altitudeM: number }
  | { readonly kind: 'above'; readonly altitudeM: number }
  | { readonly kind: 'direction'; readonly side: 'E' | 'S' | 'O' | 'N' }
  /** Une indication que le bulletin donne et que l'on ne sait pas lire : citee telle quelle, jamais devinee. */
  | { readonly kind: 'unknown'; readonly raw: string };

export interface AvalancheBand {
  readonly scope: AvalancheScope;
  readonly index: AvalancheIndex;
  /** L'indice vers lequel le risque evolue au cours de la periode, ou `null` s'il ne change pas. */
  readonly evolution: AvalancheIndex | null;
}

export interface AvalancheNextDay {
  /** Le jour que le bulletin annonce, heure murale de Paris telle que publiee (`2026-12-28T00:00:00`). */
  readonly dateWall: string | null;
  /** L'indice maximal annonce pour ce jour. */
  readonly maxIndex: AvalancheIndex | null;
  /** Le libelle du bulletin (« Indice de risque limite »). */
  readonly label: string | null;
  /** Le commentaire du bulletin sur la tendance. */
  readonly comment: string | null;
}

export interface AvalancheBulletin {
  /** Le numero du massif que le bulletin porte (verifie contre celui que l'on a demande). */
  readonly massifId: number;
  /** Heure de redaction du bulletin, heure murale de Paris telle que publiee (`2026-12-26T16:00:00`). */
  readonly issuedWall: string;
  readonly issuedUtcMs: number;
  /** Echeance du bulletin (en general le lendemain a 18 h), heure murale de Paris telle que publiee. */
  readonly validUntilWall: string;
  readonly validUntilUtcMs: number;
  /** Le bulletin est un amendement d'un bulletin deja diffuse. */
  readonly amended: boolean;
  /** Une ou deux tranches : une seule quand le risque est le meme sur tout le massif. */
  readonly bands: readonly AvalancheBand[];
  /** L'indice maximal du massif, ou `null` si le bulletin ne le donne pas lisiblement. */
  readonly maxIndex: AvalancheIndex | null;
  /** La phrase du bulletin qui dit le risque (« Au-dessus de 2200m ... »). */
  readonly riskComment: string | null;
  readonly slopes: {
    readonly orientations: readonly SlopeOrientation[];
    readonly comment: string | null;
  };
  /** Risque de departs spontanes, texte du bulletin. */
  readonly spontaneous: string | null;
  /** Risque de declenchement par un skieur, texte du bulletin. */
  readonly triggered: string | null;
  /** Le resume que le bulletin donne des deux. */
  readonly summary: string | null;
  readonly nextDay: AvalancheNextDay;
  /** La situation avalancheuse : le titre du bulletin, puis son texte. */
  readonly stability: { readonly title: string | null; readonly text: string | null };
  readonly snowQuality: string | null;
  /** « fort risque d'avalanche » ou « tres fort risque d'avalanche » : vide en dehors de ces cas. */
  readonly notice: string | null;
}

/**
 * Un bulletin est en vigueur jusqu'a son echeance, puis il est perime : il se dit perime, il n'est plus
 * affiche comme celui du jour (meme regle que la vigilance).
 */
export function bulletinStatus(validUntilUtcMs: number, nowUtcMs: number): 'valid' | 'expired' {
  return nowUtcMs < validUntilUtcMs ? 'valid' : 'expired';
}
