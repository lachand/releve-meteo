import type { DatasetResult } from '../data/repository';
import type { HttpResult } from '../data/clients/http';
import type { StationObsData } from '../domain/stationObs';
import type { Place } from '../domain/types';

/**
 * Comment le feuillet « Sol, neige et eau » lit la station de Météo-France (K3b). Sans cle, rien n'est
 * demande a Météo-France. Avec une cle, `load` la tient dans sa fermeture : la cle n'entre jamais dans le
 * modele de vue, dans un nom de jeu ni dans un composant. `fingerprint` (une empreinte, pas la cle) identifie
 * le jeu lu : une cle corrigee relit la mesure.
 */
export type StationObsAccess =
  | { readonly kind: 'no-key' }
  | {
      readonly kind: 'key';
      readonly fingerprint: string;
      readonly load: (place: Place) => Promise<HttpResult<DatasetResult<StationObsData>>>;
    };

/** Le nom de l'API a souscrire sur le portail de Météo-France : sa cle se saisit dans son propre champ des Reglages, et a defaut celle du bulletin d'avalanche est essayee. */
export const STATION_OBS_API_NAME = 'Données d’observation';

/** Dit, feuillet replie (et a l'impression), que la station n'est lue qu'a l'ouverture : la page d'accueil n'importe que ceci. */
export const STATION_OBS_CLOSED_NOTE =
  'Ce feuillet lit aussi la station de Météo-France la plus proche, avec votre clé, quand vous l’ouvrez.';

export type KeyedStationObsAccess = Extract<StationObsAccess, { readonly kind: 'key' }>;
