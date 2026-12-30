import type L from 'leaflet';
import { useCallback, useEffect, useRef, useState } from 'react';
import { freePlace } from '../../domain/freePoint';
import type { Place } from '../../domain/types';

/** Dite sous la carte quand le point demande n'a pas de prevision a offrir. */
export const OUTSIDE_FRANCE_MESSAGE =
  'Ce point est hors de la France métropolitaine : il n’y a pas de prévision pour lui.';

export interface MapPicker {
  /** Faux sans fonction d'ouverture : la carte reste une carte, sans geste ni bouton en plus. */
  readonly enabled: boolean;
  /**
   * A appeler quand la carte vient d'etre creee : branche le clic droit et l'appui long (l'evenement
   * `contextmenu` de Leaflet, que `TapHold` simule sur Safari mobile) et rend la fonction qui la
   * detache. Identite stable : la carte n'est pas rattachee a chaque rendu. Faute de fonction
   * d'ouverture au moment de l'appel, rien n'est branche.
   */
  readonly attach: (map: L.Map) => () => void;
  /** Le bouton : ouvre le point au centre de la carte (clavier, lecteur d'ecran, ou simple confort). */
  readonly openCenter: () => void;
  /** Phrase a dire quand le dernier point demande est hors de la France metropolitaine ; vide sinon. */
  readonly message: string;
}

/**
 * Ouvrir un lieu depuis un point de la carte (I8) : un appui long ou un clic droit, ou le bouton « au
 * centre de la carte ». La fonction d'ouverture est tenue dans une reference : la changer d'un rendu a
 * l'autre ne rattache pas la carte (l'effet qui la cree ne depend que du lieu).
 */
export function useMapPicker(onOpen: ((place: Place) => void) | undefined): MapPicker {
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  }, [onOpen]);
  const mapRef = useRef<L.Map | null>(null);
  const [message, setMessage] = useState('');

  const open = useCallback((latitude: number, longitude: number) => {
    const place = freePlace(latitude, longitude);
    if (place === null) {
      setMessage(OUTSIDE_FRANCE_MESSAGE);
      return;
    }
    setMessage('');
    onOpenRef.current?.(place);
  }, []);

  const attach = useCallback(
    (map: L.Map) => {
      if (onOpenRef.current === undefined) {
        return () => undefined;
      }
      const onContextMenu = (event: L.LeafletMouseEvent) =>
        open(event.latlng.lat, event.latlng.lng);
      // Le refus parle du point regarde : des que la carte se deplace ou zoome (`movestart` couvre
      // les deux), il ne dit plus rien d'utile et tombe.
      const onMoveStart = () => setMessage('');
      map.on('contextmenu', onContextMenu);
      map.on('movestart', onMoveStart);
      mapRef.current = map;
      return () => {
        map.off('contextmenu', onContextMenu);
        map.off('movestart', onMoveStart);
        // Un nettoyage tardif d'une ancienne carte ne detache pas la nouvelle.
        if (mapRef.current === map) {
          mapRef.current = null;
        }
      };
    },
    [open],
  );

  const openCenter = useCallback(() => {
    const map = mapRef.current;
    if (map === null) {
      return;
    }
    const center = map.getCenter();
    open(center.lat, center.lng);
  }, [open]);

  return { enabled: onOpen !== undefined, attach, openCenter, message };
}
