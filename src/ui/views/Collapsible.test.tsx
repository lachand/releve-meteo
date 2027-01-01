import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeResizeObserver, lastResizeObserver } from '../../../tests/fakeResizeObserver';
import {
  PENDING_SECTION_MAX_AGE_MS,
  openSection,
  resetAlignmentForTests,
  resetPendingSectionForTests,
  sectionAnchor,
} from '../sectionNav';
import { Collapsible } from './Collapsible';

beforeEach(() => {
  localStorage.clear();
  resetPendingSectionForTests();
});

afterEach(() => {
  resetAlignmentForTests();
  vi.unstubAllGlobals();
});

describe('Collapsible', () => {
  it('garde son titre comme intitule de section et replie son contenu par defaut', () => {
    render(
      <Collapsible id="air" eyebrow="Air" title="Qualité de l’air">
        <p>Indice 2</p>
      </Collapsible>,
    );
    const heading = screen.getByRole('heading', { name: 'Qualité de l’air' });
    expect(heading.closest('section')).not.toBeNull();
    expect(heading.closest('details')).not.toHaveAttribute('open');
  });

  it('se declare feuillet repliable pour les directions (data-sheet="fold")', () => {
    // Les directions en colonnes le laissent sur toute la largeur : ouvert, il peut etre plus haut que la
    // moitie de la pile, ce qui rendait l'equilibrage des colonnes de Chromium 8 s plus lent a chaque mise
    // en page (vue Fiabilite). Le repere fait partie du contrat entre le balisage et les feuilles de style.
    render(
      <Collapsible id="air" eyebrow="Air" title="Qualité de l’air">
        <p>Indice 2</p>
      </Collapsible>,
    );
    const sheet = screen.getByRole('heading', { name: 'Qualité de l’air' }).closest('section');
    expect(sheet).toHaveAttribute('data-sheet', 'fold');
    expect(sheet).toHaveAttribute('data-part', 'sheet');
  });

  it('s ouvre par defaut quand on le demande', () => {
    render(
      <Collapsible id="solar" eyebrow="Estimation" title="Solaire" defaultOpen>
        <p>Production</p>
      </Collapsible>,
    );
    expect(screen.getByRole('heading', { name: 'Solaire' }).closest('details')).toHaveAttribute(
      'open',
    );
  });

  it('se deplie au clic sur son titre et retient le choix sur cet appareil', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <Collapsible id="air" eyebrow="Air" title="Qualité de l’air">
        <p>Indice 2</p>
      </Collapsible>,
    );
    await user.click(screen.getByText('Qualité de l’air'));
    expect(
      screen.getByRole('heading', { name: 'Qualité de l’air' }).closest('details'),
    ).toHaveAttribute('open');
    unmount();

    render(
      <Collapsible id="air" eyebrow="Air" title="Qualité de l’air">
        <p>Indice 2</p>
      </Collapsible>,
    );
    expect(
      screen.getByRole('heading', { name: 'Qualité de l’air' }).closest('details'),
    ).toHaveAttribute('open');
  });

  it('retient aussi un repli choisi contre l ouverture par defaut', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <Collapsible id="solar" eyebrow="Estimation" title="Solaire" defaultOpen>
        <p>Production</p>
      </Collapsible>,
    );
    await user.click(screen.getByText('Solaire'));
    unmount();
    render(
      <Collapsible id="solar" eyebrow="Estimation" title="Solaire" defaultOpen>
        <p>Production</p>
      </Collapsible>,
    );
    expect(screen.getByRole('heading', { name: 'Solaire' }).closest('details')).not.toHaveAttribute(
      'open',
    );
  });

  it('s ouvre a l impression et revient a son etat, sans toucher au choix retenu', async () => {
    const user = userEvent.setup();
    render(
      <Collapsible id="air" eyebrow="Air" title="Qualité de l’air">
        <p>Indice 2</p>
      </Collapsible>,
    );
    const details = () =>
      screen.getByRole('heading', { name: 'Qualité de l’air' }).closest('details') as HTMLElement;
    expect(details()).not.toHaveAttribute('open');

    act(() => {
      window.dispatchEvent(new Event('beforeprint'));
    });
    expect(details()).toHaveAttribute('open');
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(details()).not.toHaveAttribute('open');
    expect(localStorage.getItem('meteo-fr:section:air')).toBeNull();

    // Ouvert par l'utilisateur : il le reste apres l'impression.
    await user.click(screen.getByText('Qualité de l’air'));
    act(() => {
      window.dispatchEvent(new Event('beforeprint'));
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(details()).toHaveAttribute('open');
    expect(localStorage.getItem('meteo-fr:section:air')).toBe('open');
  });

  it('fonctionne sans stockage local', async () => {
    const user = userEvent.setup();
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('bloque');
    };
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('bloque');
    };
    try {
      render(
        <Collapsible id="air" eyebrow="Air" title="Qualité de l’air">
          <p>Indice 2</p>
        </Collapsible>,
      );
      await user.click(screen.getByText('Qualité de l’air'));
      expect(
        screen.getByRole('heading', { name: 'Qualité de l’air' }).closest('details'),
      ).toHaveAttribute('open');
    } finally {
      Storage.prototype.getItem = original;
      Storage.prototype.setItem = setItem;
    }
  });

  describe('contenu donné par une fonction (chargé à l’ouverture)', () => {
    it('reçoit l’état ouvert ou replié choisi par l’utilisateur', async () => {
      const user = userEvent.setup();
      const content = vi.fn((open: boolean) => (
        <p>{open ? 'Lu à l’ouverture' : 'Pas encore lu'}</p>
      ));
      render(
        <Collapsible id="river" eyebrow="Rivières" title="Cours d’eau">
          {content}
        </Collapsible>,
      );
      expect(screen.getByText('Pas encore lu')).toBeInTheDocument();
      expect(content).toHaveBeenLastCalledWith(false);

      await user.click(screen.getByText('Cours d’eau'));
      expect(screen.getByText('Lu à l’ouverture')).toBeInTheDocument();
      expect(content).toHaveBeenLastCalledWith(true);

      await user.click(screen.getByText('Cours d’eau'));
      expect(screen.getByText('Pas encore lu')).toBeInTheDocument();
    });

    it('reçoit l’état déjà retenu sur cet appareil dès le premier rendu', () => {
      localStorage.setItem('meteo-fr:section:river', 'open');
      const content = vi.fn((open: boolean) => <p>{open ? 'ouvert' : 'replié'}</p>);
      render(
        <Collapsible id="river" eyebrow="Rivières" title="Cours d’eau">
          {content}
        </Collapsible>,
      );
      expect(content).toHaveBeenCalledTimes(1);
      expect(content).toHaveBeenCalledWith(true);
    });

    it('ne déclenche pas la lecture à l’impression : la feuille s’ouvre, le contenu reste celui du feuillet replié', () => {
      const content = vi.fn((open: boolean) => <p>{open ? 'ouvert' : 'replié'}</p>);
      render(
        <Collapsible id="river" eyebrow="Rivières" title="Cours d’eau">
          {content}
        </Collapsible>,
      );
      act(() => {
        window.dispatchEvent(new Event('beforeprint'));
      });
      expect(
        screen.getByRole('heading', { name: 'Cours d’eau' }).closest('details'),
      ).toHaveAttribute('open');
      expect(content).not.toHaveBeenCalledWith(true);
      act(() => {
        window.dispatchEvent(new Event('afterprint'));
      });
    });

    it('s’ouvre aussi, et reçoit l’état ouvert, quand un lien de la page le demande', async () => {
      const content = vi.fn((open: boolean) => <p>{open ? 'ouvert' : 'replié'}</p>);
      render(
        <Collapsible id="river" eyebrow="Rivières" title="Cours d’eau">
          {content}
        </Collapsible>,
      );
      act(() => {
        openSection('river');
      });
      expect(await screen.findByText('ouvert')).toBeInTheDocument();
      expect(content).toHaveBeenLastCalledWith(true);
    });
  });

  describe('ouvert par un lien de la page', () => {
    function renderTwo() {
      return render(
        <>
          <Collapsible id="audit" eyebrow="Choix du modèle" title="Le choix était-il le bon ?">
            <p>Audit</p>
          </Collapsible>
          <Collapsible id="journal" eyebrow="Carnet" title="Journal">
            <p>Journal</p>
          </Collapsible>
        </>,
      );
    }
    const detailsOf = (title: string) =>
      screen.getByRole('heading', { name: title }).closest('details') as HTMLElement;

    it('porte une ancre stable pour son feuillet', () => {
      renderTwo();
      expect(detailsOf('Journal').closest('section')).toHaveAttribute(
        'id',
        sectionAnchor('journal'),
      );
      expect(sectionAnchor('journal')).toBe('section-journal');
    });

    it('s’ouvre, défile jusqu’à lui et reçoit le focus, sans toucher au choix retenu ni aux autres', async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      renderTwo();
      act(() => openSection('audit'));
      expect(detailsOf('Le choix était-il le bon ?')).toHaveAttribute('open');
      await waitFor(() => expect(scroll).toHaveBeenCalledOnce());
      // Le titre du feuillet (son résumé) prend le focus : le lecteur d'écran l'annonce.
      expect(detailsOf('Le choix était-il le bon ?').querySelector('summary')).toHaveFocus();
      // Une ouverture par lien n'est pas un choix : rien n'est retenu sur l'appareil.
      expect(localStorage.getItem('meteo-fr:section:audit')).toBeNull();
      expect(detailsOf('Journal')).not.toHaveAttribute('open');
      // D'un coup : un défilement doux resterait en vol quand des données arrivent.
      expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
    });

    it('le focus ne déplace pas la page : le défilement demandé reste le seul', async () => {
      Element.prototype.scrollIntoView = vi.fn();
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      try {
        renderTwo();
        act(() => openSection('audit'));
        // Par défaut, donner le focus recentre la page sur la cible : le défilement doux vers le
        // haut du feuillet était alors annulé, et le titre atterrissait au milieu de l'écran.
        await waitFor(() => expect(focus).toHaveBeenCalledWith({ preventScroll: true }));
      } finally {
        focus.mockRestore();
      }
    });

    it('garde le feuillet en place quand la page change encore au-dessus de lui', async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      installFakeResizeObserver();
      renderTwo();
      const section = detailsOf('Le choix était-il le bon ?').closest('section') as HTMLElement;
      let top = 0;
      section.getBoundingClientRect = () => ({ top }) as DOMRect;
      act(() => openSection('audit'));
      await waitFor(() => expect(scroll).toHaveBeenCalledOnce());
      const observer = lastResizeObserver();
      observer.notify(5937);
      // Des données arrivent et allongent la page au-dessus du feuillet.
      top = 821;
      observer.notify(6758);
      expect(scroll).toHaveBeenCalledTimes(2);
      expect(scroll).toHaveBeenLastCalledWith({ behavior: 'instant', block: 'start' });
    });

    it.each([true, false])(
      'défile sans animation, que le système demande de réduire les animations (%s) ou non',
      async (reduced) => {
        const scroll = vi.fn();
        Element.prototype.scrollIntoView = scroll;
        const original = window.matchMedia;
        window.matchMedia = ((query: string) => ({
          matches: reduced && query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        })) as unknown as typeof window.matchMedia;
        try {
          renderTwo();
          act(() => openSection('journal'));
          await waitFor(() =>
            expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' }),
          );
        } finally {
          window.matchMedia = original;
        }
      },
    );

    it('ignore la demande d’une autre section', () => {
      renderTwo();
      act(() => openSection('inconnue'));
      expect(detailsOf('Journal')).not.toHaveAttribute('open');
      expect(detailsOf('Le choix était-il le bon ?')).not.toHaveAttribute('open');
    });

    it('s’ouvre à son montage quand la demande est partie avant lui (lien d’un autre onglet)', async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      // L'onglet Fiabilité se charge à la demande : la demande part avant que le feuillet existe.
      openSection('audit');
      renderTwo();
      expect(detailsOf('Le choix était-il le bon ?')).toHaveAttribute('open');
      await waitFor(() => expect(scroll).toHaveBeenCalledOnce());
      expect(detailsOf('Le choix était-il le bon ?').querySelector('summary')).toHaveFocus();
      // Ni retenu sur l'appareil, ni ouvert pour les autres feuillets.
      expect(localStorage.getItem('meteo-fr:section:audit')).toBeNull();
      expect(detailsOf('Journal')).not.toHaveAttribute('open');
    });

    it('ne rouvre pas un feuillet monté bien après la demande', () => {
      const now = vi.spyOn(Date, 'now');
      try {
        now.mockReturnValue(1_000_000);
        openSection('audit');
        now.mockReturnValue(1_000_000 + PENDING_SECTION_MAX_AGE_MS + 1);
        renderTwo();
        expect(detailsOf('Le choix était-il le bon ?')).not.toHaveAttribute('open');
      } finally {
        now.mockRestore();
      }
    });

    it('ne rejoue pas une demande déjà servie quand le feuillet est remonté', () => {
      const { unmount } = renderTwo();
      act(() => openSection('audit'));
      expect(detailsOf('Le choix était-il le bon ?')).toHaveAttribute('open');
      unmount();
      renderTwo();
      expect(detailsOf('Le choix était-il le bon ?')).not.toHaveAttribute('open');
    });
  });
});
