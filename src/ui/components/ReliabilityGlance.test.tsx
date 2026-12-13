import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlanceItem } from '../glancePresentation';
import { GLANCE_CAPTION } from '../glancePresentation';
import { OPEN_SECTION_EVENT, resetPendingSectionForTests } from '../sectionNav';
import { ReliabilityGlance } from './ReliabilityGlance';

const ITEMS: readonly GlanceItem[] = [
  {
    key: 'station',
    label: 'Dernier relevé',
    status: 'ready',
    text: 'Mesuré à Bron à 14 h : 15,2 °C (il y a 12 min).',
    sectionId: 'controle',
  },
  {
    key: 'verification',
    label: 'Qui a vu juste',
    status: 'unavailable',
    text: 'Vérification indisponible pour l’instant.',
    sectionId: 'qui-a-vu-juste',
  },
  {
    key: 'yesterday',
    label: 'Hier',
    status: 'ready',
    text: 'Hier, prévu 14 °C, mesuré 13 °C.',
    sectionId: 'hier',
  },
  {
    key: 'confidence',
    label: 'Confiance annoncée',
    status: 'collecting',
    text: 'Pas encore de jour vérifié.',
    sectionId: 'confiance',
  },
  {
    key: 'selection',
    label: 'Choix du modèle',
    status: 'collecting',
    text: 'L’audit commence quand un jour est vérifié.',
    sectionId: 'choix',
  },
];

const SHARE = {
  title: 'Lyon',
  url: 'https://releve.example/?lat=45',
  text: 'Fiabilité à Lyon',
  image: {
    content: {
      brand: 'Relevé',
      heading: 'Fiabilité à Lyon',
      dateLabel: 'lundi 28 septembre 2026',
      items: [{ label: 'Dernier relevé', text: 'Mesuré à Bron à 14 h : 15,2 °C.' }],
      caption: GLANCE_CAPTION,
      url: 'https://releve.example/?lat=45',
    },
    fileName: 'releve-fiabilite-lyon-2026-09-28.png',
  },
};

beforeEach(() => {
  resetPendingSectionForTests();
});
afterEach(() => {
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
});

describe('ReliabilityGlance', () => {
  it('montre une ligne par question, dans l’ordre, avec sa phrase', () => {
    render(<ReliabilityGlance items={ITEMS} share={null} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(within(rows[0]!).getByText('Dernier relevé')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/Mesuré à Bron à 14 h/)).toBeInTheDocument();
    expect(within(rows[4]!).getByText('Choix du modèle')).toBeInTheDocument();
  });

  it('dit en mots l’état d’une ligne sans chiffre, et rien sur une ligne qui dit quelque chose', () => {
    render(<ReliabilityGlance items={ITEMS} share={null} />);
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).queryByText(/En collecte|Indisponible/)).toBeNull();
    expect(within(rows[1]!).getByText('Indisponible')).toBeInTheDocument();
    expect(within(rows[3]!).getByText('En collecte')).toBeInTheDocument();
    expect(within(rows[4]!).getByText('En collecte')).toBeInTheDocument();
  });

  it('n’annonce rien de lui-même : aucune alerte ni région vivante, pas de note globale', () => {
    render(<ReliabilityGlance items={ITEMS} share={null} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText(/\/ ?10|\/ ?100|note|score/i)).toBeNull();
  });

  it('dit sous les lignes ce qu’elles mettent face à face', () => {
    render(<ReliabilityGlance items={ITEMS} share={null} />);
    expect(screen.getByText(GLANCE_CAPTION)).toBeInTheDocument();
  });

  it('nomme chaque bouton de détail par sa ligne, en commençant par son texte visible', () => {
    render(<ReliabilityGlance items={ITEMS} share={null} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Voir le détail : Dernier relevé',
      'Voir le détail : Qui a vu juste',
      'Voir le détail : Hier',
      'Voir le détail : Confiance annoncée',
      'Voir le détail : Choix du modèle',
    ]);
    for (const button of buttons) {
      expect(button).toHaveTextContent('Voir le détail');
      expect(button.getAttribute('aria-label')?.startsWith(button.textContent ?? '')).toBe(true);
    }
    expect(screen.getByRole('button', { name: 'Voir le détail : Hier' })).toBeInTheDocument();
  });

  it('demande l’ouverture du feuillet de la ligne', async () => {
    const user = userEvent.setup();
    const received: string[] = [];
    const listener = (event: Event) =>
      received.push((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener(OPEN_SECTION_EVENT, listener);
    try {
      render(<ReliabilityGlance items={ITEMS} share={null} />);
      await user.click(screen.getByRole('button', { name: 'Voir le détail : Choix du modèle' }));
      await user.click(screen.getByRole('button', { name: 'Voir le détail : Dernier relevé' }));
    } finally {
      window.removeEventListener(OPEN_SECTION_EVENT, listener);
    }
    expect(received).toEqual(['choix', 'controle']);
  });

  it('ne propose pas de partager un bilan vide', () => {
    render(<ReliabilityGlance items={ITEMS} share={null} />);
    expect(screen.queryByRole('button', { name: 'Partager ce bilan' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enregistrer l’image' })).toBeNull();
  });

  it('propose le bilan en image à côté du texte, quand il y a un bilan', () => {
    render(<ReliabilityGlance items={ITEMS} share={SHARE} />);
    expect(screen.getByRole('button', { name: 'Partager ce bilan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer l’image' })).toBeInTheDocument();
  });

  it('partage le bilan en texte, avec l’adresse du lieu', async () => {
    const user = userEvent.setup();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    render(<ReliabilityGlance items={ITEMS} share={SHARE} />);
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Partager ce bilan' }));
    });
    expect(share).toHaveBeenCalledWith({ title: 'Lyon', text: 'Fiabilité à Lyon' });
    expect(await screen.findByText('Bilan partagé.')).toBeInTheDocument();
  });
});
