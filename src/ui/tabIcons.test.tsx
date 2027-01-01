import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIRECTIONS } from '../domain/designDirections';
import type { DesignDirection } from '../domain/designDirections';
import { ActionLabel } from './components/ActionLabel';
import { DIRECTION_TRAITS } from './designDirections';
import { DirectionContext } from './directionContext';
import {
  CheckIcon,
  DaysIcon,
  FavouriteMark,
  HoursIcon,
  ImageIcon,
  MapIcon,
  ModelsIcon,
  PrintIcon,
  ReliabilityIcon,
  SearchIcon,
  SettingsMark,
  ShareIcon,
  TodayIcon,
} from './tabIcons';

/*
 * Les icones dependent de la direction visuelle (DESIGN.md section 10) : une famille de traits par direction,
 * et aucune pour la gazette, dont chaque bouton porte un mot. Ces essais tiennent ce contrat sans regarder
 * les dessins : quelle forme de trait, quelle epaisseur, et surtout qu'une icone absente ne laisse ni boite
 * vide ni nom manquant.
 */

const TAB_ICONS = [TodayIcon, HoursIcon, DaysIcon, MapIcon, ModelsIcon, ReliabilityIcon] as const;
const ACTION_ICONS = [PrintIcon, ShareIcon, CheckIcon, ImageIcon, SearchIcon] as const;

function renderIn(direction: DesignDirection, element: ReactElement) {
  return render(<DirectionContext.Provider value={direction}>{element}</DirectionContext.Provider>);
}

describe('pictogrammes d onglet', () => {
  it.each(TAB_ICONS.map((Icon) => [Icon.name, Icon] as const))(
    '%s : un trait sur la grille de 22 px, sauf pour la gazette qui n en a pas',
    (_name, Icon) => {
      for (const direction of DESIGN_DIRECTIONS) {
        const { container, unmount } = renderIn(direction, <Icon />);
        const svgs = container.querySelectorAll('svg');
        if (DIRECTION_TRAITS[direction].icons === 'aucune') {
          expect(svgs.length, direction).toBe(0);
          expect(container.innerHTML, direction).toBe('');
        } else {
          expect(svgs.length, direction).toBe(1);
          const svg = svgs[0];
          expect(svg?.getAttribute('width'), direction).toBe('22');
          expect(svg?.getAttribute('height'), direction).toBe('22');
          expect(svg?.getAttribute('viewBox'), direction).toBe('0 0 24 24');
          // Jamais un arret de tabulation : l'icone est decorative, l'onglet porte son nom.
          expect(svg?.getAttribute('focusable'), direction).toBe('false');
        }
        unmount();
      }
    },
  );

  it('chaque famille a son trait : carre pour la console, arrondi pour le carnet et le lisible, a plat pour le ciel', () => {
    const stroke = (direction: DesignDirection) => {
      const { container, unmount } = renderIn(direction, <TodayIcon />);
      const svg = container.querySelector('svg');
      const attributes = {
        cap: svg?.getAttribute('stroke-linecap') ?? null,
        join: svg?.getAttribute('stroke-linejoin') ?? null,
        width: svg?.getAttribute('stroke-width') ?? null,
        ink: svg?.getAttribute('stroke') ?? null,
      };
      unmount();
      return attributes;
    };
    expect(stroke('console')).toEqual({
      cap: 'square',
      join: 'miter',
      width: '1.5',
      ink: 'currentColor',
    });
    expect(stroke('carnet')).toEqual({
      cap: 'round',
      join: 'round',
      width: '1.6',
      ink: 'currentColor',
    });
    // Le lisible reprend le trait arrondi, mais epais : c'est l'epaisseur qui le rend lisible de loin.
    expect(stroke('lisible')).toEqual({
      cap: 'round',
      join: 'round',
      width: '2.4',
      ink: 'currentColor',
    });
    // Le ciel dessine en deux tons, a plat : aucun trait sur le cadre, les formes portent leur couleur.
    expect(stroke('ciel')).toEqual({ cap: null, join: null, width: null, ink: null });
  });

  it('les six onglets ont chacun un dessin different dans chaque famille', () => {
    for (const direction of DESIGN_DIRECTIONS) {
      if (DIRECTION_TRAITS[direction].icons === 'aucune') {
        continue;
      }
      const drawings = TAB_ICONS.map((Icon) => {
        const { container, unmount } = renderIn(direction, <Icon />);
        const drawing = container.innerHTML;
        unmount();
        return drawing;
      });
      expect(new Set(drawings).size, direction).toBe(TAB_ICONS.length);
    }
  });
});

describe('pictogrammes d action', () => {
  it.each(ACTION_ICONS.map((Icon) => [Icon.name, Icon] as const))(
    '%s : un dessin dans chaque direction, rien dans la gazette',
    (_name, Icon) => {
      for (const direction of DESIGN_DIRECTIONS) {
        const { container, unmount } = renderIn(direction, <Icon />);
        const svgs = container.querySelectorAll('svg');
        expect(svgs.length, direction).toBe(DIRECTION_TRAITS[direction].icons === 'aucune' ? 0 : 1);
        unmount();
      }
    },
  );

  it('les bouts et l epaisseur du trait suivent la direction', () => {
    const cap = (direction: DesignDirection) => {
      const { container, unmount } = renderIn(direction, <ShareIcon />);
      const svg = container.querySelector('svg');
      const seen = [svg?.getAttribute('stroke-linecap'), svg?.getAttribute('stroke-width')];
      unmount();
      return seen;
    };
    expect(cap('console')).toEqual(['square', '1.5']);
    expect(cap('carnet')).toEqual(['round', '1.6']);
    expect(cap('lisible')).toEqual(['round', '2.4']);
    expect(cap('ciel')).toEqual(['round', '2']);
  });
});

describe('le favori et les reglages', () => {
  it('le carnet garde ses glyphes de texte, pleins ou vides : aucune image', () => {
    const filled = renderIn('carnet', <FavouriteMark filled />);
    expect(filled.container.textContent).toBe('★');
    expect(filled.container.querySelector('svg')).toBeNull();
    filled.unmount();

    const empty = renderIn('carnet', <FavouriteMark filled={false} />);
    expect(empty.container.textContent).toBe('☆');
    empty.unmount();

    const settings = renderIn('carnet', <SettingsMark />);
    expect(settings.container.textContent).toBe('⚙');
    expect(settings.container.querySelector('svg')).toBeNull();
    settings.unmount();
  });

  it('les autres directions dessinent l etoile, pleine seulement quand le lieu est au carnet', () => {
    for (const direction of ['console', 'ciel', 'lisible'] as const) {
      const filled = renderIn(direction, <FavouriteMark filled />);
      expect(filled.container.querySelectorAll('svg').length, direction).toBe(1);
      expect(filled.container.querySelector('g[fill="currentColor"]'), direction).not.toBeNull();
      filled.unmount();

      const empty = renderIn(direction, <FavouriteMark filled={false} />);
      expect(empty.container.querySelectorAll('svg').length, direction).toBe(1);
      expect(empty.container.querySelector('g[fill="currentColor"]'), direction).toBeNull();
      empty.unmount();

      const settings = renderIn(direction, <SettingsMark />);
      expect(settings.container.querySelectorAll('svg').length, direction).toBe(1);
      expect(settings.container.textContent, direction).toBe('');
      settings.unmount();
    }
  });

  it('la gazette n a ni etoile ni engrenage : ses boutons portent des mots', () => {
    const favourite = renderIn('gazette', <FavouriteMark filled />);
    expect(favourite.container.innerHTML).toBe('');
    favourite.unmount();
    const settings = renderIn('gazette', <SettingsMark />);
    expect(settings.container.innerHTML).toBe('');
    settings.unmount();
  });
});

describe('ActionLabel', () => {
  it('ecrit le nom de l action seulement dans les directions qui le veulent, et le cache aux lecteurs d ecran', () => {
    for (const direction of DESIGN_DIRECTIONS) {
      const { container, unmount } = renderIn(direction, <ActionLabel>Partager</ActionLabel>);
      const label = container.querySelector('[data-part="action-label"]');
      if (DIRECTION_TRAITS[direction].actionLabels) {
        expect(label?.textContent, direction).toBe('Partager');
        // Decoratif : le bouton garde son `aria-label`, qui est son nom.
        expect(label?.getAttribute('aria-hidden'), direction).toBe('true');
      } else {
        expect(label, direction).toBeNull();
        expect(container.innerHTML, direction).toBe('');
      }
      unmount();
    }
  });

  it('une direction sans icone porte des mots : aucun bouton d en-tete ne reste sans rien a lire', () => {
    for (const direction of DESIGN_DIRECTIONS) {
      const traits = DIRECTION_TRAITS[direction];
      if (traits.icons === 'aucune') {
        expect(traits.actionLabels, direction).toBe(true);
      }
    }
  });
});
