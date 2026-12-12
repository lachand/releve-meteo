import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { OPEN_SECTION_EVENT, resetPendingSectionForTests } from '../sectionNav';
import { SectionIndex } from './SectionIndex';

const SECTIONS = [
  { id: 'controle', title: 'Le dernier relevé face aux modèles' },
  { id: 'hier', title: 'Hier, prévu contre réel' },
  { id: 'choix', title: 'Le choix automatique était-il le bon ?' },
];

beforeEach(() => {
  resetPendingSectionForTests();
});

function renderIndex() {
  return render(
    <SectionIndex
      label="Sections de la fiabilité"
      summary="Aller à une section"
      sections={SECTIONS}
    />,
  );
}

describe('SectionIndex', () => {
  it('est une navigation nommée, fermée d’office pour ne pas allonger la page', () => {
    renderIndex();
    const nav = screen.getByRole('navigation', { name: 'Sections de la fiabilité' });
    const details = nav.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(within(nav).getByText('Aller à une section')).toBeInTheDocument();
  });

  it('liste un bouton par feuillet, dans l’ordre', () => {
    renderIndex();
    const buttons = within(screen.getByRole('navigation')).getAllByRole('button', { hidden: true });
    expect(buttons.map((button) => button.textContent)).toEqual(SECTIONS.map((s) => s.title));
  });

  it('ouvre le feuillet choisi et referme la liste', async () => {
    const user = userEvent.setup();
    const received: string[] = [];
    const listener = (event: Event) =>
      received.push((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener(OPEN_SECTION_EVENT, listener);
    try {
      renderIndex();
      const nav = screen.getByRole('navigation');
      await user.click(within(nav).getByText('Aller à une section'));
      expect(nav.querySelector('details')).toHaveAttribute('open');
      await user.click(within(nav).getByRole('button', { name: 'Hier, prévu contre réel' }));
      expect(received).toEqual(['hier']);
      expect(nav.querySelector('details')).not.toHaveAttribute('open');
    } finally {
      window.removeEventListener(OPEN_SECTION_EVENT, listener);
    }
  });
});
