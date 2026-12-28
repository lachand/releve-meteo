import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  WELCOME_CALCULATED,
  WELCOME_CARDS,
  WELCOME_TITLE,
  afterClosing,
  openCards,
} from '../welcomePresentation';
import type { WelcomeCardId } from '../welcomePresentation';
import { WelcomeCards } from './WelcomeCards';

/** Un parent qui tient la liste des cartes fermees, comme le fait la page. */
function Harness({
  onAllClosed = () => undefined,
  initiallyClosed = [],
}: {
  readonly onAllClosed?: () => void;
  readonly initiallyClosed?: readonly string[];
}) {
  const [closed, setClosed] = useState<readonly string[]>(initiallyClosed);
  return (
    <>
      <button type="button">Avant les cartes</button>
      <WelcomeCards
        cards={openCards(closed)}
        onClose={(id: WelcomeCardId) => setClosed((current) => afterClosing(current, id))}
        onCloseAll={() => setClosed(WELCOME_CARDS.map((card) => card.id))}
        onAllClosed={onAllClosed}
      />
      <button type="button">Apres les cartes</button>
    </>
  );
}

describe('WelcomeCards', () => {
  it('forme un ensemble nomme par son titre, avec un sous-titre par carte', () => {
    render(<Harness />);
    const region = screen.getByRole('region', { name: WELCOME_TITLE });
    expect(within(region).getByRole('heading', { level: 2, name: WELCOME_TITLE })).toBeVisible();
    expect(
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Observé', 'Estimé', 'Prévu']);
  });

  it('liste les trois cartes, chacune avec sa phrase', () => {
    render(<Harness />);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    WELCOME_CARDS.forEach((card, index) => {
      expect(items[index]).toHaveTextContent(card.sentence);
    });
  });

  it('donne a chaque carte un lien « Lire » qui nomme l’etiquette et vise son ancre', () => {
    render(<Harness />);
    for (const card of WELCOME_CARDS) {
      const link = screen.getByRole('link', { name: card.readName });
      expect(link).toHaveAttribute('href', card.readHref);
      expect(link).toHaveTextContent('Lire');
    }
  });

  it('dit « calculé » dans une note, avec son propre lien « Lire »', () => {
    render(<Harness />);
    expect(screen.getByText(WELCOME_CALCULATED.sentence, { exact: false })).toBeVisible();
    const link = screen.getByRole('link', { name: WELCOME_CALCULATED.readName });
    expect(link).toHaveAttribute('href', '/lire.html#calcule');
  });

  it('marque chaque carte de son encodage : pleine, creuse, aucune', () => {
    render(<Harness />);
    const marks = within(screen.getByRole('list'))
      .getAllByRole('listitem')
      .map((item) => item.getAttribute('data-mark'));
    expect(marks).toEqual(['observed', 'estimated', 'forecast']);
  });

  it('cache la pastille aux lecteurs d’ecran : le mot de l’etiquette suffit', () => {
    render(<Harness />);
    const heading = screen.getByRole('heading', { level: 3, name: 'Observé' });
    expect(heading.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('donne a chaque bouton de fermeture un nom qui dit laquelle il ferme', () => {
    render(<Harness />);
    for (const card of WELCOME_CARDS) {
      expect(screen.getByRole('button', { name: card.closeName })).toBeVisible();
    }
  });

  it('ferme une carte sans toucher aux autres', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Fermer l’explication « Estimé »' }));
    expect(screen.queryByRole('heading', { level: 3, name: 'Estimé' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Observé' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'Prévu' })).toBeVisible();
  });

  it('donne le focus a la carte qui prend la place de celle qu’on ferme', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Fermer l’explication « Observé »' }));
    expect(screen.getByRole('button', { name: 'Fermer l’explication « Estimé »' })).toHaveFocus();
  });

  it('donne le focus a la nouvelle derniere carte quand on ferme la derniere', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Fermer l’explication « Prévu »' }));
    expect(screen.getByRole('button', { name: 'Fermer l’explication « Estimé »' })).toHaveFocus();
  });

  it('se ferme au clavier : Tab jusqu’au bouton, puis Entree', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Avant les cartes' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Tout fermer' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Fermer l’explication « Observé »' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('heading', { level: 3, name: 'Observé' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fermer l’explication « Estimé »' })).toHaveFocus();
  });

  it('parcourt, dans l’ordre, titre, bouton, lien, puis le reste de la page', async () => {
    const user = userEvent.setup();
    render(<Harness initiallyClosed={['estime', 'prevu']} />);
    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Fermer l’explication « Observé »' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: WELCOME_CARDS[0]?.readName })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: WELCOME_CALCULATED.readName })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Apres les cartes' })).toHaveFocus();
  });

  it('redonne le focus au contenu quand la derniere carte se ferme, et ne montre plus rien', async () => {
    const user = userEvent.setup();
    const onAllClosed = vi.fn();
    render(<Harness onAllClosed={onAllClosed} initiallyClosed={['observe', 'estime']} />);
    expect(onAllClosed).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Fermer l’explication « Prévu »' }));
    expect(onAllClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('ne propose « Tout fermer » que tant qu’il reste plusieurs cartes', () => {
    render(<Harness initiallyClosed={['observe', 'estime']} />);
    expect(screen.queryByRole('button', { name: 'Tout fermer' })).not.toBeInTheDocument();
  });

  it('ferme les trois d’un coup avec « Tout fermer », et redonne le focus au contenu', async () => {
    const user = userEvent.setup();
    const onAllClosed = vi.fn();
    render(<Harness onAllClosed={onAllClosed} />);
    await user.click(screen.getByRole('button', { name: 'Tout fermer' }));
    expect(onAllClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: WELCOME_CALCULATED.readName }),
    ).not.toBeInTheDocument();
  });

  it('ne rend rien quand toutes les cartes sont fermees', () => {
    const { container } = render(
      <WelcomeCards cards={[]} onClose={vi.fn()} onCloseAll={vi.fn()} onAllClosed={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
