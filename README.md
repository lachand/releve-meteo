# Relevé

Prévisions météo multi-modèles pour la France métropolitaine. PWA sans
backend, hébergement statique, API gratuites uniquement.

Ce qui distingue ce produit d'un wrapper d'API météo : la **transparence sur
la provenance**. L'application ne dit jamais « il fera 14 °C ». Elle dit
« AROME prévoit 14 °C, les autres modèles s'écartent de 0.8 °C, confiance
élevée ». Voir [AGENTS.md](AGENTS.md) pour le principe complet.

## Ce que fait Relevé

- **Choisit le meilleur modèle pour le lieu, et le justifie.** Sept modèles
  (AROME 1,3 km, AROME France, ICON-D2, ARPEGE, ICON-EU, ECMWF IFS, GFS)
  sont notés à chaque échéance : maille et terrain, qualité en moyenne
  échéance, erreur mesurée ici. Le modèle retenu apparaît en tampon, avec
  une note qui cite ses vrais critères chiffrés. Vous pouvez imposer un
  modèle ; chaque fiche dit ses points forts et ses points faibles.
- **Vérifie les modèles contre le réel.** Les prévisions émises jusqu'à
  sept jours avant sont comparées, sur 30 jours, aux mesures de la station
  la plus proche (Meteostat), à défaut à la réanalyse ERA5, signalée comme
  estimation. Ces scores alimentent directement le choix du modèle.
- **Montre où les modèles se contredisent.** Dans l'onglet Modèles, le
  feuillet « Désaccord » donne, pour la température, le vent et la pluie,
  l'heure des 24 prochaines où les modèles s'écartent le plus, les deux modèles
  qui s'opposent avec leur valeur, la maille de chacun et ce que chacun a
  mesuré ici la veille (mesure de la station ou estimation ERA5, dite). Il dit
  où et de combien, jamais pourquoi : aucune cause météorologique n'est
  inventée.
- **Confronte le modèle au dernier relevé.** Sous la valeur du moment, la
  dernière mesure de la station représentative du lieu et l'écart du
  modèle retenu ; dans l'onglet Fiabilité, chaque modèle face à cette
  mesure, à l'heure du relevé et sur les six dernières heures. Toujours
  station à station : les modèles sont lus au point exact de la station
  et à son altitude, jamais au lieu, pour que l'écart ne mêle pas la
  distance entre les deux.
- **Montre la prévision la plus complète possible** : maintenant, pluie au
  quart d'heure sur 2 h, phénomènes à surveiller sur 72 h (orage, forte
  pluie, neige, verglas, gel, brouillard, vent fort, chaleur, avec leurs
  critères), ruban horaire sur 72 h puis toutes les 3 h jusqu'à 10 jours,
  10 jours avec le modèle retenu chaque jour, éventail de l'ensemble ECMWF
  sur 15 jours, pression, rose des vents, qualité de l'air et pollens.
- **Le bulletin à l'heure de votre choix.** « Quand ? », sous « Maintenant » :
  des pastilles (ce soir, demain 8 h, 14 h, 20 h...) et un curseur sur 72 h.
  La réponse est la phrase du bulletin pour cette heure, avec le modèle
  retenu à ce moment-là ; quand il change, la bascule est dite avec sa
  raison, et sans couverture il n'y a pas de valeur.
- **Les créneaux qui respectent vos seuils.** « Mes seuils », feuillet replié de
  l'onglet Aujourd'hui : vous écrivez une pluie (mm par heure), des rafales,
  une plage de températures et des heures de la journée ; l'application liste
  les créneaux d'au moins 2 heures, dans les 72 heures qui viennent, où la
  prévision du modèle retenu reste dans ces limites (bornes comprises, une
  valeur absente coupe le créneau). Chaque créneau dit son modèle, avec la
  bascule quand il change au milieu, ses valeurs prévues et la part des 51
  membres de l'ensemble ECMWF qui respectent aussi vos seuils. Une liste
  « selon vos seuils », jamais un conseil. Gardés sur l'appareil, repris par la
  sauvegarde.
- **Lune, crépuscules et nuit.** « Astronomie », feuillet replié de l'onglet
  Aujourd'hui : la phase de la lune et son éclairement, son lever et son
  coucher, la prochaine pleine lune et la prochaine nouvelle lune, les trois
  crépuscules, calculés par l'application (étiquette « calculé », formule
  publiée vérifiée contre PyEphem à une minute près), puis la nébulosité
  prévue de la nuit par tranches, avec le modèle nommé, sa bascule et le
  modèle qui complète quand le modèle retenu ne la donne pas. Aucun avis sur la
  nuit.
- **Rang et extrêmes du jour.** « Climat », feuillet replié de l'onglet
  Aujourd'hui : où se place le maximum et le minimum prévus aujourd'hui parmi
  les jours comparables de 1991 à 2020 (les sept jours autour de la date, sur
  trente ans, d'après la réanalyse ERA5 déjà lue pour la normale), puis le
  jour le plus bas et le plus haut de ces jours. Un rang indicatif, dit
  « estimé », jamais un record de station.
- **Trois cartes au premier lancement.** Sur l'accueil, trois cartes disent ce
  que garantit chaque étiquette (observé : une mesure, pastille pleine ;
  estimé : un calcul sur le passé, pastille creuse ; prévu : un modèle nommé,
  jamais présenté comme une mesure), chacune avec un lien « Lire ». Elles ne
  bloquent rien, se ferment une à une ou d'un coup, et la fermeture est
  retenue sur l'appareil (hors sauvegarde ; la purge les remet).
- **Export en tableau (CSV).** « Enregistrer en CSV », à droite du titre du
  relevé horaire (72 heures, puis de 3 à 10 jours au pas de 3 heures) et de
  « Jour par jour » : ce que la section montre, une ligne par heure ou par jour,
  avec l'attribution d'Open-Meteo et la licence des modèles en tête, une colonne
  de provenance pour chaque valeur, le modèle retenu à chaque ligne et, quand
  il en a complété un autre, le modèle donneur. Une valeur absente est une
  cellule vide, jamais 0. Fabriqué sur l'appareil, téléchargé sur le web, remis
  à la feuille de partage dans l'application Android ; rien n'est envoyé.
- **Pluie, neige, pluie et neige mêlées.** Les millimètres affichés sont des
  millimètres d'eau, la neige y étant comptée en équivalent eau ; la neige
  fraîche s'écrit à part, en centimètres, au rapport fixe d'Open-Meteo de 0,7
  cm par millimètre d'eau (un rapport de modèle, pas une mesure de terrain).
  La phase se lit dans les quantités annoncées : pluie, neige, ou « pluie et
  neige mêlées » (un symbole à part, une goutte et un flocon), jamais « de
  pluie » sous un symbole de neige ; quand rien ne dit ce qui tombe, l'écran
  dit « précipitations ». Sur Maintenant, le relevé horaire, les jours,
  l'onglet « 15 jours », les lieux suivis et leur comparaison, le quart
  d'heure, le créneau sec, l'éventail d'ensemble, « Quand ? », « Pourquoi les
  modèles divergent », la dérive de la prévision, l'alerte « pluie ou neige à
  venir » et la note de pluie du widget, la ligne « Sur 24 h » que
  l'application Android écrit elle-même, et le bilan du sol (qui dit
  « précipitations » : sa série ne donne pas la phase). Restent « pluie » à
  dessein : la vérification des prévisions, les mesures et relevés, les seuils
  que vous choisissez, la couche « Pluie » de la carte et les colonnes du CSV
  (BACKLOG, K15 et K18).
- **Juger les modèles chez vous.** « Qu'y a-t-il dehors ? », sous
  « Maintenant » : un geste (il pleut, sec, brouillard, neige) fige ce que
  chaque modèle prévoyait pour l'heure, et le dit tout de suite. Dans
  Fiabilité, « Vos observations rapides face aux modèles » compte combien de
  fois chacun avait raison, sans rien conclure avant 8 observations ; une
  valeur absente est « non noté », jamais « sec ». Gardé sur l'appareil et
  dans la sauvegarde.
- **Ouvrir un point de la carte.** Sur la carte radar et la carte de
  prévision, un clic droit, un appui long ou le bouton « Ouvrir le point au
  centre de la carte » (un réticule, les flèches du clavier déplacent la
  carte) ouvre le relevé de ce point, arrondi à 1 km environ et nommé par ses
  coordonnées. Hors de la France métropolitaine, la carte dit qu'il n'y a pas
  de prévision.
- **Comparer mes lieux.** Dans l'onglet Cartes, un tableau met côte à côte les
  favoris et le lieu ouvert (marqué « hors favoris » quand il n'en est pas un) :
  temps, valeur du moment, extrêmes, pluie et rafales sur 24 h, et **le modèle de
  chaque ligne**, nommé : deux lieux peuvent suivre deux modèles différents.
  Aucun classement ; les colonnes se trient au clic. Au plus quatre prévisions se
  chargent à la fois ; un lieu en échec se redemande seul, sans toucher aux autres.
- **Retrouver les lieux ouverts ces derniers temps.** Quand la recherche a le
  focus et qu'on n'a rien tapé, elle propose les cinq derniers lieux ouverts
  (sans les favoris, déjà dans la barre, ni le lieu ouvert) ; un bouton efface
  la liste. Gardée sur l'appareil seulement, hors de la sauvegarde ; « Purger
  les données locales » l'efface, avec le dernier lieu.
- **Cartographie** : radar observé sur les deux dernières heures, satellite
  observé sur les deux dernières heures (images de Meteosat toutes les dix
  minutes : l'infrarouge, de jour comme de nuit, et le type de nuage, de jour
  seulement ; le type de nuage dit pourquoi il ne montre rien quand le soleil
  est trop bas, au lieu d'une image noire), éclairs observés, carte de
  prévision sur 48 h (six couches du modèle retenu : pluie, neige cumulée sur
  24 h, température, vent avec sa flèche, rafales et orage ; une case tous
  les 12,5 km sur 100 km autour du lieu, valeurs écrites dans les cases, une
  case sans valeur dite vide et jamais zéro ; AROME ne donnant pas la neige,
  la carte la lit chez AROME France, à la demande, et le dit) et carte des favoris en
  étiquettes de station, sur un fond de carte sépia. **Les mesures des
  aérodromes voisins** (relais d'observations) se posent sur la carte de
  prévision à l'heure en cours, en étiquettes datées marquées observées, à
  côté de la case prévue ; aucune quantité de neige observée n'est affichée.
- **Mer et houle** pour les lieux du littoral seulement : hauteur, période et
  origine des vagues, **houle** (vagues venues de loin) et **clapot** (levé par
  le vent sur place) séparés, température de l'eau en surface, et niveau de la
  mer avec les prochaines pleines et basses mers quand il varie d'au moins
  0,5 m (sinon l'écart est dit, et rien n'est annoncé : « pas de marée sensible
  ici »). Tout est une prévision de modèle, dite telle : ni mesure de bouée ni
  marégraphe, ni avis de navigation (le SHOM et la vigilance « vagues-submersion »
  restent la référence). Une grandeur que le service ne donne pas est dite, jamais
  remplacée par un zéro.
- **Cours d'eau** (feuillet replié, tous les lieux, **il ne lit rien tant qu'il est
  replié**) : la hauteur d'eau et le débit de la station de mesure la plus
  proche qui a transmis (à 20 km ou moins), l'âge de la mesure, l'évolution sur
  3 heures, les extrêmes et la courbe des 48 dernières heures, avec son tableau
  heure par heure et l'état de la donnée (brute, validée). Une valeur que la
  station a mesurée est dite observée ; un débit calculé par le producteur à
  partir de la hauteur est dit estimé, avec le mot du producteur. Une station
  muette est sautée et dite ; un trou de mesure reste un trou de courbe. Hub'Eau
  ne donne aucun seuil : Relevé ne dit jamais qu'un niveau est haut, bas ou
  dangereux, et renvoie vers Vigicrues, la vigilance officielle.
- **Sol, neige et eau** (feuillet replié, tous les lieux) : température du sol
  à 0, 6, 18 et 54 cm, humidité du sol en cinq couches, hauteur de neige au sol
  et bilan « pluie moins ET0 » sur sept jours, la formule écrite. Tout vient
  d'**ICON (DWD)**, nommé, qui n'est pas le modèle retenu (AROME et ARPEGE ne
  donnent ni le sol ni la neige au sol), et reste une prévision indicative sur une
  maille de plusieurs kilomètres : ni verdict « sec » ou « détrempé », ni conseil
  d'arrosage, de semis ou de traitement. Une grandeur qu'ICON ne donne pas est
  dite, jamais remplacée par un zéro. **Avec la clé de Météo-France** (la même
  que pour le bulletin d'avalanche, et l'API « Données d'observation »
  souscrite), un bloc à part cite le sol et la neige **mesurés** à la station du
  réseau la plus proche (à 50 km ou moins) : température du sol à 10, 20, 50 et
  100 cm, état du sol avec les mots de Météo-France, hauteur de neige, avec le
  nom de la station, sa distance et son altitude, et l'âge de la mesure. Ce sont
  des mesures, marquées observées, jamais mêlées aux prévisions d'ICON ; le bloc
  ne lit la station que quand le feuillet est ouvert, et un capteur que la
  station ne publie pas est dit, jamais remplacé par un zéro. **La liste des
  stations et la mesure horaire de trois stations ont été vérifiées sur de
  vraies réponses** (29 décembre 2026 ; Lyon-Bron, qui mesure le sol,
  Lyon-Tête d'Or, qui ne le mesure pas, et Aiguilles Rouges-Nivose, qui ne
  mesure que la neige : voir BACKLOG.md, tâche K3c).
- **Actualisation automatique des prévisions** (Réglages) : toutes les heures
  (par défaut), toutes les 2 heures ou jamais. Relevé ouvert, la prévision du
  lieu affiché est relue à l'échéance, sans quitter l'écran, seulement quand la
  page est visible et le réseau disponible. Application fermée, ce qui se fait
  dépend de la plateforme et est dit en toutes lettres : Android recalcule les
  widgets au rythme choisi (jamais sous 15 minutes, jamais sans réseau, retardé
  par l'économie d'énergie) ; Chrome et Edge, une fois Relevé installé et la
  veille activée, relisent quand le navigateur le décide (souvent 12 heures ou
  plus) ; Firefox, Safari et iOS ne font rien. Seuls les favoris et les lieux à
  alertes sont relus (cinq au plus), et tout s'arrête à la première limite
  d'appels du service gratuit. La dernière actualisation en arrière-plan est
  datée dans les Réglages.
- **Vigilance Météo-France officielle** du département, sans clé : bandeau
  en tête du relevé dès le jaune, avec période (l'heure où elle commence, telle
  que le bulletin la donne), heure du bulletin et lien vers la carte officielle ;
  distincte des phénomènes calculés par Relevé. Un bulletin trop ancien est dit
  tel, avec sa date : l'application ne l'affiche jamais comme une vigilance verte.
- **Bulletin d'avalanche Météo-France, facultatif** pour un lieu dans l'un des
  35 massifs (Alpes, Pyrénées, Corse) : l'indice de risque de 1 à 5 par tranche
  d'altitude, écrit en chiffre et avec le mot de Météo-France, la phrase du
  bulletin, les pentes, les départs spontanés et déclenchés, la tendance du
  lendemain, l'heure d'émission et l'échéance (heure de Paris) et le lien
  officiel. Le bulletin est **cité tel que publié** : aucun résumé, aucun
  verdict, aucune couleur de danger de la part de Relevé, et un bulletin périmé
  est dit tel, jamais montré. Il demande une **clé personnelle et gratuite** que
  vous créez sur le portail des API de Météo-France et collez dans les Réglages :
  elle reste sur l'appareil (ni sauvegarde, ni bilan, ni journal), n'est envoyée
  qu'à Météo-France, et sans elle l'application ne demande rien. Le massif d'un
  lieu se trouve sur l'appareil, dans les contours officiels livrés avec
  l'application : seul le numéro du massif part, jamais la position.
- **Hier, prévu contre réel, et échéances courtes.** Pour hier, ce que
  chaque modèle prévoyait la veille face aux mesures de la station ; de 1 à
  12 h, des notes établies sur les prévisions que l'application enregistre
  elle-même (« en collecte » tant qu'il manque des heures comparables, donc
  seulement quand elle est ouverte) ; et le biais de chaque modèle la nuit,
  le matin, l'après-midi et le soir, dit sans jamais corriger les valeurs.
- **Les probabilités de pluie annoncées sont-elles justes ?** Chaque lecture de
  l'ensemble ECMWF garde, sur l'appareil, la probabilité de pluie annoncée pour
  demain (la part des 51 membres qui prévoient au moins 1 mm), lue vers 24 h
  avant midi. Le jour fini, la station dit s'il a plu (observé) ; quand elle
  n'a pas assez mesuré, la réanalyse ERA5 le dit, avec six jours de recul et
  l'étiquette « estimé » (jamais une mesure). Le feuillet « Probabilités
  vérifiées » de l'onglet Fiabilité compare, par tranche (moins de 10 %, 10 à
  30 %... 90 % et plus), la probabilité annoncée à la part de jours réellement
  pluvieux. « En collecte » tant qu'il manque des jours (30 jours vérifiés, dont
  10 annoncés entre 10 et 90 %, 8 jours par tranche) : rien n'est conclu avant,
  un jour que rien ne tranche est abandonné, jamais compté sec. Gardé sur
  l'appareil seulement, 365 jours au plus, repris par la sauvegarde.
- **Le modèle fait-il mieux que « demain comme aujourd'hui » ?** Le feuillet
  « Règles simples » de l'onglet Fiabilité met, pour la prévision émise la
  veille, l'erreur de chaque modèle sur le maximum du jour, le minimum du jour
  et le vent moyen du jour à côté de celle de deux règles sans modèle : la
  mesure de la veille prise pour la prévision du jour, et la normale 1991-2020.
  La pluie se compte en jours bien annoncés (un jour de pluie : 1 mm au moins),
  face à « toujours la situation la plus fréquente ». Tout se compare sur les
  mêmes jours, avec la provenance de la référence (station : observé,
  réanalyse ERA5 : estimé). « En collecte » sous 10 jours comparables (pour la
  pluie, 3 jours de pluie et 3 jours secs au moins) : aucun chiffre avant. La
  plus basse de la ligne est marquée, même quand c'est une règle simple qui
  gagne, mais aucun verdict n'est rendu : la limite de l'échantillon (au plus
  30 jours) est dite en tête, ainsi que le fait que la règle la plus fréquente
  est avantagée.
- **Pratique** : meilleur créneau sans pluie, production solaire estimée
  si vous saisissez la puissance crête (une estimation, sans orientation ni
  masques), feuille de registre imprimable. Pas de verdicts d'usage (vélo,
  linge...) : trop subjectifs.
- **Alertes personnelles** : des seuils par lieu (gel, chaleur, pluie,
  rafales), vérifiés à chaque ouverture sur 72 h, avec le modèle qui les
  franchit. Chaque règle peut ne compter que certaines heures de
  prévision (de 22 h à 7 h par exemple) et se mettre en pause (24 heures,
  jusqu'à demain 7 h, une semaine) ; la pause reprend d'elle-même et dit
  jusqu'à quand. La page, la veille en arrière-plan et les notifications
  d'Android jugent la plage et la pause par la même fonction.
- **Veille en arrière-plan**, sans serveur : là où le navigateur le permet
  (Chrome ou Edge, application installée), le service worker recharge de
  temps en temps la prévision des favoris et des lieux à alertes, avec la
  même cascade de modèles, et notifie une alerte franchie ou une vigilance
  orange ou rouge. Ailleurs, l'interface dit que les alertes sont vérifiées
  à l'ouverture.
- **Reste transparent** : chaque valeur dit quel modèle la produit ; une
  donnée empruntée à un autre modèle est nommée ; les changements de modèle
  sont marqués, jamais lissés ; l'incertitude est une bande hachurée.
- **Ressemble à un carnet de météorologue** : papier de registre, encre de
  plume, pictogrammes du temps au trait (lune la nuit), flèches de vent,
  thème sombre.
- **Cinq styles au choix** (Réglages, « Style », avec un aperçu de chacun) :
  le carnet (l'aspect d'origine), **Console** (un poste de pilotage dense, rail
  d'icônes à gauche), **Gazette** (une une de journal, des mots à la place des
  icônes), **Ciel** (doux et arrondi, barre d'onglets flottante) et **Lisible**
  (grands caractères, contraste maximal, un mot sur chaque bouton). Chacun existe
  en clair et en sombre, indépendamment de Clair, Sombre et Auto. Le style change
  l'aspect et la mise en page, jamais les données ni leur provenance : les
  marques d'observé, d'estimé et de prévu et les couleurs officielles de la
  vigilance restent les mêmes. Aucun texte ne sort de son cadre, de 320 px à un
  grand écran (vérifié sur le rendu réel, [TESTING.md](TESTING.md) 6.8).
- **Fonctionne hors ligne** (PWA installable), sans backend et sans clé d'API
  obligatoire (une seule est facultative : celle de Météo-France, pour le
  bulletin d'avalanche et la mesure d'une station, que vous créez vous-même).
- **Cartes persistantes** : le fond de carte regardé est gardé sur l'appareil
  (sept jours sans retourner au serveur, puis tant que le réseau manque), dans
  le navigateur comme dans l'application Android, et la purge des données
  locales l'efface.

Plan de la refonte : [ROADMAP.md](ROADMAP.md). Avancement par lot et écarts
constatés : [BACKLOG.md](BACKLOG.md).

Le déploiement continu se fait via Cloudflare Workers Builds, connecté au
dépôt GitHub : build `npm run build`, puis `npx wrangler versions upload`
(ou `deploy` sur la branche de production), configuré par `wrangler.jsonc`
(assets de `dist`, repli sur `index.html`).

## Développement

```
npm install
npm run dev       # serveur de développement
npm run verify    # lint, format, typecheck, tests, build, e2e
npm run contract  # appelle les vrais services (réseau) : leur forme n'a-t-elle pas changé ?
python3 scripts/generate-stations.py   # rafraichir la liste des stations
npm run visual:accept   # accepter un changement de rendu voulu (captures de référence, voir ci-dessous)
```

Les tests e2e ne font aucun appel réseau : ils rejouent des réponses
réelles enregistrées (`tests/fixtures/live/`) avec une horloge figée. Si
le Chromium attendu par Playwright n'est pas installé, indiquer le binaire
disponible par `PW_CHROMIUM_PATH`. Firefox et WebKit
(joués en CI) s'installent en local avec `npx playwright install --with-deps
webkit` (ou `firefox`), puis `--project=webkit` ; pour retrouver un essai trop
juste, ajouter `--workers=3 --repeat-each=3 --retries=0`.

Les captures de régression visuelle (étiquette `@visual`) sont comparées à des
références **produites par la CI, jamais sur un poste** (les polices et le lissage
du texte diffèrent d'une machine à l'autre). Après un changement de rendu voulu :
pousser le commit, puis `npm run visual:accept` (CLI `gh` connectée) ; relire les
images qui changent avant de les commiter. Détail dans
[TESTING.md](TESTING.md) section 6.3.

Le service worker est désactivé en développement (`npm run dev`), sauf avec
`VITE_SW=1 npm run dev`. En cas de comportement inexplicable côté PWA
(contenu périmé, écran blanc après une modification), commencer par
« Application » puis « Unregister » dans les outils de développement du
navigateur avant toute autre investigation, ou lancer `npm run sw:reset`
(voir [SERVICE_WORKER.md](SERVICE_WORKER.md) section 11).

## Application Android et widgets

Un habillage Android (dossier `android/`) embarque le build web dans une
WebView et ajoute trois widgets (une vignette 1×1, un petit et un moyen) qui
disent le modèle retenu, la confiance (hors vignette, qui la dit à l'oreille)
et l'âge de leur contenu. Le contenu est calculé par la même
logique TypeScript que la page, dans une WebView sans interface lancée par
WorkManager : rien n'est récrit en Kotlin. APK de test : artefact
`releve-debug-apk` du workflow « Android », et pré-publication `apk-latest`
(page des publications du dépôt). Les widgets suivent le style et le clair ou sombre
choisis dans l'application (Réglages, Style), avec les polices du téléphone. Détails,
limites et suite dans [WIDGET_ANDROID.md](WIDGET_ANDROID.md).

**Mises à jour de l'application.** Comme l'APK n'est dans aucun magasin, et que
la page qu'elle embarque ne change qu'avec elle, l'application Android propose
elle-même la mise à jour : un bandeau (« Plus tard » ou « Télécharger ») et une
section « Application Android » des réglages, qui dit la version installée, celle
de la publication, son empreinte SHA-256 (calculée par GitHub) et permet de
relire la publication. Une seule requête anonyme, sans paramètre, au plus toutes
les six heures, vers l'API publique de GitHub : ni position ni version installée
n'en partent. Rien ne s'installe sans vous : le lien s'ouvre dans le navigateur du
téléphone, et Android demande de confirmer. Absent d'un navigateur. Voir
[ARCHITECTURE.md](ARCHITECTURE.md), section 4.13.

**Google Play (préparation, rien n'est publié).** Le même code se construit en
deux variantes : `direct` (l'APK de GitHub, avec les mises à jour ci-dessus) et
`play` (le paquet `.aab` de Google Play, qui ne cherche aucune mise à jour hors du
magasin). Le niveau d'API visé est 36 (Android 16), l'application passe à bord à
bord et au retour prédictif, la sauvegarde automatique d'Android est coupée, et la
[page de confidentialité](public/confidentialite.html) décrit chaque service
contacté (un essai la compare au code). Ce qu'il reste à faire, et qui ne peut
l'être que par le propriétaire du compte (compte développeur, clé de signature,
réponses des questionnaires, test fermé), est dans
[PLAY_STORE.md](PLAY_STORE.md).

## Documentation

| Fichier | Contenu |
|---|---|
| [AGENTS.md](AGENTS.md) | Règles non négociables, protocole de travail, point d'entrée |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Couches, signatures TypeScript, schémas IndexedDB, payloads API |
| [DESIGN.md](DESIGN.md) | Tokens, typographie, maquettes, règles de rendu |
| [SERVICE_WORKER.md](SERVICE_WORKER.md) | Spécification du service worker et du cache |
| [TESTING.md](TESTING.md) | Tests unitaires, intégration, e2e, non-régression |
| [BACKLOG.md](BACKLOG.md) | Lots, tâches, critères de sortie |
| [ROADMAP.md](ROADMAP.md) | Plan de la refonte « Relevé 2 » |
| [WIDGET_ANDROID.md](WIDGET_ANDROID.md) | Widget Android : essais, architecture, limites |
| [PLAY_STORE.md](PLAY_STORE.md) | Publication sur Google Play : ce qui est prêt, ce que seul le propriétaire du compte peut faire |

## Stack

```
Vite + TypeScript strict + React 18
Chart.js 4 (graphiques)
Leaflet 1.9 (carte)
Vitest + Testing Library + MSW (tests unitaires et intégration)
Playwright (e2e, visuel)
ESLint + Prettier
```

## Sources de données

Toutes gratuites ; une seule, facultative, demande votre propre clé (celle de
Météo-France : le bulletin d'avalanche et la mesure d'une station) :

- [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) : les sept modèles
  déterministes, l'ensemble ECMWF, les prévisions passées (Previous Runs),
  la réanalyse ERA5, la qualité de l'air et les pollens CAMS, la mer (vagues,
  houle, température de l'eau, niveau de la mer), le géocodage ;
- [Meteostat](https://meteostat.net/) (CC BY 4.0) : relevés horaires
  des stations, seules les sources d'observation étant retenues ;
- [NOAA Aviation Weather Center](https://aviationweather.gov/) : bulletins METAR
  des aérodromes français, relayés toutes les demi-heures par une tâche
  planifiée du dépôt qui publie un fichier statique (aucun serveur n'est
  exploité, voir [ARCHITECTURE.md](ARCHITECTURE.md), section 4.9) : la mesure
  d'un aérodrome voisin sous « Maintenant » ;
- [Hub'Eau](https://hubeau.eaufrance.fr/) (Eaufrance, Office français de la
  biodiversité, [Licence Ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence/),
  sans clé) : les stations hydrométriques et leurs mesures de hauteur et de débit,
  lues quand le feuillet « Cours d'eau » est ouvert (voir
  [ARCHITECTURE.md](ARCHITECTURE.md), section 4.25) ;
- [GitHub](https://docs.github.com/rest/releases/releases) : la publication
  de la dernière APK, lue par l'application Android seulement, pour proposer
  ses mises à jour (voir plus haut) ;
- [RainViewer](https://www.rainviewer.com/) : radar ;
- [EUMETSAT](https://view.eumetsat.int/) (EUMETView) : éclairs observés par
  l'imageur d'éclairs du satellite MTG, et images des nuages (infrarouge et
  type de nuage) de son imageur FCI ;
- [Vigilance Météo-France](https://vigilance.meteofrance.fr/fr) (Licence
  Ouverte) : vigilance départementale, lue sans clé dans le dossier public où
  Météo-France dépose ses bulletins (le plus récent, jamais plus vieux que la
  veille ; un bulletin de plus de 30 heures est dit trop ancien, jamais lu
  comme « verte ») ;
- [Bulletin d'avalanche Météo-France](https://meteofrance.com/meteo-montagne)
  (Licence Ouverte) : le bulletin d'estimation du risque d'avalanche (BRA) d'un
  massif, lu dans l'API officielle de Météo-France avec la clé personnelle que
  l'utilisateur a saisie (le bucket public n'en a que l'archive du lendemain) ;
  les contours des 35 massifs viennent du jeu « Archive des bulletins avalanches »
  de data.gouv.fr (Licence Ouverte 2.0, déposé le 26 novembre 2026), livrés avec
  l'application ;
- [Observations des stations Météo-France](https://portail-api.meteofrance.fr/)
  (Licence Ouverte 2.0) : le sol et la neige mesurés à la station la plus proche,
  lus dans l'API « Données d'observation » avec votre clé personnelle pour cette
  API (à défaut, celle du bulletin d'avalanche), quand le feuillet « Sol, neige
  et eau » est ouvert (voir
  [ARCHITECTURE.md](ARCHITECTURE.md), section 4.26) ;
- IGN Admin Express (Licence Ouverte) : contours simplifiés des
  départements, pour situer un lieu hors ligne ;
- [OpenStreetMap](https://www.openstreetmap.org/) (ODbL) : fond de carte.

Attribution complète dans l'application, page « Sources et licences ».

**Usage non commercial.** L'API gratuite d'Open-Meteo est réservée à un usage
non commercial (au-delà, un abonnement est requis). Relevé convient donc à un
usage personnel, associatif ou pédagogique ; le proposer comme service payant,
avec publicité ou à une entreprise exigerait d'abord un accès commercial à
Open-Meteo. Les relevés Meteostat sont sous CC BY 4.0, sans clause non
commerciale (page de licence de Meteostat lue le 28 décembre 2026 ; ce dépôt
écrivait auparavant CC BY-NC, voir [BACKLOG.md](BACKLOG.md), Écarts constatés),
à condition de citer Meteostat et ses fournisseurs. Les conditions de
RainViewer et d'OpenStreetMap pour une diffusion large sont dans
[PLAY_STORE.md](PLAY_STORE.md), section 7.

Infoclimat demande une clé ou un compte : il n'est pas intégré (voir
[BACKLOG.md](BACKLOG.md), Écarts constatés).

## Licence

[MIT](LICENSE).
