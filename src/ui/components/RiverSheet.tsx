import { getRiver } from '../../data/repository';
import type { Place } from '../../domain/types';
import { useDataset } from '../hooks/useDataset';
import { RiverPanel } from './RiverPanel';

interface RiverSheetProps {
  readonly place: Place;
  readonly now: Date;
}

/**
 * Le feuillet « Cours d'eau », qui lit Hub'Eau (stations de mesure et leurs mesures) : monte seulement
 * quand l'utilisateur ouvre le feuillet, donc aucune requete n'est envoyee a ce service tant qu'il ne
 * l'a pas demande. Un feuillet replie puis rouvert relit (la copie de moins de dix minutes est reprise).
 */
export function RiverSheet({ place, now }: RiverSheetProps) {
  const state = useDataset(`river|${place.id}`, () => getRiver(place));
  return <RiverPanel state={state} now={now} />;
}
