/*
 * Aller a un feuillet repliable depuis ailleurs dans la page (le coup d'oeil, le sommaire) ou depuis
 * un autre onglet : la demande est un evenement de la fenetre, que le feuillet concerne ecoute. Il
 * s'ouvre (sans retenir ce choix : une ouverture par lien n'est pas un reglage), la page defile
 * jusqu'a lui et son titre prend le focus. Un lien est un bouton : l'etat de la page ne passe pas
 * par l'adresse.
 *
 * Depuis un autre onglet, le feuillet n'existe pas encore quand la demande part (l'onglet se charge
 * a la demande) : la demande est donc aussi gardee, quelques secondes, et le feuillet la reprend a
 * son montage. Elle ne sert qu'une fois, et se perime : un feuillet monte bien plus tard, par un
 * autre chemin, ne s'ouvre pas tout seul.
 *
 * La page continue de bouger apres le saut : des donnees arrivent (les releves de la station, la
 * prevision relue) et inserent ou allongent des blocs au-dessus de la cible, qui repart alors hors
 * de l'ecran. Pendant un delai borne, et tant que la personne n'a pas touche a la page, le feuillet
 * est donc ramene en place quand la hauteur de la page change et qu'il n'y est plus.
 */

export const OPEN_SECTION_EVENT = 'releve:open-section';

/** Duree pendant laquelle un saut reste aligne si la page bouge encore au-dessus de sa cible. */
export const ALIGN_WINDOW_MS = 10_000;

/** Ecart (px) tolere entre la place du feuillet et sa position : en deca, rien ne bouge. */
const ALIGN_TOLERANCE_PX = 2;

/**
 * Les gestes qui rendent la page a la personne : des qu'un d'eux arrive, plus rien n'est replace.
 * Le focus donne par le programme n'en fait pas partie, ni le clic qui a demande le saut (il est
 * parti avant).
 */
const HAND_BACK_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** Delai apres lequel une demande non servie est oubliee (le temps de charger un onglet). */
export const PENDING_SECTION_MAX_AGE_MS = 15_000;

let pending: { readonly id: string; readonly at: number } | null = null;

/** Identifiant de l'ancre d'un feuillet repliable. */
export function sectionAnchor(id: string): string {
  return `section-${id}`;
}

export function openSection(id: string): void {
  pending = { id, at: Date.now() };
  window.dispatchEvent(
    new CustomEvent<{ readonly id: string }>(OPEN_SECTION_EVENT, { detail: { id } }),
  );
}

/** Une demande en attente pour ce feuillet, pas perimee ? Ne la consomme pas : lecture pure. */
export function peekPendingSection(id: string): boolean {
  return (
    pending !== null && pending.id === id && Date.now() - pending.at <= PENDING_SECTION_MAX_AGE_MS
  );
}

/**
 * La demande en attente pour ce feuillet, servie une seule fois : vrai si elle existe et n'est pas
 * perimee. Une demande pour un autre feuillet reste en attente.
 */
export function takePendingSection(id: string): boolean {
  const wanted = peekPendingSection(id);
  if (pending !== null && pending.id === id) {
    pending = null;
  }
  return wanted;
}

/** Pour les tests : oublie toute demande en attente. */
export function resetPendingSectionForTests(): void {
  pending = null;
}

let stopAligning: (() => void) | null = null;

/** La marge de defilement du feuillet (sa place sous le bord haut de l'ecran), en pixels. */
function scrollMarginTop(section: HTMLElement): number {
  const margin = Number.parseFloat(getComputedStyle(section).scrollMarginTop);
  return Number.isFinite(margin) ? margin : 0;
}

/**
 * Garde le feuillet a sa place apres un saut, tant que la page bouge au-dessus de lui.
 *
 * La hauteur de la page est observee ; la premiere notification est celle du debut de l'observation
 * (la page n'a pas bouge depuis le saut : rien de nouveau). Ensuite, a chaque changement de hauteur,
 * si le feuillet n'est plus a sa place (le navigateur ne l'a pas suivi : sur ordinateur, il ancre sur
 * un element plus haut), il y est ramene d'un coup. Cela cesse au premier geste de la personne, au
 * bout de `ALIGN_WINDOW_MS`, quand le feuillet quitte la page, ou quand un autre saut part. Sans
 * observateur de taille, rien n'est fait.
 */
export function keepSectionAligned(section: HTMLElement): void {
  stopAligning?.();
  if (typeof ResizeObserver !== 'function') {
    return;
  }
  let lastHeight: number | null = null;
  let timer = 0;
  const stop = (): void => {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const type of HAND_BACK_EVENTS) {
      window.removeEventListener(type, stop);
    }
    if (stopAligning === stop) {
      stopAligning = null;
    }
  };
  const observer = new ResizeObserver((entries) => {
    const height = entries.at(-1)?.contentRect.height;
    if (height === undefined) {
      return;
    }
    const baseline = lastHeight === null;
    const changed = height !== lastHeight;
    lastHeight = height;
    if (baseline || !changed) {
      return;
    }
    if (!section.isConnected) {
      stop();
      return;
    }
    if (
      Math.abs(section.getBoundingClientRect().top - scrollMarginTop(section)) > ALIGN_TOLERANCE_PX
    ) {
      section.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  });
  observer.observe(document.body);
  timer = window.setTimeout(stop, ALIGN_WINDOW_MS);
  for (const type of HAND_BACK_EVENTS) {
    window.addEventListener(type, stop, { passive: true });
  }
  stopAligning = stop;
}

/** Pour les tests : arrete l'alignement en cours, s'il y en a un. */
export function resetAlignmentForTests(): void {
  stopAligning?.();
  stopAligning = null;
}
