import type { Page } from '@playwright/test';

/*
 * Audit de mise en page (TESTING.md 6.8) : cherche, dans la page telle qu'elle est affichee, ce qu'un oeil
 * voit tout de suite et qu'aucun test de contenu ne voit : un texte qui sort de son cadre, deux textes qui se
 * chevauchent, une page qui defile de cote. Chaque direction visuelle (DESIGN.md section 10) change les
 * polices, les marges et la place de chaque bloc : un mot de plus dans une etiquette ou 5 px de marge en plus
 * suffisent a faire sortir un texte de sa carte, et seul un relevé du rendu le dit.
 *
 * Six verifications, toutes faites sur le rendu reel (Chromium) :
 *  - `page` / `offscreen` : la page defile de cote. On nomme les elements les plus profonds qui depassent.
 *  - `side` / `vertical` / `clipped` : le texte d'un element sort du premier cadre visible qui le contient
 *    (un filet, un fond ou un `overflow: hidden`). Un texte tronque volontairement par une ellipse est permis.
 *  - `overlap` : l'encre de deux textes d'elements distincts se recouvre. L'encre est mesuree ligne par
 *    ligne (mesure du canvas), pas sur la boite de l'element : un grand chiffre serre se touche par sa
 *    boite, pas par son trait.
 *  - `covered` : un bouton, un lien ou un champ recouvre le texte d'un autre element (le nom de la marque sous
 *    les boutons ronds de l'en-tete). Le controle n'a pas de texte a lui en cet endroit : `overlap` ne le voit pas.
 *  - `squeezed` : un pictogramme (fleche de vent, icone d'onglet) rendu bien plus petit que sa taille declaree.
 *    Une colonne flex qui manque de place l'ecrase avant de faire passer le texte a la ligne : la fleche de
 *    vent tombait a 4 px, puis a 0 px, sans qu'aucun texte ne sorte de son cadre.
 *  - `field` : l'invite d'un champ vide (« Chercher une commune »), ou le choix affiche d'une liste, est plus
 *    large que la place que le champ lui laisse. Un champ rogne son invite sans rien dire, une liste raccourcit
 *    son choix par une ellipse : l'information disparait dans les deux cas, et aucun noeud de texte n'existe
 *    pour que les controles ci-dessus la voient. Le texte qu'une personne tape n'est pas concerne : il defile.
 *
 * Sont ignores : ce qui est fixe ou collant (barre d'onglets, bandeaux), ce qui est a l'interieur d'une zone
 * qui defile (`overflow-x: auto`, le remede voulu pour un tableau large), le texte cache a la vue.
 */

export interface LayoutIssue {
  readonly kind:
    | 'page'
    | 'offscreen'
    | 'side'
    | 'vertical'
    | 'clipped'
    | 'overlap'
    | 'covered'
    | 'squeezed'
    | 'field';
  readonly text: string;
  readonly element: string;
  readonly container: string;
  readonly detail: string;
}

/** Une ligne lisible par defaut relevé, pour le message d'un essai qui echoue. */
export function describeIssues(issues: readonly LayoutIssue[]): string[] {
  return issues
    .slice(0, 12)
    .map(
      (issue) =>
        `${issue.kind} ${issue.element} dans ${issue.container} "${issue.text}" ${issue.detail}`,
    );
}

/** Le relevé a lire une fois la page posee (polices chargees, graphiques dessines : voir `settle`). */
export async function auditLayout(page: Page): Promise<readonly LayoutIssue[]> {
  return page.evaluate((): LayoutIssue[] => {
    const out: LayoutIssue[] = [];
    const TOLERANCE = 1.5;

    const describe = (el: Element): string => {
      const part = el.getAttribute('data-part');
      const tag = el.tagName.toLowerCase();
      const cls = typeof el.className === 'string' ? (el.className.split(' ')[0] ?? '') : '';
      return `${tag}${part !== null ? `[${part}]` : ''}${cls !== '' ? `.${cls}` : ''}`;
    };

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const root = document.documentElement;
    const viewportWidth = root.clientWidth;

    // Fixe ou collant : une barre d'onglets ou un bandeau recouvre le contenu par construction.
    const floating = (el: Element): boolean => {
      for (let a: Element | null = el; a !== null; a = a.parentElement) {
        const position = getComputedStyle(a).position;
        if (position === 'fixed' || position === 'sticky') {
          return true;
        }
      }
      return false;
    };

    // Ancetre qui fait defiler : ce qui est dedans n'est pas « hors cadre », c'est defilable.
    const inScroller = (el: Element): boolean => {
      for (let a: Element | null = el; a !== null && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') {
          return true;
        }
      }
      return false;
    };

    // Cache a la vue : un ancetre ou lui-meme ne s'affiche pas, ou est transparent.
    const hiddenFromSight = (el: Element): boolean => {
      for (let a: Element | null = el; a !== null; a = a.parentElement) {
        const acs = getComputedStyle(a);
        if (
          acs.display === 'none' ||
          acs.visibility === 'hidden' ||
          parseFloat(acs.opacity) === 0
        ) {
          return true;
        }
      }
      return false;
    };

    const FIELD_TYPES = new Set(['text', 'search', 'number', 'email', 'url', 'tel', '']);

    // Un element dessine-t-il quelque chose (fond, image, ombre, filet) ? Un lien en ligne sans fond dont la
    // zone de 44 px deborde sur la ligne voisine ne recouvre rien : il ne cache pas le texte qu'il survole.
    const isClear = (colour: string): boolean =>
      colour === 'rgba(0, 0, 0, 0)' || colour === 'transparent';
    const paints = (cs: CSSStyleDeclaration): boolean =>
      !isClear(cs.backgroundColor) ||
      cs.backgroundImage !== 'none' ||
      cs.boxShadow !== 'none' ||
      [
        [cs.borderTopWidth, cs.borderTopColor],
        [cs.borderRightWidth, cs.borderRightColor],
        [cs.borderBottomWidth, cs.borderBottomColor],
        [cs.borderLeftWidth, cs.borderLeftColor],
      ].some(([width, colour]) => parseFloat(width ?? '0') > 0 && !isClear(colour ?? ''));

    // 0) Toute la page : un defilement lateral est un defaut en soi.
    if (root.scrollWidth > viewportWidth + 1) {
      out.push({
        kind: 'page',
        text: '',
        element: 'html',
        container: '',
        detail: `scrollWidth ${root.scrollWidth} > ${viewportWidth}`,
      });
      const wide: { el: Element; right: number; left: number }[] = [];
      for (const el of document.body.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || inScroller(el)) {
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.right > viewportWidth + 1 || r.left < -1)) {
          wide.push({ el, right: r.right, left: r.left });
        }
      }
      // Les plus profonds : ceux dont aucun descendant ne deborde aussi, donc la cause et non ses suites.
      for (const item of wide) {
        if (wide.some((other) => other.el !== item.el && item.el.contains(other.el))) {
          continue;
        }
        // Le lien d'evitement est place hors ecran a dessein (il ne s'affiche qu'au focus clavier).
        if (item.left < -1000) {
          continue;
        }
        out.push({
          kind: 'offscreen',
          text: (item.el.textContent ?? '').trim().slice(0, 40),
          element: describe(item.el),
          container: describe(item.el.parentElement ?? item.el),
          detail: `${Math.round(item.left)}..${Math.round(item.right)} vs ${viewportWidth}`,
        });
      }
    }

    interface InkBox {
      readonly el: Element;
      readonly text: string;
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    }
    const inks: InkBox[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = (node.textContent ?? '').trim();
      const el = node.parentElement;
      if (text === '' || el === null) {
        continue;
      }
      if (['SCRIPT', 'STYLE', 'OPTION', 'TITLE'].includes(el.tagName)) {
        continue;
      }
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.clipPath !== 'none') {
        continue;
      }
      const own = el.getBoundingClientRect();
      if (own.width <= TOLERANCE || own.height <= TOLERANCE) {
        continue; // texte visuellement cache (visually-hidden)
      }
      if (hiddenFromSight(el)) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      if (rects.length === 0) {
        continue;
      }
      const left = Math.min(...rects.map((r) => r.left));
      const right = Math.max(...rects.map((r) => r.right));
      const top = Math.min(...rects.map((r) => r.top));
      const bottom = Math.max(...rects.map((r) => r.bottom));

      // 1) Le texte sort-il du premier cadre visible qui le contient ?
      for (let a: Element | null = el; a !== null && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a);
        const box = a.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) {
          continue;
        }
        if (acs.overflowX === 'auto' || acs.overflowX === 'scroll') {
          break;
        }
        const clips = acs.overflowX === 'hidden' || acs.overflowX === 'clip';
        const framed =
          clips ||
          parseFloat(acs.borderLeftWidth) > 0 ||
          parseFloat(acs.borderRightWidth) > 0 ||
          parseFloat(acs.borderTopWidth) > 0 ||
          parseFloat(acs.borderBottomWidth) > 0 ||
          acs.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
          acs.backgroundImage !== 'none';
        if (!framed) {
          continue;
        }
        const sideways = right > box.right + TOLERANCE || left < box.left - TOLERANCE;
        const vertical =
          acs.overflowY !== 'auto' &&
          (bottom > box.bottom + TOLERANCE || top < box.top - TOLERANCE);
        // Une ellipse est une troncature voulue : le texte entier reste dans l'arbre et dans l'infobulle.
        const ellipsis = acs.textOverflow === 'ellipsis' || cs.textOverflow === 'ellipsis';
        if ((sideways || vertical) && !(clips && ellipsis)) {
          out.push({
            kind: clips ? 'clipped' : sideways ? 'side' : 'vertical',
            text: text.slice(0, 50),
            element: describe(el),
            container: describe(a),
            detail: sideways
              ? `texte ${Math.round(left)}..${Math.round(right)} hors du cadre ${Math.round(box.left)}..${Math.round(box.right)}`
              : `texte ${Math.round(top)}..${Math.round(bottom)} hors du cadre ${Math.round(box.top)}..${Math.round(box.bottom)}`,
          });
        }
        break;
      }

      // 2) L'encre de chaque ligne, pour le chevauchement.
      if (inScroller(el) || floating(el) || ctx === null) {
        continue;
      }
      const shown = cs.textTransform === 'uppercase' ? text.toUpperCase() : text;
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const metrics = ctx.measureText(shown);
      // Un texte coupe par un `overflow: hidden` ne se voit pas au-dela : son encre s'arrete au cadre.
      let clipLeft = -Infinity;
      let clipRight = Infinity;
      for (let a: Element | null = el; a !== null && a !== document.body; a = a.parentElement) {
        const acs = getComputedStyle(a);
        if (acs.overflowX === 'hidden' || acs.overflowX === 'clip') {
          const box = a.getBoundingClientRect();
          clipLeft = Math.max(clipLeft, box.left);
          clipRight = Math.min(clipRight, box.right);
        }
      }
      for (const r of rects) {
        const baseline = r.top + metrics.fontBoundingBoxAscent;
        inks.push({
          el,
          text: text.slice(0, 40),
          left: Math.max(r.left, clipLeft),
          right: Math.min(r.right, clipRight),
          top: baseline - metrics.actualBoundingBoxAscent,
          bottom: baseline + metrics.actualBoundingBoxDescent,
        });
      }
    }

    // 3) Deux textes de deux elements distincts dont l'encre se recouvre.
    const reported = new Set<string>();
    for (let i = 0; i < inks.length; i += 1) {
      const a = inks[i];
      if (a === undefined) {
        continue;
      }
      for (let j = i + 1; j < inks.length; j += 1) {
        const b = inks[j];
        if (b === undefined || a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) {
          continue;
        }
        const overlapWidth = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapHeight = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapWidth > 2 && overlapHeight > 2) {
          const key = `${describe(a.el)}|${describe(b.el)}`;
          if (reported.has(key)) {
            continue;
          }
          reported.add(key);
          out.push({
            kind: 'overlap',
            text: `"${a.text}" x "${b.text}"`,
            element: describe(a.el),
            container: describe(b.el),
            detail: `${Math.round(overlapWidth)}x${Math.round(overlapHeight)} px en ${Math.round(Math.max(a.left, b.left))},${Math.round(Math.max(a.top, b.top))}`,
          });
        }
      }
    }

    // 3b) Un controle (bouton, lien, champ) qui recouvre le texte d'un autre element.
    interface ControlBox {
      readonly el: Element;
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    }
    const controls: ControlBox[] = [];
    for (const el of document.body.querySelectorAll(
      'button, a[href], select, textarea, summary, input',
    )) {
      if (
        (el instanceof HTMLInputElement && !FIELD_TYPES.has(el.type)) ||
        floating(el) ||
        hiddenFromSight(el) ||
        !paints(getComputedStyle(el))
      ) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) {
        controls.push({ el, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
    }
    const covered = new Set<string>();
    for (const ink of inks) {
      for (const control of controls) {
        if (control.el.contains(ink.el) || ink.el.contains(control.el)) {
          continue;
        }
        const overlapWidth = Math.min(ink.right, control.right) - Math.max(ink.left, control.left);
        const overlapHeight = Math.min(ink.bottom, control.bottom) - Math.max(ink.top, control.top);
        if (overlapWidth > 2 && overlapHeight > 2) {
          const key = `${describe(ink.el)}|${describe(control.el)}`;
          if (covered.has(key)) {
            continue;
          }
          covered.add(key);
          out.push({
            kind: 'covered',
            text: `"${ink.text}"`,
            element: describe(ink.el),
            container: describe(control.el),
            detail: `${Math.round(overlapWidth)}x${Math.round(overlapHeight)} px sous le controle, en ${Math.round(Math.max(ink.left, control.left))},${Math.round(Math.max(ink.top, control.top))}`,
          });
        }
      }
    }

    // 3c) Un pictogramme ecrase : sa taille declaree (attributs width et height) n'est plus celle du rendu.
    for (const el of document.body.querySelectorAll('svg[width][height], img[width][height]')) {
      const declared = parseFloat(el.getAttribute('width') ?? '');
      const declaredHeight = parseFloat(el.getAttribute('height') ?? '');
      if (
        !(declared > 0 && declared <= 64 && declaredHeight > 0 && declaredHeight <= 64) ||
        floating(el) ||
        hiddenFromSight(el)
      ) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < declared * 0.75 || r.height < declaredHeight * 0.75) {
        out.push({
          kind: 'squeezed',
          // Le texte voisin dit de quel pictogramme il s'agit.
          text: (el.getAttribute('aria-label') ?? el.parentElement?.textContent ?? '')
            .trim()
            .slice(0, 50),
          element: describe(el),
          container: describe(el.parentElement ?? el),
          detail: `declare ${declared}x${declaredHeight} px, rendu ${r.width.toFixed(1)}x${r.height.toFixed(1)} px`,
        });
      }
    }

    // 4) Champs : l'invite ou le choix affiche doit tenir dans la place que le champ lui laisse.
    for (const el of document.body.querySelectorAll('input, select')) {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (cs.visibility === 'hidden' || box.width <= 0 || box.height <= 0) {
        continue;
      }
      if (el instanceof HTMLInputElement) {
        if (!FIELD_TYPES.has(el.type) || el.value !== '' || el.placeholder === '') {
          continue;
        }
        // La place reelle d'une invite n'est pas celle du cadre moins ses marges : un champ de recherche
        // garde a droite celle de sa croix d'effacement, que le navigateur ne dit pas. On la lit donc sur un
        // double invisible du meme champ, dont on remplit la valeur : ce qui depasse fait defiler le double.
        const clone = el.cloneNode(false) as HTMLInputElement;
        clone.removeAttribute('id');
        clone.removeAttribute('placeholder');
        clone.setAttribute('aria-hidden', 'true');
        clone.tabIndex = -1;
        clone.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${box.width}px;box-sizing:border-box;`;
        (el.parentElement ?? document.body).appendChild(clone);
        clone.value = el.placeholder;
        const missing = clone.scrollWidth - clone.clientWidth;
        clone.remove();
        if (missing > 1) {
          out.push({
            kind: 'field',
            text: el.placeholder.slice(0, 50),
            element: describe(el),
            container: describe(el.parentElement ?? el),
            detail: `invite plus large de ${Math.round(missing)} px que le champ`,
          });
        }
      } else if (el instanceof HTMLSelectElement && ctx !== null) {
        const shown = el.selectedOptions[0]?.text ?? '';
        if (shown.trim() === '') {
          continue;
        }
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
        const width = ctx.measureText(
          cs.textTransform === 'uppercase' ? shown.toUpperCase() : shown,
        ).width;
        // Une liste d'apparence native garde a droite la place de sa fleche (environ 20 px).
        const arrow = cs.appearance !== 'none' ? 20 : 0;
        const room =
          box.width -
          parseFloat(cs.borderLeftWidth) -
          parseFloat(cs.borderRightWidth) -
          parseFloat(cs.paddingLeft) -
          parseFloat(cs.paddingRight) -
          arrow;
        if (width > room + TOLERANCE) {
          out.push({
            kind: 'field',
            text: shown.slice(0, 50),
            element: describe(el),
            container: describe(el.parentElement ?? el),
            detail: `choix de ${Math.round(width)} px dans ${Math.round(room)} px`,
          });
        }
      }
    }
    return out;
  });
}

/**
 * Temps, en ms, d'une mise en page complete de la page. Les colonnes d'un journal (Console, Gazette, Ciel
 * des 1200 px) equilibrent leur hauteur par essais : un feuillet insecable plus haut que la moitie de la
 * pile (la vue Fiabilite) rendait chaque mise en page 7 s plus longue, 60 s dans un navigateur plus lent.
 */
export async function layoutMilliseconds(page: Page): Promise<number> {
  return page.evaluate(() => {
    const body = document.body;
    const start = performance.now();
    // Deux passes qui changent la largeur de tout le contenu : une marge en bas ne relit pas les colonnes,
    // le navigateur garde alors les blocs deja mis en page et la mesure ne dirait rien.
    body.style.paddingRight = '1px';
    void body.offsetHeight;
    body.style.paddingRight = '';
    void body.offsetHeight;
    return performance.now() - start;
  });
}
