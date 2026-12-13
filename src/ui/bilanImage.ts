import { appCanShareFiles, shareFileWithApp } from '../pwa/androidFiles';
import type { BilanContent, BilanLayout, Measure, TextStyle } from './bilanLayout';
import { layoutBilan } from './bilanLayout';

/*
 * L'image du bilan de fiabilite : le dessin de ce que `bilanLayout` a mis en page, puis sa remise
 * (partage de fichier quand le navigateur sait le faire, telechargement sinon). Papier et encre du
 * theme clair, quel que soit le theme de l'ecran : l'image part dans une messagerie, elle ne suit
 * pas le theme de l'appareil qui la fabrique. Un test relit tokens.css : les valeurs ne derivent pas.
 */

/** Les couleurs du theme clair de tokens.css (--papier, --encre, --encre-faible, --grille, --marge). */
export const BILAN_PALETTE = {
  paper: '#f2ede2',
  ink: '#1c2733',
  inkFaint: '#5b6570',
  rule: '#d6ccb8',
  margin: '#ac4336',
} as const;

const SERIF = "'EB Garamond', 'Iowan Old Style', Georgia, serif";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const CONDENSED = "'IBM Plex Sans Condensed', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

/** Police et encre de chaque style : uniquement des graisses que l'application embarque (tokens.css). */
export const BILAN_STYLES: Readonly<
  Record<TextStyle, { readonly font: string; readonly color: string }>
> = {
  brand: { font: `600 26px ${CONDENSED}`, color: BILAN_PALETTE.ink },
  title: { font: `600 56px ${SERIF}`, color: BILAN_PALETTE.ink },
  date: { font: `italic 400 32px ${SERIF}`, color: BILAN_PALETTE.inkFaint },
  label: { font: `600 22px ${CONDENSED}`, color: BILAN_PALETTE.inkFaint },
  body: { font: `400 30px ${SANS}`, color: BILAN_PALETTE.ink },
  caption: { font: `italic 400 28px ${SERIF}`, color: BILAN_PALETTE.inkFaint },
  url: { font: `400 21px ${MONO}`, color: BILAN_PALETTE.inkFaint },
};

/** Abscisse du filet de marge rouge, comme sur le papier du carnet. */
const MARGIN_RULE_X = 36;

/** Ce que le dessin demande a un contexte 2D : un vrai `CanvasRenderingContext2D` le fournit. */
export interface BilanContext {
  font: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  textBaseline: CanvasRenderingContext2D['textBaseline'];
  measureText(text: string): { readonly width: number };
  fillRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
}

/** Ce que le dessin demande a un canevas : un vrai `HTMLCanvasElement` le fournit. */
export interface BilanCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): BilanContext | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string): void;
}

export interface RenderDeps {
  readonly createCanvas: () => BilanCanvas;
  /** Charge une police (sans quoi le canevas dessinerait avec la police de repli). */
  readonly loadFont: (font: string, text: string) => Promise<unknown>;
}

function browserRenderDeps(): RenderDeps {
  return {
    createCanvas: () => document.createElement('canvas'),
    loadFont: async (font, text) => {
      try {
        await document.fonts.load(font, text);
      } catch {
        // Pas d'API des polices, ou police refusee : on dessine avec la police de repli.
      }
    },
  };
}

function everyText(content: BilanContent): string {
  return [
    content.brand,
    content.heading,
    content.dateLabel,
    ...content.items.flatMap((item) => [item.label, item.text]),
    content.caption,
    content.url,
  ].join(' ');
}

function paint(context: BilanContext, layout: BilanLayout): void {
  context.fillStyle = BILAN_PALETTE.paper;
  context.fillRect(0, 0, layout.width, layout.height);

  context.strokeStyle = BILAN_PALETTE.margin;
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(MARGIN_RULE_X, 0);
  context.lineTo(MARGIN_RULE_X, layout.height);
  context.stroke();

  context.strokeStyle = BILAN_PALETTE.rule;
  context.lineWidth = 2;
  for (const rule of layout.rules) {
    context.beginPath();
    context.moveTo(rule.x1, rule.y);
    context.lineTo(rule.x2, rule.y);
    context.stroke();
  }

  context.textBaseline = 'middle';
  for (const line of layout.lines) {
    const style = BILAN_STYLES[line.style];
    context.font = style.font;
    context.fillStyle = style.color;
    context.fillText(line.text, line.x, line.y);
  }
}

/** Dessine le bilan et rend l'image PNG. Echoue (promesse rejetee) si le canevas n'est pas disponible. */
export async function renderBilanImage(
  content: BilanContent,
  deps: RenderDeps = browserRenderDeps(),
): Promise<Blob> {
  const text = everyText(content);
  await Promise.all(Object.values(BILAN_STYLES).map(({ font }) => deps.loadFont(font, text)));

  const canvas = deps.createCanvas();
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('Canevas indisponible');
  }
  const measure: Measure = (candidate, style) => {
    context.font = BILAN_STYLES[style].font;
    return context.measureText(candidate).width;
  };
  const layout = layoutBilan(content, measure);
  // Redimensionner efface l'etat du contexte : on dessine apres, police et encre comprises.
  canvas.width = layout.width;
  canvas.height = layout.height;
  paint(context, layout);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('Image vide'));
      } else {
        resolve(blob);
      }
    }, 'image/png');
  });
}

/** `releve-fiabilite-lyon-2026-09-28.png` : le lieu sans accents ni espaces, puis le jour. */
export function bilanFileName(placeName: string, isoDate: string): string {
  const slug = placeName
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/œ/gu, 'oe')
    .replace(/æ/gu, 'ae')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return `releve-fiabilite-${slug === '' ? 'lieu' : slug}-${isoDate}.png`;
}

/**
 * `offered` : l'application Android a ouvert sa feuille de partage ; ce que l'utilisateur en fait, la
 * page ne le sait pas, elle ne dit donc ni « enregistree » ni « partagee ».
 */
export type Delivery = 'offered' | 'shared' | 'saved' | 'cancelled';

/** Ce que l'on remet au partage natif : le fichier et un titre. */
export interface FileShare {
  readonly files: File[];
  readonly title: string;
}

/** Ce que la remise demande au navigateur : injecte, pour que chaque branche se teste. */
export interface DeliveryEnv {
  /**
   * Present dans l'application Android, dont la WebView ne telecharge ni ne partage de fichier :
   * ouvre la feuille de partage d'Android. Faux quand l'application ne peut pas.
   */
  readonly app?: (file: File, title: string) => Promise<boolean>;
  /** Absent quand le navigateur ne partage pas de fichier. */
  readonly share?: (data: FileShare) => Promise<void>;
  readonly canShare?: (data: FileShare) => boolean;
  readonly download: (file: File) => void;
}

/**
 * Remet l'image : la feuille de partage de l'application Android quand la page y tourne, sinon le
 * partage natif de fichier quand le navigateur dit pouvoir le faire (mobile), sinon un telechargement.
 * Un partage ferme par l'utilisateur n'est ni une erreur ni un telechargement force ; un partage
 * refuse pour une autre raison (geste trop ancien, cible indisponible, application qui echoue)
 * retombe sur le chemin suivant : l'image n'est jamais perdue.
 */
export async function deliverBilanImage(
  file: File,
  title: string,
  env: DeliveryEnv,
): Promise<Delivery> {
  if (env.app !== undefined) {
    try {
      if (await env.app(file, title)) {
        return 'offered';
      }
    } catch {
      // L'application n'a pas pu : le navigateur essaie a son tour.
    }
  }
  const data: FileShare = { files: [file], title };
  if (env.share !== undefined && env.canShare !== undefined && env.canShare(data)) {
    try {
      await env.share(data);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  env.download(file);
  return 'saved';
}

const REVOKE_DELAY_MS = 10_000;

export function browserDeliveryEnv(): DeliveryEnv {
  return {
    ...(appCanShareFiles() ? { app: shareFileWithApp } : {}),
    ...(typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
      ? {
          share: (data: FileShare) => navigator.share(data),
          canShare: (data: FileShare) => navigator.canShare(data),
        }
      : {}),
    download: (file) => {
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      // Le telechargement a eu le temps de commencer : l'adresse temporaire peut disparaitre.
      window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
    },
  };
}
