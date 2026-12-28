# TESTING.md

## 1. Outillage et seuils

| Niveau | Outil | Emplacement |
|---|---|---|
| Unitaire | Vitest | `src/**/*.test.ts`, colocalisé |
| Intégration données | Vitest + MSW | `src/data/**/*.test.ts` |
| Composants | Vitest + Testing Library | `src/ui/**/*.test.tsx` |
| End-to-end | Playwright | `tests/e2e/` |
| Visuel | Playwright screenshots (étiquette `@visual`) | `tests/e2e/visual.spec.ts`, `tests/e2e/quick.spec.ts` |
| Performance | Lighthouse CI | configuration à la racine |

Seuils bloquants :

```
src/domain/**     100 % branches, 100 % lignes
src/data/**        90 % branches
global             80 % lignes
```

`src/ui/` n'a pas de seuil chiffré. On y teste des comportements, pas des lignes. Poursuivre un pourcentage sur du rendu produit des tests qui vérifient que le code fait ce qu'il fait.

## 2. Tests unitaires du domaine

Ces tests s'exécutent sans DOM, sans réseau, sans horloge système. Le temps est toujours injecté.

### 2.1 `modelCascade`

| Cas | Attendu |
|---|---|
| échéance 0 h, tous modèles | `arome` |
| échéance 36 h exactement | `arome` (borne incluse) |
| échéance 36,01 h | `arpege` |
| échéance 96 h exactement | `arpege` |
| échéance 96,01 h | `icon_eu` |
| échéance 168 h exactement | `icon_eu` |
| échéance 168,01 h | `null` |
| échéance 12 h, AROME absent | `arpege`, jamais un modèle plus fin |
| échéance 12 h, seul GFS disponible | `gfs` |
| liste `available` vide | `null`, aucune exception |
| échéance négative (donnée passée) | `null` |
| `buildCascade` sur 168 points | segments contigus, sans chevauchement, ordonnés |
| `buildCascade`, AROME absent | un seul segment ARPEGE, pas de segment vide |
| `transitionIndices` | exactement 2 transitions sur une cascade complète |
| `blendByCascade` | chaque point porte le `model` du segment correspondant |

### 2.2 `terrain`

| Cas | Attendu |
|---|---|
| altitude 950 m, loin de la côte | `mountain` |
| altitude 900 m exactement | `plateau`, pas `mountain` |
| altitude 301 m | `plateau` |
| altitude 300 m exactement | `plain` |
| distance côte 9,9 km, altitude 1200 m | `coastal`, la règle littoral prime |
| distance côte 10 km exactement | pas `coastal` |
| Val de Virieu (45.49, 5.47, 468 m) | `plateau` |
| Golfe du Morbihan (47.57, -2.80, 5 m) | `coastal` |
| Chamonix (45.92, 6.87, 1035 m) | `mountain` |
| Beauce (48.20, 1.70, 140 m) | `plain` |
| coordonnées à Bruxelles | `isWithinMetropolitanFrance` faux |
| coordonnées en Corse | `isWithinMetropolitanFrance` vrai |
| coordonnées en Guadeloupe | faux, hors périmètre |

`distanceToCoastKm` : vérifier sur trois points de référence avec une tolérance de 3 km, cohérente avec l'échantillonnage du littoral.

### 2.3 `confidence`

| Cas | Attendu |
|---|---|
| écart température 1,4 °C | `high` |
| écart 1,5 °C exactement | `medium` |
| écart 3,5 °C exactement | `medium` |
| écart 3,6 °C | `low` |
| température `high`, vent `low` | verdict global `low` |
| température `high`, vent `high` | verdict global `high` |
| un seul modèle a une valeur | `unavailable` |
| zéro modèle a une valeur | `unavailable`, aucune exception |
| terrain `coastal`, vent `high` | vent dégradé en `medium` |
| terrain `coastal`, température `high` | température inchangée |
| terrain `mountain` | température et précipitations dégradées, vent inchangé |
| pénalité appliquée à un niveau `low` | reste `low`, ne devient pas `unavailable` |
| tous les modèles à 0 mm de pluie | `spread` égal à 0, verdict `high`, pas de `NaN` |
| moyenne de précipitations nulle | pas de division par zéro |
| `drivers` | contient exactement les variables au niveau minimum |
| `spreadBand` avec un modèle à `null` | `min` et `max` calculés sur les modèles restants |
| `spreadBand`, tous à `null` | `{ min: null, max: null }` |

### 2.4 `reliability`

| Cas | Attendu |
|---|---|
| 9 échantillons | `status: 'collecting'`, `mae: null` |
| 10 échantillons | `status: 'ready'`, `mae` calculé |
| jeu connu, erreurs +2, -2, +2, -2 | `mae` 2, `bias` 0 |
| jeu connu, erreurs +2, +2, +2 | `mae` 2, `bias` +2 |
| prévision archivée sans réalisé | ignorée, `sampleCount` inchangé |
| réalisé sans prévision archivée | ignoré |
| entrée de 91 jours | purgée |
| entrée de 89 jours | conservée |
| archive vide | score `collecting`, aucune exception |

### 2.5 `derived`

| Cas | Attendu |
|---|---|
| point de rosée à 20 °C et 50 % HR | 9,3 °C, tolérance 0,1 |
| point de rosée à 0 °C et 100 % HR | 0 °C |
| `frostRisk(-1)` | `likely` |
| `frostRisk(0)` | `likely` |
| `frostRisk(1.9)` | `possible` |
| `frostRisk(2.1)` | `none` |
| `frostRisk(null)` | `none` |
| écart T et Td de 0,5 °C, vent 4 km/h | `fogRisk` `likely` |
| écart 0,5 °C, vent 20 km/h | `none` |
| `rollingSum([1, null, 2], 3)` | somme 3, le `null` ignoré et non compté comme 0 |
| `rollingSum` avec fenêtre entièrement `null` | `null`, pas 0 |
| `solarYieldKwh` sur une journée type, 3 kWc | ordre de grandeur cohérent, non nul |
| `solarYieldKwh` avec radiation entièrement `null` | 0, aucune exception |

### 2.6 `time`

| Cas | Attendu |
|---|---|
| `hoursBetween` sur 24 h ordinaires | 24 |
| `hoursBetween` traversant le passage à l'heure d'été (dernier dimanche de mars) | 23 |
| traversant le passage à l'heure d'hiver (dernier dimanche d'octobre) | 25 |
| `indexOfNow` sur timeline dont tous les points sont passés | -1 |
| `indexOfNow` sur `now` exactement égal à un point | l'index de ce point |
| `hasDstTransition` sur une série de mars traversant le changement | vrai |
| `hasDstTransition` sur une série d'août | faux |

Le changement d'heure est la première cause de décalage d'une heure sur les axes de graphiques. Ces tests ne sont pas optionnels.

## 3. Tests d'intégration de la couche données

Avec MSW, aucun appel réseau réel.

### 3.1 Mapper Open-Meteo

| Cas | Attendu |
|---|---|
| réponse nominale 4 modèles | 4 séries, timeline commune, longueurs identiques |
| clé de variable suffixée | `temperature_2m_meteofrance_arome_france_hd` correctement résolue |
| AROME s'arrête à 36 h | points suivants à `value: null`, série de même longueur que la timeline |
| **`null` dans les précipitations** | reste `null`, jamais converti en 0 |
| modèle demandé absent du payload | bundle construit sans lui, `missingModels` le liste |
| payload sans bloc `hourly` | `HttpFailure` de type `malformed` |
| payload avec des longueurs de tableaux incohérentes | `malformed`, pas de bundle partiel silencieux |
| `past_days` renseigné | points passés marqués `provenance: 'estimated'` |
| points futurs | `provenance: 'forecast'` |
| `utc_offset_seconds` changeant en cours de série | timeline correcte, aucun point dupliqué ou perdu |

### 3.2 Client HTTP

| Cas | Attendu |
|---|---|
| HTTP 200 | `{ ok: true }` |
| HTTP 429 avec `Retry-After` | `rate_limited` avec `retryAfterMs` lu de l'en-tête |
| HTTP 429 sans en-tête | `rate_limited` avec un défaut |
| HTTP 500 | `server_error`, après épuisement des tentatives |
| HTTP 500 puis 200 | succès, une seule tentative supplémentaire consommée |
| échec réseau | `network` |
| dépassement du délai | `timeout` |
| `AbortSignal` déclenché | `aborted`, pas de nouvelle tentative |
| JSON invalide | `malformed` |
| backoff | délais croissants, jitter présent, vérifié avec horloge simulée |

### 3.3 Cache et file

| Cas | Attendu |
|---|---|
| deuxième appel dans le TTL | zéro requête réseau |
| appel après expiration du TTL | une requête |
| `forceRefresh` | requête même si le cache est valide |
| deux appels concurrents même clé | une seule requête, deux résolutions |
| deux appels concurrents clés différentes | deux requêtes |
| plafond de tâches en vol (`createLimiter`, J4) | au plus `limite` tâches à la fois, les autres en file dans l'ordre d'arrivée ; la place est rendue avant que l'appelant ne reprenne la main ; une tâche qui rejette ou lève sans promesse ne retient pas sa place et n'empêche pas les autres ; une limite inférieure à 1 ou non finie vaut 1 (jamais de blocage) ; vérifié **rouge sans le code** |
| hors ligne avec cache expiré | données servies, `stale: true` |
| hors ligne sans cache | `HttpFailure` |
| `indexedDB` indisponible | repli mémoire, application fonctionnelle |
| migration de version 1 vers 2 | données conservées, aucune perte d'archive |
| préférences JSON corrompues | défauts retournés, aucune exception |
| préférences de version inconnue | défauts retournés |

### 3.4 Attribution de provenance

Un test dédié parcourt un bundle complet et vérifie qu'**aucune** `Measure` n'a une provenance absente ou incohérente avec sa position temporelle. C'est une garantie transverse, pas un détail de mapping.

## 4. Tests de composants

| Composant | Vérifications |
|---|---|
| Timeline | badge du modèle correct par tranche, marqueur de transition au bon index |
| Timeline | texture du trait conforme au niveau de confiance |
| Bande d'incertitude | s'élargit quand la dispersion augmente, absente si un seul modèle |
| Bandeau périmé | affiche l'horodatage, le contenu n'est pas grisé |
| Provenance | pastille pleine pour `observed`, creuse pour `estimated`, absente pour `forecast` |
| Fiabilité | affiche « en collecte » sous 10 échantillons |
| Favoris | réordonnancement persisté |
| Mode comparaison | 4 courbes, légende cohérente avec la convention de ce mode |
| Alertes | affiche « à l'ouverture » quand le support est `foreground-only` |
| Tous | quatre états `loading`, `ready`, `empty`, `error` rendus |
| Tous | navigation clavier complète, focus visible |
| Tous | `prefers-reduced-motion` supprime les transitions |
| Graphiques | table de données équivalente présente pour les lecteurs d'écran |
| Fiabilité, coup d'œil (I5) | cinq lignes dans l'ordre ; une ligne sans donnée dit son état en mots (« En collecte », « Indisponible ») ; aucune alerte, aucune région vivante, aucune note globale ; chaque « Voir le détail » demande son feuillet ; le bilan n'est proposé qu'avec une ligne qui dit quelque chose |
| Feuillet repliable (I5) | s'ouvre quand un lien le demande (sans rien retenir), y compris monté après la demande ; la demande ne sert qu'une fois et se périme ; défilement sans animation si l'on réduit les animations |
| Sommaire (I5) | navigation nommée, fermée d'office, un bouton par feuillet, qui referme la liste |
| Bilan en image (I5) | mise en page pure (`bilanLayout`), testée avec une fausse mesure : retour à la ligne aux seules espaces ordinaires (« 26 °C » reste entier), mot trop large coupé après « & », « / », « ? » ou « = » puis entre deux caractères, hauteur égale au contenu, tout dans les marges ; rendu (`bilanImage`), testé avec un faux canevas : papier d'abord, filets avant le texte, chaque ligne à sa place dans sa police et son encre, dimensions fixées avant le dessin, échec dit quand le canevas manque ; couleurs et polices relues dans `tokens.css` (elles ne dérivent pas) ; remise : partage de fichier quand `canShare` le permet, sinon téléchargement, partage fermé = rien, partage refusé = téléchargement ; mêmes lignes que le texte partagé |
| Fichiers dans l'application Android (I9) | pont `ReleveAndroid.shareFile` (`pwa/androidFiles`) : absent hors de l'application, absent d'une version qui ne l'a pas, nom, type, contenu en base 64 octet pour octet (la signature PNG, pas du texte), titre, appel en méthode de l'objet, réponse fausse ou vide = non, pont qui échoue ou fichier illisible = non sans erreur ; ordre de remise de l'image (application, puis partage du navigateur, puis téléchargement) et message qui dit « Choisissez où envoyer l'image. » sans prétendre qu'elle est partie ; export de la sauvegarde par le pont, avec repli sur le téléchargement ; Kotlin en JVM (`SharedFilesTest`) : nom sans dossier ni caractère douteux ni nom caché, type déclaré, décodage, limite de 12 Mo à l'octet près ; sur l'émulateur (`StagedFileTest`) : fichier rangé dans le cache sous un nom sûr, cinq gardés au plus, adresse du `FileProvider` lisible, feuille de partage avec type et droit de lecture ; e2e (`android-files.spec.ts`, pont simulé par la page, image sous Chromium seulement) : l'image du bilan (PNG de 1 080 px, nom du lieu et du jour) et la sauvegarde (JSON, favori, sans clé d'API) arrivent au pont, rien n'est téléchargé, et la page ne dit ni « enregistrée » ni « partagée » |
| Heures proposées (I6) | 8 h, 14 h et 20 h après l'heure courante, dans les 72 h, jamais au-delà de la dernière heure que la cascade couvre ; une heure répétée (changement d'heure d'automne) n'est proposée qu'une fois, une heure absente (printemps) n'est pas inventée ; « demain » est un jour civil, pas 24 h plus tard (`domain/whenPicks.ts`, `calendarDaysBetween`, fixtures `dst-*`) |
| « Quand ? », réponse (I6) | la phrase du bulletin à l'heure choisie, avec le modèle nommé et l'écart des autres ; la bascule de modèle depuis maintenant dite avec sa raison, et seulement quand le modèle diffère ; aucun modèle à cette heure, ou pas de température : « pas de prévision », sans valeur ; pluie de l'ensemble chiffrée, jamais « 0 % » par défaut (« pas de scénario d'ensemble » quand il n'y en a pas) ; NBSP avant les deux-points |
| « Quand ? », commandes (I6) | une pastille choisie à la fois (`aria-pressed`), la première d'office ; une pastille répond tout de suite, le curseur après 400 ms sans mouvement (une annonce par choix) ; `aria-valuetext` dit l'heure en mots et la distance ; l'heure choisie survit au renouvellement des données et se replie sur la première pastille si elle sort de la fenêtre ; la feuille disparaît quand aucune heure future n'est couverte |
| Observation rapide, jugement (I7) | seuils nommés (`QUICK_OBSERVATIONS`) : pluie dès 0,1 mm, brouillard sous 1 000 m ou code 45 ou 48, neige dès 0,1 cm ou code 71 à 77, 85 ou 86, juste au seuil et juste en dessous ; pour « sec », voir de la pluie est faux ; **une valeur absente est « non noté », jamais « sec » ni « faux »** (`modelSaid` `unknown`, `verdictOf` `not_noted`) ; brouillard et neige lisent deux valeurs (visibilité ou code 45 et 48 ; chute ou code 71 à 77, 85 et 86) : l'une des deux suffit à dire oui, ou à dire non quand elle ne montre rien, et sans aucune des deux on ne sait pas ; pluie et « sec » ne lisent que le cumul de l'heure, jamais le code météo |
| Observation rapide, prise (I7) | `makeObservation` fige les valeurs de chaque modèle à l'heure de « Maintenant » dans l'ordre du catalogue, valeurs absentes gardées `null` ; rien sans heure courante ni modèle (`null`) ; `id` = lieu et heure ; une observation par lieu et par heure (`upsertObservation` remplace), la plus récente en tête, 400 au plus ; `isQuickObservation` refuse tout enregistrement abîmé (nature inconnue, heure mal écrite, instantané qui n'est pas un objet, champ manquant) |
| Observation rapide, bilan (I7) | `summarizeObservations` : total par lieu et par nature ; « n sur 8 » avant toute conclusion ; un modèle n'est classé qu'avec 8 observations comparables (`ranked`), une valeur « non notée » n'en est pas une ; classement par part juste, puis échantillon, puis ordre du catalogue ; égalités dites ; observations d'un autre lieu ignorées |
| Observation rapide, mots (I7) | `quickObservationPresentation` : « de la pluie (0,8 mm) », « pas de pluie (0,05 mm) » (deux décimales sous 1 mm : le seuil de 0,1 mm reste lisible), « non noté » sans chiffre ; confirmation « Noté : il pleut. Ce que les modèles prévoyaient pour 16h : … » ; « k sur n » ou un tiret ; phrases de bilan (aucune, « n sur 8 », meneur, égalité, personne de comparable) ; NBSP avant les deux-points |
| Observation rapide, commandes et section (I7) | quatre boutons dans un groupe nommé ; un geste enregistre et dit, « Annuler » retire et n'existe qu'après un geste ; un seul `status`, toujours dans le document ; le geste suivant dans la même heure remplace ; rien sans heure courante ; section de Fiabilité : tableau en `th scope`, légende de provenance, explication de « Non noté », liste nommée, « Supprimer » nommé par son heure |
| Observation rapide, sauvegarde (I7) | `quickObservations` optionnel dans le fichier (un fichier d'avant se lit sans rien écarter) ; enregistrements abîmés comptés dans `dropped` ; à la restauration, **réunion avec celles de l'appareil, qui l'emporte heure par heure** (`mergeObservations`), jamais un remplacement ; `BackupPanel` annonce les observations contenues et la réunion ; hook à identité stable (`useMemo`) : un rendu de plus ne relit rien |
| Lieu libre, domaine (I8) | `freePlace` : un point de Lyon arrondi au centième de degré, nommé « Point 45,76° N, 4,84° E » (virgule, N ou S, E ou O), identifiant à quatre décimales (celui des liens partagés), altitude 0 et ni département ni alias ; un zéro n'est jamais négatif (−0,004 donne 0) ; hors de la France métropolitaine, ou arrondi hors de France, `null` ; coordonnées non numériques `null` ; `wrapLongitude` rend 4,84 tel quel (une formule sans condition y ajoutait une erreur d'arrondi) et ramène 364,84 dans [-180, 180[ ; 100 % de couverture |
| Lieu libre, geste et bouton (I8) | `useMapPicker` : écoute `contextmenu` (clic droit et appui long) et se détache avec la carte ; ouvre le point touché, arrondi et sans altitude ; la phrase de refus hors de la France métropolitaine, effacée par le point suivant **et dès que la carte bouge** (`movestart`) ; le bouton lit le centre de la carte ; sans carte attachée ou détruite, il ne fait rien ; la dernière fonction reçue est appelée sans rattacher la carte (`attach` à identité stable) ; sans fonction d'ouverture, rien n'est écouté. `MapPickerBar` : bouton nommé par sa carte, phrase d'aide aux trois gestes, zone de statut toujours dans le document ; `MapFrame` : réticule décoratif seulement quand le choix de point est actif |
| Lieu libre, cartes et titre (I8) | `RadarMap` et `ForecastMap` : sans fonction d'ouverture (la carte du désaccord), ni bouton ni réticule ; le bouton ouvre le point au centre de la carte, sans altitude ; `contextmenu` ouvre le point touché ; un centre hors de la France métropolitaine est dit et rien n'est ouvert. `App` : le titre du lieu nomme le point et prend le focus, le point est retenu comme dernier lieu, la carte radar est relue sur le nouveau lieu et l'altitude (161 m) vient de la prévision |
| Altitude d'un lieu ouvert sans altitude (I8) | `App` : l'étoile enregistre l'altitude lue dans la prévision, pas le 0 d'un lieu ouvert sans altitude (**0 reçu, 161 attendu avant le correctif**) ; les normales climatiques se demandent à cette altitude, une seule requête (`0` reçu avant) ; `getClimate` : la clé du cache porte l'altitude, un même lieu à 0 m puis à 161 m demande deux fois (une seule avant) |
| Lieux récents, domaine (J1) | `pushRecentPlace` : le lieu ouvert en tête, sans doublon (rouvert, il remonte avec sa version la plus récente), dix gardés, la liste reçue jamais modifiée ; `recentPlacesToShow` : ni favori ni lieu ouvert, cinq au plus, les favoris ne prennent pas la place des autres |
| Lieux récents, stockage et crochet (J1) | clé à part, intacte pour les préférences ; une entrée mal formée est écartée seule, un doublon aussi, le plafond se relit ; repli en mémoire quand le stockage refuse l'écriture ; `useRecentPlaces` retient le lieu ouvert et **le compare par valeur** (un appelant qui refait l'objet à chaque rendu ne boucle pas : la première version du crochet bouclait sous ce test), vider ne remet pas le lieu ouvert |
| Lieux récents, recherche (J1) | `PlaceSearch` : rien sans focus, la liste au focus, un choix la ferme, la saisie la remplace par les résultats, la sortie du focus la ferme, Tab y mène et Entrée ouvre, « Effacer cette liste » seulement si l'appelant sait le faire ; `tests/e2e/recent-places.spec.ts` : quatre parcours (rouvrir, effacer et recharger, un favori ne se propose pas, clavier) et un contrôle axe et de 44 px en clair et en sombre |
| Purge et dernier lieu (J1) | `purgeLocalData` efface aussi le dernier lieu et les lieux récents (**le dernier lieu était encore lu après la purge avant le correctif**) ; `clearLastPlace` vide aussi la copie en mémoire quand le stockage est fermé |
| Désaccord, domaine (J2) | `divergenceOutlook` : la fenêtre (24 h depuis maintenant, bornée par la série, « maintenant » avant la série), l'heure du plus grand écart avec ses deux modèles (la première à égalité), les lectures du plus haut au plus bas (l'ordre du catalogue à égalité), la plus haute lecture de la fenêtre, **une valeur absente n'est pas un zéro** (si elle valait 0 l'écart serait de 15 °C), une heure où un seul modèle répond n'est pas comparée, une heure où aucun ne répond est sautée, une grandeur donnée par moins de deux modèles est omise ; la pluie : qui annonce et qui n'annonce pas au seuil de 0,2 mm, rien quand tous sont du même côté ; `localTrackRecord` : seulement la veille (J+1), seulement température et vent, rien si un des modèles n'a pas assez de jours, « estimé » dès qu'une référence n'est pas une mesure |
| Désaccord, phrases (J2) | `divergenceCards` : la phrase de l'écart nomme l'heure, l'ampleur et les deux modèles avec leur valeur ; **les chiffres affichés se soustraient** (14,25 et 10,84 s'affichent 14,3 et 10,8, l'écart affiché est 3,5) ; signe moins typographique ; vent en km/h ou en nœuds, valeurs et écart convertis ensemble ; verbe accordé (annonce, annoncent), énumération « A, B et C » ; « s'accordent » sans tableau ni erreur passée ; l'erreur passée avec sa provenance, la mention ERA5 et ECMWF seulement quand ECMWF est comparé, « pas encore assez de jours », « en cours », « indisponible », le renvoi de la pluie |
| Alertes, plage et pause, domaine (J3) | `alertSchedule` : plage valide (deux heures entières de 0 à 23, différentes), plage de jour, de nuit (passe minuit), jusqu'à minuit, depuis minuit, bornes égales = toutes les heures (une saisie ne fait jamais taire une alerte) ; pause : reprise **à l'instant même** de la fin ; « jusqu'à demain » = demain 7 h à Paris aux deux changements d'heure. Les quatre évaluateurs (valeur, écart, probabilité, air) : une règle en pause ou hors plage ne franchit rien, un seul évaluateur ne suit jamais une autre règle que les trois autres ; vérifiés **rouges sans le code** (12 échecs) |
| Alertes, plage et pause, données (J3) | `readAlertRules` : une règle d'avant se relit à l'identique, une plage ou une pause illisible est retirée sans perdre la règle (les deux, l'une sans l'autre) ; `setAlertPause` pose, retire (le champ disparaît) et ignore un identifiant inconnu ; la sauvegarde d'avant se relit, une sauvegarde abîmée garde la règle et ne la compte pas comme perdue ; `pauseAlert` du hook persiste |
| Alertes, plage et pause, interface (J3) | `ruleSentence` ajoute « , de 22 h à 7 h » pour les quatre types de règle (et rien sans plage ou à bornes égales) ; l'éditeur : « Toute la journée » ne met aucune plage dans la règle, nuit, journée, autres heures (minuit comme fin), bornes égales refusées et dites, les trois pauses aux bons instants, « Reprendre », pause finie traitée comme absente, règle désactivée sans menu, **focus** au bouton « Reprendre » puis au menu ; `watchRun` (veille) et `widgetNotes` : une règle en pause ou hors plage ne produit ni notification ni note, reprise à l'instant de la fin ; `tests/e2e/alerts.spec.ts` : la première heure dite suit la plage (« dès lundi 22h »), la pause fait taire le bandeau, survit au rechargement, « Reprendre » le rend ; axe en clair et en sombre (menu ouvert, puis pause en cours) et cibles de 44 px à 380 px |
| Comparer mes lieux, données (J4) | `snapshotFromView` rend le même aperçu que `snapshotOf` à partir de la cascade de la page (le lieu ouvert dit ce que la page dit, même une cascade que le calcul d'un lieu n'aurait pas donnée) ; `useFavouriteSnapshots` : **au plus quatre prévisions demandées en même temps** (sept lieux, l'ordre des demandes suit celui des favoris), un lieu en échec ne retire rien aux autres, **une prévision qui lève une exception est l'échec de ce lieu seul** (rouge sans le correctif : la ligne restait en chargement), les lieux restés en file ne partent plus quand la vue est quittée, `retry` ne redemande que les lieux en échec et garde les autres affichés |
| Comparer mes lieux, tableau (J4) | `FavouritesTable` : le mot du temps sous le nom (une cellule de moins : six colonnes), le tiret pour une valeur absente (jamais un zéro), le tri croissant puis décroissant puis l'ordre des favoris, les absents en dernier, `data-provenance="forecast"` sur quatre cellules et sur le mot du temps (cinq marques par ligne, aucune sur une ligne sans valeur), le modèle de chaque ligne, rien qui classe ou recommande, « hors favoris » pour le seul lieu ouvert non favori, « Réessayer les lieux indisponibles » (focus rendu à la région, absent sans échec ni fonction de reprise) ; `App.test.tsx` : le lieu ouvert qui n'est pas un favori entre dans le tableau, en tête, marqué, et pas dans la carte des favoris ; `PlaceComparison` dit « deux lieux » |
| Comparer mes lieux, bout en bout (J4) | `tests/e2e/compare-places.spec.ts` : le lieu ouvert « hors favoris » avec deux favoris, un modèle par ligne, quinze marques de prévision ; **au plus quatre requêtes de prévision en vol pour six favoris** (vérifié rouge en relevant le plafond à 100), toutes les lignes finissent par s'afficher ; un lieu refusé (429) se redemande seul, Villeurbanne n'a eu qu'une requête ; axe en clair et en sombre avec un lieu indisponible ; cibles de 44 px et aucun débordement de la page à 380 px (`touch-targets.spec.ts`, rouge avant la largeur minimale des boutons) |
| Désaccord, feuillet (J2) | `DivergencePanel` : une région par grandeur, un tableau nommé par la grandeur et l'heure, les deux lignes extrêmes marquées, `data-provenance="forecast"` sur les chiffres de prévision, `observed` ou `estimated` sur l'erreur passée et **aucune provenance** sur une phrase qui ne porte aucun chiffre, unité de vent suivie, rien à comparer, aucune cause avancée ; `tests/e2e/divergence.spec.ts` : la phrase de l'écart relue dans le navigateur (l'écart affiché égale la soustraction des deux valeurs affichées), le tableau trié avec sa maille, les provenances sur les données enregistrées de Bron, le lien vers « Qui a vu juste » (feuillet ouvert et à l'écran), aucune cause ; une cible de 44 px à 380 px dans `touch-targets.spec.ts` ; l'axe de l'onglet Modèles (`a11y.spec.ts`) relit le feuillet en clair et en sombre |
| Relais des observations, script (J5) | `tests/observationsRelay.test.ts` (28) : `buildRelay` sur la **capture réelle** de NOAA (132 bulletins dont 6 étrangers : seuls les `LFxx` passent, un seul bulletin par aérodrome, le plus récent, un SPECI compte comme un METAR), chaque champ validé champ par champ (une mesure absente reste `null`, jamais `0` ; un vent calme est un `0` ; ce qui n'est pas plausible est écarté ; un bulletin sans aucune mesure valide est écarté ; ciel inconnu, phénomène illisible et texte brut douteux ne passent pas), noms nettoyés (région vide, `Arpt`, tirets unifiés), visibilité en mètres, une réponse qui n'est pas une liste refusée, un fichier presque vide ou des bulletins de plus d'une heure et demie refusés ; puis le script **lancé en processus** contre un serveur local : agent HTTP générique (ni nom de dépôt ni adresse), une reprise, échecs doux (service en panne, bulletins trop anciens : sortie 0, rien d'écrit, avertissement) et durs (JSON illisible, forme changée : sortie 1), et **égalité octet pour octet** avec `tests/fixtures/live/relay-france.json` |
| Relais des observations, publication (J5) | `tests/publishObservations.test.ts` (8) contre un dépôt nu local : le fichier est l'unique commit de la branche de données, un deuxième passage **remplace** le commit au lieu d'en empiler un, le message porte `[skip ci]`, l'identité du commit est générique (jamais celle de la copie de travail), la copie de travail et sa branche restent intactes, une branche d'historique étranger est écrasée, rien n'est poussé quand `latest.json` manque, le `README.md` de la branche est en français et sans tiret long |
| Observations d'aérodromes, client, domaine et dépôt (J5) | `observations.test.ts` (14) : les 63 aérodromes du relais, unités du domaine (nœuds en km/h) sans rien arrondir ni inventer, une valeur absente à `null`, un vent calme à `0`, rejet champ par champ de l'invraisemblable, un aérodrome illisible écarté sans rien compléter, un fichier d'une autre forme ou sans aérodrome lisible refusé, **une seule requête sans paramètre** (aucune position ne part), l'absence du fichier avant la première publication, le quota ; `aerodromes.test.ts` (8, domaine à 100 %) : le plus proche avec sa distance et son dénivelé, aucun quand il est trop loin ou trop haut, « ancien » au-delà de 1 h 30 sans retrait, un aérodrome un peu plus loin mais récent préféré à un plus proche expiré, `expired` quand tous le sont, âge jamais négatif, liste reçue jamais modifiée ; `repository.test.ts` (3) : lecture par le cache à expiration, copie périmée servie quand le réseau échoue, échec écrit au journal des sources |
| Mesure d'un aérodrome, formulation et composant (J5) | `metarPresentation.test.ts` (16) : le temps présent en français (précipitation et intensité, plusieurs groupes dans l'ordre, obscurcissements, orage et ce qui tombe, verglaçant, `VC` dit « à proximité » sans le confondre avec ce qui tombe, un groupe inconnu dit « non décodé » plutôt que d'être tu ou inventé), visibilité (« 10 km ou plus », jamais zéro sous cinquante mètres), ciel, aucun tiret long ; `AerodromeLine.test.tsx` (17) : rien tant que le relais n'est pas lu ou sans aérodrome proche, la phrase marquée `data-provenance="observed"` avec heure locale, âge, distance et dénivelé, **jamais « Météo-France »**, vent dans l'unité choisie, rafales, vent variable ou calme, **température absente dite en mots (jamais `0`)** et `0` degré lu pour ce qu'il est, signe moins typographique, réserve « ancien », phrase `expired` sans valeur ni provenance, détail replié (chaque valeur avec son unité, un tiret pour une valeur absente, « aucun phénomène rapporté », texte brut), aucun tiret long ni espace insécable fine dans les phrases ; `App.test.tsx` (3) : la mesure à côté de la station de contrôle (18,1 km et 61 m plus haut, 15h07), la page qui se tait quand le relais n'est pas publié (le journal des sources l'écrit), le bulletin de 4 h qui ne montre aucune température |
| Mesure d'un aérodrome, bout en bout (J5) | `tests/e2e/aerodrome.spec.ts` : la phrase (heure, âge, vent), sa provenance, la distance et le dénivelé, la station de contrôle toujours dite à côté, jamais « Météo-France » ; le bulletin déplié (lignes, temps présent, texte brut) puis replié ; un bulletin de 2 h dit « ancien » ; un bulletin de 4 h ne montre rien d'autre que sa date ; **rien tant que le relais n'est pas publié** (le 404 est la réponse par défaut du bouchon : les captures visuelles et tous les autres essais restent ceux d'avant) ; cible de 44 px et aucun débordement de la page à 380 px ; axe en clair et en sombre bulletin ouvert |
| Hauteur du soleil, domaine (J6) | `sunElevation` : huit cas de référence calculés avec la bibliothèque `ephem` (Lyon à l'aube, à midi, de nuit et au solstice d'été, Brest à l'équinoxe, Strasbourg, Marseille et Bastia au ras de l'horizon), tolérance de 0,05 ° ; négative la nuit, plus haute en été qu'en hiver, rotation de la Terre (15 ° de longitude font une heure) ; `sunIsHighEnough` borne comprise, seuil donné |
| Images WMS, géométrie (J6) | `imageArea` : instants (la dernière image publiée en dernier, pas donné, une seule image), Mercator et son inverse (équateur, Greenwich à 45 ° N), zone carrée au sol à toute latitude, image de la taille de la zone en Mercator |
| Satellite, domaine (J6) | `satellitePlan` : l'infrarouge garde ses treize images de jour comme de nuit ; le type de nuage les garde en plein jour et **retire au crépuscule celles où le soleil est sous 10 °, à l'aube les premières, toutes la nuit** (avec la hauteur, négative) ; le soleil est mesuré **au lieu, pas au centre arrondi** (deux lieux de la même case passent de part et d'autre du seuil à 14 h 33 UTC) ; zone de 800 km au demi-degré, la même pour deux lieux voisins, le lieu à moins d'un quart de degré du centre ; jpeg |
| EUMETView et satellite, clients (J6) | `parseLatestFrameTime` sur les **vraies capacités** de l'infrarouge et du type de nuage (attribut en plus, ordre des attributs, dimension absente ou illisible : `null`) ; adresse de l'image (Mercator, zone, instant ; fond transparent pour le png seulement) ; `fetchSatelliteFrames` : treize images dont la dernière publiée, type de nuage de nuit sans échec ni image, crépuscule, réponse sans instant dite, échec réseau propagé ; dépôt : une lecture réussie ou ratée entre au journal des sources, une lecture interrompue non |
| Satellite, formulation et composant (J6) | `satellitePresentation` : huit classes de légende avec leur couleur et leur texte, échelle de la source, hauteur du soleil arrondie **vers le bas** pour ne pas contredire le seuil, « sous l'horizon », singulier et pluriel ; `SatelliteMap` : carte nommée, rien d'annoncé tant que toutes les images ne sont pas arrivées, dernière image d'abord avec son âge, sa provenance et ses limites, une image par instant avec une opacité partielle sur la seule courante, **une image qui n'arrive pas est écartée (curseur et âge)**, indisponibilité (service muet ou toutes les images en échec), pas de commande pour une image seule, changement de produit (anciennes images retirées, légende de huit couleurs), nuit : phrase `status` sans carte noire ni échec, images écartées dites, lecture abandonnée quand l'écran est quitté |
| Satellite, bout en bout (J6) | `tests/e2e/satellite.spec.ts` : infrarouge (source, « il y a 7 min », `data-provenance="observed"`, curseur et pause, « 15:20, observé » puis « 13:20, observé »), type de nuage (légende de huit lignes, guide cité), nuit (message puis retour à l'infrarouge), service en panne (message, la foudre répond) ; cible tactile de 44 px à 380 px (`touch-targets.spec.ts`) ; l'onglet Cartes est relu par axe, clair et sombre (`a11y.spec.ts`) |
| Mer, domaine (J7) | `waveOutlook` : la houle et le clapot de chaque heure avec leur propre période et direction, **ce que la réponse ne donne pas reste `null`** (jamais une mer plate ni une eau à 0 °C), la fenêtre, l'état de la mer ; `seaLevelOutlook` sur les **deux réponses réelles** du 13 décembre (Dunkerque : huit pleines et basses mers alternées sur 48 h, de la pleine mer de 15 h à la basse mer de -2,21 m, écart de 4,87 m ; Marseille : 0,24 m, niveau de -0,43 m, **aucune marée annoncée**), la tendance lue sur l'heure suivante (monte, descend, inconnue), **le seuil de 0,5 m borne comprise** (0,5 annonce, 0,49 non), une pleine mer déjà passée écartée, un extremum **confirmé des deux côtés** par des niveaux connus (une case inconnue ou le début de la série l'empêchent), un palier de deux niveaux égaux compté une fois, moins de deux niveaux connus = rien (jamais un niveau de zéro) |
| Mer, client (J7) | `buildMarineUrl` : les onze variables dans l'ordre, **aucun paramètre `models`** ; `mapMarine` : chaque série lue, une série absente devient vide, les `null` gardés, les deux réponses réelles (72 heures, eau à 16 °C, niveau de -0,55 m, houle de 0,4 m à la première heure ; marée de plus de 4 m), réponse sans vagues = malformée ; lecture par MSW |
| Mer, formulation (J7) | `marinePresentation` : l'état de la mer, le pic, **la houle et le clapot** (période et origine omises quand elles manquent, « houle non fournie » ou « clapot non fourni », un clapot de zéro lu pour ce qu'il est), la température de l'eau (au degré, jamais « moins zéro », signe moins typographique), la tendance du niveau et **l'écart au centimètre** (0,49 m ne s'affiche jamais 0,5 m), pleine et basse mer avec jour et « vers » l'heure, cases du tableau avec un tiret pour une valeur absente, **ce que le service ne fournit pas** énuméré, une réserve par grandeur (houle et clapot définis, grille de 8 km, niveau moyen et SHOM, point de mer le plus proche), aucun tiret long ni espace fine |
| Mer, composant (J7) | `MarinePanel` : les phrases et leur `data-provenance="forecast"` (aucune sur « Hauteur actuelle inconnue. »), chaque case du tableau marquée, la houle et le clapot en colonnes avec un tiret pour une case absente, **la marée** (la mer monte ou descend, une liste nommée de quatre pleines et basses mers au plus pour 48 h de série, la colonne Niveau), les réserves de la marée et l'heure « à une heure près », **le niveau qui varie à peine** (phrase de fait, ni liste ni colonne, ni heure de marée), **un service qui ne fournit que les vagues** (une ligne dit ce qui manque ; ni colonne, ni phrase, ni réserve des grandeurs absentes) ; `App.test.tsx` : de la réponse du service à la page, houle, eau, niveau et pleines et basses mers |
| Mer, bout en bout (J7) | `tests/e2e/marine.spec.ts` : **Dunkerque** (les valeurs de la 16e heure de la capture relues à la main puis dans la page : « Mer agitée : vagues de 1,3 m, période 5 s, venant du NO », houle de 0,6 m du N, clapot de 1,1 m du NO, eau à 9 °C, « La mer descend : niveau actuel +2,3 m », première basse mer vers 22 h à -2,0 m, quatre pleines et basses mers alternées, sept colonnes, chaque case marquée prévision, les quatre réserves, rien de manquant) ; **Marseille** (« ne varie que de 0,18 m... pas de marée sensible ici », ni liste ni colonne Niveau, la réserve du niveau sans l'heure de marées) ; la région du tableau focalisable et la page sans débordement ; l'axe de l'onglet, clair et sombre, feuillet ouvert. Le bouchon sert les captures réelles avec l'axe du temps décalé sur le jour figé (`tests/fixtures/marine.ts`) |
| Probabilités de pluie annoncées, domaine (J8) | `rainCalibration.test.ts` (54, **100 %**) : les jours annoncés à **24 h avant midi à douze heures près** (un zéro est une probabilité et reste gardé, moins de 10 membres ou une probabilité absente sont écartés) ; le jour d'après la **station** (un cumul connu d'au moins 1 mm tranche toujours, un jour sec demande 20 heures mesurées, une heure sans mesure est absente et jamais un zéro, une heure lue deux fois compte une fois) et d'après la **réanalyse** (23 heures) ; **dix heures à 0,1 mm font 1 mm**, pas 0,9999999999999999 ; les jours de changement d'heure (23 et 25 heures) ; `settleRecords` rend la liste reçue quand rien ne change, ne retranche pas un jour tranché et ne tranche jamais le jour même ; `reanalysisWindow` n'ouvre que les jours d'au moins 6 jours ; `mergeRainRecords` (enregistrements abîmés et `outcome` incohérent écartés, un jour tranché l'emporte, l'annonce la plus proche de 24 h, 365 jours) ; `pruneRainRecords` (40 jours) ; `rainReliability` : six tranches toujours présentes, vides comprises, intervalle de Wilson, « en collecte » sous 8 jours, verdict en collecte sous 30 jours ou 10 annoncés entre 10 et 90 %, puis plus, moins ou autant de pluie |
| Probabilités de pluie annoncées, stockage et client (J8) | `rainCalibrationStore.test.ts` (18) : garder les annonces d'un lieu sans rien réécrire quand rien ne change, trancher d'après la station, la fenêtre à demander, trancher d'après la réanalyse, un lieu ne touche pas l'autre, sauvegarde et restauration par fusion ; `rainReanalysis.test.ts` (7) : l'adresse (**`models=era5`**, `hourly=precipitation`, heure de Paris, dates), une heure nulle est absente et jamais un zéro, une réponse sans série refusée, et la **capture réelle d'ERA5 à Lyon du 28 décembre** (193 heures connues sur 336, la dernière le 23 à minuit : le 17 sec, le 18 pluvieux à 6,9 mm, le 22 à 13,7 mm, **le 23 en attente** parce qu'une seule heure est connue) ; `repository.test.ts` : le relevé de la station tranche les jours annoncés, la réanalyse n'est demandée **qu'avec des jours en attente**, un échec la laisse en attente ; `backup.test.ts` et `BackupPanel.test.tsx` : le champ `rain`, un fichier ancien sans ce champ, « jours de pluie annoncée » dans le résumé |
| Probabilités de pluie annoncées, formulation, hook et composant (J8) | `rainCalibrationPresentation.test.ts` (23) : l'étiquette des six tranches, **la valeur absente** (un tiret) d'une tranche vide au lieu de « 0 % », « 2 jours sur 9 (22 %) », la lecture de chaque état, la provenance de la tranche (estimée dès qu'un seul jour vient de la réanalyse), la phrase d'en-tête, la ligne des jours en attente (singulier et pluriel), la conclusion (collecte, cohérent, plus, moins) et sa provenance (aucune tant qu'elle ne conclut pas), la ligne de source ; `useRainCalibration.test.ts` (12) : l'annonce gardée à la lecture de l'ensemble, **une seule écriture quand l'appelant reconstruit l'ensemble à chaque rendu** (l'effet ne dépend pas de l'identité du tableau : sinon boucle), la réanalyse une fois par lieu, la révision qui change quand un jour est tranché et pas autrement, la réponse tardive d'un lieu quitté ignorée, et **la réanalyse qui attend la lecture de la station du même lieu** (celle d'un autre lieu ne la libère pas, une station relue ne la redemande pas et ne fait pas perdre sa réponse) ; `RainCalibrationPanel.test.tsx` (11) : chargement, état vide, jours en attente sans tableau, le tableau, **`data-provenance` de chaque case** (prévision, observé, estimé, aucune pour une case vide), la région focalisable nommée par la légende courte ; `App.test.tsx` (2) : la probabilité de demain gardée et dite en attente dans Fiabilité, et **la réanalyse qui ne part pas tant que la station n'est pas lue** (rouge quand le branchement de `App.tsx` est retiré : une requête part aussitôt) |
| Probabilités de pluie annoncées, bout en bout (J8) | `tests/e2e/rain-calibration.spec.ts` (4 par projet) : la probabilité d'un jour annoncé gardée sur l'appareil, dite en attente de vérification, **retrouvée après rechargement** ; un bilan rempli de 36 jours (31 par la station, 5 par la réanalyse) : tranches « en collecte », « cohérent », « plus souvent qu'annoncé », « aucun jour », « moins souvent », la provenance de chaque case, « Sur 36 jours, 16 ont été pluvieux », la ligne de source, la page sans débordement à 380 px ; l'axe de l'onglet, clair et sombre, feuillet ouvert |
| Mises à jour de l'application Android, domaine (J11) | `apkUpdate.test.ts` (18, **100 %**) : les notes de la publication lues (version, numéro, commit ; un numéro nul, négatif, décimal, trop grand ou absent refusé ; **un commit mal formé ne casse rien**), l'empreinte lue **dans le champ `digest` seulement** (jamais dans les notes), la version installée lue dans le JSON du pont (sans nom, le numéro en tient lieu), et `updateOffer` : **des notes sans version ne proposent rien et ne disent pas « à jour »**, un numéro égal ou plus petit n'est jamais proposé, « Plus tard » ne masque que la version repoussée |
| Mises à jour, client, stockage et dépôt (J11) | `apkRelease.test.ts` (10, **100 %**, sur la capture réelle) : la publication lue, un autre tag, un brouillon, une pièce absente ou pas envoyée refusés, **la requête sans paramètre ni en-tête d'autorisation ni cookie**, un lien de téléchargement fixe ; `apkUpdatePostponed.test.ts` (14, **100 %**) ; `getApkRelease` dans `repository.test.ts` (5, **rouges avant le code**) : une lecture par six heures, `force` qui relit, la copie gardée servie quand GitHub répond mal (réseau ou 403), un échec sans copie dit ; `androidApp.test.ts` : la version lue par le pont, absente hors de l'application, un pont qui lève une exception tenu pour absent |
| Mises à jour, interface (J11) | `useApkUpdate.test.ts` (13, dont un **essai de mutation** : sans le garde « une seule lecture à la fois », un test échoue) : aucune requête hors de l'application, la lecture à l'ouverture, `check` qui force, un échec qui garde la mise à jour déjà connue, « Plus tard » ; `apkUpdatePresentation.test.ts` (16) : les phrases (jamais « à jour » sans le savoir) ; `ApkUpdateBanner` (4) et `ApkUpdatePanel` (11) : région nommée, lien fixe sans `target`, empreinte seulement quand une version plus récente est proposée et que GitHub la donne ; `Settings` (3) et `usePreferences` (la purge oublie la version repoussée, **essai de mutation**) ; `App.test.tsx` (7) : le bandeau et sa phrase, « Plus tard » (la version est gardée, **le focus revient au titre du lieu**, essai de mutation), pas de bandeau sous les réglages ouverts, rien ne repart au lancement suivant, aucune requête à GitHub dans un navigateur |
| Mises à jour, publication (J11) | `tests/apkNotes.test.ts` (9, **essais de mutation** : un mot changé dans les notes, ou la comparaison de version retirée, font échouer) : **les notes du vrai `scripts/apk-notes.sh` passent dans le vrai `parseApkNotes`** (version, numéro, commit), la phrase d'origine conservée, un nom de branche qui contient `%s` ; la relecture de la version écrite dans l'APK (`aapt2`) : **refus de publier** quand le numéro ou le nom diffère, avertissement sans blocage quand `aapt2` manque ou ne dit rien, outil du SDK le plus récent choisi |
| Mises à jour, bout en bout (J11) | `tests/e2e/apk-update.spec.ts` (11 par projet), avec un faux pont natif : le bandeau et « Plus tard » **retenu après rechargement**, le feuillet des réglages (version, commit, empreinte GitHub), **une seule requête à GitHub** tant que la copie a moins de six heures, **aucune requête et aucun bandeau hors de l'application**, rien de proposé quand la version installée est la dernière, **pas de « à jour » quand les notes ne disent pas la version**, l'échec dit, « Vérifier maintenant » qui relit, cibles de 44 px, aucun décalage du titre, axe en clair et en sombre. Il a fait trouver un défaut d'avant J11 : le champ de la puissance crête (solaire) des réglages, seul champ de texte de la page, avait un contraste de 4,02:1 en thème sombre (`a11y.spec.ts` contrôle maintenant les réglages dans les deux thèmes ; rouge avant le correctif) |
| Mises à jour, Android (J11) | `AppVersionTest` (JVM, 4) : le JSON du pont, nom absent, grand numéro, guillemet échappé ; `InstalledVersionTest` (émulateur) : le pont dit la version du manifeste et son nom suit « 0.1.<numéro> », la règle que contrôle aussi le script de publication |
| Publication Google Play, coque Android (J10) | `ManifestPolicyTest` (JVM, 9, **rouge sur l'ancien manifeste : 4 échecs**) : position fine **et** approximative ensemble, `enableOnBackInvokedCallback`, `configChanges` complet, **pas de `REQUEST_INSTALL_PACKAGES`**, trafic en clair refusé, sauvegarde automatique coupée (règles d'extraction et `fullBackupContent`, fichier de règles lu), application non déboguable, **la liste exacte des permissions** (une de plus fait échouer) ; `BuildPolicyTest` (JVM, 3, rouge avant la configuration de signature) : niveau visé 36 au moins et `compileSdk` au moins égal, **la clé d'envoi lue seulement des quatre variables d'environnement** (aucun mot de passe en dur hors la clé de debug, publique), la version `release` signée par la clé d'envoi et jamais par celle de debug ; `BarsColorTest` (JVM, 7) : `#rrggbb` seulement, luminance WCAG pour les icônes claires ou sombres ; `ChannelTest` (JVM, par variante : 1 en `direct`, 2 en `play`) ; **lint Android** (`lintDirectDebug`, erreurs seulement) : il a trouvé `LocalDate.ofInstant` sous Android 8 à 13 ; `MainActivityTest` (émulateur API 36, 3) : les marges de la page égales à celles de la coque (bord à bord), la couleur des barres qui suit la page et ignore un texte invalide, le retour qui revient d'une page de l'historique |
| Publication Google Play, page web et textes (J10) | `useAndroidBars.test.ts` (11) : `cssColorToHex` (rgb et rgba opaque, virgules ou espaces, jamais une couleur translucide ni un nombre hors de 0 à 255) et le hook (au montage, au changement de thème, au changement de préférence du système ; **sans pont, rien**) ; `App.test.tsx` : la couleur du fond de la page dite à l'application ; **`tests/privacyPage.test.ts` (6, rouge avant : le fichier n'existait pas)** : **chaque hôte `https://` du code source non testé est nommé dans la page de confidentialité**, ou déclaré lien seul (et une entrée « lien seul » qui n'existe plus dans le code échoue), la page dit « Purger les données locales » (libellé qu'`Settings` porte), « Ma position », l'absence de compte, de publicité et de mesure d'audience, ne contient aucune adresse électronique, déclare `lang="fr"` et n'a aucune apostrophe droite dans son texte ; **`tests/playStore.test.ts` (5, essai de mutation : un titre de 31 caractères échoue)** : nom (30), description courte (80) et complète (4000) lus dans `PLAY_STORE.md`, la mention d'indépendance, aucune revendication « officiel », les six sources nommées ; `a11y.spec.ts` lit aussi `/confidentialite.html` (axe, clair et sombre) |
| Purge des données locales (J10) | `usePreferences.test.ts` (+3, **rouges avant le correctif**) : les observations rapides et les relevés personnels effacés, **aucune clé `meteo-fr:` ne reste** (hors `meteo-fr:prefs`, égale aux valeurs par défaut) sans toucher aux clés d'une autre application, et **les cartes téléchargées effacées** ; `storage.test.ts` (+3, rouges avant) : `clearTileCache` efface le cache des tuiles **et lui seul** (le cache de l'application reste), ne fait rien sans Cache Storage, et un refus du navigateur n'arrête pas la purge ; `localStorageSweep.test.ts` (4) ; `clearQuickObservations` et `clearOwnReadings` (1 chacun, repli en mémoire compris) ; **`tests/e2e/purge.spec.ts`** (1 par projet, service worker bloqué, **essai de mutation** : sans l'appel à `clearTileCache` il échoue) : une tuile gardée, un faux cache de l'application et une clé d'une autre application, puis la purge dans les Réglages : les tuiles et les clés `meteo-fr:` disparaissent, le cache de l'application et l'autre clé restent |
| Images de la fiche Google Play (J10) | `tests/e2e/store-screens.spec.ts`, **ignoré sans `STORE_SCREENS=1`** (`npm run store:screens`, projet `mobile-380`) : six captures de 1080 x 2160 (rapport exactement 2 pour 1, la limite de la console) et un graphique de 1024 x 500, chacune **vérifiant sa propre taille** dans l'en-tête du PNG ; contenu fixe (Lyon, API simulées), sorties dans `store-screens/` (hors dépôt) |
| Bulletin d'avalanche, domaine (K2) | `geometry.test.ts` (3), `massif.test.ts` (13), `avalanche.test.ts` (6), **100 % de couverture** : le point dans un anneau (sommet, arête, trou), le massif d'un point **sans jamais retomber sur le plus proche** (Grenoble dans « Chartreuse », un point entre deux massifs, une coordonnée illisible), les boîtes qui contiennent **chaque sommet du fichier livré** (essai de balayage), l'échelle et ses noms, la rose des pentes dans l'ordre, un bulletin **valide jusqu'à l'instant exact** de son échéance puis périmé ; `time.test.ts` (+5) : `utcMsFromParisWall` autour des deux changements d'heure (heure d'été et d'hiver), 30 février, 24 h, fuseau explicite refusé |
| Bulletin d'avalanche, client (K2) | `avalanche.test.ts` (37) sur **la réponse réelle de l'API** (capture du 28 décembre) et quatre bulletins de l'archive : le Mont-Blanc lu champ par champ, une ou deux tranches, un bulletin d'un autre massif refusé, indices, évolutions et dates illisibles (`malformed`, jamais un bulletin par défaut), une localisation inconnue citée telle quelle, les retours à la ligne gardés, la clé **dans l'en-tête `apikey` seulement** (jamais dans l'adresse, un échec rendu ou une erreur), 401 et 404 distingués, aucune reprise sur un refus ; `massifs.test.ts` (4) : les contours lus une fois, un fichier abîmé dit |
| Bulletin d'avalanche, clé et dépôt (K2) | `preferences.test.ts` (+11) : `validApiKey` (espaces et retours à la ligne d'un copier-coller enlevés, **jamais une clé à moitié valide**, hors ASCII refusé), `apiKeyFingerprint` (stable, distincte, **sans la clé**) ; `repository.test.ts` (+11) : un bulletin gardé **par massif et sans la clé** dans sa clé de cache, la copie périmée rendue si le réseau tombe mais **pas sur un refus de clé**, `testAvalancheKey` (le Mont-Blanc, sans réessai, sans copie, sans journal) ; `usePreferences.test.ts` (+3) : la clé enregistrée, effacée, **effacée par la purge** ; la **sauvegarde n'emporte pas la clé** (`backup`) ; `tests/privacyPage.test.ts` (+1) : la page de confidentialité dit que le bulletin n'est demandé qu'avec une clé, et nomme l'hôte |
| Bulletin d'avalanche, interface (K2) | `avalanchePresentation.test.ts` (22), `avalancheView.test.ts` (4), `useMassifLookup.test.ts` (7, **les contours ne sont pas lus loin des massifs**), `AvalanchePanel.test.tsx` (25) : chaque état (contours illisibles, pas de clé, lecture, erreur, **périmé jamais montré**, valide), la provenance `forecast` sur chaque valeur, l'altitude du lieu dite sans choisir de tranche, **aucun attribut `style`, aucun niveau de danger** (`data-level`) dans la page, les textes cités tels que publiés ; `AvalancheKeyPanel.test.tsx` (16) : **la clé n'est jamais écrite dans la page** (masquée, jamais répétée dans un message), tester puis enregistrer, effacer, chaque réponse du service dite sans la citer ; `App.test.tsx` (+6) : sans clé aucune requête, avec clé l'en-tête `apikey` et `id-massif=3` **sans clé ni coordonnées dans l'adresse**, périmé, 401, lecture rapide, hors massif sans lecture des contours |
| Bulletin d'avalanche, bout en bout (K2) | `tests/e2e/avalanche.spec.ts` (11 essais, le dernier à 380 px seulement) sur la capture réelle de l'API : sans clé le feuillet mène aux réglages sans appeler Météo-France, la clé saisie, essayée puis enregistrée (**jamais lisible dans la page**, en-tête `apikey`, adresse réduite à `id-massif`), le bulletin cité avec sa provenance, périmé (dit, **pas montré**), refus 401 (le moyen de corriger), hors saison (404, **sans accuser la clé**), Annecy (dans la boîte des Alpes, dans aucun massif : contours lus, aucun feuillet, aucun appel), Lyon (contours **non lus**), axe en thème clair et sombre (bulletin et réglage), cibles de 44 px à 380 px |
| Sol, neige et eau, domaine (K3) | `soil.test.ts` (28, **100 % de couverture**, écrits avant le module et rouges avant lui) : le profil du sol (valeur de l'heure courante, minimum et maximum de 48 heures, **une série absente ou vide donne des lignes de `null`, jamais un zéro**), la hauteur de neige (**0 est une valeur, `null` une absence**, le pic et son heure, la trace d'un demi-centimètre), le bilan de sept jours (la formule, **chaque jour arrondi au dixième avant la somme**, un jour sans toutes ses heures laissé incomplet, un total refusé si un jour manque, **un jour de 25 heures en octobre et un de 23 heures en mars**) |
| Sol, neige et eau, client et dépôt (K3) | `clients/soil.test.ts` (9) : l'adresse (**`models=icon_seamless`**, les 12 variables dans l'ordre, fuseau, 7 jours, aucun autre paramètre), la lecture des clés avec ou sans suffixe de modèle, une série absente ou non numérique devenue vide, les `null` gardés, un `hourly.time` illisible malformé ; `getSoil` dans `repository.test.ts` (3) : lecture, copie de 3 heures, journal des sources, copie périmée sur un 429, échec quand rien n'est gardé |
| Sol, neige et eau, formulation et composant (K3) | `soilPresentation.test.ts` (24) : **chaque absence est un tiret ou une phrase, jamais un zéro** (température, humidité, neige, pluie, ET0), la plage de 48 heures réduite à une valeur quand les deux bornes s'arrondissent pareil, les cinq phrases de la neige (sans hauteur, sans neige, à venir, au sol avec ou sans maximum plus haut), le bilan complet, incomplet (singulier et pluriel) ou indisponible, l'énumération de ce qui manque, **les réserves** (le modèle nommé et dit différent du modèle retenu, aucune consigne, la formule, la définition de l'ET0, le seuil de la neige, aucun tiret cadratin ni signe moins écrit en dur) ; `SoilPanel.test.tsx` (12) : lecture, indisponible (sans le mot « quota »), phrase d'ouverture, neige, trois tableaux nommés et focalisables, **chaque case de chaque tableau en `data-provenance="forecast"`**, sept jours et le bilan signé, une grandeur retirée, tout retiré, bilan incomplet, copie périmée |
| Sol, neige et eau, application (K3) | `App.test.tsx` (+3) : le feuillet « Sol, neige et eau » replié et placé **après** la tendance, ses phrases et ses cases marquées prévision, le journal de diagnostic, une semaine de neige (« Neige au sol : 3 cm maintenant, jusqu'à 18 cm »), un service du sol à 429 (« Sol et neige indisponibles pour l'instant. », **sans le mot quota**, le reste de la page intact, la cause lisible dans le journal) |
| Sol, neige et eau, bout en bout (K3) | `tests/e2e/soil.spec.ts` (4 essais par projet) sur la réponse **construite à la main** (`tests/fixtures/soil.ts`, pas une capture) : le feuillet replié d'office, le sol à 6 cm à 15 h (18,0 °C), l'humidité (33 %), le bilan de 7 jours relu à la main (6,0 + 2,4 = 8,4 mm de pluie, 7 x 2,5 = 17,5 mm d'ET0, moins 9,1 mm), la ligne du mercredi (+3,5 mm), 39 cases toutes marquées prévision, le modèle nommé, la formule écrite ; **la demande** (une seule, `models=icon_seamless`, six paramètres exactement, aucun en-tête de clé) ; une semaine de neige ; un 429 (message neutre, tableaux retirés, le reste de la page lisible) ; contrôlé par axe avec tous les feuillets ouverts (`a11y.spec.ts`, onglet Aujourd'hui, thèmes clair et sombre) |

## 5. End-to-end

Sur Chromium, Firefox, WebKit, plus un viewport mobile 380 px.

1. Rechercher « Val de Virieu », la prévision s'affiche, le badge AROME est visible.
2. Ajouter le lieu aux favoris, recharger, le favori est là.
3. Ajouter un deuxième lieu, réordonner, recharger, l'ordre tient.
4. Basculer hors ligne, recharger, le contenu s'affiche avec l'horodatage.
5. Ouvrir une URL partagée `?lat=47.57&lon=-2.80`, le bon lieu se charge et est classé `coastal`.
6. Ouvrir le mode comparaison, quatre courbes présentes, fermer, revenir à l'état initial.
7. Le manifeste est valide, le service worker s'enregistre, l'application est installable.
8. Modifier une préférence d'unité, elle s'applique et persiste.

## 6. Non-régression

### 6.1 Régression fonctionnelle

Tout bug corrigé donne lieu à un test nommé d'après son identifiant, par exemple `regression/issue-42-null-precipitation.test.ts`. Le test doit être écrit **avant** le correctif et échouer. Un correctif dont le test passe avant est un correctif qui ne corrige rien de ce qui a été observé.

### 6.2 Régression de contrat d'API

Fixtures figées en dépôt sous `tests/fixtures/`, issues de réponses réelles anonymisées, avec la date de capture en en-tête de fichier.

Job CI hebdomadaire, séparé du build applicatif :

- appelle Open-Meteo pour un lieu de référence,
- compare la **forme** de la réponse aux fixtures : présence des clés, types, format des suffixes de modèle, identifiants de modèle toujours valides,
- ne compare pas les valeurs, qui changent évidemment,
- échoue et alerte en cas de divergence, sans casser les builds applicatifs en cours.

C'est le seul mécanisme qui protégera contre une évolution silencieuse d'Open-Meteo, dont dépend tout le produit.

**Réalisé (I2).** `npm run contract` (configuration `vitest.contract.config.ts`, jamais lancé par `npm test` : pas de réseau en test unitaire) appelle les vrais services avec le vrai code de `src/data/` (constructeurs d'URL, clients, mappers), un fichier par service dans `tests/contract/*.contract.ts` : Open-Meteo (prévision, nowcast, ensemble, climat, qualité de l'air, mer, géocodage, grille, Previous Runs, archive, point de station), Meteostat, vigilance (bucket officiel de Météo-France), RainViewer et EUMETSAT. Les tuiles OpenStreetMap n'en font pas partie (politique d'usage). Trois sortes de vérifications :

- la **forme** (`tests/contract/shape.ts` : clés et types, jamais les valeurs ; une valeur absente et les clés en plus sont tolérées) comparée aux captures de `tests/fixtures/live/` ;
- le **sens** que le code de l'application suppose, là où ses lecteurs échouent sans bruit : un mapper rend une série vide quand une clé est renommée (qualité de l'air, Meteostat, Previous Runs), un jeu qui n'est plus rafraîchi répond toujours (bulletin de vigilance de plus de 30 heures, radar de plus d'une heure, éclairs de plus de 3 heures) ;
- l'**accès** : un statut 4xx ou un JSON illisible est un contrat rompu ; un délai, une erreur 5xx ou un 429 rend le service injoignable (deux reprises du client HTTP, puis deux de Vitest).

Chaque échec porte son étiquette, `[contrat rompu]` ou `[injoignable]`, que lit `scripts/contract-report.sh` pour écrire le résumé du job et le corps du ticket. Le workflow `.github/workflows/sources.yml` tourne le lundi à 05:17 UTC et à la demande ; sur échec hors pull request, il ouvre un ticket `sources` ou y ajoute un commentaire. `workflow_dispatch` n'agit que depuis la branche par défaut : une PR qui touche le contrôle (le workflow, `tests/contract/`, sa configuration) le fait tourner à chaque envoi, tant que la PR porte ces fichiers. Sur une PR, des services seulement `[injoignable]` (quota 429 de l'adresse partagée de l'exécuteur, réseau) ne font pas échouer le job : cela ne dit rien du code de la PR, `scripts/contract-verdict.sh` le dit dans une annotation et le résumé ; un contrat rompu, lui, échoue, et le contrôle hebdomadaire échoue dans tous les cas. Une **sonde** non bloquante (`previousRunsFuture.contract.ts`) écrit dans le résumé du job ce que Previous Runs renvoie pour des heures futures.

Limite : les captures de `tests/fixtures/live/` datent du 28 septembre 2026. Quand le rapport nomme une clé disparue, on vérifie à la source si le service l'a retirée avant de recapturer ; une capture ancienne peut aussi réclamer une clé que le service a retirée volontairement.

**Réalisé (J5).** `tests/contract/observations.contract.ts` ajoute deux contrôles. (1) **La source** : la réponse de NOAA (`aviationweather.gov`, appelée avec l'agent générique du relais) est une liste d'au moins 20 bulletins `LFxx` ; chaque champ que le relais lit a un des types attendus (`null` et l'absence sont toujours tolérés : `wgst` et `wxString` manquent sur presque tous les bulletins) et chaque champ courant se retrouve sur au moins un bulletin (une clé renommée se voit) ; puis le **code du relais lui-même** (`buildRelay`, `assertPublishable`) est exécuté sur la réponse du jour : assez de stations, un bulletin récent. (2) **Le fichier publié** : lu par `fetchObservations`, le vrai client de l'application, avec au moins 20 stations et un bulletin le plus récent de moins de 4 heures : un relais arrêté, ou des tâches planifiées désactivées par GitHub après 60 jours sans activité, ouvrent un ticket. Sur une pull request, l'absence du fichier (404) n'est pas un échec : la branche de données naît à la fusion. Le contrôle se relance aussi quand `scripts/observations-relay.mjs` change.

**Réalisé (J6).** `tests/contract/radar.contract.ts` ajoute, pour chacun des deux produits du satellite (`ir105_hrfi` et `rgb_cloudtype`), un contrôle d'EUMETView : le service déclare **toujours un pas de 10 minutes** (la boucle de l'application le suppose, et `nearestValue` ferait servir en silence la même image à deux instants si le pas changeait) ; sa dernière image est récente (moins de 3 heures) et jamais future ; treize images sont prévues, montrées ou écartées faute de soleil ; la dernière image montrée est un **JPEG** (la signature est lue, pas le type annoncé : une page d'erreur à statut 200 passerait pour une image) **de la taille demandée** (lue dans l'en-tête du fichier, `tests/contract/images.ts`, 8 essais) et d'au moins 8 ko (une image unie en pèse 3, constaté sur le type de nuage de nuit). Quand le soleil est trop bas au lieu pour le type de nuage (le contrôle tourne aussi de nuit), l'image n'est pas vérifiée et le résumé du job le dit. Exécuté contre le vrai service le 2026-12-13 : vert.

**Réalisé (J7).** `tests/contract/openMeteoSecondary.contract.ts` appelle le vrai service de la mer pour deux points. **Marseille** : la forme de la réponse est celle de la capture (clés et types, les onze variables et leurs unités), les onze séries ont chacune au moins une valeur (une clé renommée les laisserait vides sans erreur), les unités sont `m`, `s` et `°C` (le code lit des mètres, des secondes et des degrés Celsius : une autre unité fausserait tout sans bruit) et l'eau reste entre -2 et 35 °C. **Dunkerque** : le niveau de la mer varie assez pour dire une marée (écart d'au moins 0,5 m, le seuil de l'application) et la fenêtre de 48 h compte au moins deux pleines ou basses mers : un service qui cesserait de publier le niveau, ou qui le lisserait, se verrait. Exécuté contre le vrai service le 2026-12-13 : vert.

**Réalisé (J8).** `tests/contract/openMeteoSecondary.contract.ts` appelle le vrai service de l'archive pour la **pluie horaire d'ERA5** (quinze jours jusqu'à aujourd'hui, `models=era5`). Trois contrôles : la forme de la réponse est celle de la capture `archive-rain-lyon.json` ; le jour d'il y a **six jours** est publié en entier (au moins 23 heures : le retard d'ERA5 que suppose le bilan) ; **aucune heure d'aujourd'hui n'est connue** (si le service en rendait, `models=era5` ne serait plus honoré et l'étiquette « réanalyse ERA5 » serait fausse : c'est ce qu'a montré la sonde du 28 décembre, où l'adresse sans `models` rendait un autre produit jusqu'à aujourd'hui). Exécuté contre le vrai service le 2026-12-28 : vert.

**Réalisé (J11).** `tests/contract/apkRelease.contract.ts` appelle l'API publique de GitHub pour la publication `apk-latest` : sa forme est celle de la capture `github-release-apk-latest.json` (clés et types, dont `digest`, récent chez GitHub), le client de l'application la lit, **GitHub donne l'empreinte** de la pièce (une clé renommée ferait disparaître l'empreinte sans erreur), la pièce pèse plus de 1 Mo, et **le lien de téléchargement fixe sert un fichier ZIP** (un intervalle de 1 Ko lu en GET : une publication repassée en brouillon répond 404 alors que l'API la décrit encore). Les notes sans version (une publication d'avant J11) sont constatées, non exigées : l'exiger ferait échouer ce contrôle tant qu'aucune APK n'a été publiée avec les nouvelles notes ; à durcir ensuite. **Quota** : sans compte, GitHub limite à 60 requêtes par heure et par adresse, que les machines de la CI se partagent : un quota épuisé est `[injoignable]` (jamais « contrat rompu »), et le workflow donne son jeton à ce seul contrôle pour sortir de ce quota.

**Réalisé (J12).** `tests/contract/vigilance.contract.ts` lit le bucket public de Météo-France avec le vrai code (`buildListUrl`, `latestBulletinFolder`, `buildBulletinUrl`, `mapVigilance`) : la liste du jour (ou d'hier juste après minuit UTC), le fichier du dernier bulletin, sa **forme** (capture `vigilance-cdp-carte-externe.json`), **les 96 départements que l'application sait localiser lisibles** (un code renommé ferait taire la vigilance d'un département sans autre signe), le littoral des Bouches-du-Rhône, et un bulletin de **moins de `BULLETIN_STALE_HOURS`** (30 h, le seuil au-delà duquel l'application dit « trop ancien ») : le contrôle qui avait vu le jeu d'Opendatasoft vieux de 10,7 jours n'a pas été affaibli, sa source a changé. Tests unitaires (`src/data/clients/vigilance.test.ts`, écrits avant le code) : le jour UTC quel que soit le fuseau de l'appareil (essai sous Pacific/Auckland, avec garde-fou), le choix du dernier dossier **qui porte la carte** (désordre, noms qui n'en sont pas, carte d'un autre rangement du bucket, liste tronquée, page de portail captif, dossiers de textes seuls, dont la liste réelle du 9 décembre amputée de ses derniers bulletins pour que le plus grand nom soit un dossier sans carte), la veille juste après minuit, **jamais plus loin que la veille**, le bulletin réel (Rhône tout vert, vent jaune des Bouches-du-Rhône avec son heure de début, Corse, Finistère, département absent sans héritage du total national), **le bulletin réel orange du 9 décembre** (neige-verglas orange puis jaune des Vosges, la synthèse à midi puis le soir), la robustesse (tranche, phénomène, domaine, heure d'émission illisibles), le partage du fichier (un téléchargement pour plusieurs départements, y compris en parallèle ; un échec jamais partagé ; un nouveau dossier relu ; une copie de plus d'une heure relue), et une comparaison de forme entre les bulletins fabriqués pour les essais (`tests/fixtures/vigilance.ts`) et la capture. Seize mutations du client essayées en deux séries (jour en heure locale, dossier le plus ancien, partage sans limite de durée ou sans regard sur l'adresse, échec gardé, pas de repli sur la veille, littoral ignoré, identifiant numérique accepté, liste tronquée acceptée ; puis n'importe quel fichier comptant pour un bulletin, racine du rangement ignorée, liste à délimiteur, niveau orange refusé) ; deux survivaient (le partage ne regardait pas l'adresse du dossier : l'essai comparait un dossier nouveau à plus d'une heure ; la racine du rangement n'était pas éprouvée), les essais ont été resserrés. **Défaut trouvé avant livraison** (essais rouges d'abord) : la première version prenait le dernier dossier de la liste ; sondée sur les jours chargés, la liste montrait trois dossiers sans carte (8 décembre 05:01, 9 décembre 06:00 et 11:00 UTC), que l'application aurait lus en 404 pendant des heures : la liste est lue sans délimiteur et l'on prend le dernier dossier dont la carte figure. **Défaut trouvé en chemin** (test rouge d'abord) : `VigilanceLine` écrivait « verte pour Rhône (69), aujourd'hui et demain (bulletin de jeudi 16h) » d'un bulletin de 11 jours ; trois essais de composant, un de présentation (`bulletinDatePhrase`), un de bout en bout (`vigilance.spec.ts`, bulletin du 17 septembre pour une horloge au 28).

**Réalisé (K2).** Le bulletin d'avalanche est le premier service qui demande une clé : le contrôle hebdomadaire doit surveiller sa porte sans l'user. `tests/contract/avalanche.contract.ts` (sans clé, tourne toujours) vérifie trois choses : la **requête de contrôle** du navigateur (`OPTIONS`, 2xx, `apikey` permis dans `Access-Control-Allow-Headers`, origine permise) ; qu'une **lecture sans clé est refusée lisiblement** (401 avec l'en-tête CORS, que la page peut lire, et un JSON qui porte `message`) ; et que l'empreinte SHA-1 des contours livrés (`public/data/massifs-bra.json`) est **celle que data.gouv.fr publie** pour le fichier d'origine. Hors saison, ce contrôle ne devient donc jamais rouge : il ne lit pas de bulletin. `tests/contract/avalancheKeyed.contract.ts` lit un vrai bulletin (le Mont-Blanc, **un seul appel**) quand le secret facultatif `METEOFRANCE_API_KEY` est ajouté au dépôt, et sinon **se saute** ; un 404 est une note (hors saison), un 401 ou 403 est `[injoignable]` (la clé du dépôt est refusée ou a expiré, ce qui ne dit rien de la porte). **Jamais sur une PR** : la clé est personnelle et son quota est celui de son propriétaire, un envoi de plus ne doit pas le consommer.

**Réalisé (K3).** `tests/contract/soil.contract.ts` lit ICON par Open-Meteo avec le vrai code (`buildSoilUrl`, `mapSoil`, puis `soilProfile`, `snowOutlook`, `waterBalance`) : les douze séries sont remplies, sept jours d'heures, **les unités sont celles que le code suppose** (°C, m³/m³, m, mm), les ordres de grandeur (sol entre -40 et 60 °C, humidité entre 0 et 1, neige de moins de 10 m) et un bilan de sept jours à Lyon. **Il ne compare pas encore la forme à une capture** : le 28 décembre 2026 le service répondait 429 (quota quotidien) à la machine de développement comme à GitHub, la vraie réponse n'a pas pu être lue avant le code. `tests/contract/soilProbe.contract.ts` (temporaire, sans aucune assertion, ne peut pas échouer) imprime les vraies réponses de huit variantes de modèle au prochain contrôle ; quand elles auront été lues, la capture `tests/fixtures/live/soil-lyon.json` remplacera la réponse construite à la main, `expectSameShape` rejoindra ce contrôle et la sonde sera retirée (BACKLOG.md, Écarts constatés).

**Le budget d'appels réels** (décision du 28 décembre, après la question « tu explose mes quotas ? »). Aucun test d'une modification ne parle à un service réel : les essais unitaires refusent toute requête non simulée (MSW, `onUnhandledRequest: 'error'`), les essais de bout en bout ont un garde-fou qui fait échouer toute requête hors de la liste fermée `ALLOWED_EXTERNAL_HOSTNAMES`. Les seuls appels réels sont : (1) le contrôle des sources, une fois par semaine (environ 28 vérifications, surtout Open-Meteo, depuis les adresses partagées de GitHub : les quotas par adresse ne sont pas ceux du propriétaire), et sur une PR seulement si elle touche ses fichiers ; (2) au plus un appel par semaine avec la clé du dépôt, si le secret existe ; (3) mes lectures à la main pour capturer une réponse, **une fois, versionnée ensuite** : une réponse réelle déjà capturée ne se relit pas. Ce que K2 a coûté en appels à la clé de l'utilisateur : une cinquantaine de lectures (les 35 massifs espacés de deux secondes, quelques essais de 404, la capture), faites une fois ; la limite exacte de l'abonnement n'a pas été lue.

### 6.3 Régression visuelle

Captures Playwright sur : accueil mobile, accueil desktop, détail horaire, mode comparaison, fiabilité, état hors ligne, état d'erreur. Chacune en thème clair et sombre.

Masquer uniquement les zones intrinsèquement variables : valeurs numériques, horodatages, tracés de courbes. Ne pas masquer les blocs entiers, sinon la capture ne teste plus la mise en page, qui est précisément ce qu'on protège.

Seuil de tolérance 0,2 % de pixels différents.

**Réalisé (J9).** Les captures portent l'étiquette `@visual` (`npm run e2e:visual` ne joue qu'elles) et se trouvent dans `tests/e2e/visual.spec.ts` et dans la capture « lecture rapide » de `tests/e2e/quick.spec.ts`. Onze écrans, chacun en clair et en sombre, à 1280 px (`chromium`) et à 380 px (`mobile-380`) : l'accueil, la vue heure par heure, les 15 jours, les modèles, **la comparaison des modèles** (le feuillet du bas de l'onglet Modèles, seul), la fiabilité, la feuille « Quand ? » (la feuille seule, dans son état le plus chargé), l'état d'erreur (la prévision échoue et rien n'est en cache), le bandeau de **vigilance orange** (le bandeau seul, c'est lui qui ouvre le relevé), la page servie hors ligne, et la lecture rapide (clair seulement). L'horloge est figée et les API sont simulées par `stubApis` : seul un changement de rendu fait échouer. L'onglet Cartes n'est pas photographié (fonds de carte et tuiles viennent du réseau). Firefox et WebKit ne portent aucune référence : ils rendent le texte autrement.

- **Les références viennent de la CI, jamais d'un poste.** Les polices système et le lissage du texte diffèrent d'une machine à l'autre : une référence prise ailleurs ferait échouer la CI, ou obligerait à une tolérance qui laisse passer de vrais défauts. Le workflow `.github/workflows/visual.yml` (« Visual references ») les écrit sur l'exécuteur, les relit une seconde fois à la tolérance de la CI (une référence qui ne se reproduit pas sur la même machine ne vaut rien) et les publie dans l'artefact `visual-references`.
- **Tolérance.** En CI : 0,2 % de pixels différents et l'écart de couleur par pixel par défaut de Playwright (0,2). Sur un poste, les mêmes références se lisent avec une tolérance large (8 % de pixels, écart de couleur de 0,3), car un autre système lisse le texte autrement : il ne reste de cette comparaison que l'attrape-grosses-erreurs, et la vérité est celle de la CI. `CI=1 npm run e2e:visual` applique la tolérance de la CI sur un poste (utile sur le même système que l'exécuteur).
- **Une référence manquante est un échec** (`updateSnapshots: 'none'` dans `playwright.config.ts`), jamais écrite en silence : un nouvel écran n'est pas protégé tant que sa référence n'est pas acceptée.
- **Un écran qui diffère** : l'étape « Upload visual diffs » de `ci.yml` publie, en cas d'échec, l'artefact `visual-diff` (images attendue, obtenue et de différence) et liste les écrans concernés dans le résumé du job.
- **Accepter un changement de rendu voulu : une commande.** Pousser le commit, puis `npm run visual:accept`. Le script pose l'étiquette `update-visual` sur la PR de la branche, attend le workflow, télécharge l'artefact, remplace les images de `tests/e2e/*-snapshots` et s'arrête là : on **relit les images** (`git status`, puis ouvrir celles qui changent), puis on les commite. Il n'emploie que l'API REST de GitHub (CLI `gh` connectée) ; `tests/acceptVisual.test.ts` le fait tourner avec une fausse `gh`. À la main : poser l'étiquette `update-visual` sur la PR (ou lancer le workflow depuis l'onglet Actions, ce que GitHub n'offre qu'une fois le fichier sur la branche par défaut), télécharger l'artefact `visual-references`, puis `tar -xzf visual-references.tar.gz` à la racine du dépôt.
- **Mesures du 28 décembre 2026** (la même suite sur deux machines). Le rendu du bac à sable rejoué contre les références de l'exécuteur diffère sur 22 écrans sur 38, de 0,22 à 0,69 % des pixels (médiane 0,30 %) : au-dessus des 0,2 %, d'où des références qui ne viennent que de la CI. Deux exécutions du workflow, sur deux machines, à dix minutes d'écart, donnent des images **identiques octet pour octet** (38 sur 38) : sur l'exécuteur, le rendu est reproductible. Ce qui peut le changer : une nouvelle image `ubuntu-latest` (polices, rendu), ou une nouvelle version de Chromium par Playwright ; la réponse est alors `npm run visual:accept`, puis relire.
- **Ce qu'on n'accepte pas sans lire.** Une référence acceptée sans être regardée fige un défaut : le premier passage de J9 a montré que le titre du lieu s'affichait en 16 px sans empattement depuis I8 (BACKLOG.md, Écarts constatés du 2026-12-28), ce que la tolérance de 8 % laissait passer.

### 6.4 Régression de performance

Lighthouse CI, budgets bloquants :

```
performance      >= 90
accessibilite    >= 95
bonnes pratiques >= 90
PWA installable  oui
```

Budget de poids : JS initial inférieur à 200 ko gzip, CSS inférieur à 30 ko gzip. Dépassement égale échec du build.

Une page posée ne bouge plus (`tests/e2e/idle.spec.ts`). Une boucle de rendu (un effet qui change l'état dont il dépend, ou une dépendance dont l'identité change à chaque rendu) ne casse aucune assertion fonctionnelle, mais occupe le processeur en permanence : batterie du téléphone, graphiques recréés plusieurs fois par seconde, analyse axe quatre à vingt fois plus lente (c'est ainsi qu'elle a été vue, le 2026-10-08, avec « La prévision a bougé »). Le test demande à chaque onglet, hors la carte dont les tuiles changent légitimement le DOM, de se poser : rester 1,5 s sans la moindre modification du DOM, dans les 20 s. L'échec liste les éléments qui bougent. Au niveau des hooks, les tests de `useDataset` (même objet d'un rendu à l'autre) et de `useForecastDrift` (une seule écriture quand l'appelant reconstruit son tableau à chaque rendu) gardent la cause connue. Quand un test axe devient lent, chercher d'abord ce qui bouge sur une page posée, avant d'allonger son délai.

### 6.5 Régression du service worker

Test Playwright dédié, indispensable dès le lot 3 :

1. Charger la version A, attendre l'activation du SW.
2. Déployer la version B sur le serveur de test.
3. Recharger : le bandeau de mise à jour apparaît.
4. Cliquer « Actualiser » : la version B est active.
5. Vérifier que les caches de la version A ont été supprimés.
6. Vérifier qu'il n'y a **pas** de boucle de rechargement.
7. Vérifier que le cache de tuiles a survécu au déploiement.

### 6.6 Régression d'accessibilité

`axe-core` exécuté sur chaque écran en e2e. Zéro violation de niveau `serious` ou `critical`. Le contraste des tokens de `DESIGN.md` est vérifié par un test unitaire dédié qui calcule les ratios à partir des variables CSS, pour que toute modification de palette échoue immédiatement.

**Un tableau sous chaque graphique (I3).** Chaque graphique (canvas, rose des vents, barres de pluie au quart d'heure) propose « Voir les valeurs » : le tableau de ce qu'il dessine, avec la provenance dans sa légende (prévue, estimée, mesurée) et « – » pour une valeur absente. C'est vérifié, pas laissé à la convention :
- `src/ui/chartValuesGuard.test.ts` (statique) : tout composant de `src/ui/components/` qui contient `role="img"` contient `<ChartValues`, sauf `ReliabilityPanel` dont le tableau est toujours visible (exception testée) ; plus aucun tableau réservé aux lecteurs d'écran (`dataTable`, `visually-hidden` autour d'un `<table>`) ;
- `tests/e2e/values.spec.ts` : sur chaque onglet, chaque `canvas` a son tableau ou son bouton, tous les tableaux s'ouvrent (au moins 6 sur Heures), et axe n'y trouve aucune violation ; Chromium seulement (HTML simple) ;
- `tests/chartValues.ts` (`openValues`) : les tests de composants ouvrent d'abord le tableau, qui n'est rendu qu'ouvert.

**Un contenu replié n'est pas lu (I5).** `axe` ne lit pas le contenu d'un `<details>` fermé, et un bouton qui s'y cache n'est ni visible ni atteignable. L'onglet Fiabilité a douze feuillets repliables : `a11y.spec.ts` et `values.spec.ts` ouvrent d'abord tous les feuillets, comme le ferait l'utilisateur (`openAllSheets`, `tests/e2e/fixtures.ts`), pour que la garde porte sur tout le contenu et non sur ce qui est ouvert d'office. `touch-targets.spec.ts` mesure à 380 px le coup d'œil, le sommaire ouvert et les titres des feuillets (44 px). `reliability.spec.ts` vérifie en vrai, dans le navigateur, que « Voir le détail », le sommaire et le lien de l'onglet Modèles ouvrent le feuillet, y défilent (`toBeInViewport`) et lui donnent le focus, et que le bilan copié finit par l'adresse du lieu. Elle vérifie aussi l'image : « Enregistrer l'image » télécharge un PNG (signature, 1 080 px de large, nom du lieu et du jour) sous Chromium, où le partage de fichier est retiré pour que le repli soit celui que l'on teste. Le rendu canvas n'est pas comparé pixel à pixel (polices et lissage varient d'un système à l'autre) : les tests fixent ce qui est dessiné, où et dans quelle police ; l'image a été relue à la main.

**« Quand ? » (I6).** `tests/e2e/when.spec.ts` (Chromium, Firefox, WebKit et 380 px) joue la feuille en vrai : les pastilles dans l'ordre du temps et une seule choisie, la réponse avec le modèle nommé, le curseur manié au clavier (`End`, `Home`) dont l'heure est dite par `aria-valuetext` et dont la réponse suit une fois posé, la bascule de modèle dite à 72 h (les fixtures enregistrées passent d'ICON-D2 à ECMWF IFS), un seul `status` dans la feuille (pas d'`output`, pas de `aria-live` en plus), et `axe` clair et sombre sur l'état le plus chargé (bascule, liste et pluie affichées). `touch-targets.spec.ts` mesure à 380 px les pastilles et le curseur (44 px), `print.spec.ts` vérifie que la feuille n'est pas imprimée et `quick.spec.ts` qu'elle est absente de la lecture rapide. `visual.spec.ts` photographie la feuille elle-même (`quand-*`, état le plus chargé, barre d'onglets fixe masquée à 380 px) : elle est sous la ligne de flottaison des captures `aujourdhui-*`, qui n'en voient rien. Le rendu pose d'abord AROME puis, quand la vérification locale arrive, ICON-D2 : les essais lisent donc des motifs (un nom de modèle) et non un modèle fixe, et les captures attendent que la page se pose.

**Observation rapide (I7).** `tests/e2e/observe.spec.ts` (Chromium, Firefox, WebKit et 380 px) joue le geste en vrai : les quatre boutons dans l'ordre, rien d'annoncé ni d'annulable au départ, « Il pleut » qui nomme l'heure figée et chaque modèle avec ce qu'il prévoyait, le stockage qui n'a qu'une observation après un second geste dans la même heure, « Annuler » qui la retire. Dans Fiabilité, la section « Vos observations rapides face aux modèles » (repliée d'office, ouverte comme le ferait l'utilisateur) dit « 1 observation sur 8 avant de comparer les modèles », ne conclut rien (aucune phrase « a le plus souvent vu juste »), liste l'observation et la supprime. `axe` clair et sombre passe deux fois : sous « Maintenant » avec la confirmation et « Annuler », puis dans Fiabilité avec le tableau et la liste ouverts (les feuillets arrivent avec les données : on attend le titre de la section avant de tout ouvrir, sinon `openAllSheets` n'ouvrirait rien). `touch-targets.spec.ts` mesure à 380 px les quatre gestes et « Annuler » (44 px) et le sommaire à onze boutons, `print.spec.ts` vérifie que le feuillet n'est pas imprimé et `quick.spec.ts` qu'il est absent de la lecture rapide. Ce qui ne se vérifie pas ici : le jugement n'a de sens qu'après des jours d'usage, et aucun lecteur d'écran réel n'a été essayé (scénario 9 du protocole 6.7).

**Lieu libre (I8).** `tests/e2e/map-point.spec.ts` (Chromium, Firefox, WebKit et 380 px) joue le geste en vrai : un clic droit au centre de la carte radar ouvre « Point 45,7x° N, 4,8x° E » (à un pixel près : l'arrondi au centième donne l'un des voisins du centre), le titre du lieu prend le focus, l'adresse suit (`lat`, `lon` et `vue=carte` conservé), la carte radar est relue sur le point et l'altitude vient de la prévision (161 m) ; le bouton « Ouvrir le point au centre de la carte radar » fait de même au clavier (Entrée) ; la carte de prévision ouvre aussi un point, et l'onglet n'a que deux boutons de ce genre (radar et prévision, pas le désaccord) ; un lieu d'Alsace près du Rhin : un clic droit 140 px à droite du centre tombe en Allemagne, la phrase « hors de la France métropolitaine » est dite, rien ne change, elle tombe à la première flèche du clavier, et le bouton, lui, ouvre le centre, qui est en France. **La page doit être posée avant de viser** : la foudre et la prévision grandissent en recevant leurs données et font descendre la carte (58 px observés), le clic part alors sur le centre d'avant, soit 0,11 degré de latitude trop haut. Ce n'est pas un défaut du geste (Leaflet lit la position du pointeur à l'instant de l'événement), mais un test qui ne l'attend pas devient intermittent : `settled` attend le réseau calme et que la carte ait cessé de bouger. `touch-targets.spec.ts` mesure à 380 px le bouton (44 px). `axe` de l'onglet Cartes, clair et sombre, passe avec le bouton, la phrase d'aide et le réticule. Ce qui ne se vérifie pas ici : l'appui long sur un écran tactile et dans la WebView Android (Playwright joue un clic droit), et un lecteur d'écran réel (scénario 10 du protocole 6.7).

**Fichiers dans l'application Android (I9).** Rien de cela ne se voit sous Chromium : une WebView ne télécharge pas un lien `download`, ignore un `<input type="file">` sans `onShowFileChooser` et n'a pas de partage de fichier, et aucun essai e2e ne tourne dans l'APK. Les tests vérifient donc ce qui se vérifie : la page remet le contenu au pont dans le bon ordre et dit ce qui est vrai (Vitest), la coque range, nomme, borne et expose le fichier (JVM et émulateur). **Non vérifié** : l'ouverture de la feuille de partage, le sélecteur de fichiers et la lecture par l'application choisie, sur un téléphone. À essayer à la main : exporter la sauvegarde puis la restaurer, enregistrer l'image du bilan.

**Bulletin d'avalanche (K2).** `tests/e2e/avalanche.spec.ts` rejoue le feuillet et le réglage de la clé sous axe, en thème clair et sombre : la liste des indices par tranche, les deux `<details>`, le champ de clé masqué avec son bouton « Afficher la clé » et les trois commandes, zéro violation `serious` ou `critical`. À 380 px, « Régler la clé », le lien officiel, les titres repliables et les commandes du réglage font **au moins 44 px** (la case « Afficher la clé » se mesure par sa ligne, comme les autres cases des réglages). Le panneau de la clé est chargé à l'ouverture des réglages : `a11y.spec.ts` attend donc son champ avant de lire les réglages, pour que axe lise le panneau et non son texte d'attente. Un contraste de couleur n'est jamais le seul porteur du sens : le feuillet n'a **aucune couleur de danger**, l'indice est écrit en chiffre et en mot.

**Sol, neige et eau (K3).** `a11y.spec.ts` ouvre tous les feuillets de l'onglet Aujourd'hui avant l'analyse axe, en thème clair et sombre : le feuillet du sol y est donc contrôlé (trois tableaux avec en-têtes de colonne et de ligne, trois régions défilantes nommées et focalisables, aucun contraste inventé : l'encre et le papier du reste de l'application). `tests/e2e/soil.spec.ts` vérifie que chaque région porte `tabindex="0"` et un nom, et que la page ne déborde pas à 380 px.

Cartes : sous la carte de prévision et celle du désaccord, `MapCells` liste les cases les plus marquées (`domain/markedCells.ts`) avec leur distance et leur direction depuis le lieu. Le radar de pluie et les éclairs sont des images de service : leur phrase de synthèse et leur légende restent leur alternative textuelle, et la déclaration d'accessibilité le dit.

### 6.7 Essai avec un lecteur d'écran (manuel, non mené)

Les contrôles automatiques ne trouvent qu'une partie des problèmes. Cet essai se mène avec un lecteur d'écran réel, de préférence par une personne qui l'utilise au quotidien : l'auteur de Relevé n'en utilise pas, et **aucun résultat n'est inscrit ci-dessous tant que l'essai n'a pas eu lieu**.

Combinaisons à couvrir : NVDA avec Firefox et avec Chrome (Windows), VoiceOver avec Safari (iPhone), TalkBack avec Chrome (Android), et TalkBack avec l'application Android (la WebView).

| # | Scénario | À entendre |
|---|---|---|
| 1 | Ouvrir un favori depuis « Lieux favoris » | le nom du lieu, puis « Maintenant » |
| 2 | Lire le bulletin de « Maintenant » | la phrase complète : le modèle nommé, l'écart des autres, la confiance ; le tampon du modèle ; « Pourquoi ce modèle ? » |
| 3 | Parcourir les six onglets | la liste d'onglets, l'onglet courant annoncé comme sélectionné |
| 4 | Heures : lire « Température sur 48 heures » par ses valeurs | le bouton « Voir les valeurs du graphique « Température sur 48 heures » », puis la région et le tableau (légende « prévue », en-têtes de ligne « lundi 14h ») |
| 5 | Cartes : parcourir la liste des cases d'une carte de prévision, changer l'échéance | « Cases les plus arrosées (prévu) », chaque case avec sa distance et sa direction ; le curseur « Échéance de la carte » annonce l'heure |
| 6 | Aujourd'hui : ajouter une alerte | l'éditeur d'alerte, le seuil, la confirmation |
| 7 | Fiabilité : lire le bilan en un coup d'œil | les cinq lignes avec leur provenance (mesuré, prévu, comparé) et les liens vers leurs sections |
| 8 | Aujourd'hui : « Quand ? », lire le bulletin de demain matin, puis une heure lointaine au curseur | le groupe « Heures proposées » et la pastille choisie ; au curseur, l'heure en mots et la distance (« demain 14h, dans 27 h ») sans lire chaque cran ; la phrase du bulletin à cette heure (annoncée une seule fois) ; le changement de modèle et sa raison s'il y en a un |
| 9 | Aujourd'hui : noter « il pleut », puis Fiabilité : lire « Vos observations rapides face aux modèles » | la confirmation (ce que chaque modèle prévoyait, annoncée une seule fois), le bouton « Annuler » ; dans Fiabilité, « n observations sur 8 avant de comparer les modèles », le tableau par modèle (« 2 sur 3 », un tiret quand rien n'est noté) et les boutons « Supprimer l'observation du … » |
| 10 | Cartes : ouvrir un point par « Ouvrir le point au centre de la carte radar », puis en essayer un hors de la France métropolitaine | le bouton ; après l'ouverture, le titre du lieu qui prend le focus et se lit (« Point 45,76° N, 4,84° E ») ; hors de la France, la phrase « Ce point est hors de la France métropolitaine : il n'y a pas de prévision pour lui. » annoncée une fois, sans que rien ne s'ouvre |
| 11 | Aujourd'hui : donner à une alerte « de 22 h à 7 h », la mettre en pause une semaine, puis la reprendre | la liste « Heures concernées » ; avec deux heures identiques, « invalide » et « Choisissez deux heures différentes. » ; la phrase de l'alerte avec sa plage ; le bouton « Mettre en pause » et son groupe nommé par l'alerte ; après la pause, « En pause jusqu'à lundi 15h » et le focus sur « Reprendre » ; après la reprise, le focus sur « Mettre en pause » |
| 12 | Cartes : lire « Comparer mes lieux, 24 heures » avec un lieu ouvert qui n'est pas un favori et un lieu indisponible | la phrase d'introduction (modèles possiblement différents, aucun classement) ; le tableau nommé « Comparaison de mes lieux », ses en-têtes de colonne triables (« trié par ordre croissant » après un clic) ; sur chaque ligne le nom, « hors favoris » pour le lieu ouvert, le mot du temps, les valeurs et le modèle nommé en dernier ; « prévision indisponible » pour le lieu en échec ; « Réessayer les lieux indisponibles », puis le focus sur la région du tableau |

Résultats (une ligne par passage ; « bloquant » : la tâche est impossible, « gêne » : possible mais pénible) :

| Date | Lecteur et navigateur | Scénarios | Résultat | Remarque ou ticket |
|---|---|---|---|---|
| | | | non mené | |

## 7. Jeux de données de référence

À constituer dans `tests/fixtures/` :

- `nominal-summer.json`, `nominal-winter.json`
- `arome-truncated.json` : AROME s'arrête à 36 h, `null` ensuite
- `arome-missing.json` : modèle totalement absent
- `dst-spring.json` : série traversant le dernier dimanche de mars
- `dst-autumn.json` : série traversant le dernier dimanche d'octobre
- `all-dry.json` : précipitations nulles partout, pour le coefficient de variation
- `high-divergence.json` : écart de plus de 5 °C entre modèles
- `malformed-lengths.json` : tableaux de longueurs incohérentes
- `places.json` : Val de Virieu, Golfe du Morbihan, Chamonix, Beauce, Ajaccio

Chaque fixture porte en commentaire la date de capture et ce qu'elle est censée reproduire. Une fixture sans intention documentée finit par être modifiée pour faire passer un test, ce qui détruit sa valeur.

## 8. Commandes

```json
{
  "scripts": {
    "lint": "eslint . --max-warnings 0",
    "format:check": "prettier --check .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --coverage",
    "test:watch": "vitest",
    "e2e": "playwright test",
    "e2e:visual": "playwright test --grep @visual",
    "visual:accept": "bash scripts/accept-visual.sh",
    "store:screens": "STORE_SCREENS=1 playwright test tests/e2e/store-screens.spec.ts --project=mobile-380 --trace off",
    "lighthouse": "lhci autorun",
    "verify": "npm run lint && npm run format:check && npm run typecheck && npm run test && npm run build && npm run e2e"
  }
}
```

Pipeline CI, dans cet ordre, chaque étape bloquante : `lint`, `format:check`, `typecheck`, `test`, `build`, `e2e` (qui joue aussi les captures `@visual`), `lighthouse`. `e2e:visual` ne joue que les captures, et `visual:accept` accepte un changement de rendu voulu (§6.3).
