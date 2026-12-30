/*
 * Les cartes du premier lancement (K10) : ce que garantit chaque etiquette de provenance. Les mots et
 * l'encodage sont ceux de DESIGN.md 5 et de la page « Lire » (public/lire.html, « Observe, estime,
 * prevu ») ; rien ici n'invente un statut. « Calcule » (K8) n'a pas de carte : il ne sert qu'a
 * l'astronomie, une note le dit sous les trois cartes.
 */

export type WelcomeCardId = 'observe' | 'estime' | 'prevu';

/** L'encodage de la pastille (DESIGN.md 5) : pleine pour une mesure, creuse pour une estimation, aucune pour une prevision. */
export type WelcomeMark = 'observed' | 'estimated' | 'forecast';

export interface WelcomeCard {
  readonly id: WelcomeCardId;
  readonly label: string;
  readonly mark: WelcomeMark;
  readonly sentence: string;
  /** Page « Lire », a l'ancre de l'etiquette. */
  readonly readHref: string;
  /** Le nom du lien commence par son mot visible, « Lire » (WCAG 2.5.3), et nomme l'etiquette. */
  readonly readName: string;
  /** Le nom du bouton de fermeture : pas le mot « carte », qui designe ici les cartes du temps. */
  readonly closeName: string;
}

export const WELCOME_EYEBROW = 'Premier lancement';
export const WELCOME_TITLE = 'Ce que garantit chaque étiquette';
export const WELCOME_CLOSE_ALL = 'Tout fermer';
export const WELCOME_READ = 'Lire';

function card(id: WelcomeCardId, label: string, mark: WelcomeMark, sentence: string): WelcomeCard {
  return {
    id,
    label,
    mark,
    sentence,
    readHref: `/lire.html#${id}`,
    readName: `Lire ce que garantit « ${label} »`,
    closeName: `Fermer l’explication « ${label} »`,
  };
}

export const WELCOME_CARDS: readonly WelcomeCard[] = [
  card(
    'observe',
    'Observé',
    'observed',
    'Une mesure réelle : station, aérodrome, radar ou satellite. Pastille pleine. La source est nommée à côté de la valeur.',
  ),
  card(
    'estime',
    'Estimé',
    'estimated',
    'Un calcul sur le passé, comme une réanalyse : jamais une mesure faite ici. Pastille creuse, encre pâle.',
  ),
  card(
    'prevu',
    'Prévu',
    'forecast',
    'Ce qu’un modèle nommé calcule pour plus tard, sans pastille. Jamais présenté comme une mesure ; l’écart entre modèles est montré.',
  ),
];

/** Le quatrieme mot, sous les trois cartes : l'astronomie seule, ni mesure ni modele meteo. */
export const WELCOME_CALCULATED = {
  sentence:
    'Un quatrième mot, « calculé », ne sert que pour la lune et les crépuscules : une formule publiée, sans mesure ni modèle météo.',
  readHref: '/lire.html#calcule',
  readName: 'Lire ce que veut dire « calculé »',
} as const;

/** Les cartes encore ouvertes, dans l'ordre de la page ; un identifiant garde par une autre version est ignore. */
export function openCards(closed: readonly string[]): readonly WelcomeCard[] {
  return WELCOME_CARDS.filter((entry) => !closed.includes(entry.id));
}

/** La liste des cartes fermees une fois `id` fermee : a la suite des autres, sans doublon. */
export function afterClosing(closed: readonly string[], id: WelcomeCardId): readonly string[] {
  return closed.includes(id) ? closed : [...closed, id];
}

/** Tous les identifiants, pour « Tout fermer ». */
export function allWelcomeIds(): readonly WelcomeCardId[] {
  return WELCOME_CARDS.map((entry) => entry.id);
}

/**
 * La carte dont le bouton prend le focus quand `id` se ferme : celle qui prend sa place, ou la nouvelle
 * derniere quand c'etait la derniere ; `null` quand il n'en reste aucune (le focus va alors au contenu).
 * Le bouton qui avait le focus disparait avec sa carte : sans cela, le focus tomberait sur la page.
 */
export function focusAfterClosing(
  open: readonly WelcomeCard[],
  id: WelcomeCardId,
): WelcomeCardId | null {
  const position = open.findIndex((entry) => entry.id === id);
  const remaining = open.filter((entry) => entry.id !== id);
  const next = remaining[Math.min(Math.max(position, 0), remaining.length - 1)];
  return next === undefined ? null : next.id;
}
