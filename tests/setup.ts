import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { resetMemoryLastPlaceForTests } from '../src/data/cache/lastPlace';
import { resetMemoryWelcomeForTests } from '../src/data/cache/welcomeClosed';
import { resetMassifsForTests } from '../src/data/clients/massifs';
import { resetStationDownloadsForTests } from '../src/data/clients/meteostat';
import { resetVigilanceDocumentForTests } from '../src/data/clients/vigilance';

// Les vues chargees a la demande (React.lazy) peuvent mettre plus d'une
// seconde a apparaitre quand toute la suite tourne en parallele.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  // Un telechargement partage ne doit jamais fuir d'un test a l'autre.
  resetStationDownloadsForTests();
  // Ni le bulletin national de vigilance : un departement ne doit pas lire celui d'un test precedent.
  resetVigilanceDocumentForTests();
  // Ni les contours des massifs : un test hors ligne ne doit pas lire ceux d'un test precedent.
  resetMassifsForTests();
  // Ni le dernier lieu ouvert, ni les preferences : chaque test part d'une application neuve.
  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }
  resetMemoryLastPlaceForTests();
  // Ni les cartes du premier lancement fermees, gardees en memoire quand le stockage est ferme.
  resetMemoryWelcomeForTests();
});
