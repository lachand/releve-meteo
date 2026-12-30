# Publier Relevé sur Google Play

État au 28 décembre 2026 (tâche J10) : **rien n'est publié**. Ce document dit ce que le dépôt prépare, ce que seul le propriétaire du compte Google Play peut faire, les réponses proposées aux questionnaires de la console, et ce qui n'a pas pu être vérifié depuis ce dépôt.

## 1. Qui fait quoi

| Préparé dans le dépôt (testé)                                                                                 | Seulement par le propriétaire du compte                                          |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Deux variantes du même code : `direct` (APK GitHub) et `play` (paquet Google Play, sans mise à jour par lien) | Ouvrir le compte développeur, payer les frais, passer la vérification d'identité |
| Niveau d'API visé 36, comportements d'Android 15 et 16 traités, essais sur émulateur API 36                   | Choisir le nom de paquet définitif (`fr.releve.meteo` par défaut, **permanent**) |
| Paquet `.aab` fabriqué par la CI à chaque envoi, signé quand les secrets existent                             | Générer la clé d'envoi, créer les quatre secrets GitHub, la garder en lieu sûr   |
| Page de confidentialité `public/confidentialite.html`, liée depuis l'application, vérifiée contre le code     | Donner à la console l'adresse publique de cette page, et une adresse de contact  |
| Textes de la fiche en français (§5) dont la longueur est vérifiée par un essai                                | Relire et coller les textes, choisir l'adresse de contact publique               |
| Captures d'écran 1080 x 2160 et graphique de présentation 1024 x 500 (`npm run store:screens`)                | Relire les images, fournir l'icône si l'actuelle ne convient pas                 |
| Réponses proposées aux questionnaires (§6), avec les jugements à porter nommés                                | Répondre dans la console : c'est le propriétaire qui engage sa déclaration       |
| Liste des points à décider avant une diffusion large (§7)                                                     | Décider, puis recruter les testeurs du test fermé, lancer la publication         |

## 2. Ce que Google Play exige (relevé le 28 décembre 2026)

| Exigence                                                                                                                                                                                         | État                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Niveau d'API visé : 36 (Android 16) pour toute nouvelle application et toute mise à jour depuis le 31 août 2026 ; 35 au moins pour rester proposée aux nouveaux utilisateurs d'appareils récents | **Fait** : `compileSdk = 36` et `targetSdk = 36`, gardés par `BuildPolicyTest`. Source : documentation Android, page « Target API level requirements for Google Play apps » (`developer.android.com/google/play/requirements/target-sdk`), lue le 28 décembre 2026. À relever quand Google relève son exigence. |
| Format `.aab` (Android App Bundle)                                                                                                                                                               | **Fait** : `:app:bundlePlayRelease`, construit par la CI à chaque envoi (artefact `releve-play-aab-signed` ou `releve-play-aab-unsigned`).                                                                                                                                                                      |
| Signature : Play App Signing, clé d'envoi du propriétaire                                                                                                                                        | **À faire par le propriétaire** (§4). Google re-signe l'application distribuée avec sa propre clé ; la clé d'envoi ne sert qu'à prouver que l'envoi vient du compte.                                                                                                                                            |
| Adresse d'une politique de confidentialité, publique                                                                                                                                             | **Fait côté dépôt** : `public/confidentialite.html`, servie à `<adresse du site>/confidentialite.html`. **À faire** : donner l'adresse du site à la console (je ne la connais pas : elle dépend du déploiement).                                                                                                |
| Formulaire « Sécurité des données »                                                                                                                                                              | **Réponses proposées** en §6, avec les jugements à porter.                                                                                                                                                                                                                                                      |
| Classification du contenu, public cible, annonces, accès                                                                                                                                         | **Réponses proposées** en §6.                                                                                                                                                                                                                                                                                   |
| Compte personnel créé après le 13 novembre 2023 : un test fermé avec au moins 12 testeurs inscrits pendant 14 jours consécutifs avant la production                                              | **À faire par le propriétaire** si le compte est personnel (règle lue dans l'aide de Play Console pendant la préparation ; elle a déjà changé et **est à confirmer dans la console**). Un compte d'organisation n'y est pas soumis mais demande un numéro D-U-N-S.                                              |
| Vérification des développeurs Android (Google)                                                                                                                                                   | Annoncée par Google : application en septembre 2026 au Brésil, en Indonésie, à Singapour et en Thaïlande, puis dans le monde en 2027. Elle concerne aussi l'APK GitHub installée hors Play ; à relire avant 2027.                                                                                               |
| Nom de paquet                                                                                                                                                                                    | `fr.releve.meteo`. **Définitif dès le premier envoi.** Il doit être libre sur Google Play (non vérifiable d'ici) ; le propriétaire le confirme avant la création de l'application.                                                                                                                              |

## 3. Deux versions du même code

`android/app/build.gradle.kts` définit deux variantes :

- **`direct`** : l'APK de test publiée sur GitHub (`apk-latest`). L'application y propose ses mises à jour par un lien (J11, `src/domain/apkUpdate.ts`).
- **`play`** : le paquet de Google Play. Google Play interdit à une application de se mettre à jour par une autre voie que lui : la page n'y cherche aucune version et n'y propose aucun fichier ; elle dit seulement que les mises à jour viennent de Google Play. Le canal est la variante elle-même (`BuildConfig.CHANNEL`), lue par la page au travers du pont `ReleveAndroid.appVersion()` ; une application dont le canal est inconnu ne cherche rien non plus.

**Les deux ne s'installent pas l'une sur l'autre.** L'APK GitHub est signée par la clé de debug du dépôt, l'application Google Play par la clé de Google : Android refuse d'installer l'une par-dessus l'autre. Pour passer de l'une à l'autre : _Réglages > Sauvegarde > Exporter mes données_, désinstaller, installer l'autre, puis _Restaurer une sauvegarde_.

## 4. Fabriquer et signer le paquet (une fois)

1. Générer la clé d'envoi sur un poste de confiance (JDK installé), **hors du dépôt** :

   ```bash
   keytool -genkeypair -v -keystore releve-upload.jks -alias upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

   Garder le fichier `.jks` et ses mots de passe dans un gestionnaire de mots de passe. Avec le format par défaut de `keytool` (PKCS12), le mot de passe de la clé est **le même** que celui du fichier : `keytool` ignore une autre valeur de `-keypass`, et la signature échouerait ensuite (« Get Key failed »). Saisir donc la même valeur dans les deux secrets de mot de passe. `.gitignore` refuse déjà `*.jks`, `*.p12` et `keystore.properties`.

2. Encoder le fichier pour GitHub : `base64 -w0 releve-upload.jks` (sous macOS : `base64 -i releve-upload.jks`).

3. Créer quatre secrets dans _Settings > Secrets and variables > Actions_ du dépôt :

   | Secret                        | Contenu                              |
   | ----------------------------- | ------------------------------------ |
   | `PLAY_UPLOAD_KEYSTORE_BASE64` | le fichier `.jks`, encodé en base 64 |
   | `PLAY_UPLOAD_STORE_PASSWORD`  | le mot de passe du fichier de clés   |
   | `PLAY_UPLOAD_KEY_ALIAS`       | l'alias (`upload` dans la commande)  |
   | `PLAY_UPLOAD_KEY_PASSWORD`    | le mot de passe de la clé            |

4. Lancer le workflow « Android » (_Actions > Android > Run workflow_, ou un envoi sur `main`). Ses étapes « Decode the Play upload key », « Play bundle » et « Check the Play bundle signature » fabriquent le `.aab`, vérifient sa signature avec `jarsigner` et le rangent comme artefact `releve-play-aab-signed`. **Sans les secrets**, le paquet est fabriqué quand même, non signé (`releve-play-aab-unsigned`) : la CI dit ainsi chaque fois que le paquet se construit, longtemps avant le jour d'une publication. Les pull requests ne signent jamais.

5. Le même paquet se fabrique sur un poste : `npm run build`, puis, avec les quatre variables `RELEVE_UPLOAD_KEYSTORE` (chemin du fichier), `RELEVE_UPLOAD_STORE_PASSWORD`, `RELEVE_UPLOAD_KEY_ALIAS` et `RELEVE_UPLOAD_KEY_PASSWORD`, `cd android && ./gradlew :app:bundlePlayRelease`. Le fichier sort dans `android/app/build/outputs/bundle/playRelease/`.

6. Premier envoi : dans la console, créer l'application, puis une version (test fermé d'abord), y déposer le `.aab`, et accepter Play App Signing quand la console le propose.

Le numéro de version (`versionCode`) est le numéro d'exécution du workflow : il croît à chaque construction, ce que Google Play exige à chaque envoi. Il vient du compteur du fichier `android.yml` : si ce fichier était recréé, ou le dépôt copié ailleurs, le compteur repartirait de 1 et Google Play refuserait le paquet (un numéro déjà utilisé). Garder alors un décalage dans `build.gradle.kts`. D'après l'aide de Play Console, une clé d'envoi perdue peut être remplacée sur demande, Play App Signing gardant la vraie clé de signature ; à confirmer dans la console avant d'en avoir besoin.

## 5. La fiche

Les trois blocs ci-dessous sont lus par `tests/playStore.test.ts` : un texte qui dépasse la limite de la console (30, 80 et 4000 caractères) ou qui perd la mention d'indépendance fait échouer la CI.

### Nom de l'application (30 caractères au plus)

```text
Relevé : météo France
```

### Description courte (80 caractères au plus)

```text
Prévisions météo pour la France : quel modèle dit quoi, et jusqu'où s'y fier.
```

### Description complète (4000 caractères au plus)

```text
Relevé est une application météo pour la France métropolitaine qui dit d'où vient chaque chiffre.

Elle ne dit jamais seulement « il fera 14 °C ». Elle dit « AROME prévoit 14 °C, les autres modèles s'écartent de 0,8 °C, confiance élevée » : le modèle retenu, l'écart entre les modèles, et ce qui est mesuré, estimé ou prévu.

CE QUE VOUS TROUVEZ
• Les prévisions heure par heure et sur plusieurs jours, avec les modèles AROME, ARPEGE, ICON, ECMWF et GFS comparés côte à côte.
• Une confiance expliquée, et le bilan des écarts passés entre ce qui était prévu et ce qui a été observé.
• Le radar de pluie, le satellite, les éclairs et la vigilance de Météo-France.
• Facultatif, avec une clé gratuite que vous créez vous-même chez Météo-France : le bulletin d'avalanche en montagne, cité tel que publié, et le sol et la neige mesurés à la station la plus proche.
• Des widgets pour l'écran d'accueil et des notifications pour vos lieux, avec des alertes que vous réglez vous-même.
• Un fonctionnement hors ligne avec les dernières prévisions chargées.
• Un thème clair et un thème sombre, des caractères agrandis, et un tableau de valeurs sous chaque graphique.

CE QUE RELEVÉ NE FAIT PAS
• Pas de compte, pas de publicité, pas de mesure d'audience.
• Vos lieux et vos réglages restent sur votre téléphone.
• Votre position n'est lue que si vous touchez « Ma position ».

SOURCES ET LICENCES
Prévisions : Open-Meteo, qui redistribue des modèles de Météo-France, du DWD, du CEPMMT et de la NOAA. Observations : Météo-France et Meteostat. Cours d'eau : Hub'Eau (Eaufrance). Radar : RainViewer. Satellite et éclairs : EUMETSAT. Fonds de carte : OpenStreetMap. Le détail et les licences sont dans l'application, page « Sources, licences et méthode ».

Relevé est un projet indépendant, sans but commercial. Il n'est pas édité par Météo-France, et n'est affilié à aucun des organismes cités.
```

Les apostrophes droites ne sont pas obligatoires : la console accepte aussi `’`. Chaque phrase du texte dit ce que l'application fait aujourd'hui ; si une fonction disparaît, le texte se corrige dans le même changement.

### Informations de la fiche

- **Catégorie** : Météo. **Application gratuite**, sans achat intégré, sans publicité.
- **Adresse de contact** (publique sur la fiche) : au choix du propriétaire. Le dépôt n'en contient aucune, et ce document n'en invente pas.
- **Site web** : l'adresse du site déployé, ou la page du projet `https://github.com/lachand/releve-meteo`.

### Images

| Élément                   | Exigence de la console (à relire dans la console)                               | Dans le dépôt                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Icône                     | PNG 512 x 512, 1 024 Ko au plus                                                 | `public/icons/icon-512.png` (15 Ko). La console applique elle-même les coins arrondis.          |
| Graphique de présentation | 1024 x 500                                                                      | Fabriqué par `npm run store:screens` : `store-screens/00-graphique-de-presentation.png`.        |
| Captures de téléphone     | 2 à 8 images ; côté de 320 à 3840 px ; le grand côté au plus le double du petit | Six images de 1080 x 2160 (`store-screens/01-` à `06-`), contenu fixe (Lyon, données simulées). |

`npm run store:screens` demande un build à jour (`npm run build`) ; les images sortent dans `store-screens/`, hors dépôt. **Elles ne montrent ni les cartes (fonds de tuiles simulés) ni l'application Android elle-même** : le propriétaire peut les remplacer par des captures réelles de son téléphone.

L'icône de l'application installée (`android/app/src/main/res/drawable/ic_launcher.png`, 192 x 192) est une image unique, pas une icône adaptative : les lanceurs d'Android 8 et plus peuvent la poser sur un fond blanc, et le lint Android le signale. Une icône adaptative est un travail de design à part (BACKLOG, idées).

## 6. Questionnaires de la console : réponses proposées

Ce sont **des propositions prudentes**, pas une déclaration faite à la place du propriétaire : la console engage la responsabilité de celui qui répond, et des cases ont changé de place avant. Le texte de la page de confidentialité et ces réponses doivent dire la même chose.

### Contenu de l'application

| Question                                                        | Réponse proposée                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Politique de confidentialité                                    | `<adresse du site>/confidentialite.html`                                                                                                                                                                                                                                            |
| L'application contient-elle des annonces ?                      | Non                                                                                                                                                                                                                                                                                 |
| Accès à l'application                                           | Toutes les fonctions sont accessibles sans compte ni identifiant                                                                                                                                                                                                                    |
| Application d'actualités, de santé, financière, gouvernementale | Non (Relevé affiche des données de Météo-France, mais n'est pas l'application d'un organisme public)                                                                                                                                                                                |
| Public cible                                                    | **18 ans et plus** (prudence : une application qui s'adresse aux enfants doit respecter la politique « Familles », ce que Relevé ne vise pas)                                                                                                                                       |
| Autorisations sensibles                                         | Position au premier plan seulement (« Ma position »), demandée au toucher et jamais en arrière-plan ; notifications (les alertes que l'utilisateur règle lui-même). Aucun SMS, aucun accès aux fichiers (le sélecteur de fichiers d'Android et la feuille de partage s'en chargent) |
| Classification du contenu (IARC)                                | Toutes les réponses sont « non » : violence, sexualité, langage, substances, jeux d'argent, contenu généré par les utilisateurs, partage de position avec d'autres utilisateurs, achats. La note attendue est « tous publics » ; c'est la console qui la calcule.                   |

### Sécurité des données

| Question de la console                                                                                                    | Réponse proposée                                                    | Raison, et jugement à porter                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L'application collecte-t-elle ou partage-t-elle des données ?                                                             | **Oui**                                                             | La console appelle « collecte » toute transmission hors de l'appareil, quel qu'en soit le destinataire : les coordonnées d'un lieu partent vers Open-Meteo.                                                                                                                  |
| Toutes les données sont-elles chiffrées en transit ?                                                                      | **Oui**                                                             | HTTPS seulement (`usesCleartextTraffic="false"`, gardé par `ManifestPolicyTest`).                                                                                                                                                                                            |
| Peut-on demander la suppression des données ?                                                                             | **Oui**                                                             | « Purger les données locales » (Réglages) efface tout ce que Relevé garde ; il n'y a ni compte ni serveur de l'éditeur. Les services tiers gardent leurs journaux : la page de confidentialité le dit.                                                                       |
| Position approximative                                                                                                    | Collectée, **partagée**, fonction de l'application, **facultative** | Les coordonnées du lieu regardé partent vers Open-Meteo (prévisions), une boîte arrondie au dixième de degré vers Hub'Eau (cours d'eau, seulement quand le feuillet est ouvert), et une zone vers EUMETSAT (satellite, éclairs), RainViewer et OpenStreetMap (vignettes).    |
| Position précise                                                                                                          | Collectée, **partagée**, fonction de l'application, **facultative** | « Ma position » envoie les coordonnées de l'appareil **sans arrondi** à Open-Meteo : la précision est celle du capteur (moins de 3 km² : « précise » pour la console).                                                                                                       |
| Historique de recherche dans l'application                                                                                | Collecté, partagé, fonction de l'application, facultatif            | Le texte tapé dans la recherche d'un lieu part vers le service de géocodage d'Open-Meteo. **Jugement** : déclaré par prudence ; un propriétaire qui y voit une simple requête sans historique peut ne pas le déclarer.                                                       |
| Informations personnelles, financières, santé, messages, photos, fichiers, contacts, identifiants d'appareil, diagnostics | **Aucune**                                                          | Rien de cela ne quitte l'appareil. Le journal de diagnostic de l'application reste local.                                                                                                                                                                                    |
| Données traitées de manière éphémère ?                                                                                    | **Non déclaré**                                                     | **Jugement** : la console admet qu'une position utilisée seulement le temps de répondre soit « éphémère ». Relevé ne garde rien côté serveur (il n'en a pas), mais ne peut pas dire ce que les services tiers conservent : la lecture prudente est de ne pas s'en prévaloir. |
| « Partage » ou seulement « collecte » ?                                                                                   | **Partage**                                                         | **Jugement** : les services nommés sont des tiers que l'éditeur ne contrôle pas. La console prévoit une exception pour un prestataire qui traite des données pour le compte de l'éditeur ; elle est à relire dans la console avant de s'en servir.                           |
| Adresse IP                                                                                                                | Non déclarée                                                        | Chaque service la voit, comme tout site web ; la console n'a pas de catégorie pour elle. **Jugement** à confirmer par le propriétaire ; la page de confidentialité le dit en toutes lettres.                                                                                 |
| Examen de sécurité indépendant                                                                                            | Non                                                                 | Aucun audit par un tiers n'a eu lieu.                                                                                                                                                                                                                                        |

**Clé facultative de Météo-France (K2, 28 décembre 2026).** Le bulletin d'avalanche se lit avec une clé que l'utilisateur crée lui-même sur le portail des API de Météo-France et saisit dans les Réglages. Elle reste sur l'appareil (ni sauvegarde, ni bilan, ni journal de diagnostic, effacée par « Purger les données locales ») et n'est envoyée qu'à `public-api.meteofrance.fr`, dans un en-tête, avec le **numéro du massif** du lieu regardé, jamais ses coordonnées. Sans clé, rien n'est envoyé. Pour le formulaire : le numéro du massif désigne une zone de montagne entière, c'est une **position approximative** de plus, déjà déclarée « collectée, partagée, facultative » ; la clé est un identifiant que Météo-France a délivré à l'utilisateur, et la console n'a pas de catégorie « clé d'API » : la plus proche est « Informations personnelles, identifiants utilisateur ». **Jugement** : la déclarer par prudence (collectée, partagée, facultative, fonction de l'application) tant que le propriétaire n'a pas tranché ; la ligne « Aucune » du tableau parle de ce que Relevé n'envoie à personne. La fiche dit « Pas de compte » au sens de Relevé (aucun compte chez l'éditeur) : le compte de Météo-France se crée chez Météo-France, dans le navigateur, et la fiche dit que la clé se crée soi-même chez eux. La fiche n'emploie pas le mot « officiel » (un essai le garde) : le bulletin y est « de Météo-France », et la fiche dit déjà que Relevé n'est pas édité par Météo-France.

**Sol et neige mesurés à une station (K3b, 29 décembre 2026), avec leur propre clé (K16, 30 décembre 2026).** Avec une clé pour cette API (celle que l'utilisateur saisit pour les stations, ou à défaut celle du bulletin), et seulement quand le feuillet « Sol, neige et eau » est ouvert, Relevé lit la liste nationale des stations d'observation (la même pour tout le monde, rien de la personne) puis le **numéro** d'une à trois stations proches du lieu, choisies sur l'appareil : jamais les coordonnées. Pour le formulaire : le numéro d'une station désigne, à quelques dizaines de kilomètres près, la zone regardée, c'est la même **position approximative** déjà déclarée « collectée, partagée, facultative », et la clé est le même genre d'identifiant que pour le bulletin (il y en a désormais deux possibles, chacune gardée sur l'appareil et envoyée au seul `public-api.meteofrance.fr`) : rien de plus à déclarer, la ligne existante couvre les deux. « Tester la clé » envoie la clé saisie, même avant son enregistrement, pour une seule lecture (le bulletin du Mont-Blanc, ou la liste des stations) : la page de confidentialité le dit. Le texte de la page de confidentialité le dit (un essai le garde).

## 7. Points à décider avant une diffusion large

Trouvés en relisant les conditions des fournisseurs le 28 décembre 2026 (pages lues ce jour-là ; elles changent). Aucun ne bloque un test fermé de quelques personnes ; tous comptent si le nombre d'utilisateurs croît.

1. **Fonds de carte OpenStreetMap.** La politique d'usage des tuiles (`operations.osmfoundation.org/policies/tiles/`) demande à une application native d'envoyer un `User-Agent` qui la nomme, de **ne pas envoyer de `Referer`**, de ne jamais se faire passer pour un navigateur, et interdit de pré-télécharger des tuiles pour un usage hors ligne. Or l'application Android est une WebView : elle envoie le `User-Agent` de Chrome et un `Referer` `https://appassets.androidplatform.net/`, et **Réglages > Cartes hors ligne** (`OfflineMapsPanel`) télécharge des tuiles à l'avance. Le service peut bloquer un usage important « sans préavis ». **Depuis le 29 décembre 2026**, la page garde aussi, sur l'appareil, les tuiles réellement affichées (sept jours sans retourner au serveur, ce que la même politique demande de faire au moins ; `src/pwa/tileCache.ts`) : c'est de la mise en cache, pas du pré-téléchargement, et elle réduit les requêtes, sans changer les en-têtes (le `User-Agent` et le `Referer` restent ceux de la WebView). Trois voies : retirer le téléchargement hors ligne de la variante `play` et faire passer les tuiles par la coque (en-têtes conformes) ; changer de fournisseur de fond de carte ; ou accepter le risque tant que l'audience reste petite.
2. **RainViewer.** Son API publique se dit « réservée à un usage personnel et éducatif » et « non destinée aux applications commerciales à fort volume » ; l'attribution avec lien est obligatoire (déjà affichée sur la carte). Une application gratuite, sans publicité, d'un particulier, est à la limite de ce que ces mots couvrent : le propriétaire décide, ou demande à RainViewer. La page dit aussi que l'accès peut s'arrêter sans préavis.
3. **Open-Meteo.** Son accès gratuit est réservé à un usage non commercial (README, « Usage non commercial »). Tant que l'application reste gratuite et sans publicité, elle y est ; une monétisation changerait la réponse. Chaque appareil interroge depuis sa propre adresse : il n'y a pas de quota commun à épuiser.
4. **Meteostat.** Sa page de licence dit aujourd'hui « Creative Commons Attribution 4.0 » (usage commercial compris) et demande de citer Meteostat et ses fournisseurs de données ; le dépôt écrivait « CC BY-NC » (voir BACKLOG, « Écarts constatés »). L'attribution est dans l'application.
5. **Éclairs et zone envoyée à EUMETSAT.** La zone d'éclairs est centrée sur le lieu exact (celle du satellite est arrondie au demi-degré). Arrondir aussi la zone d'éclairs réduirait ce qui part ; c'est une idée du BACKLOG, pas une exigence de Google.
6. **Position précise sans arrondi** : « Ma position » envoie les coordonnées du capteur. Arrondir à 0,01 degré (environ 1 km, bien en dessous de la maille des modèles) enverrait moins de précision sans rien changer à la réponse du formulaire : la console appelle « précise » toute position à moins de 3 km². Idée du BACKLOG.

## 8. Ce qui n'a pas été vérifié

- **Rien n'a été essayé sur un téléphone réel** : ni le bord à bord d'Android 15 et 16, ni le retour prédictif, ni les widgets, ni l'installation du paquet Google Play. L'émulateur API 36 de la CI joue les deux premiers (`MainActivityTest`) et range une capture de l'écran parmi les images des widgets (artefact `widget-screens`).
- **Un vrai envoi à Google Play** : le paquet n'a jamais été déposé dans la console ; sa signature est vérifiée par `jarsigner` avec une clé jetable, pas avec la vôtre.
- **L'interface de Play Console** : ses libellés et l'emplacement de ses cases ont changé plusieurs fois. Les réponses du §6 sont écrites d'après l'aide de Google lue pendant la préparation, pas d'après la console.
- **Le résultat de la revue de Google** : un refus ou une demande de précisions est possible ; la page de confidentialité et le formulaire disent la même chose, et c'est ce qu'elle regarde.
- **Le thème automatique dans la WebView** : la WebView peut ne pas suivre le thème sombre du système avec le thème Android actuel (`Theme.Material.Light.NoActionBar`). La couleur des barres suit ce que la page affiche, donc reste cohérente ; le choix du thème dans les Réglages marche dans tous les cas. À regarder sur un appareil.

## 9. Après la première publication

- Chaque mise à jour : pousser sur `main` (la CI fabrique et signe le paquet), télécharger l'artefact, le déposer dans la console. Le numéro de version croît tout seul.
- Quand Google relève le niveau d'API exigé : changer `compileSdk` et `targetSdk` (`android/app/build.gradle.kts`), lire les « changements de comportement » d'Android correspondants, mettre à jour `BuildPolicyTest` et l'image de l'émulateur de `android.yml`.
- Quand la page de confidentialité ou le formulaire de sécurité des données doivent changer (nouvelle source, nouvelle donnée envoyée) : `tests/privacyPage.test.ts` échoue tant que la page ne nomme pas le nouvel hôte ; le formulaire de la console se met à jour à la main.
