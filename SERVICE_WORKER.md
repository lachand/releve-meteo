# SERVICE_WORKER.md

Spécification normative du service worker. Toute modification de `src/pwa/sw.ts` doit relire ce document.

Le service worker est le composant le plus coûteux à déboguer en production d'une PWA, parce qu'une erreur y persiste sur les appareils des utilisateurs bien après le correctif. Les règles ci-dessous existent pour rendre ce cas impossible.

## 1. Cadre général

- Écrit en TypeScript, compilé par Vite en tant qu'entrée séparée, sortie `sw.js` à la racine du domaine.
- Portée `/`. Le fichier doit être servi depuis la racine, jamais depuis `/assets/`.
- **Pas de Workbox.** La logique est courte et explicite. Une dépendance de plus ici ajoute une couche de comportement implicite exactement là où l'implicite coûte cher.
- Aucun appel à `skipWaiting()` automatique. Voir section 6.
- **Dans l'application Android, ce service worker ne s'inscrit pas** (mesuré sur l'émulateur de la CI le 1er janvier 2027 : « An unknown error occurred when fetching the script », car la `WebView` sert la page par `WebViewAssetLoader` sans `ServiceWorkerClient`). Les tuiles de carte y sont gardées par la page (`PersistentTileLayer`, Cache Storage, mêmes noms de caches et mêmes durées que ci-dessous), qui n'a besoin d'aucun service worker ; ce qui demande un service worker (veille du navigateur, téléchargement à l'avance de « Cartes hors ligne ») est absent de l'application. Voir `WIDGET_ANDROID.md` et `BACKLOG.md`, « Écarts constatés », 2027-01-01.

## 2. Nommage et versionnement des caches

```ts
// Injecte au build par Vite: define: { __BUILD_ID__: JSON.stringify(buildId) }
declare const __BUILD_ID__: string;

const CACHE_PREFIX = 'meteo-fr';

const CACHES = {
  shell:  `${CACHE_PREFIX}-shell-${__BUILD_ID__}`,
  assets: `${CACHE_PREFIX}-assets-${__BUILD_ID__}`,
  tiles:  `${CACHE_PREFIX}-tiles-v1`,   // fond de carte, versionne a la main, survit aux deploiements
  radar:  `${CACHE_PREFIX}-radar-v1`,   // images du radar, idem
} as const;

const ALL_CURRENT = new Set<string>(Object.values(CACHES));
```

`__BUILD_ID__` est un horodatage de build ou un hash de commit. Deux déploiements ne produisent jamais le même identifiant. C'est ce qui garantit qu'un nouveau déploiement invalide bien l'ancien shell.

Les caches `tiles` et `radar` sont délibérément hors du versionnement de build : les tuiles de carte ne changent pas d'un déploiement à l'autre et les re-télécharger serait un gaspillage de bande passante chez l'utilisateur.

**Deux caches de tuiles, pas un** (demande du 29 décembre, « cartes en ligne persistantes »). Avant, le fond de carte (OpenStreetMap) et les images du radar (RainViewer) partageaient `tiles`, plafonné à 300 entrées avec un renouvellement de 15 minutes : le radar, qui change à chaque image, chassait le fond de carte, et une carte regardée la veille n'était plus là. Ils ont maintenant chacun leur politique (`src/pwa/cacheNames.ts`, `src/pwa/tileCache.ts`) :

| Cache | Contenu | Frais pendant | Plafond | Pression de stockage |
|---|---|---|---|---|
| `tiles` | fond de carte, `tile.openstreetmap.org` | **7 jours** | 1 500 tuiles | ramené à 600 |
| `radar` | images du radar, `tilecache.rainviewer.com` | 15 minutes | 300 images | vidé |

Sept jours, parce que la politique d'usage des tuiles d'OpenStreetMap demande de les garder localement selon l'en-tête d'expiration du serveur, sept jours au moins. Le plafond est de la taille de plusieurs semaines de navigation sur les mêmes zones (de l'ordre de vingt à trente mégaoctets), et le plus ancien part le premier.

## 3. Précaches à l'installation

```ts
const PRECACHE_SHELL: readonly string[] = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/fonts/plex-sans-400.woff2',
  '/fonts/plex-sans-600.woff2',
  '/fonts/plex-sans-condensed-600.woff2',
  '/fonts/plex-mono-400.woff2',
  '/fonts/garamond-400-normal.woff2',
  '/fonts/garamond-400-italic.woff2',
  '/fonts/garamond-600-normal.woff2',
  '/data/coastline-fr.json',
  '/data/stations-fr.json',
  '/data/departements-fr.json',
];
```

Les trois fichiers de `/data/` servent hors ligne : trait de côte (classification du terrain), stations d'observation (vérification), contours simplifiés des départements (vigilance Météo-France, publiée par département).

Les bundles JS et CSS hashés sont ajoutés au manifeste de précache par un plugin Vite au build, pas listés à la main.

**Les polices des directions visuelles ne sont pas dans le précache** (DESIGN.md section 10). Le carnet, l'aspect d'origine, emploie les polices ci-dessus ; les quatre autres directions en ajoutent douze fichiers (Playfair Display, Source Serif 4, Nunito, Atkinson Hyperlegible, 232 ko). Les précacher alourdirait chaque installation pour un choix que la plupart des gens ne feront pas. Elles passent par la règle 4 (même origine, `/fonts/`, cache d'abord) : un `@font-face` ne charge un fichier que si un texte en a besoin, donc le premier affichage d'une direction les demande au réseau une fois, puis le service worker les garde. **Limite** : une direction choisie pour la première fois hors ligne s'affiche avec la police de secours de sa pile (`Georgia` ou `system-ui`), jamais avec une page cassée ; les polices arrivent à la première ouverture en ligne. `tests/fonts.test.ts` garantit que chaque fichier cité existe.

```ts
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(CACHES.shell);
      // addAll est atomique: un seul echec annule tout le precache.
      // C'est le comportement voulu, un shell partiel est pire que pas de shell.
      await shell.addAll(PRECACHE_SHELL);
      await shell.addAll(BUILD_MANIFEST_ASSETS);
      // Pas de skipWaiting ici.
    })(),
  );
});
```

## 4. Activation et purge

```ts
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith(CACHE_PREFIX) && !ALL_CURRENT.has(n))
          .map((n) => caches.delete(n)),
      );
      if ('navigationPreload' in self.registration) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })(),
  );
});
```

La purge ne supprime que les caches préfixés `meteo-fr`. Ne jamais itérer et supprimer aveuglément tous les caches du domaine. `radar` figure dans `CACHES` : sans cela, chaque déploiement le supprimerait comme un cache d'une version passée (essai : `service-worker.spec.ts`).

**Migration de l'ancien cache unique.** À l'activation, les images du radar restées dans `tiles` (`dropRadarFromBaseCache`) sont retirées : elles ne serviraient plus jamais (une adresse par image et par instant), et le fond de carte, lui, reste. Idempotent : sans image du radar dans `tiles`, il n'y a rien à faire.

## 5. Table de routage

Le gestionnaire `fetch` applique la première règle qui correspond, dans cet ordre.

| # | Correspondance | Stratégie | Cache | Notes |
|---|---|---|---|---|
| 1 | `request.method !== 'GET'` | passer au réseau, aucune interception | aucun | |
| 2 | `request.mode === 'navigate'` | réseau d'abord, avec `preloadResponse`, repli `/index.html` du shell, puis `/offline.html` | `shell` | |
| 3 | même origine, `/assets/` | cache d'abord | `assets` | fichiers hashés, immuables |
| 4 | même origine, `/fonts/`, `/icons/`, `/data/` | cache d'abord | `shell` | |
| 5 | hôte `api.open-meteo.com` | **aucune interception** | aucun | voir section 7 |
| 6 | hôte `geocoding-api.open-meteo.com` | aucune interception | aucun | |
| 7 | hôte de tuiles carte ou radar | cache d'abord avec expiration | `tiles` (OpenStreetMap) ou `radar` (RainViewer) | 7 jours et 1 500 tuiles pour le fond de carte, 15 minutes et 300 images pour le radar ; copie périmée servie quand le réseau manque ou que le serveur limite ou tombe (429, 5xx) |
| 8 | tout le reste | réseau, sans repli | aucun | |

**Les images d'EUMETView** (`view.eumetsat.int` : éclairs et satellite, J6) sont dans la règle 8, par choix : réseau seulement, sans repli. Chaque adresse porte l'instant demandé et le serveur laisse déjà les images sept jours au navigateur (`cache-control: max-age=604800`) ; en garder une copie ferait entrer des dizaines de ko par image (treize par produit) dans un cache plafonné, au détriment des tuiles du fond de carte, pour montrer hors ligne un nuage de la veille. Hors ligne, la carte du satellite et celle des éclairs disent qu'elles sont indisponibles.

Squelette :

```ts
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(event));
    return;
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/assets/')) {
      event.respondWith(cacheFirst(request, CACHES.assets));
      return;
    }
    if (STATIC_PREFIXES.some((p) => url.pathname.startsWith(p))) {
      event.respondWith(cacheFirst(request, CACHES.shell));
      return;
    }
    return;
  }
  if (API_HOSTS.has(url.hostname)) return;      // laisse passer, cf. section 7
  const tilePolicy = tilePolicyFor(url.hostname);   // fond de carte -> tiles, radar -> radar
  if (tilePolicy !== null) {
    event.respondWith(cacheFirstWithExpiry(request, tilePolicy));
    return;
  }
});
```

`cacheFirstWithExpiry` n'est plus dans `sw.ts` : il vit dans `src/pwa/tileCache.ts`, **le même module que lit la page**. Il horodate chaque copie (`x-meteo-fr-cached-at`), ne garde que ce qui est `ok` **et** une image (une page de portail rendue en 200 resterait sept jours à la place d'une tuile), refuse de perdre une tuile quand le Cache Storage est plein ou refusé (la tuile est rendue quand même), et plafonne le cache par un compte tenu en mémoire (une relecture complète des clés seulement à la première écriture et à chaque plafonnement, qui ramène le cache un dixième sous sa borne).

**La page garde aussi ses tuiles quand le service worker ne tourne pas.** Dans l'application Android (une `WebView`, où il ne tourne pas : voir `WIDGET_ANDROID.md`) et à la première visite, rien ne gardait les tuiles. Le calque du fond de carte (`PersistentTileLayer`, `src/ui/mapBase.ts`) lit alors chaque tuile par `tileCache.ts` dans le **même** `tiles`, avec la même politique et le même horodatage, et la donne à l'image par une adresse `blob:` temporaire. Quand un service worker contrôle la page, c'est le calque ordinaire de Leaflet qui sert (la règle 7 garde déjà tout) ; si le service worker prend la main après le choix du calque, la page continue de lire le cache mais n'y écrit plus (`store: false`) : ses lectures passent par la règle 7, qui écrit déjà.

Navigation :

```ts
async function handleNavigate(event: FetchEvent): Promise<Response> {
  try {
    const preloaded = await event.preloadResponse;
    if (preloaded) return preloaded as Response;
    return await fetch(event.request);
  } catch {
    const shell = await caches.open(CACHES.shell);
    return (
      (await shell.match('/index.html')) ??
      (await shell.match('/offline.html')) ??
      new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain' } })
    );
  }
}
```

## 6. Cycle de mise à jour

Le SW ne se substitue jamais à lui-même sans que l'utilisateur le sache. Une mise à jour silencieuse en cours de consultation peut remplacer le bundle JS pendant qu'un import dynamique est en vol, ce qui produit un écran blanc inexplicable.

Protocole, côté page :

1. `navigator.serviceWorker.register('/sw.js')` au chargement.
2. Écouter `updatefound`, puis l'état `installed` du nouveau worker avec un `controller` déjà présent.
3. Afficher un bandeau discret : « Une nouvelle version est disponible. » avec l'action « Actualiser ».
4. Au clic, envoyer `postMessage({ type: 'SKIP_WAITING' })` au worker en attente.
5. Sur `controllerchange`, recharger la page **une seule fois**, protégé par un drapeau, sinon boucle de rechargement infinie.

```ts
// sw.ts
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});
```

```ts
// install.ts, extrait
let reloading = false;
navigator.serviceWorker.addEventListener('controllerchange', () => {
  if (reloading) return;
  reloading = true;
  window.location.reload();
});
```

Vérification périodique : appeler `registration.update()` au retour au premier plan (`visibilitychange`), au maximum une fois par heure.

## 7. Pourquoi le SW n'intercepte pas les appels d'API

Le cache des prévisions vit dans IndexedDB, géré par `data/cache/`, pas dans le service worker. Ce choix est délibéré.

- Le TTL des prévisions dépend de la logique métier (heure de mise à jour des modèles, `forceRefresh` demandé par l'utilisateur). Cette logique ne doit pas être dupliquée dans le SW.
- L'UI a besoin de savoir si une donnée vient du cache et si elle est périmée, pour afficher l'horodatage. Un cache dans le SW rend cette information invisible depuis la page.
- La déduplication de requêtes concurrentes est déjà faite par `data/queue.ts`.

Hôtes laissés passer (`API_HOSTS` dans `sw.ts`) : les API Open-Meteo, `data.meteostat.net` (relevés de stations), `meteofrance.s3.sbg.io.cloud.ovh.net` (le bucket public où Météo-France dépose ses bulletins de vigilance : la liste d'un jour et le fichier du bulletin), `raw.githubusercontent.com` (le fichier du relais des observations d'aérodromes, renouvelé toutes les demi-heures : un cache du service worker le servirait périmé ; voir ARCHITECTURE.md, §4.9), `api.github.com` (la publication de la dernière APK, lue par l'application Android seulement, §4.13), `public-api.meteofrance.fr` (le bulletin d'avalanche et les observations des stations, lus avec la clé de l'utilisateur dans un en-tête : le service worker n'en garde aucune copie, ni du bulletin ni d'une requête qui porte la clé ; ARCHITECTURE.md, §4.15) et `hubeau.eaufrance.fr` (les stations de mesure des cours d'eau, lues sans clé à l'ouverture du feuillet : une hauteur d'eau périmée servie sans le dire serait pire qu'une absence ; ARCHITECTURE.md, §4.25). Tout nouvel hôte de données s'y ajoute.

Conséquence à assumer : hors ligne, ce n'est pas le SW qui sert la prévision, c'est le repository depuis IndexedDB. Le SW ne garantit que le chargement de l'application elle-même. Cette séparation doit rester nette, et l'agent ne doit pas « améliorer » le SW en y ajoutant un cache d'API.

## 8. Gestion du quota de stockage

```ts
export async function ensureStorageHeadroom(): Promise<void> {
  if (!navigator.storage?.estimate) return;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  if (quota > 0 && usage / quota > 0.8) {
    await trimTileCaches();          // radar vide, fond de carte ramene a 600 tuiles
    await pruneExpiredForecasts();   // IndexedDB
  }
}
```

Appelé au démarrage de l'application et après chaque écriture importante.

**Purge voulue par l'utilisateur** (Réglages, « Purger les données locales ») : `clearTileCache()` (`src/pwa/storage.ts`) supprime les deux caches de tuiles (`tiles` et `radar`), qui disent quelles zones ont été regardées, et eux seuls ; le refus de l'un n'empêche pas l'effacement de l'autre. Le cache du shell reste : ce sont les fichiers du site, rien de personnel, et sans lui la page ne démarrerait plus hors ligne. Le service worker (ou la page, quand il ne tourne pas) recrée le cache de tuiles à la prochaine tuile.

Persistance : demander `navigator.storage.persist()` une seule fois, après que l'utilisateur a enregistré son premier favori. Demander à froid au premier chargement est refusé par la plupart des navigateurs et gaspille l'unique occasion.

## 9. Notifications, amélioration progressive

Les notifications sont une **amélioration progressive**, jamais une promesse de l'interface tant que le support n'est pas vérifié.

Sans serveur, Web Push est exclu. La seule voie est la **veille en arrière-plan** par Periodic Background Sync : le navigateur réveille le service worker de temps en temps, à un rythme qu'il choisit.

```ts
// src/pwa/backgroundWatch.ts (page)
export type WatchStatus = 'unsupported' | 'blocked' | 'needs-install' | 'off' | 'on';
export function readWatchStatus(): Promise<WatchStatus>;
export function enableWatch(): Promise<WatchStatus>;   // permission, puis periodicSync.register
export function disableWatch(): Promise<WatchStatus>;
```

- `unsupported` : pas de `periodicSync` sur l'enregistrement (Firefox, Safari, iOS). Les alertes sont évaluées à l'ouverture, et les Réglages le disent.
- `blocked` : notifications refusées pour le site.
- `needs-install` : Chromium n'accorde `periodic-background-sync` qu'à une application installée.
- `off`, `on` : la veille peut être activée, ou l'est ; les Réglages donnent l'heure de la dernière veille.

Le texte de l'interface reflète le mode réel et ne promet jamais de temps réel : le navigateur choisit le moment, souvent quelques fois par jour au plus, jamais sans réseau.

Fonctionnement :

1. La page recopie dans IndexedDB (`datasets`, clé `watch.v1|all`, `src/data/cache/watchStore.ts`) les lieux veillés : favoris et lieux portant une règle active, avec les intrants de leur cascade (terrain, vérification en cache, choix manuel), que le service worker ne peut pas recalculer seul (les préférences vivent en `localStorage`).
2. Sur `periodicsync` (étiquette `releve-veille`), le service worker commence par **actualiser la prévision des lieux veillés** (voir « Actualisation automatique » ci-dessous), puis lit la prévision de chaque lieu à alertes à travers le cache de la page (`src/data/forecastRepository.ts` : dix jours et un jour passé, comme la page, donc la copie que l'actualisation vient de ranger), recalcule la même cascade que la page (`src/ui/cascadeView.ts`, pur), évalue les règles (`domain/alerts.ts`) et lit la vigilance du département (orange et rouge seulement).
3. Chaque notification a une clé (règle et première heure franchie, ou phénomène, niveau et début de vigilance) ; une clé déjà notifiée, ou déjà montrée dans la page, n'est pas renotifiée. Les clés sont oubliées après 96 h.
4. Le titre nomme le lieu et la règle ; le corps nomme le modèle de la valeur (« selon AROME ») ou le bulletin Météo-France : la provenance survit à la notification.

```ts
self.addEventListener('periodicsync', (event) => { /* tag releve-veille : runWatch() */ });
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Ouvre ou ramène au premier plan le relevé du lieu (chemin de même origine seulement).
});
```

### Actualisation automatique de la prévision (K13)

Le réglage « Actualisation automatique » des Réglages (`Preferences.refresh.hours`, dans la sauvegarde) vaut **1 heure** (par défaut), **2 heures** ou **jamais**. Il gouverne trois contextes, que la page recopie dans IndexedDB (`datasets`, clé `refresh.v1|state`, `src/data/cache/refreshStore.ts`) pour ceux qui tournent sans elle :

- **Écran ouvert** (`ui/hooks/useForecast.ts`) : la prévision du lieu affiché est relue à l'échéance (`domain/refresh.ts`, `nextRefreshAt` : la lecture affichée plus le rythme), seulement quand la page est visible et le réseau disponible (`usePageActive`) ; jamais de retour à un écran de chargement. Une relecture qui échoue **laisse l'écran tel qu'il est**, daté, sans bandeau « hors ligne » (la copie périmée que le dépôt rend à sa place n'est pas une lecture), et la suivante attend 15 minutes, ou ce que le service demande après un 429 (de 15 minutes à 6 heures). Un lieu jamais lu qui échoue est retenté de même.
- **Service worker** (`src/pwa/refreshRun.ts`, appelé en tête de `runWatch`) : la prévision de chaque lieu veillé (favoris d'abord, puis lieux à alerte, **cinq au plus**) est relue **en forçant** la requête, au pas où le navigateur réveille la veille, puis rangée dans le cache de la page ; les instantanés et les notifications qui suivent lisent cette même copie, sans seconde requête. Elle s'arrête à la **première limite d'appels ou au premier échec de réseau** (les lieux suivants échoueraient de même : jamais de rafale hors ligne), et note son passage (`last` : instant, source, lieux essayés, lieux relus, limite d'appels). Réglage sur « jamais » : elle ne fait rien et n'écrit rien ; la veille garde ses lectures ordinaires, par le cache.
- **Widgets Android** (`src/widget/run.ts`) : chaque calcul relit la prévision de ses lieux en forçant (c'est un relevé frais, daté comme tel) et note son passage avec la source `android`. L'application planifie son travail périodique sur le rythme voulu, ou l'annule (`android/.../RefreshPolicy.kt`, `WidgetScheduler`).

**Ce que chaque plateforme tient, dit à l'écran, jamais promis plus haut** : Android, `WorkManager` ne descend pas sous 15 minutes, choisit le moment (économie d'énergie, Doze) et n'exécute rien sans réseau (contrainte `CONNECTED`) ; Chromium installé, la synchronisation périodique est accordée à un rythme que le navigateur choisit, souvent 12 heures ou plus, quelle que soit la demande (`minInterval` suit le réglage, via `rescheduleWatch`, **seulement quand le réglage change** : s'inscrire de nouveau à chaque ouverture pourrait repousser le prochain réveil) ; Firefox, Safari et iOS : rien application fermée, et les Réglages le disent.

**Écarts consignés** (BACKLOG.md, Écarts constatés) : les lieux récemment ouverts ne sont pas actualisés en arrière-plan (leur liste vit dans `localStorage`, que ni le service worker ni la page sans interface des widgets ne lisent, et les mettre dans la veille leur ferait notifier) ; la veille et les widgets lisent désormais la prévision de la page (dix jours) à la place de leur ancienne requête de quatre jours.

Un message `RELEVE_VEILLE` de la page lance une veille immédiate (après activation, une fois les lieux recopiés) ; le service worker répond `RELEVE_VEILLE_FAITE` aux pages ouvertes, qui relisent l'heure de la dernière veille.

## 10. Manifeste

`public/manifest.webmanifest` :

```json
{
  "name": "Releve, prevision multi-modeles",
  "short_name": "Releve",
  "description": "Previsions pour la France metropolitaine, avec le modele et la confiance affiches.",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait-primary",
  "background_color": "#E9EDEA",
  "theme_color": "#16232B",
  "lang": "fr",
  "dir": "ltr",
  "categories": ["weather", "utilities"],
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "shortcuts": [
    { "name": "Ma position", "url": "/?geo=1" },
    { "name": "Comparer les modeles", "url": "/?view=compare" }
  ]
}
```

`background_color` doit correspondre exactement à `--papier` en mode clair, sinon un flash apparaît au lancement.

## 11. Développement local

- Le SW est désactivé en mode `dev` (`import.meta.env.DEV`), sauf si `VITE_SW=1`. Un SW actif en développement masque les modifications et fait perdre un temps considérable.
- Une commande `npm run sw:reset` désenregistre le SW et vide tous les caches préfixés.
- Documenter dans le README : en cas de comportement inexplicable, « Application » puis « Unregister » dans les outils de développement avant toute autre investigation.

## 12. Pièges à éviter, explicitement

1. Ne pas mettre en cache les réponses opaques (`response.type === 'opaque'`) sans plafond : elles comptent pour plusieurs mégaoctets dans le quota quelle que soit leur taille réelle.
2. Ne jamais mettre en cache une réponse dont `response.ok` est faux.
3. Toujours `response.clone()` avant `cache.put()`, un flux ne se lit qu'une fois.
4. Ne pas appeler `event.respondWith()` de façon conditionnelle après un `await` : la décision d'intercepter doit être synchrone.
5. Ne pas intercepter les requêtes `chrome-extension:` ni les schémas non `http`.
6. Ne pas supposer que `caches.match()` retourne rapidement, c'est asynchrone et peut être lent sur un stockage saturé.
7. Ne pas versionner les caches de tuiles sur le build, cela vide la carte à chaque déploiement.
8. Ne pas ranger le radar et le fond de carte dans le même cache : le radar change à chaque image et chasse le fond de carte.
9. Ne pas faire écrire deux fois la même tuile par la page et par le service worker : la page n'écrit pas quand un service worker la contrôle (`store: false`).

## 13. Vérifications avant mise en production

- [ ] Deux déploiements successifs, l'ancien cache est bien purgé, aucun asset orphelin.
- [ ] Le bandeau de mise à jour apparaît, le rechargement se fait une seule fois.
- [ ] Mode avion : l'application se lance, affiche le contenu et l'horodatage.
- [ ] Premier chargement hors ligne d'un appareil neuf : `offline.html` s'affiche correctement.
- [ ] Lighthouse déclare l'application installable.
- [ ] Purge de stockage sous quota saturé, testée manuellement.
- [ ] Sur iOS, la section d'alertes affiche bien le mode « à l'ouverture » et non une promesse de notification.
