import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BilanCanvas, BilanContext, DeliveryEnv } from './bilanImage';
import {
  BILAN_PALETTE,
  BILAN_STYLES,
  bilanFileName,
  browserDeliveryEnv,
  deliverBilanImage,
  renderBilanImage,
} from './bilanImage';
import type { BilanContent } from './bilanLayout';
import { layoutBilan } from './bilanLayout';
import tokensCss from './styles/tokens.css?raw';

const CONTENT: BilanContent = {
  brand: 'Relevé',
  heading: 'Fiabilité à Lyon',
  dateLabel: 'lundi 28 septembre 2026',
  items: [
    { label: 'Dernier relevé', text: 'Mesuré à Bron à 12h : 26 °C (il y a 3 h 27).' },
    { label: 'Hier', text: 'Dimanche 27 septembre 2026, la station a mesuré de 13 °C à 29 °C.' },
  ],
  caption: 'Chaque ligne met face à face ce que les modèles avaient prévu.',
  url: 'http://localhost/?lat=45.74&lon=4.84&nom=Lyon&vue=fiabilite',
};

const tenPerCharacter = (text: string) => text.length * 10;

interface Recording {
  readonly ops: string[];
  readonly texts: {
    text: string;
    x: number;
    y: number;
    font: string;
    color: unknown;
    baseline: string;
  }[];
  readonly rects: { x: number; y: number; width: number; height: number; color: unknown }[];
  readonly strokes: {
    color: unknown;
    width: number;
    from: [number, number];
    to: [number, number];
  }[];
  readonly measuredFonts: string[];
  sizeAtFirstDraw: [number, number] | null;
  requestedType: string | undefined;
}

/** Un canevas qui note ce qu'on lui demande : la mise en page se verifie sans navigateur. */
function recordingCanvas(options: { context?: boolean; blob?: Blob | null } = {}) {
  const recording: Recording = {
    ops: [],
    texts: [],
    rects: [],
    strokes: [],
    measuredFonts: [],
    sizeAtFirstDraw: null,
    requestedType: undefined,
  };
  let path: { from: [number, number]; to: [number, number] } = { from: [0, 0], to: [0, 0] };
  const canvas: BilanCanvas = {
    width: 300,
    height: 150,
    getContext: () => (options.context === false ? null : context),
    toBlob: (callback, type) => {
      recording.requestedType = type;
      callback(
        options.blob === undefined ? new Blob(['png'], { type: 'image/png' }) : options.blob,
      );
    },
  };
  const noteFirstDraw = () => {
    recording.sizeAtFirstDraw ??= [canvas.width, canvas.height];
  };
  const context: BilanContext = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    textBaseline: 'alphabetic',
    measureText(text) {
      recording.measuredFonts.push(context.font);
      return { width: tenPerCharacter(text) };
    },
    fillRect(x, y, width, height) {
      noteFirstDraw();
      recording.ops.push('background');
      recording.rects.push({ x, y, width, height, color: context.fillStyle });
    },
    fillText(text, x, y) {
      noteFirstDraw();
      recording.ops.push('text');
      recording.texts.push({
        text,
        x,
        y,
        font: context.font,
        color: context.fillStyle,
        baseline: context.textBaseline,
      });
    },
    beginPath() {
      path = { from: [0, 0], to: [0, 0] };
    },
    moveTo(x, y) {
      path.from = [x, y];
    },
    lineTo(x, y) {
      path.to = [x, y];
    },
    stroke() {
      noteFirstDraw();
      recording.ops.push('stroke');
      recording.strokes.push({
        color: context.strokeStyle,
        width: context.lineWidth,
        from: path.from,
        to: path.to,
      });
    },
  };
  return { canvas, recording };
}

describe('bilanFileName', () => {
  it('nomme le fichier par le lieu, sans accent ni espace, puis par le jour', () => {
    expect(bilanFileName('Lyon', '2026-09-28')).toBe('releve-fiabilite-lyon-2026-09-28.png');
    expect(bilanFileName('Saint-Étienne', '2026-09-28')).toBe(
      'releve-fiabilite-saint-etienne-2026-09-28.png',
    );
    expect(bilanFileName('L’Haÿ-les-Roses (94)', '2026-01-02')).toBe(
      'releve-fiabilite-l-hay-les-roses-94-2026-01-02.png',
    );
  });

  it('défait les ligatures que la décomposition Unicode laisse entières', () => {
    expect(bilanFileName('Cœuvres-et-Valsery', '2026-09-28')).toBe(
      'releve-fiabilite-coeuvres-et-valsery-2026-09-28.png',
    );
  });

  it('ne rend jamais un nom vide : un lieu sans lettre latine s’appelle « lieu »', () => {
    expect(bilanFileName('???', '2026-09-28')).toBe('releve-fiabilite-lieu-2026-09-28.png');
    expect(bilanFileName('   ', '2026-09-28')).toBe('releve-fiabilite-lieu-2026-09-28.png');
  });
});

describe('BILAN_PALETTE et BILAN_STYLES', () => {
  const token = (name: string): string | undefined =>
    new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokensCss)?.[1]?.toLowerCase();

  it('reprennent les couleurs du thème clair de tokens.css : elles ne dérivent pas', () => {
    expect(BILAN_PALETTE).toEqual({
      paper: token('papier'),
      ink: token('encre'),
      inkFaint: token('encre-faible'),
      rule: token('grille'),
      margin: token('marge'),
    });
  });

  it('n’emploient que des polices et des graisses que l’application embarque', () => {
    const faces = [...tokensCss.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => {
      const body = match[1] ?? '';
      return {
        family: /font-family:\s*'([^']+)'/.exec(body)?.[1],
        weight: /font-weight:\s*(\d+)/.exec(body)?.[1],
        style: /font-style:\s*(\w+)/.exec(body)?.[1] ?? 'normal',
      };
    });
    expect(faces.length).toBeGreaterThan(0);
    for (const { font } of Object.values(BILAN_STYLES)) {
      const parts = /^(italic )?(\d+) \d+px '([^']+)'/.exec(font);
      expect(parts, font).not.toBeNull();
      expect(faces).toContainEqual({
        family: parts?.[3],
        weight: parts?.[2],
        style: parts?.[1] === undefined ? 'normal' : 'italic',
      });
    }
  });
});

describe('renderBilanImage', () => {
  const layout = layoutBilan(CONTENT, tenPerCharacter);

  async function render(options: Parameters<typeof recordingCanvas>[0] = {}) {
    const { canvas, recording } = recordingCanvas(options);
    const loaded: { font: string; text: string }[] = [];
    const blob = await renderBilanImage(CONTENT, {
      createCanvas: () => canvas,
      loadFont: (font, text) => {
        loaded.push({ font, text });
        return Promise.resolve();
      },
    });
    return { canvas, recording, loaded, blob };
  }

  it('charge chaque police avec le texte qu’elle va dessiner, avant de mesurer', async () => {
    const { loaded, recording } = await render();
    expect(loaded.map((entry) => entry.font).sort()).toEqual(
      Object.values(BILAN_STYLES)
        .map((style) => style.font)
        .sort(),
    );
    for (const entry of loaded) {
      expect(entry.text).toContain('Fiabilité à Lyon');
      expect(entry.text).toContain(CONTENT.url);
      expect(entry.text).toContain('Mesuré à Bron');
    }
    expect(recording.measuredFonts.length).toBeGreaterThan(0);
  });

  it('mesure chaque texte dans la police de son style', async () => {
    const { recording } = await render();
    const fonts = new Set(Object.values(BILAN_STYLES).map((style) => style.font));
    for (const font of recording.measuredFonts) {
      expect(fonts.has(font)).toBe(true);
    }
  });

  it('fixe les dimensions avant de dessiner (redimensionner efface le canevas)', async () => {
    const { canvas, recording } = await render();
    expect(canvas.width).toBe(layout.width);
    expect(canvas.height).toBe(layout.height);
    expect(recording.sizeAtFirstDraw).toEqual([layout.width, layout.height]);
  });

  it('peint d’abord le papier sur toute l’image, puis les filets, puis le texte', async () => {
    const { recording } = await render();
    expect(recording.rects).toEqual([
      { x: 0, y: 0, width: layout.width, height: layout.height, color: BILAN_PALETTE.paper },
    ]);
    expect(recording.ops[0]).toBe('background');
    expect(recording.ops.filter((op) => op === 'background')).toHaveLength(1);
    expect(recording.ops.lastIndexOf('stroke')).toBeLessThan(recording.ops.indexOf('text'));
  });

  it('trace le filet de marge, puis chaque filet de la mise en page, dans les marges', async () => {
    const { recording } = await render();
    expect(recording.strokes).toHaveLength(1 + layout.rules.length);
    const [margin, ...rules] = recording.strokes;
    expect(margin?.color).toBe(BILAN_PALETTE.margin);
    expect(margin?.from[1]).toBe(0);
    expect(margin?.to[1]).toBe(layout.height);
    expect(rules.map((rule) => [rule.from, rule.to])).toEqual(
      layout.rules.map((rule) => [
        [rule.x1, rule.y],
        [rule.x2, rule.y],
      ]),
    );
    for (const rule of rules) {
      expect(rule.color).toBe(BILAN_PALETTE.rule);
    }
  });

  it('dessine chaque ligne de la mise en page, à sa place, dans sa police et son encre', async () => {
    const { recording } = await render();
    expect(recording.texts).toEqual(
      layout.lines.map((line) => ({
        text: line.text,
        x: line.x,
        y: line.y,
        font: BILAN_STYLES[line.style].font,
        color: BILAN_STYLES[line.style].color,
        baseline: 'middle',
      })),
    );
  });

  it('écrit sur le papier clair avec l’encre : aucune ligne n’est dessinée dans la couleur du papier', async () => {
    const { recording } = await render();
    for (const drawn of recording.texts) {
      expect(drawn.color).not.toBe(BILAN_PALETTE.paper);
    }
  });

  it('rend le PNG que le canevas fabrique', async () => {
    const { blob, recording } = await render();
    expect(blob.type).toBe('image/png');
    expect(recording.requestedType).toBe('image/png');
  });

  it('échoue, sans rien inventer, quand le canevas n’a pas de contexte 2D', async () => {
    await expect(render({ context: false })).rejects.toThrow('Canevas indisponible');
  });

  it('échoue quand le canevas ne rend pas d’image', async () => {
    await expect(render({ blob: null })).rejects.toThrow('Image vide');
  });
});

function file(): File {
  return new File(['png'], 'releve-fiabilite-lyon-2026-09-28.png', { type: 'image/png' });
}

describe('deliverBilanImage', () => {
  it('partage le fichier quand le navigateur dit pouvoir le faire, sans le télécharger', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare, download };
    const image = file();
    await expect(deliverBilanImage(image, 'Lyon', env)).resolves.toBe('shared');
    expect(canShare).toHaveBeenCalledWith({ files: [image], title: 'Lyon' });
    expect(share).toHaveBeenCalledWith({ files: [image], title: 'Lyon' });
    expect(download).not.toHaveBeenCalled();
  });

  it('ne dit pas « partagé » ni ne télécharge quand l’utilisateur ferme le partage', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('fermé', 'AbortError'));
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare: () => true, download };
    await expect(deliverBilanImage(file(), 'Lyon', env)).resolves.toBe('cancelled');
    expect(download).not.toHaveBeenCalled();
  });

  it('retombe sur le téléchargement quand le partage échoue pour une autre raison', async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException('geste trop ancien', 'NotAllowedError'));
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare: () => true, download };
    const image = file();
    await expect(deliverBilanImage(image, 'Lyon', env)).resolves.toBe('saved');
    expect(download).toHaveBeenCalledWith(image);
  });

  it('télécharge sans essayer de partager quand le navigateur ne partage pas ce fichier', async () => {
    const share = vi.fn();
    const download = vi.fn();
    const env: DeliveryEnv = { share, canShare: () => false, download };
    await expect(deliverBilanImage(file(), 'Lyon', env)).resolves.toBe('saved');
    expect(share).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('télécharge quand le navigateur n’a pas de partage du tout', async () => {
    const download = vi.fn();
    await expect(deliverBilanImage(file(), 'Lyon', { download })).resolves.toBe('saved');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('ne partage pas quand il manque l’un des deux : sans « canShare », un fichier n’est pas proposé', async () => {
    const share = vi.fn();
    const download = vi.fn();
    await expect(deliverBilanImage(file(), 'Lyon', { share, download })).resolves.toBe('saved');
    expect(share).not.toHaveBeenCalled();
  });
});

describe('deliverBilanImage dans l’application Android', () => {
  it('remet l’image à l’application quand elle sait la partager, sans autre chemin', async () => {
    const app = vi.fn().mockResolvedValue(true);
    const share = vi.fn();
    const download = vi.fn();
    const env: DeliveryEnv = { app, share, canShare: () => true, download };
    const image = file();
    await expect(deliverBilanImage(image, 'Lyon', env)).resolves.toBe('offered');
    expect(app).toHaveBeenCalledWith(image, 'Lyon');
    expect(share).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('passe au partage du navigateur quand l’application ne peut pas remettre le fichier', async () => {
    const app = vi.fn().mockResolvedValue(false);
    const share = vi.fn().mockResolvedValue(undefined);
    const download = vi.fn();
    const env: DeliveryEnv = { app, share, canShare: () => true, download };
    await expect(deliverBilanImage(file(), 'Lyon', env)).resolves.toBe('shared');
    expect(download).not.toHaveBeenCalled();
  });

  it('télécharge quand l’application échoue et que le navigateur ne partage pas', async () => {
    const app = vi.fn().mockRejectedValue(new Error('pont indisponible'));
    const download = vi.fn();
    const image = file();
    await expect(deliverBilanImage(image, 'Lyon', { app, download })).resolves.toBe('saved');
    expect(download).toHaveBeenCalledWith(image);
  });
});

describe('browserDeliveryEnv', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: undefined });
    delete (window as unknown as Record<string, unknown>).ReleveAndroid;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('n’offre pas le partage quand le navigateur ne partage pas de fichier', () => {
    const env = browserDeliveryEnv();
    // Hors de l'application Android, rien n'est offert a sa place non plus.
    expect(env.app).toBeUndefined();
    expect(env.share).toBeUndefined();
    expect(env.canShare).toBeUndefined();
  });

  it('transmet au navigateur le partage et sa question « puis-je partager ceci ? »', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    const env = browserDeliveryEnv();
    const data = { files: [file()], title: 'Lyon' };
    expect(env.canShare?.(data)).toBe(true);
    await env.share?.(data);
    expect(canShare).toHaveBeenCalledWith(data);
    expect(share).toHaveBeenCalledWith(data);
  });

  it('remet l’image à l’application Android par son pont quand elle sait remettre un fichier', async () => {
    const shareFile = vi.fn().mockReturnValue(true);
    Object.defineProperty(window, 'ReleveAndroid', { configurable: true, value: { shareFile } });
    const env = browserDeliveryEnv();
    expect(env.app).toBeDefined();
    await expect(env.app?.(file(), 'Lyon')).resolves.toBe(true);
    expect(shareFile).toHaveBeenCalledWith(
      'releve-fiabilite-lyon-2026-09-28.png',
      'image/png',
      expect.any(String),
      'Lyon',
    );
  });

  it('télécharge par un lien éphémère, retiré de la page, dont l’adresse est libérée plus tard', () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn().mockReturnValue('blob:test');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    let clicked: { href: string; download: string; inPage: boolean } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked = { href: this.href, download: this.download, inPage: document.body.contains(this) };
    });
    const image = file();
    browserDeliveryEnv().download(image);
    expect(createObjectURL).toHaveBeenCalledWith(image);
    expect(clicked).toEqual({
      href: 'blob:test',
      download: 'releve-fiabilite-lyon-2026-09-28.png',
      inPage: true,
    });
    expect(document.querySelector('a[download]')).toBeNull();
    // L'adresse reste valable le temps que le telechargement commence.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
  });
});
