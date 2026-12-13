import { stubApis } from './apiStub';
import { expect, openLyon, test } from './fixtures';

// Service worker bloque : il relaie les tuiles de carte (TILE_HOSTS dans src/pwa/sw.ts) avec ses
// propres requetes, que `page.route` n'intercepte pas. Quand il controle la page, ces requetes
// partent vers le vrai serveur RainViewer, qui repond 404 au chemin factice du bouchon : erreur
// console intermittente (observee en CI sur plusieurs runs). Ce test n'a pas besoin du service worker.
test.use({ serviceWorkers: 'block' });

test('theme sombre : le releve de Lyon s affiche sans erreur console', async ({ page }) => {
  // L emulation doit preceder la navigation : le theme "auto" (par defaut,
  // localStorage vierge dans un nouveau contexte de test) suit uniquement
  // `prefers-color-scheme` (useAppliedTheme.ts, styles/tokens.css).
  await page.emulateMedia({ colorScheme: 'dark' });

  // Message generique que Chromium journalise lui-meme quand une image en
  // cours de reception est coupee (par exemple une tuile de carte dont le
  // conteneur est retire au changement d onglet) : ni un appel console.error
  // de l application, ni signe d une vraie erreur reseau (la requete a bien
  // ete bouchonnee, cf. tests/e2e/tileStub.ts). Exclusion precise, par texte
  // exact, pour continuer a detecter toute autre erreur.
  const BENIGN_CANCELLED_RESOURCE = 'Failed to load resource: net::ERR_FAILED';
  // Le fichier du relais des observations n'est pas publie tant que la branche de donnees n'existe pas :
  // le bouchon repond 404 comme le vrai service, et le navigateur journalise lui-meme ce statut (sans
  // l'adresse dans le texte, d'ou la lecture de l'origine du message). L'application le traite sans
  // bruit : aucune ligne, et le journal des sources l'ecrit. Exclusion par hote, pour ne rien taire d'autre.
  const RELAY_ORIGIN = 'https://raw.githubusercontent.com/';
  const errors: string[] = [];
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      message.text() !== BENIGN_CANCELLED_RESOURCE &&
      !message.location().url.startsWith(RELAY_ORIGIN)
    ) {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(String(error));
  });

  await stubApis(page);
  await openLyon(page);

  // Parcourt chaque onglet : c est la ou les graphiques Chart.js et la
  // carte Leaflet, les plus susceptibles de lire des variables CSS de
  // theme au montage, s initialisent reellement.
  const tabs = page.getByRole('tab');
  const count = await tabs.count();
  for (let i = 0; i < count; i += 1) {
    await tabs.nth(i).click();
    await expect(page.getByRole('tabpanel')).toBeVisible();
    // Laisse chaque onglet finir ses requetes (carte : tuiles OSM et
    // RainViewer) avant de passer au suivant. Sans cette attente, quitter
    // l onglet Radar pendant qu une tuile est en cours de reception coupe
    // la reponse et Chromium journalise "Failed to load resource" meme si
    // la requete etait bien bouchonnee : bruit de navigation, pas une
    // erreur applicative.
    await page.waitForLoadState('networkidle');
  }

  expect(errors).toEqual([]);
});
