import { useEffect, useState } from 'react';

function readActive(): boolean {
  return document.visibilityState === 'visible' && navigator.onLine;
}

/**
 * Vrai quand la page est visible et le reseau disponible : le seul moment ou une relecture automatique a un
 * sens (cachee, le navigateur ralentit ses minuteries et l'ecran n'est pas regarde ; hors ligne, la requete
 * echouerait). Suit la visibilite et la connexion.
 */
export function usePageActive(): boolean {
  const [active, setActive] = useState(readActive);
  useEffect(() => {
    const update = () => setActive(readActive());
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return active;
}
