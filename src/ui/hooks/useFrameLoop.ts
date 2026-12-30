import { useEffect, useState } from 'react';

/*
 * Boucle d'images d'une carte observee : quelle image est montree, lecture ou pause, et le pas
 * de la lecture. L'image montree est la derniere tant que l'utilisateur n'en a pas choisi une
 * autre : un changement du nombre d'images (autre produit, images ecartees) ne laisse donc
 * jamais un index hors des bornes.
 */

const FRAME_MS = 500;
const LAST_FRAME_PAUSE_MS = 1800;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface FrameLoop {
  /** Position de l'image montree, de 0 (la plus ancienne) a `count - 1` (la plus recente). */
  readonly index: number;
  readonly playing: boolean;
  readonly setPlaying: (playing: boolean) => void;
  /** Choix a la main (curseur) : arrete la lecture et montre cette image. */
  readonly select: (index: number) => void;
  /** Revient a la derniere image, sans toucher a la lecture. */
  readonly showLatest: () => void;
}

/**
 * `count` : nombre d'images. `active` : faux tant que les images ne sont pas toutes arrivees, pour
 * que la lecture ne montre pas des images blanches.
 */
export function useFrameLoop(count: number, active: boolean): FrameLoop {
  // null : la derniere image, quel que soit leur nombre.
  const [chosen, setChosen] = useState<number | null>(null);
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  const last = Math.max(0, count - 1);
  const index = chosen === null ? last : Math.min(chosen, last);

  useEffect(() => {
    if (!playing || !active || count < 2) {
      return;
    }
    const timer = window.setTimeout(
      () => setChosen((index + 1) % count),
      index === last ? LAST_FRAME_PAUSE_MS : FRAME_MS,
    );
    return () => window.clearTimeout(timer);
  }, [playing, active, count, index, last]);

  return {
    index,
    playing,
    setPlaying,
    select: (next) => {
      setPlaying(false);
      setChosen(next);
    },
    showLatest: () => setChosen(null),
  };
}
