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
 */

export const OPEN_SECTION_EVENT = 'releve:open-section';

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
