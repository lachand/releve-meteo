/*
 * Les feuillets de l'onglet Fiabilite, dans l'ordre de la page. Une seule liste, lue par la vue (qui
 * en fait des feuillets repliables) et par le sommaire (qui y mene) : un feuillet ajoute ici apparait
 * aux deux endroits, et un lien du coup d'oeil ne peut pas viser un feuillet qui n'existe pas
 * (le test le verifie).
 */

export interface ReliabilitySection {
  /** Identifiant stable : ancre de la page et cle du choix ouvert ou replie, retenu par appareil. */
  readonly id: string;
  readonly eyebrow: string;
  readonly title: string;
  /** Ouvert tant que l'utilisateur n'a pas choisi : ce que l'on vient chercher en premier. */
  readonly defaultOpen: boolean;
}

/**
 * @param placeName nom a donner au lieu dans le titre de la verification locale.
 * @param hasTrace  la courbe heure par heure n'existe que si la station a rendu un releve.
 */
export function reliabilitySections(
  placeName: string,
  hasTrace: boolean,
): readonly ReliabilitySection[] {
  const sections: readonly ReliabilitySection[] = [
    {
      id: 'controle',
      eyebrow: 'Contrôle au réel',
      title: 'Le dernier relevé face aux modèles',
      defaultOpen: true,
    },
    {
      id: 'trace',
      eyebrow: 'Heure par heure',
      title: 'Mesure et modèles, ces dernières heures',
      defaultOpen: false,
    },
    {
      id: 'pluie',
      eyebrow: 'Pluie',
      title: 'Pluie réellement tombée, 24 heures',
      defaultOpen: false,
    },
    { id: 'hier', eyebrow: 'Carnet d’hier', title: 'Hier, prévu contre réel', defaultOpen: false },
    {
      id: 'mon-releve',
      eyebrow: 'Chez vous',
      title: 'Mon relevé : vos mesures face aux modèles',
      defaultOpen: false,
    },
    {
      id: 'observations',
      eyebrow: 'Vu dehors',
      title: 'Vos observations rapides face aux modèles',
      defaultOpen: false,
    },
    {
      id: 'journal',
      eyebrow: 'Carnet de bord',
      title: 'Journal des prévisions',
      defaultOpen: false,
    },
    {
      id: 'confiance',
      eyebrow: 'Confiance vérifiée',
      title: 'La confiance annoncée a-t-elle été juste ?',
      defaultOpen: false,
    },
    {
      id: 'probabilites',
      eyebrow: 'Probabilités vérifiées',
      title: 'Les probabilités de pluie annoncées sont-elles justes ?',
      defaultOpen: false,
    },
    {
      id: 'choix',
      eyebrow: 'Choix du modèle',
      title: 'Le choix automatique était-il le bon ?',
      defaultOpen: false,
    },
    {
      id: 'echeances',
      eyebrow: 'Échéances courtes',
      title: 'De 1 à 12 heures avant',
      defaultOpen: false,
    },
    {
      id: 'qui-a-vu-juste',
      eyebrow: 'Fiabilité locale',
      title: `Qui a vu juste à ${placeName}`,
      defaultOpen: true,
    },
    {
      id: 'regle-simple',
      eyebrow: 'Règles simples',
      title: 'Le modèle fait-il mieux que «\u00a0demain comme aujourd’hui\u00a0»\u00a0?',
      defaultOpen: false,
    },
  ];
  return sections.filter((section) => section.id !== 'trace' || hasTrace);
}
