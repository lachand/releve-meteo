import type { ReactNode } from 'react';
import { DIRECTION_TRAITS } from './designDirections';
import { useDirection } from './directionContext';

/*
 * Pictogrammes : traits sur grille 24 x 24, jamais seuls (chaque onglet et chaque action garde son nom,
 * visible ou accessible). Une direction visuelle a sa famille d'icones (ui/designDirections.ts) :
 *   fin    traits arrondis (le carnet, le lisible en plus epais) ;
 *   carre  traits a bouts carres et d'autres metaphores, pour la console ;
 *   doux   deux tons, a plat, pour le ciel ;
 *   aucune la gazette : des mots.
 * Les six onglets ont une forme par famille ; les autres pictogrammes (imprimer, partager, coche, image,
 * recherche, favori, reglages) gardent leur forme et suivent l'epaisseur et les bouts de la direction.
 */

interface LineProps {
  readonly children: ReactNode;
  readonly square: boolean;
  readonly stroke: number;
}

function Line({ children, square, stroke }: LineProps) {
  return (
    <svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap={square ? 'square' : 'round'}
      strokeLinejoin={square ? 'miter' : 'round'}
      focusable="false"
    >
      {children}
    </svg>
  );
}

function Soft({ children }: { readonly children: ReactNode }) {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" focusable="false">
      {children}
    </svg>
  );
}

/** Un pictogramme d'onglet : une forme par famille, rien pour la gazette. */
function TabGlyph({
  fin,
  carre,
  doux,
}: {
  readonly fin: ReactNode;
  readonly carre: ReactNode;
  readonly doux: ReactNode;
}) {
  const { icons, stroke } = DIRECTION_TRAITS[useDirection()];
  switch (icons) {
    case 'aucune':
      return null;
    case 'carre':
      return (
        <Line square stroke={stroke}>
          {carre}
        </Line>
      );
    case 'doux':
      return <Soft>{doux}</Soft>;
    case 'glyphe':
    case 'fin':
      return (
        <Line square={false} stroke={stroke}>
          {fin}
        </Line>
      );
  }
}

/** Un pictogramme d'action : une seule forme, les bouts et l'epaisseur suivent la direction. */
function ActionGlyph({
  children,
  filled = false,
}: {
  readonly children: ReactNode;
  readonly filled?: boolean;
}) {
  const { icons, stroke } = DIRECTION_TRAITS[useDirection()];
  if (icons === 'aucune') {
    // La gazette n'a pas d'icones : chaque bouton qui en portait une porte un mot, ecrit ou accessible.
    return null;
  }
  return (
    <Line square={icons === 'carre'} stroke={stroke}>
      {filled ? <g fill="currentColor">{children}</g> : children}
    </Line>
  );
}

const SOFT = { fill: 'currentColor' } as const;
const SOFT_STROKE = {
  stroke: 'currentColor',
  strokeWidth: 2.3,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  fill: 'none',
} as const;

/** Aujourd'hui : un soleil (console : un cadran). */
export function TodayIcon() {
  return (
    <TabGlyph
      fin={
        <>
          <circle cx={12} cy={12} r={4} />
          <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
        </>
      }
      carre={
        <>
          <rect x={4} y={4} width={16} height={16} />
          <path d="M12 4v3M12 17v3M4 12h3M17 12h3M12 12l4-4" />
        </>
      }
      doux={
        <>
          <circle cx={12} cy={12} r={5} {...SOFT} />
          <path
            d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            opacity={0.45}
          />
        </>
      }
    />
  );
}

/** Heure par heure : une horloge (console : un histogramme). */
export function HoursIcon() {
  return (
    <TabGlyph
      fin={
        <>
          <circle cx={12} cy={12} r={8.5} />
          <path d="M12 7v5l3.2 2" />
        </>
      }
      carre={
        <>
          <path d="M4 20V4M4 20h16" />
          <path d="M8 16v-4M12 16V8M16 16v-6" />
        </>
      }
      doux={
        <>
          <circle cx={12} cy={12} r={9.5} {...SOFT} opacity={0.28} />
          <path d="M12 6.5V12l3.8 2.3" {...SOFT_STROKE} />
        </>
      }
    />
  );
}

/** 15 jours : un calendrier (console : une grille). */
export function DaysIcon() {
  return (
    <TabGlyph
      fin={
        <>
          <rect x={4} y={5.5} width={16} height={14.5} rx={1.5} />
          <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
        </>
      }
      carre={<path d="M4 6h16M4 12h16M4 18h16M8 4v16M14 4v16" />}
      doux={
        <>
          <rect x={3} y={4.5} width={18} height={16.5} rx={4} {...SOFT} opacity={0.28} />
          <rect x={3} y={4.5} width={18} height={6} rx={3} {...SOFT} />
          <path
            d="M8 2.5v4M16 2.5v4"
            stroke="currentColor"
            strokeWidth={2.3}
            strokeLinecap="round"
          />
        </>
      }
    />
  );
}

/** Cartes : une epingle (console : un plan plie). */
export function MapIcon() {
  return (
    <TabGlyph
      fin={
        <>
          <path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11z" />
          <circle cx={12} cy={10} r={2.2} />
        </>
      }
      carre={
        <>
          <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
          <path d="M9 4v14M15 6v14" />
        </>
      }
      doux={
        <>
          <path
            d="M12 22s7.5-6.2 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15.8 12 22 12 22z"
            {...SOFT}
            opacity={0.28}
          />
          <circle cx={12} cy={9.5} r={3.4} {...SOFT} />
        </>
      }
    />
  );
}

/** Modeles : des couches superposees (console : des courbes). */
export function ModelsIcon() {
  return (
    <TabGlyph
      fin={
        <>
          <path d="M12 4 3.5 8.5 12 13l8.5-4.5z" />
          <path d="M3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
        </>
      }
      carre={
        <>
          <path d="M3 16l5-5 4 3 6-7 3 2" />
          <path d="M3 20l5-3 4 1 6-4 3 1" />
          <path d="M3 11l5-4 4 2 6-4 3 1" />
        </>
      }
      doux={
        <>
          <path d="M12 3.5 2.5 8.7 12 14l9.5-5.3z" {...SOFT} />
          <path d="M2.5 13l9.5 5.3L21.5 13" {...SOFT_STROKE} opacity={0.45} />
        </>
      }
    />
  );
}

/** Fiabilite : une cible touchee (console : un reticule, ciel : un ecu). */
export function ReliabilityIcon() {
  return (
    <TabGlyph
      fin={
        <>
          <circle cx={12} cy={12} r={8.5} />
          <circle cx={12} cy={12} r={4.5} />
          <circle cx={12} cy={12} r={1} fill="currentColor" />
        </>
      }
      carre={
        <>
          <circle cx={12} cy={12} r={6} />
          <path d="M12 2v6M12 16v6M2 12h6M16 12h6" />
        </>
      }
      doux={
        <>
          <path
            d="M12 2.5l8 3v6.2c0 5-3.4 8.5-8 10.3-4.6-1.8-8-5.3-8-10.3V5.5z"
            {...SOFT}
            opacity={0.28}
          />
          <path d="M8.3 12.2l2.7 2.7 4.8-5.3" {...SOFT_STROKE} />
        </>
      }
    />
  );
}

/** Imprimante : le bouton « Imprimer le relevé » de l'en-tete. */
export function PrintIcon() {
  return (
    <ActionGlyph>
      <path d="M7 9V4h10v5" />
      <rect x="4" y="9" width="16" height="8" rx="1" />
      <path d="M7 14h10v6H7z" />
    </ActionGlyph>
  );
}

/** Trois points relies : le bouton « Copier le lien » de l'en-tete. */
export function ShareIcon() {
  return (
    <ActionGlyph>
      <circle cx={6} cy={12} r={2.5} />
      <circle cx={18} cy={6} r={2.5} />
      <circle cx={18} cy={18} r={2.5} />
      <path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" />
    </ActionGlyph>
  );
}

/** Coche : confirmation d'une copie. */
export function CheckIcon() {
  return (
    <ActionGlyph>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </ActionGlyph>
  );
}

/** Un cadre, un soleil, une colline : le bouton « Enregistrer l'image » du bilan. */
export function ImageIcon() {
  return (
    <ActionGlyph>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <circle cx={9} cy={10} r={1.6} />
      <path d="M4 17.5l5-4.5 3.5 3 3-2.5 4.5 4" />
    </ActionGlyph>
  );
}

/** Loupe : le champ de recherche des directions qui en dessinent une. */
export function SearchIcon() {
  return (
    <ActionGlyph>
      <circle cx={10.5} cy={10.5} r={6} />
      <path d="M15 15l5.5 5.5" />
    </ActionGlyph>
  );
}

const STAR = 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 16.8 6.7 19.6l1.1-5.8L3.5 9.7l5.9-.8z';
const GEAR =
  'M10.3 3h3.4l.5 2.3 1.8.8 2-1.3 2.4 2.4-1.3 2 .8 1.8 2.3.5v3.4l-2.3.5-.8 1.8 1.3 2-2.4 2.4-2-1.3-1.8.8-.5 2.3h-3.4l-.5-2.3-1.8-.8-2 1.3-2.4-2.4 1.3-2-.8-1.8-2.3-.5v-3.4l2.3-.5.8-1.8-1.3-2 2.4-2.4 2 1.3 1.8-.8z';

/**
 * Le bouton « Favori » de l'en-tete : l'etoile du carnet (★ pleine, ☆ vide, en glyphe de texte, comme
 * depuis l'origine), ou une etoile dessinee dans les autres directions, pleine quand le lieu est
 * au carnet. Rien pour la gazette, dont le bouton porte un mot.
 */
export function FavouriteMark({ filled }: { readonly filled: boolean }) {
  const { icons } = DIRECTION_TRAITS[useDirection()];
  if (icons === 'glyphe') {
    return <>{filled ? '★' : '☆'}</>;
  }
  if (icons === 'aucune') {
    return null;
  }
  return (
    <ActionGlyph filled={filled}>
      <path d={STAR} />
    </ActionGlyph>
  );
}

/** Le bouton « Réglages » de l'en-tete : l'engrenage du carnet (⚙), ou un engrenage dessine. */
export function SettingsMark() {
  const { icons } = DIRECTION_TRAITS[useDirection()];
  if (icons === 'glyphe') {
    return <>⚙</>;
  }
  if (icons === 'aucune') {
    return null;
  }
  return (
    <ActionGlyph>
      <circle cx={12} cy={12} r={3.2} />
      <path d={GEAR} />
    </ActionGlyph>
  );
}
