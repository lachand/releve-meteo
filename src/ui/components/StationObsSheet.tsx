import type { Place } from '../../domain/types';
import { useDataset } from '../hooks/useDataset';
import type { KeyedStationObsAccess, StationObsAccess } from '../stationObsView';
import { StationObsNoKey, StationObsPanel } from './StationObsPanel';

interface StationObsSheetProps {
  readonly place: Place;
  readonly now: Date;
  readonly access: StationObsAccess;
  readonly onOpenSettings: () => void;
}

/**
 * Le bloc « Mesuré à une station de Météo-France » du feuillet « Sol, neige et eau » : monte seulement quand
 * l'utilisateur ouvre le feuillet, donc aucune requete n'est envoyee a Météo-France tant qu'il ne l'a pas
 * demande, et jamais sans cle. Un feuillet replie puis rouvert relit (la copie de moins d'une demi-heure
 * est reprise). La cle reste dans la fermeture `access.load` : elle n'est ni un nom de jeu ni une propriete.
 */
export function StationObsSheet({ place, now, access, onOpenSettings }: StationObsSheetProps) {
  const keyed = access.kind === 'key' ? access : null;
  const state = useDataset(
    keyed === null ? null : `stationObs|${place.id}|${keyed.fingerprint}`,
    // `keyed` est non nul des que le nom du jeu l'est.
    () => (keyed as KeyedStationObsAccess).load(place),
  );
  if (keyed === null) {
    return <StationObsNoKey onOpenSettings={onOpenSettings} />;
  }
  return (
    <StationObsPanel
      state={state}
      now={now}
      elevation={place.elevation}
      onOpenSettings={onOpenSettings}
    />
  );
}
