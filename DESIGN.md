# DESIGN.md

## 1. Direction

**Sujet** : le carnet d'un météorologue. Un instrument de mesure tenu à la plume, pas une application météo grand public. L'audience sait déjà ce qu'est un modèle de prévision, ou vient l'apprendre. Le travail de la page est de rendre lisible ce qui est mesuré, ce qui est estimé, ce qui est incertain, et quel modèle parle.

**Le vocabulaire visuel vient du monde du sujet** : papier de registre quadrillé, filet de marge rouge, encre bleu-noir de stylo-plume, pictogrammes du temps dessinés au trait d'encre et rehaussés de lavis discrets, flèches de vent, tampon d'encre, annotations en italique. Pas de dégradés de ciel, pas de photo de fond, pas d'icônes en relief ou animées. L'interface a l'aspect d'un relevé, parce que c'est ce qu'elle est. (Évolutions du 2026-09-28 : pictogrammes demandés à la place de l'étiquette texte seule ; puis les symboles synoptiques de l'OMM, jugés difficilement compréhensibles par l'utilisateur, remplacés par des pictogrammes lisibles sans légende, et les barbules de vent par des flèches, voir section 5.)

**Élément signature** : la bande d'incertitude en hachures diagonales. Là où toutes les applications météo tracent une courbe unique et confiante, celle-ci trace la courbe du modèle retenu sur une bande hachurée représentant l'écart entre modèles. Quand les modèles s'accordent, la bande disparaît presque. Quand ils divergent, elle s'ouvre visiblement. L'incertitude devient une forme, pas un badge. Le même principe vaut pour l'éventail de l'ensemble ECMWF au-delà de dix jours.

**Deuxième signature** : le tampon « MODÈLE RETENU ». Le nom du modèle est aussi visible que la température, à la couleur du modèle, accompagné d'une note manuscrite qui dit pourquoi ce modèle (maille, terrain, erreur mesurée ici).

**Risque assumé** : la confiance n'est pas encodée par la couleur. La couleur appartient exclusivement au modèle. La confiance est encodée par la **texture du trait**, comme sur un relevé tracé à la main : trait plein pour élevée, tireté pour moyenne, pointillé pour faible. Une légende permanente en bas du graphique rend l'apprentissage immédiat.

## 2. Palette

Papier crème et encre de plume en clair, « carnet de nuit » (encre claire sur papier bleu-noir) en sombre. Les couleurs de tracé des modèles sont dérivées de la palette Okabe-Ito, distinguable pour les trois formes principales de daltonisme. Contraste d'au moins 3:1 sur le papier pour les éléments graphiques (WCAG 1.4.11) ; un nom de modèle composé à sa couleur l'est en grand corps (22 px gras et plus), sinon il est à l'encre avec une pastille de couleur.

```css
:root {
  /* Surfaces : papier de registre */
  --papier:        #F2EDE2;  /* fond, papier vergé crème */
  --papier-haut:   #FBF8F1;  /* feuillets, panneaux */
  --papier-creux:  #E9E2D3;  /* champs, zones en retrait, squelettes */
  --grille:        #D6CCB8;  /* filets, grille sépia */
  --grille-faible: #E4DCCB;  /* grille secondaire */

  /* Encre */
  --encre:         #1C2733;  /* encre bleu-noir */
  --encre-faible:  #5B6570;  /* annotations, unités */
  --marge:         #AC4336;  /* filet de marge rouge, onglet actif */

  /* Tracés de modèle */
  --arome:         #005B8F;  /* bleu profond */
  --arome-france:  #2F7FB5;  /* bleu ciel */
  --icon-d2:       #3B7D4F;  /* vert tendre */
  --arpege:        #B35300;  /* vermillon foncé */
  --icon-eu:       #00664B;  /* vert bleuté */
  --ecmwf:         #7D6300;  /* ocre */
  --gfs:           #9B4E7E;  /* pourpre */

  /* Signaux */
  --alerte:        #A32020;  /* vigilance, seuil franchi */
  --observe:       #1C2733;  /* provenance mesurée : encre pleine */
  --estime:        #5B6570;  /* provenance estimée : encre affaiblie */
  --risque-faible: #6D6455;  /* niveaux de risque : intensité d'encre */
  --risque-modere: #9A4B21;
  --risque-fort:   #A32020;

  /* Vigilance Météo-France : couleurs officielles, toujours avec le mot */
  --vigilance-verte:  #31AA35;
  --vigilance-jaune:  #F5D63D;
  --vigilance-orange: #EC8A19;
  --vigilance-rouge:  #D21C1C;
}
```

Mode sombre, activé par `prefers-color-scheme` et surchargeable dans les réglages : papier `#131920`, feuillet `#1A222B`, encre `#E8E1D2`, encre faible `#A39A8B`, marge `#E0715F`, modèles éclaircis (`--arome #5AB0E8`, `--arome-france #8FC6EA`, `--icon-d2 #7FC78F`, `--arpege #EE9150`, `--icon-eu #3FBF98`, `--ecmwf #D9B640`, `--gfs #D08FB8`). Valeurs complètes dans `src/ui/styles/tokens.css`, seule source de vérité.

Contraste : toute paire texte sur fond atteint AA (4,5:1 pour le corps, 3:1 pour le texte large).

## 3. Typographie

Quatre rôles.

```css
:root {
  --font-titre:   'EB Garamond', 'Iowan Old Style', Georgia, serif;  /* titres, annotations */
  --font-display: 'IBM Plex Sans Condensed', system-ui, sans-serif;  /* étiquettes, capitales */
  --font-corps:   'IBM Plex Sans', system-ui, sans-serif;            /* texte courant */
  --font-donnee:  'IBM Plex Mono', ui-monospace, monospace;          /* valeurs */
}
```

- **Titres** (nom du lieu, titres de feuillet) en EB Garamond 600 : le serif à contraste des registres imprimés.
- **Annotations du météorologue** (justification du modèle, notes, états calmes) en EB Garamond italique. Jamais une fonte cursive fantaisie.
- **Règle centrale inchangée** : toute valeur mesurée ou prévue est composée en `--font-donnee`, avec `font-variant-numeric: tabular-nums`, à un corps supérieur à son étiquette. Les chiffres ne bougent pas quand la valeur change.
- Étiquettes d'axe, surtitres et en-têtes de colonne en `--font-display`, capitales, interlettrage large.

Pas : `--pas-xs` 11 px, `--pas-s` 13 px, `--pas-m` 16 px, `--pas-l` 22 px, `--pas-xl` 40 px, `--pas-xxl` 64 px (température du moment).

**Lecture rapide : l'échelle agrandie ne vaut que pour l'accueil.** Le réglage « Lecture rapide » fait passer `--pas-s`, `--pas-m` et `--pas-l` à 17, 20 et 28 px, **sur l'accueil seulement** : `<main data-vue>` (posé par `App.tsx`) vaut `jour` pour l'onglet Aujourd'hui et `accueil` quand aucun lieu n'est ouvert, et la règle de `tokens.css` ne cible que ces deux valeurs. L'en-tête, la barre d'onglets, les réglages et les autres vues gardent l'échelle de la lecture complète : deux lectures ne diffèrent que par ce que l'accueil montre et par sa taille de texte, jamais par la navigation. Posée sur `:root`, l'échelle agrandissait toute la page (mesures du 1er janvier : « Modèles » passait de 7 691 à 9 610 px de haut à 380 px, les libellés des onglets à 20 px débordaient de leur onglet sur tous les téléphones, et à 320 px le bouton de localisation sortait de l'écran de 32 px). Les graphiques dessinent leur texte eux-mêmes (canevas) et ne suivent pas cette échelle : une autre raison de ne pas l'étendre. Gardé par `src/ui/styles/reading.test.ts` (la portée de la règle) et par `tests/e2e/quick.spec.ts` (la taille mesurée sur chaque vue, l'en-tête et la barre d'onglets identiques dans les deux lectures, pas plus de débordement à 320 px).

Chargement : `woff2` auto-hébergés dans `public/fonts/`, `font-display: swap`, sous-ensemble latin (qui couvre le français, « œ » compris), précachés par le service worker. Pas de CDN de polices : cela casserait le hors ligne.

## 4. Grille et espacement

Unité de 4 px (`--esp-1` à `--esp-12`), `--rayon` 2 px (un relevé, pas une carte de visite), `--largeur-max` 1180 px. Points de rupture 640 px et 1024 px, conception mobile d'abord.

Le fond de page est un papier de registre : grille sépia (pas majeur 40 px, mineur 8 px) et grain très léger (bruit SVG à 5 %), retirés à l'impression. Sur grand écran, un filet de marge rouge vertical court à gauche de la colonne. Le contenu est posé sur des **feuillets** (`Section`) : papier plus clair, filet d'encre sous le titre, ombre de papier à peine perceptible.

## 5. Encodages visuels, table de référence

Cette table est normative. Aucun composant ne doit inventer un autre encodage.

| Information | Encodage | Jamais |
|---|---|---|
| Modèle | Couleur du tracé ; en texte, pastille de couleur ou tampon en grand corps | Autre chose que la couleur |
| Modèle retenu à l'instant présent | Tampon encadré double filet, incliné de -2,5°, « MODÈLE RETENU » ou « CHOIX MANUEL » | Badge anonyme |
| Justification du choix | Note en italique, une phrase par critère réel du score | Formule générique |
| Confiance | Texture du trait : plein, tireté 6-3, pointillé 2-3 | Couleur, emoji, feu tricolore |
| Dispersion inter-modèles, éventail d'ensemble | Bande hachurée diagonale à 45° | Aplat translucide |
| Provenance observée | Encre pleine, pastille circulaire pleine | Vert |
| Provenance estimée | Encre affaiblie, pastille circulaire creuse | Rouge, orange |
| Provenance prévue | Encre normale, sans pastille | Pastille |
| Provenance calculée (lune, crépuscules) | Encre normale, sans pastille, le mot « calculé » dit dans le titre de chaque tableau et dans la note | Pastille (ce n'est pas une mesure), « prévu » (aucun modèle météo n'y est pour rien), mélange avec une valeur météo |
| Donnée complétée par un autre modèle | Mention « Complété, faute de donnée chez X : champ : Y » | Complément silencieux |
| Transition de modèle | Filet vertical tireté (graphiques, ruban horaire, frise) + nom du nouveau modèle | Aucun marqueur |
| Condition météo (code WMO) | Pictogramme au trait d'encre (soleil, lune la nuit, nuage, gouttes, flocons, éclair, brouillard), lavis `--picto-*` discrets, intensité par le nombre de gouttes ou de flocons, + étiquette texte française (visible ou accessible) | Icône sans texte, icône en relief ou animée, soleil en pleine nuit |
| Phase de l'eau qui tombe (K15) | Lue des **quantités** annoncées (part de l'eau tombée en neige), le code de temps ne décidant que sans quantité : pluie, neige, ou « pluie et neige mêlées » (une goutte, un flocon, une goutte, sous le nuage de pluie). Les mm sont dits **d'eau** dès qu'il y a de la neige, la neige fraîche s'écrit à part en **cm**, une phase inconnue se dit « précipitations » (6.28) ; la même règle vaut partout où la donnée porte la phase, et « précipitations » partout où elle ne la porte pas (6.29) | « de pluie » sous un symbole de neige, des mm de neige qui ne le disent pas, « pluie » par défaut quand la phase manque, un mélange présenté comme observé |
| Nébulosité | Pictogramme du ciel affiné par la nébulosité de l'heure (soleil seul, soleil et petit nuage, nuage devant le soleil, deux nuages) ; valeur chiffrée en % dans « Maintenant » | Huitièmes (octas) sans explication |
| Vent | Flèche qui pointe là où va le vent, trait plus épais quand il forcit (seuils 20, 40, 60 km/h), cercle si calme (moins de 5 km/h) + vitesse chiffrée + « du SO » écrit (d'où il vient) | Flèche sans direction écrite, flèche animée, barbule sans explication |
| Rose des vents | Un pétale par secteur, qui pointe d'où vient le vent, long du nombre d'heures, découpé par force (lavis sépia `--rose-1` à `--rose-4`, mêmes seuils que la flèche) ; calme au centre ; couronne de boussole graduée ; phrase de synthèse (« Vent dominant du sud : 34 heures sur 48, surtout faible ») et modèles des heures | Graphique polaire générique, aplats translucides sans repère |
| Niveau de risque d'un phénomène | Intensité d'encre (`--risque-*`) + mot « faible », « modéré », « fort » | Feu tricolore |
| Vigilance Météo-France | Bandeau pleine largeur, filet `--alerte`, en tête du relevé ; pastille cerclée d'encre à la couleur officielle du niveau (`--vigilance-*`) + mot « jaune », « orange », « rouge » + source et heure du bulletin | Icône seule, couleur sans mot, vigilance présentée comme un calcul de Relevé |
| Bulletin d'avalanche (K2) | L'indice écrit en chiffre **et** avec le nom que Météo-France lui donne (« 2 (limité) »), par tranche d'altitude, en gras ; les textes du bulletin cités tels quels, en `data-provenance="forecast"` ; heure d'émission et échéance dites | Couleur de danger (échelle européenne comprise), pastille, jauge, résumé ou verdict de Relevé, bulletin périmé montré comme celui du jour |
| Donnée périmée | Bandeau d'horodatage en haut du contenu | Griser le contenu |

Condition météo : le code WMO est traduit en pictogramme (`src/ui/symbols/WeatherSymbol.tsx`, jour ou nuit selon `isDay`) et en étiquette (`src/ui/weatherCodePresentation.ts`). Le symbole n'est jamais la seule information : il porte l'étiquette comme nom accessible, ou l'étiquette est affichée à côté. Un code absent ou inconnu n'affiche aucun symbole plutôt qu'un symbole par défaut trompeur. Une planche de légende complète est présente dans l'onglet « Heure par heure ». Aucun code de temps ne dit le mélange de pluie et de neige : son symbole se dessine d'après les quantités (6.28), même quand le code n'en dit rien.

## 6. Maquettes

### 6.0 Structure

Un carnet à intercalaires. En-tête « page de registre » (marque, recherche, favori, réglages ; puis nom du lieu en serif, fil département · altitude · terrain · coordonnées, date du relevé en italique), puis six onglets collants (sous 640 px, une barre fixe en bas de l'écran, à portée du pouce, avec un pictogramme au trait et un libellé court par section), puis la vue active. L'onglet ouvert est dans l'URL (`?vue=`), avec le lieu (`?lat=&lon=&nom=&alt=&dep=`).

| Onglet | Contenu |
|---|---|
| Aujourd'hui | Maintenant (symbole, température, relevé chiffré, tampon, justification) ; pluie au quart d'heure (2 h) ; phénomènes sur 72 h ; ruban 24 h ; tendance 5 jours ; repères du jour ; qualité de l'air et pollens |
| Heure par heure | Température 48 h et bande d'incertitude ; précipitations 48 h ; ruban 72 h ; ruban 3 h jusqu'à 10 jours ; pression ; rose des vents ; légende des symboles |
| 15 jours | Liste de 10 jours (modèle retenu chaque jour) ; éventail de l'ensemble ECMWF sur 15 jours |
| Radar | Carte OpenStreetMap et radar RainViewer |
| Modèles | Tampon et justification ; frise de la cascade ; classement chiffré par critère ; choix manuel avec points forts et faibles ; comparaison superposée |
| Fiabilité | Référence (station ou réanalyse) ; erreurs par modèle et par échéance ; courbe de l'erreur selon l'échéance |

Aucune vue n'est dans le paquet initial : l'écran d'accueil (recherche, cartes de bienvenue) et l'en-tête n'en ont pas besoin, et les feuillets de « Aujourd'hui » pesaient 22 ko gzip sur le chemin de chaque ouverture. Les six vues sont chargées à la demande ; celle du jour est demandée dès que le lieu est connu, en même temps que la prévision (`ui/views/initialPath.test.ts` garde la règle).

### 6.1 Aujourd'hui, mobile (largeur 390)

```
┌──────────────────────────────────┐
│ ▣ Relevé                   ☆  ⚙  │
│ [ Chercher une commune ]    ⌖    │
│──────────────────────────────────│
│ Lyon                             │  EB Garamond
│ RHÔNE · 170 M · PLAINE · 45,8° N │  petites capitales
│ Relevé du lundi 28 septembre     │  italique
├──────────────────────────────────┤
│ [AUJ.] [HEURES] [15 J] [RADAR] … │  intercalaires
├──────────────────────────────────┤
│ MAINTENANT                       │
│  ◍  29,0 °C                      │  symbole OMM + valeur Mono
│     Couvert · ressenti 26 °C     │
│ VENT ⌐ S 18   RAFALES 37 km/h    │
│ HUMIDITÉ 29 % ROSÉE 9,2 °C       │
│┃ ╔═════════════════╗             │  filet de marge rouge
│┃ ║  MODÈLE RETENU  ║             │  tampon incliné
│┃ ║      AROME      ║             │
│┃ ╚═════════════════╝             │
│┃ AROME retenu pour ce lieu…      │  note italique
│┃ • Plus juste ici sur la temp.…  │
│┃ Complété, faute de donnée chez  │
│┃ AROME : nébulosité : AROME Fr.  │
│┃ Pourquoi ce modèle ?            │
├──────────────────────────────────┤
│ Pluie au quart d'heure           │
│ Pas de pluie attendue d'ici 2 h  │
├──────────────────────────────────┤
│ Phénomènes à surveiller          │
├──────────────────────────────────┤
│ HEURE  16h 17h 18h ┊ 00h …  →    │  ruban défilant
│ TEMPS   ◍   ◍   ◔  ┊  ●         │
│ °C     29° 29° 28° ┊ 23°         │
│ VENT    ↑   ↑   ↗  ┊  ↗          │  flèches
│ MODÈLE AROME       ┊ ICON-EU     │  filet tireté = transition
└──────────────────────────────────┘
```

#### 6.1.1 « Quand ? », le bulletin à l'heure de votre choix (I6)

Feuillet de l'onglet Aujourd'hui, juste sous « Maintenant », absent de la lecture rapide et de l'impression (c'est une commande, pas une mesure). Il répond à la question que l'on se pose vraiment : « et ce soir ? demain à 14 h ? ». La réponse est **la phrase du bulletin** pour cette heure, celle de « Maintenant » : le modèle retenu à ce moment-là est nommé, l'écart des autres est chiffré, la confiance est dite. Rien d'autre n'est inventé.

```
┌──────────────────────────────────┐
│ QUAND ?                          │
│ Le bulletin à l'heure de votre   │
│ choix                            │
│ Choisissez une heure : le        │
│ bulletin dit ce que prévoit le   │
│ modèle retenu à ce moment-là.    │
│ [Ce soir 20h] [Demain 08h]       │  pastilles de 44 px,
│ [Demain 14h] [Demain 20h] …      │  l'heure choisie au trait
│ UNE AUTRE HEURE, JUSQU'À 72 H    │  et au gras, pas à la couleur
│ ├────────────────●─────────┤     │  curseur de 44 px, au clavier
│ ┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈  │
│ Jeudi 14h ECMWF IFS prévoit      │  la phrase du bulletin
│ 20 °C. Les 3 autres modèles      │
│ s'en écartent de 1,0 °C en       │
│ moyenne : confiance faible.      │
│┃ À cette heure, ce n'est plus    │  trait de marge : la bascule
│┃ ICON-D2 qui est retenu, mais    │  est dite, avec sa raison
│┃ ECMWF IFS.                      │
│┃ • mer. 30 15h : ICON-D2 n'a     │
│┃   plus de valeur à partir de    │
│┃   là : ICON-EU prend le relais. │
│ Pluie : 75 % des 51 scénarios de │
│ l'ensemble annoncent de la pluie │
└──────────────────────────────────┘
```

- **Pastilles** : 8 h, 14 h et 20 h de chacun des trois jours qui viennent, après l'heure courante et pas plus loin que la cascade. Aujourd'hui s'écrit « Ce matin », « Cet après-midi », « Ce soir » ; ensuite « Demain », « Après-demain », puis le jour de la semaine. La première est choisie d'office.
- **Curseur** : de 1 h à 72 h plus tard, par pas d'une heure. Son nom dit sa borne (« Une autre heure, jusqu'à 72 h ») ; sa valeur lue (`aria-valuetext`) est l'heure en mots et la distance (« demain 14h, dans 27 h »). Le texte visible de l'heure est masqué aux lecteurs d'écran : il serait lu deux fois.
- **Une seule annonce** : la réponse est le seul `role="status"` du feuillet. Une pastille répond tout de suite ; le curseur ne fait lire sa réponse qu'après 400 ms sans mouvement (un lecteur d'écran ne lit pas chaque cran).
- **Bascule de modèle** : quand le modèle retenu à cette heure n'est pas celui d'aujourd'hui, la phrase le dit, puis liste chaque bascule entre maintenant et cette heure avec sa raison (les mêmes mots que la frise de la cascade). Jamais de raccord lissé (AGENTS.md, règle 6).
- **Pas de couverture, pas de valeur** : si aucun modèle ne couvre l'heure, ou si le modèle retenu n'a pas de température à cette heure, la réponse le dit en toutes lettres. Une valeur absente n'est jamais remplacée par un 0 ni par un voisin.
- **Pluie de l'ensemble** : la part des scénarios de l'ensemble qui annoncent de la pluie à cette heure, seulement quand l'ensemble la donne ; sinon la phrase dit qu'il n'y a pas de scénario d'ensemble pour cette heure (jamais « 0 % » par défaut).
- **Hauteur réservée** : la zone de réponse garde une hauteur minimale (une phrase de bulletin et la ligne de pluie) : passer d'une heure à une autre sans bascule de modèle ne fait pas sauter la page. Une bascule ajoute sa note et sa liste : la page s'allonge alors, sur un geste de la personne et jamais d'elle-même (la garde de repos de `idle.spec.ts` vérifie que rien ne bouge seul).

#### 6.1.2 « Qu'y a-t-il dehors ? », l'observation rapide (I7)

Feuillet de l'onglet Aujourd'hui, entre « Maintenant » et « Quand ? », absent de la lecture rapide et de l'impression (une commande, pas une mesure). Un geste dit ce que l'on voit dehors ; Relevé **fige à cet instant ce que chaque modèle disait de l'heure de « Maintenant »** et le dit tout de suite. C'est la matière première d'un jugement des modèles chez soi, que seul un appareil posé au même endroit peut recueillir.

```
┌──────────────────────────────────┐
│ CHEZ VOUS                        │
│ Qu'y a-t-il dehors ?             │
│ Notez ce que vous voyez dehors : │
│ Relevé garde ce que chaque       │
│ modèle prévoyait pour cette      │
│ heure, et s'en sert pour juger   │
│ les modèles chez vous.           │
│ [ Il pleut ] [ Sec ]             │  boutons de 44 px
│ [ Brouillard ] [ Neige ]         │
│ ┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈  │
│ Noté : il pleut. Ce que les      │  la confirmation (role="status")
│ modèles prévoyaient pour 16h :   │
│ AROME : de la pluie (0,8 mm) ;   │
│ ARPEGE : pas de pluie (0 mm) ;   │
│ ECMWF IFS : non noté.            │
│ [ Annuler ]                      │
└──────────────────────────────────┘
```

- **Quatre gestes, une heure** : « Il pleut », « Sec », « Brouillard », « Neige ». Une observation par lieu et par heure : le geste suivant dans la même heure remplace le précédent, « Annuler » le retire. Les cibles font 44 px de haut.
- **Une seule annonce** : la confirmation est le seul `role="status"` du feuillet ; elle reste dans le document même vide (une région vivante qui n'existe pas encore n'annonce rien). « Annuler » est hors de la zone annoncée : un lecteur d'écran ne le lit pas à chaque confirmation.
- **Les mots disent la provenance** : ce que vous avez vu est « noté » (observé, par vous) ; ce que chaque modèle disait est « prévoyait » (prévu), avec la valeur (« 0,8 mm », « visibilité 400 m »). Les deux ne sont jamais mêlés dans une même phrase sans leur étiquette.
- **Une valeur absente se dit « non noté »**, jamais « sec », jamais « 0 », jamais « faux » : un modèle qui n'a pas de visibilité ne peut être jugé sur le brouillard. Il compte à part.
- **Le jugement tient à des seuils nommés** (`QUICK_OBSERVATIONS`) : pluie dès 0,1 mm dans l'heure, brouillard sous 1 000 m ou code météo 45 ou 48, neige dès 0,1 cm ou code 71 à 77, 85 ou 86. Pour « sec », voir de la pluie est une erreur ; pour les trois autres, ne pas l'annoncer en est une.

Dans l'onglet Fiabilité, la section repliée « Vos observations rapides face aux modèles » (surtitre « Vu dehors ») lit ces observations :

```
┌──────────────────────────────────────────────────────────┐
│ VU DEHORS                                              ▾ │
│ Vos observations rapides face aux modèles                │
│ 3 observations sur 8 avant de comparer les modèles :     │
│ rien n'est conclu d'ici là.                              │
│ Combien de fois chaque modèle avait raison, sur ce que   │
│ vous avez vu (observé), d'après ce qu'il prévoyait       │
│ pour cette heure (prévu).                                │
│ MODÈLE      PLUIE   SEC     BROUILLARD NEIGE  NON NOTÉ   │
│ AROME       2 sur 2 1 sur 1 –          –      0          │
│ ARPEGE      1 sur 2 1 sur 1 –          –      0          │
│ « Non noté » : le modèle n'avait pas de valeur lisible…  │
│ VOS DERNIÈRES OBSERVATIONS                               │
│ samedi 3 octobre, 16h : il pleut     [ Supprimer ]       │
│ AROME : juste ; ARPEGE : faux                            │
└──────────────────────────────────────────────────────────┘
```

- **« n sur 8 » avant toute conclusion** : tant que l'on n'a pas huit observations pour ce lieu, la phrase dit où l'on en est et que rien n'est conclu. Après, un modèle n'est classé que s'il a huit observations comparables (une valeur « non notée » n'en est pas une) ; les égalités sont dites, jamais départagées au hasard ; si aucun modèle n'a assez de valeurs lisibles, la phrase le dit.
- **Le tableau compte, il ne classe pas** : chaque cellule est « k sur n » ou un tiret quand rien de cette nature n'a été noté pour ce modèle. Les colonnes « Pluie », « Brouillard » et « Neige » disent si un modèle voit venir ce qui arrive ; « Sec » seule flatte un modèle qui annonce toujours « sec », et la page le dit.
- **Une ligne par observation** (les dix dernières), avec ce que valait chaque modèle en mots (« juste », « faux », « non noté »), et un bouton « Supprimer » de 44 px nommé par son heure (« Supprimer l'observation du samedi 3 octobre, 16h : il pleut »).
- **Garde sur l'appareil et dans la sauvegarde** : la section le dit en pied ; chaque geste fige ce que les modèles disaient et cela ne se relit pas après coup.

### 6.2 Modèles, desktop (largeur 1180)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ SÉLECTION · Quel modèle, et pourquoi                                       │
│ ╔══════════════╗  AROME retenu pour ce lieu et cette échéance.            │
│ ║MODÈLE RETENU ║  • Maille de 1,3 km : en plaine, la maille compte…       │
│ ║    AROME     ║  • Plus juste ici sur la température : 1,2 °C…           │
│ ╚══════════════╝  − Moins juste ici sur le vent : 4,5 km/h…               │
│                   Suivant : ICON-D2, 7,9 points contre 9,2.               │
│ Modèle retenu à chaque échéance                                            │
│ [ AROME      ┊ ICON-EU                ┊ ECMWF IFS                      ]  │
│  lun. 28     mar. 29    mer. 30    jeu. 1 …                               │
├────────────────────────────────────────────────────────────────────────────┤
│ RANG  MODÈLE        SCORE              MAILLE  PORTÉE  ERREUR J+1          │
│ 1     ● AROME       9,2 ███████▒░      1,3 km  48 h    1,2 °C              │
│ 2     ● ICON-D2     7,9 ██████▒▒░      2,2 km  48 h    1,1 °C              │
│ …     █ maille et terrain  ▒ moyenne échéance  ░ erreur mesurée ici        │
├────────────────────────────────────────────────────────────────────────────┤
│ ( ) Automatique  RECOMMANDÉ    ( ) ● AROME  Météo-France · 1,3 km · 48 h   │
│                                    + Maille la plus fine…                  │
│                                    − Portée courte, 48 h au plus           │
└────────────────────────────────────────────────────────────────────────────┘
```

### 6.3 Mode comparaison

```
┌────────────────────────────────────────────────────────────────────────────┐
│  COMPARER LES MODÈLES                                                      │
│  Variable  [ température ▾ ]     Échéance  [ 72 h ▾ ]                      │
│ 22°┤                          ╱‾‾‾╲                                        │
│    │                    ╱━━━━╱     ╲━━━                                    │
│ 18°┤        ╱‾‾‾╲ ╱‾‾‾‾╱  ╱┅┅┅┅╲                                          │
│    │  ━━━━━╱     ╳      ╳┅       ┅┅┅┅                                     │
│ 14°┤ ╱           ┅╲    ╱  ╲···········                                    │
│    └──┬──────┬──────┬──────┬──────┬──────┬──────                          │
│  ━━ AROME jusqu'à 48 h   ╱╲ ARPEGE jusqu'à 102 h   ┅┅ ECMWF IFS …          │
│  Écart maximal 4,8 °C mercredi 15h.                                        │
└────────────────────────────────────────────────────────────────────────────┘
```

En mode comparaison, la texture du trait sert à identifier le modèle en complément de la couleur (une texture par modèle), puisque la confiance n'a plus de sens quand on regarde chaque modèle séparément. Le changement de convention est explicite dans la légende.

### 6.4 Fiabilité locale

```
┌──────────────────────────────────────────────────────────┐
│ FIABILITÉ LOCALE · Qui a vu juste à Lyon                 │
│ ● Température : mesures de la station Lyon / Bron        │
│   (10,2 km, +30 m), du 29 août au 27 septembre.          │
│ ○ Précipitations : réanalyse ERA5, une estimation…       │
│ ERA5 avantage ECMWF et pénalise les modèles fins…        │
├──────────────────────────────────────────────────────────┤
│ Température   erreur moyenne en °C                       │
│ MODÈLE      J+1   J+2   J+3   J+5   J+7   BIAIS J+1      │
│ AROME       1,2    –     –     –     –    +0,8 °C        │
│ ICON-D2     1̲,̲1̲    –     –     –     –    +0,1 °C        │
│ ECMWF IFS   1,4   1,5   1,4   1̲,̲8̲   2̲,̲2̲   +0,0 °C        │
│ [ courbe de l'erreur selon l'échéance ]                  │
├──────────────────────────────────────────────────────────┤
│ Calcul effectué sur cet appareil ; ces scores alimentent │
│ directement le choix automatique du modèle.              │
└──────────────────────────────────────────────────────────┘
```

Le meilleur modèle de chaque colonne est souligné d'un trait de marge.

#### 6.4.1 La fiabilité en un coup d'œil (I5)

L'onglet Fiabilité ouvre sur un feuillet de cinq lignes, puis un sommaire, puis les treize feuillets de détail, **repliables** (`Collapsible`).

```
┌──────────────────────────────────────────────────────────┐
│ BILAN · La fiabilité en un coup d'œil                    │
│ DERNIER RELEVÉ                                           │
│ Mesuré à Lyon / Bron à 12h : 26 °C (il y a 3 h 27).      │
│ ICON-D2 donnait 25,9 °C au même endroit à la même heure  │
│ (écart −0,1 °C).                                         │
│ Voir le détail                                           │
│ ························································ │
│ CONFIANCE ANNONCÉE                       [ En collecte ] │
│ Pas encore de jour vérifié : ouvrez ce lieu un jour, …   │
│ Voir le détail                                           │
│ ························································ │
│ Chaque ligne met face à face ce que les modèles avaient  │
│ prévu et ce que la station a mesuré.                     │
│ [ ⤴ Partager ce bilan ] [ ▣ Enregistrer l'image ]        │
└──────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────┐
│ Aller à une section                                    ▾ │
└──────────────────────────────────────────────────────────┘
```

- **Cinq lignes, toujours présentes et dans le même ordre** (dernier relevé, qui a vu juste, hier, confiance annoncée, choix du modèle) : la page ne bouge pas quand les données arrivent. Chaque phrase met face à face une prévision et une mesure, avec sa provenance dans les mots (« mesuré », « donnait », « annoncé », « réanalyse (estimée, pas une mesure) »). Une ligne qui n'a pas de chiffre le dit **en mots** dans un cadre (« En collecte », « Indisponible »), jamais par la seule couleur, et ne dit jamais « tout va bien ».
- **Pas de note globale**, pas de score, pas de pastille verte ou rouge : additionner une erreur de température, une confiance et un audit de choix n'a pas de sens. Aucune ligne n'est une alerte ni une région vivante (`role="alert"` est réservé à la vérification en panne).
- **« Voir le détail »** (44 px) ouvre le feuillet de la ligne, y **saute d'un coup** (sans animation, que le système demande de réduire les animations ou non : un défilement doux resterait en vol quand des données arrivent et écraserait le replacement décrit plus bas), pose son titre en haut de l'écran sous une marge de 16 px (dès 640 px, **sous la barre d'onglets, qui reste collée en haut** : la marge de défilement du feuillet vaut alors la hauteur de la barre plus 16 px, sans quoi le titre se pose derrière elle) et donne le focus à son titre **sans que le focus déplace la page** (par défaut il recentre la cible : le titre atterrissait au milieu de l'écran). L'ouverture n'est pas un choix : elle n'est pas retenue sur l'appareil, contrairement à un clic sur le titre. Le lien « Voir l'audit du choix » de l'onglet Modèles passe par le même chemin et tombe sur le feuillet ouvert, même quand l'onglet se charge à la demande.
- **Le saut tient** : la page bouge encore après lui. Les relevés de la station, lus en arrière-plan, allongent « Le dernier relevé face aux modèles » et insèrent « Mesure et modèles » au-dessus de la cible (821 px à Lyon), qui repartait hors de l'écran. Tant que la personne n'a ni fait rouler la molette, ni touché l'écran, ni pressé le pointeur, ni appuyé sur une touche, et **dix secondes au plus**, le feuillet est ramené à sa place quand la hauteur de la page change et qu'il n'y est plus (le navigateur le suit parfois de lui-même, à 380 px, pas sur ordinateur). Au premier geste, plus rien n'est replacé : la page revient à la personne. Sans observateur de taille dans le navigateur, rien n'est fait.
- **Sommaire** : une déclaration fermée d'office (« Aller à une section »), dans une navigation nommée ; un bouton de 44 px par feuillet, qui ferme la liste après le clic. Masqué à l'impression, comme les boutons.
- **Feuillets repliables** : le contrôle au réel et la vérification locale sont ouverts d'office, les dix autres repliés ; chaque choix est retenu par appareil. Replié, le contenu reste dans le document (il compte pour le sommaire de titres et se charge quand même) ; à l'impression, tout s'ouvre.
- **Bilan partagé** : le texte reprend les lignes qui disent quelque chose (jamais une ligne en attente) et finit par l'adresse du lieu sur cet onglet, avec le modèle choisi s'il y en a un : le destinataire voit alors « Choix manuel ».
- **Bilan en image** : « Enregistrer l'image » dessine les mêmes lignes et la même légende en PNG de 1 080 px de large, sur le papier et à l'encre du **thème clair**, quel que soit le thème de l'écran (l'image part dans une messagerie : elle ne suit pas l'appareil qui la fabrique), avec les polices du carnet et le filet de marge rouge. Les lignes en attente n'y figurent pas, la provenance est dans les mots, l'adresse du lieu est écrite en pied (elle ne se clique pas : le texte partagé, lui, la porte). Le navigateur la partage comme fichier quand il le sait, sinon elle se télécharge ; une confirmation est dite (« Image enregistrée. », « Image partagée. »), et un échec aussi. Le texte reste proposé à côté : une image ne se copie pas et ne se lit pas à voix haute. Dans l'application Android, qui ne télécharge rien, le bouton ouvre la feuille de partage d'Android (Drive, fichiers, messagerie) et dit « Choisissez où envoyer l'image. » : la page ignore ce que l'utilisateur en fera, elle ne dit donc ni « enregistrée » ni « partagée ».

### 6.5 États non nominaux

```
HORS LIGNE                          ERREUR
┌────────────────────────┐          ┌──────────────────────────┐
│ Hors ligne · Relevé du │          │ Prévision indisponible.  │
│ 28/09 à 15h27          │          │ Le service de prévision  │
├────────────────────────┤          │ Open-Meteo ne répond pas.│
│  [ contenu normal,     │          │ [ Réessayer ]            │
│    non grisé ]         │          └──────────────────────────┘
└────────────────────────┘

AUCUN LIEU                          VÉRIFICATION INDISPONIBLE
┌────────────────────────┐          ┌──────────────────────────┐
│ Aucun lieu au carnet.  │          │ Vérification indisponible│
│ Cherchez une commune…  │          │ Les prévisions restent   │
└────────────────────────┘          │ affichées, choisies sur  │
                                    │ la maille et l'échéance. │
                                    └──────────────────────────┘
```

Le contenu périmé n'est jamais grisé. Griser suggère « désactivé ». L'horodatage suffit à dire ce qu'il en est. Chaque jeu secondaire (ensemble, vérification, qualité de l'air, nowcast) a ses propres états : son absence ne bloque jamais la prévision principale.

**Un panneau dont le code n'arrive pas** (le réseau a coupé entre le rendu et le téléchargement du morceau de code d'un feuillet, d'un onglet ou d'un réglage chargé à la demande) est remplacé, **lui seul**, par une phrase en ton faible annoncée comme un statut : « Ce feuillet n'a pas pu se charger, le réseau a peut-être coupé. Rechargez la page pour le revoir. » (« Cet onglet », « Ce réglage » selon le cas). Le reste de la page reste en place et reste utilisable. Jamais de page blanche, jamais de promesse de reprise automatique.

### 6.6 Cartes : ouvrir un point (I8)

Sous la carte radar et sous la carte de prévision de l'onglet Cartes (pas sous celle du désaccord entre modèles : un troisième bouton identique ne dirait rien de plus). Un point de la carte devient un lieu, avec son relevé complet.

```
┌──────────────────────────────────────────────┐
│ RADAR                                        │
│ Pluie observée, deux dernières heures        │
│ ┌────────────────────────────────────────┐   │
│ │                   ┃                    │   │
│ │                   ┃                    │   │
│ │        ━━━━━━━         ━━━━━━━         │   │  le réticule, décoratif
│ │                   ┃                    │   │
│ │                   ┃                    │   │
│ └────────────────────────────────────────┘   │
│ [ Ouvrir le point au centre de la    ]       │  bouton de 44 px
│ [ carte radar                        ]       │
│ Un appui long ou un clic droit sur la        │
│ carte en ouvre le point. Sans souris :       │
│ déplacez la carte avec les flèches du        │
│ clavier, puis ce bouton ouvre le point       │
│ sous le réticule, au centre.                 │
│ ┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈ │
│ Ce point est hors de la France               │  la phrase du refus (role="status")
│ métropolitaine : il n'y a pas de             │
│ prévision pour lui.                          │
└──────────────────────────────────────────────┘
```

- **Trois gestes, un résultat** : un clic droit, un appui long (l'événement `contextmenu` de Leaflet ; `TapHold` le simule sur Safari mobile) ou le bouton ouvrent le relevé du point. Le bouton est l'équivalent sans pointeur : le clavier déplace la carte avec les flèches, le bouton ouvre le point sous le réticule. Il fait 44 px et **nomme sa carte** (« Ouvrir le point au centre de la carte radar », « ... de la carte de prévision »), deux cartes cohabitant sur l'onglet. La phrase d'aide dit les trois gestes.
- **Le réticule** : quatre traits fins au centre de la carte, de l'encre sur un trait de papier (lisible sur toutes les tuiles, en clair comme en sombre). Il est décoratif (`aria-hidden`, `pointer-events: none` : un clic au centre le traverse) et n'existe que sur les cartes qui savent ouvrir un point.
- **Un point est nommé par ses coordonnées** : « Point 45,76° N, 4,84° E », au centième de degré (environ 1,1 km : la maille des modèles ne distingue rien de plus fin, deux appuis voisins rouvrent le même lieu). Pas de nom de commune : la pile gratuite n'a pas de géocodage inverse, et un nom deviné serait faux. L'altitude vient de la réponse du modèle, jamais d'une valeur inventée. Le lieu se met en favori et se renomme comme les autres.
- **Hors de la France métropolitaine, rien ne s'ouvre et la carte le dit** : « Ce point est hors de la France métropolitaine : il n'y a pas de prévision pour lui. », dans un `role="status"` sous le bouton (toujours dans le document, même vide : une région vivante qui n'existe pas encore n'annonce rien). La phrase tombe dès que la carte bouge. Le lieu et l'adresse ne changent pas.
- **Le titre du lieu prend le focus** : l'ancienne carte et son bouton disparaissent avec l'ancien lieu, le focus ne doit pas tomber dans le vide, et pour un lecteur d'écran c'est la phrase qui dit où l'on est arrivé. La page remonte en haut, là où le nouveau nom s'affiche. L'onglet reste celui des cartes (`vue=carte` dans l'adresse) et l'adresse du point se partage comme celle de tout lieu.

### 6.7 Recherche : les lieux récents (J1)

Sous le champ « Chercher une commune », quand il a le focus et que rien n'est tapé. Les lieux ouverts ces derniers temps se rouvrent d'un geste.

```
┌──────────────────────────────────┐
│ [ Chercher une commune ]    ⌖    │  le focus est dans la recherche
│ ┌──────────────────────────────┐ │
│ │ Lieux récents                │ │  petit texte, encre faible
│ │ Annecy, Haute-Savoie         │ │  boutons de 44 px
│ │ ──────────────────────────── │ │
│ │ Gap, Hautes-Alpes            │ │
│ │ ──────────────────────────── │ │
│ │ Effacer cette liste          │ │  encre faible, petit
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

- **Quand** : la recherche a le focus et rien n'est tapé. Dès la première lettre, les résultats de la recherche prennent la place ; le focus qui sort de la recherche (clic ailleurs, Tab au-delà de la liste) ferme la liste ; un choix aussi. Tab depuis le champ passe par le bouton de position, puis par la liste.
- **Quoi** : cinq lieux au plus, du plus récent au plus ancien, nommés comme les résultats de la recherche (« nom, département »). Un point de carte (I8) garde son nom de coordonnées. Ni les favoris (déjà dans la barre) ni le lieu ouvert. Dix sont gardés, pour que des favoris n'occupent pas la place des lieux que la barre ne montre pas.
- **Pas dans la barre des favoris** : ce serait une seconde rangée en permanence à l'écran, pour une commodité. La liste n'apparaît que quand on cherche un lieu, c'est-à-dire quand elle sert.
- **Où elle vit** : une clé à part dans le stockage du navigateur, comme le dernier lieu ; hors des préférences et hors de la sauvegarde (elle se reconstitue en quelques ouvertures). « Effacer cette liste » la vide ; « Purger les données locales » aussi, avec le dernier lieu.
- **Ce que le lieu enregistré porte** : celui de la prévision, avec l'altitude lue, et non le lieu tel qu'on l'avait demandé (0 m pour une position, un lien sans altitude ou un point de carte).

### 6.8 Modèles : le désaccord (J2)

Un feuillet de l'onglet Modèles, entre « Votre choix » et « Comparaison » : où et de combien les modèles s'écartent sur les 24 prochaines heures. Il ne dit pas pourquoi.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ DÉSACCORD · Où les modèles s'écartent le plus                              │
│ Pour chaque grandeur, l'heure des 24 prochaines où les modèles             │
│ s'écartent le plus, et qui s'oppose à qui. Un écart ne dit pas lequel...   │
│ ────────────────────────────────────────────────────────────────────────── │
│ Température                                                                │
│ Plus grand écart mardi 07h : 4,8 °C entre AROME (19,5 °C) et ECMWF IFS ... │
│ MODÈLE          MAILLE            TEMPÉRATURE                              │
│ ● AROME         1,3 km                 19,5 °C   gras : fait l'écart        │
│ ● ARPEGE        10 km                  18,0 °C                              │
│ ● ECMWF IFS     25 km                  14,7 °C   gras : fait l'écart        │
│ Plus haute température annoncée sur 24 h : 29,0 °C, selon AROME.          │
│ Ici, la prévision de la veille s'est écartée en moyenne de 1,2 °C pour     │
│ AROME et de 1,4 °C pour ECMWF IFS, d'après les mesures de la station.      │
│ ────────────────────────────────────────────────────────────────────────── │
│ Vent · Précipitations (même forme)                                         │
│ Voir qui a vu juste ici, dans Fiabilité                                    │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Une carte par grandeur** (température, vent, pluie, dans cet ordre), titrée par un `h3`, et dans une région nommée par la grandeur. Une grandeur que moins de deux modèles donnent n'a pas de carte ; si aucune n'en a, une phrase le dit (« Moins de deux modèles couvrent les prochaines heures ici : il n'y a rien à comparer. »).
- **Chaque chiffre nomme son modèle** : l'écart est dit avec les deux modèles et leur valeur, la plus haute valeur de la fenêtre avec son modèle, l'erreur passée avec celui à qui elle appartient. Aucun chiffre sans modèle.
- **Les chiffres se soustraient** : l'écart est calculé sur les valeurs arrondies à une décimale que l'on montre, jamais sur les valeurs brutes. Un lecteur qui refait la soustraction trouve le même résultat.
- **Le tableau** donne tous les modèles qui répondent à l'heure de l'écart, du plus haut au plus bas, avec leur maille (un fait du catalogue, pas une explication). Les deux modèles qui font l'écart ont leur valeur en gras : le poids le dit, pas seulement la couleur du point. Sa légende, cachée à l'écran, nomme la grandeur et l'heure.
- **Les modèles s'accordent** : quand l'écart affiché est nul, la carte le dit (« Les modèles s'accordent à moins de 0,1 °C sur 24 h. ») sans tableau ni erreur passée : une heure choisie au hasard parmi des heures identiques ne dirait rien.
- **La pluie** ajoute, quand les modèles se partagent de part et d'autre du seuil de 0,2 mm, qui annonce de la pluie et qui n'en annonce pas, tous nommés.
- **Provenance** : la phrase de l'écart, le tableau, la plus haute valeur et le partage de la pluie portent `data-provenance="forecast"`. L'erreur passée porte `observed` (mesures de la station) ou `estimated` (réanalyse ERA5, dite « une estimation et non une mesure », avec la mention qu'ERA5 vient de l'ECMWF et l'avantage quand il est l'un des deux). Une phrase sans chiffre (« pas encore assez de jours », « vérification en cours », « indisponible », le renvoi vers la colonne « Pluie ou sec J+1 ») ne porte aucune provenance : elle n'affirme rien.
- **Aucune cause météorologique** : pas de « parce que », de « à cause de », de « en raison de ». Le feuillet donne où, de combien, qui, la maille et l'erreur passée ; il laisse conclure et le dit (« Un écart ne dit pas lequel des modèles a raison »).
- **Le vent** suit l'unité choisie (km/h ou nœuds), valeurs, écart et erreur passée convertis ensemble ; c'est le vent moyen, pas les rafales.

### 6.9 Alertes : plage d'heures et pause (J3)

Dans « Me signaler, pour ce lieu » (onglet Aujourd'hui). Deux gestes de plus par règle : les heures qui comptent, et une pause.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ALERTES PERSONNELLES · Me signaler, pour ce lieu                           │
│ ☑ Température sous 2 °C, de 22 h à 7 h                      [ SUPPRIMER ]  │
│   En pause jusqu'à mardi 07h   [ Reprendre ]                               │
│ ──────────────────────────────────────────────────────────────────────────  │
│ ☑ Rafales au-dessus de 60 km/h                              [ SUPPRIMER ]  │
│   ▸ Mettre en pause                                                        │
│     [ 24 heures ] [ Jusqu'à demain matin ] [ Une semaine ]  (ouvert)       │
│ ──────────────────────────────────────────────────────────────────────────  │
│ Type  Grandeur  Sens  Seuil  Heures concernées ▾          [ AJOUTER ]       │
│                       Toute la journée | Journée (de 7 h à 22 h)            │
│                       Nuit (de 22 h à 7 h) | Autres heures                  │
│                       Autres heures : Heure de début ▾  Heure de fin ▾      │
└────────────────────────────────────────────────────────────────────────────┘
```

- **La plage dit quelles heures de prévision comptent**, pas à quelle heure on est prévenu. Une règle « sous 2 °C, de 22 h à 7 h » ignore le froid de 15 h. La note de l'éditeur le dit. Les bornes sont des heures murales du lieu : de `fromHour` (comprise) à `toHour` (exclue) ; `fromHour` plus grand que `toHour` passe minuit (22 h à 7 h) ; `toHour` à 0 se dit « minuit » et va jusqu'à minuit (de 18 h à minuit).
- **La plage entre dans la phrase de la règle** (« Température sous 2 °C, de 22 h à 7 h »), donc partout où la règle est nommée : bandeau d'alerte, liste, noms accessibles, titre des notifications, notes du widget. Une règle sans plage garde sa phrase d'avant, mot pour mot.
- **« Autres heures » refuse deux heures identiques** : la liste de fin porte `aria-invalid`, la phrase « Choisissez deux heures différentes. » la décrit (`aria-describedby`) et « Ajouter » est inactif.
- **La pause est repliée** sous « Mettre en pause » (un `details` : clavier natif, cible de 44 px), avec trois durées dans un groupe nommé par la règle : 24 heures, jusqu'à demain matin (7 h à Paris, le jour suivant même passé minuit), une semaine. Une règle en pause montre à la place « En pause jusqu'à lundi 15h » et « Reprendre » : l'instant de reprise est dit, jamais « quelques heures ». Une règle désactivée ne propose pas de pause (elle est déjà muette) mais montre une pause en cours.
- **Le focus suit le geste** : le bouton activé disparaît avec le changement d'état, donc « Reprendre » prend le focus après une pause et « Mettre en pause » après une reprise. Aucun état n'est posé dans un effet : le focus est demandé au clic et honoré au rendu qui suit.
- **Une pause finie reprend d'elle-même** à l'instant dit (la pause d'une règle est « jusqu'à », pas « tant qu'on ne l'a pas levée »). Le champ reste dans le stockage jusqu'à la prochaine pause ou la reprise, et ne fait plus rien.
- **Une seule décision** : la page à l'ouverture, la veille en arrière-plan et les notifications d'Android jugent la plage et la pause par `domain/alertSchedule.ts`. Aucune des trois ne refait le calcul.

### 6.10 Cartes : comparer mes lieux (J4)

Onglet Cartes, sous « Mes lieux, en ce moment ». Le tableau compare les favoris et le lieu ouvert, s'il n'en est pas un.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ MES LIEUX · Comparer mes lieux, 24 heures                                  │
│ Vos favoris et le lieu ouvert, s'il n'en est pas un. Chaque ligne est la   │
│ prévision du modèle que la page de ce lieu retiendrait, nommé dans la      │
│ dernière colonne : deux lieux peuvent suivre deux modèles différents, et   │
│ une partie de leur écart peut venir de là. Relevé ne classe pas vos lieux. │
│                                                                            │
│ LIEU                ACTUEL   SUR 24 H    PLUIE  RAFALES  MODÈLE            │
│                     °C       °C          mm     km/h                       │
│ ────────────────────────────────────────────────────────────────────────── │
│ Lyon hors favoris      19    11° à 22°   0,2      41     AROME             │
│ Couvert                                                                    │
│ Villeurbanne           19    11° à 21°   0,2      39     AROME             │
│ Couvert                                                                    │
│ Brest                  14    12° à 15°   3,1      62     ARPEGE            │
│ Pluie faible                                                               │
│ Metz         prévision indisponible                                        │
│                                                                            │
│ [ Réessayer les lieux indisponibles ]                                      │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Qui entre** : les favoris, dans leur ordre, et le lieu ouvert en tête quand il n'en est pas un (« hors favoris » à côté de son nom). Sa ligne vient de la cascade de la page, pas d'une requête de plus : même modèle, même valeur que partout ailleurs. La carte « Mes lieux, en ce moment » reste celle des favoris. La comparaison sur 48 h reçoit aussi le lieu ouvert.
- **Chaque ligne nomme son modèle**, dans la dernière colonne : deux lieux peuvent suivre deux modèles, et la phrase d'introduction le dit. Rien n'est classé, aucun lieu n'est dit « meilleur » : l'ordre est celui des favoris tant que la personne ne trie pas, l'en-tête trié porte `aria-sort`, et une valeur absente est un tiret qui passe en dernier.
- **Le mot du temps se lit sous le nom**, sans colonne propre : à 380 px six colonnes tiennent dans la région (avec des noms courts), une septième la ferait défiler. Un tiret quand la prévision n'en donne pas à cette heure.
- **Provenance** : les quatre cellules chiffrées et le mot du temps portent `data-provenance="forecast"`. Le nom et le modèle n'en portent pas ; une ligne en chargement ou en échec n'en porte aucune.
- **Réseau** : au plus quatre lieux chargent à la fois, les suivants attendent dans l'ordre, et leur ligne dit « prévision en cours de chargement ». Dix favoris ne font pas dix requêtes d'un coup.
- **Un lieu en échec** dit « prévision indisponible » sur sa ligne, sans effacer les autres. « Réessayer les lieux indisponibles » (cible de 44 px, sous le tableau, seulement quand une ligne a échoué) ne redemande que ces lieux. Le bouton disparaît avec l'échec : au clic, le focus passe à la région du tableau avant la reprise, il ne tombe pas sur la page.
- **Cibles** : les boutons de tri et les noms de lieux mesurent 44 px au moins dans les deux sens (ils en faisaient 24 à 39 de large). Le tableau défile dans sa région nommée quand un nom est trop long pour tenir ; la page, elle, ne défile jamais de côté.

### 6.11 Aujourd'hui : la mesure d'un aérodrome voisin (J5)

Sous « Maintenant », au-dessus de la ligne de la station de contrôle, quand un aérodrome proche a publié un bulletin récent (30 km et 200 m d'altitude au plus, les limites de la station).

```
┌──────────────────────────────────────────────────────────┐
│ ● Mesuré à l'aérodrome de Lyon/St-Exupéry (LFLL) à 15h07 │
│   : 4 °C (il y a 20 min). Vent 9 km/h du SE.             │
│ À 18,1 km du lieu, 61 m plus haut. Bulletin METAR de     │
│ l'aérodrome, relayé par NOAA.                            │
│ Voir le bulletin                                         │
│ ························································ │
│ ● Mesuré à Lyon / Bron à 12h : 26 °C (il y a 3 h 27).    │
└──────────────────────────────────────────────────────────┘
```

- **Même gabarit que la station de contrôle** : filet pointillé, corps `--pas-s`, pastille pleine `--observe` (mesure). La phrase et le détail portent `data-provenance="observed"`.
- **Trois choses toujours dites** : de quand (heure locale et « il y a ... »), d'où (distance et dénivelé, avec les mots de la station : `offsetPhrase`) et de qui (« Bulletin METAR de l'aérodrome, relayé par NOAA »). Jamais « Météo-France » (l'émetteur n'est pas vérifié), jamais « en direct » (le fichier est renouvelé environ toutes les demi-heures).
- **L'âge change la phrase** : au-delà d'une heure et demie, une réserve en italique (« Bulletin ancien : l'aérodrome n'en a pas publié de plus récent depuis plus d'une heure et demie. ») ; au-delà de trois heures, plus aucune valeur, une phrase atténuée sans pastille (« Le dernier bulletin de ... (LFLL) date de 4 h : trop ancien pour dire le temps de maintenant. »).
- **Rien quand il n'y a rien à dire** : relais non publié, injoignable ou aucun aérodrome à portée, la ligne n'existe pas (ni bandeau ni message d'erreur : c'est une aide en plus, pas une donnée attendue). L'état du relais se lit dans Réglages, au journal des sources.
- **Le bulletin** : « Voir le bulletin » (élément natif `details`, cible de 44 px, au clavier), replié d'office. Huit lignes (température, point de rosée, vent, rafales, pression QNH, visibilité, temps présent, ciel), un tiret pour une valeur absente (jamais `0`), « aucun phénomène rapporté » quand le bulletin n'en rapporte pas, puis le texte METAR tel que publié, à la ligne, sans défilement horizontal.
- **Deux mesures côte à côte** : l'aérodrome et la station de contrôle peuvent différer (deux sites, deux heures). Chacune dit son lieu, sa distance et son âge ; aucune ne corrige l'autre, et l'écart au modèle n'est calculé que pour la station.
- **Place** : la ligne arrive après le reste de la page (le fichier du relais se lit à part) et décale ce qui est dessous, sans place réservée.

### 6.12 Cartes : le satellite observé (J6)

Onglet Cartes, entre le radar de pluie et les éclairs : une section à part, parce que ce n'est pas la même observation (le dessus des nuages, pas la pluie), pas le même pas (10 minutes) et pas la même provenance que les deux autres.

```
┌──────────────────────────────────────────────────────────┐
│ SATELLITE                                                │
│ Nuages observés par satellite, deux dernières heures     │
│ ──────────────────────────────────────────────────────── │
│ Ce que le satellite européen Meteosat voit d'en haut ... │
│ ┌────────────────┬────────────────┐                      │
│ │ INFRAROUGE     │ TYPE DE NUAGE  │  deux boutons de 44 px│
│ └────────────────┴────────────────┘                      │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ carte : image à 80 % d'opacité, cadre pointillé de   │ │
│ │ la zone couverte, point du lieu                      │ │
│ └──────────────────────────────────────────────────────┘ │
│ [ PAUSE ] ●───────────────────────────── 15:20 ● observé │
│ -80 °C, blanc, très froid  ▓▓▓▒▒▒░░░  +30 °C, noir, chaud│  infrarouge
│ Infrarouge à 10,5 µm : le satellite mesure la température│
│ de ce qu'il voit, de jour comme de nuit. ...             │
│ Image du satellite Meteosat (MTG, imageur FCI), EUMETSAT,│
│ sur 800 km de côté ; dernière image de 15:20, il y a 7   │
│ min. Le satellite voit le dessus des nuages, pas ce qu'il│
│ y a dessous : ...                                        │
└──────────────────────────────────────────────────────────┘
```

Au choix « Type de nuage », la barre de gris est remplacée par une **légende de huit pastilles** (liste `aria-label="Légende des couleurs du type de nuage"`) et la phrase de produit par celle du guide d'EUMETRAIN.

- **Provenance** : tout est `observed`. L'étiquette de l'image courante (heure locale, « observé ») porte `data-provenance="observed"` et le curseur dit « 15:20, observé » (`aria-valuetext`). Jamais « en direct » : la dernière image est de 20 à 30 minutes en retard, et la légende le dit (« dernière image de 15:20, il y a 7 min »).
- **L'image est posée à 80 % d'opacité** sur le fond de carte, pour que les noms de lieux restent devinables au travers ; un cadre pointillé dit où l'image s'arrête quand on s'éloigne. L'image est opaque (JPEG) : au-delà de la zone de 800 km, la carte reste la carte.
- **L'infrarouge est le produit par défaut** : il vaut de jour comme de nuit. Sa légende est celle de la source (du blanc, très froid, à -80 °C, au noir, chaud, à +30 °C), dite **en mots à côté de la barre** (la barre est décorative, `aria-hidden`). Le texte dit ce que l'infrarouge ne sait pas faire : un nuage bas, le sol et la mer se ressemblent.
- **Le type de nuage ne montre jamais une image noire** : de nuit ou soleil bas (moins de 10 ° au lieu), il n'y a pas d'image, une phrase `role="status"` dit pourquoi (« À Lyon, le soleil est sous l'horizon (hauteur à 17:30, dernière image publiée) : le type de nuage est fait de lumière du jour, ... Choisissez « Infrarouge », qui vaut de jour comme de nuit. »), et le produit reste choisi pour que le lecteur voie le choix qu'il a fait. En début ou fin de jour, les images où le soleil est trop bas sont écartées de la boucle, et une phrase dit combien. La couleur d'une pastille ne porte jamais seule l'information : chaque pastille a son texte.
- **La boucle** : treize images à dix minutes, deux heures. Elle **ne démarre qu'une fois toutes les images arrivées** (« Chargement des images du satellite... » en attendant : une boucle qui saute des images est pire qu'une boucle qui attend), puis elle marque une pause de moins de deux secondes sur la dernière image avant de reprendre. Une image qui n'arrive pas est **écartée** de la boucle, du curseur et de l'âge annoncé, jamais montrée blanche. Avec « réduire les animations », elle ne démarre pas : le curseur et la pause donnent la main. Pause et curseur ont des cibles de 44 px.
- **Indisponible** : « Satellite observé indisponible pour l'instant. », sans bandeau ; le radar et les éclairs n'en dépendent pas. Hors ligne, c'est la même phrase (réseau seulement).
- **Attribution** : « © EUMETSAT » (lien) dans le coin de la carte, à côté de celle d'OpenStreetMap, et la source dite dans la légende : « Image du satellite Meteosat (MTG, imageur FCI), EUMETSAT, sur 800 km de côté ».

### 6.13 Aujourd'hui : mer et houle (J7)

Feuillet « Mer et houle » de la rubrique « Littoral », ouvert d'office, **pour les lieux du littoral seulement** (terrain côtier, à moins de 10 km du trait de côte). Un lieu à l'intérieur des terres ne montre rien de plus qu'avant : ni feuillet, ni requête.

```
┌──────────────────────────────────────────────────────────┐
│ LITTORAL                                                 │
│ Mer et houle                                          ^  │
│ ──────────────────────────────────────────────────────── │
│ Mer agitée : vagues de 1,3 m, période 5 s, venant du NO. │  police de titre
│ Houle de 0,6 m, période 5 s, venant du N ; clapot de     │
│ 1,1 m, période 4 s, venant du NO.                        │
│ Température de l'eau en surface : 9 °C.                  │
│ Pic des 48 prochaines heures : 1,3 m lundi 15h, ...      │
│ La mer descend : niveau actuel +2,3 m.                   │
│  - Basse mer lundi vers 22h : -2,0 m                     │  liste nommée,
│  - Pleine mer mardi vers 03h : +1,8 m                    │  quatre au plus
│  - Basse mer mardi vers 10h : -2,6 m                     │
│  - Pleine mer mardi vers 15h : +1,7 m                    │
│ HEURE  VAGUES  PÉRIODE  DU  HOULE  CLAPOT  NIVEAU        │  region nommée,
│ 15h    1,3 m    5 s     NO  0,6 m  1,1 m   +2,3 m        │  focalisable, defile
│ 18h    1,2 m    5 s     NO  0,7 m  0,9 m   +0,3 m        │  a 380 px
│ ...                                                      │
│ Réserves, une par grandeur montrée : vagues, houle et    │  petit, ton faible
│ clapot, température de l'eau, niveau de la mer           │
└──────────────────────────────────────────────────────────┘
```

- **Provenance** : tout est `forecast` (un modèle, jamais une bouée, une plage ni un marégraphe). Chaque phrase qui porte un chiffre, la liste des marées et chaque case du tableau portent `data-provenance="forecast"` ; une phrase sans chiffre (« Hauteur actuelle inconnue. », « Non fourni par le service... ») n'en porte pas.
- **Houle et clapot, les deux mots** : la houle vient de loin (vagues longues et régulières), le clapot est levé par le vent sur place (vagues courtes et désordonnées), et la hauteur totale n'est pas la somme des deux. Le tableau ne donne que leurs hauteurs ; leur période et leur origine sont dites pour l'heure courante.
- **Température de l'eau** : au degré entier, sans fausse précision (grille d'environ 8 km, au point de mer le plus proche, pas la mesure d'une plage).
- **Niveau de la mer** : signé, signe moins typographique, compté depuis **le niveau moyen de la mer** (pas le zéro des cartes marines), dit tel quel dans la réserve. La phrase de tendance (« La mer monte / descend : niveau actuel +2,3 m. »), la liste des pleines et basses mers et la colonne « Niveau » n'existent que si le niveau varie **de 0,5 m ou plus** sur 48 heures. En dessous (Marseille : 0,24 m), une seule phrase de fait : « Le niveau de la mer ne varie que de 0,24 m sur 48 heures : pas de marée sensible ici. » (deux décimales : un écart de 0,49 m ne s'affiche jamais 0,5 m, le seuil).
- **Pleines et basses mers** : « vers 15h », parce que ce sont des valeurs horaires (la réserve dit « à une heure près »). Quatre au plus, les prochaines. Ni coefficient, ni heure de marée « du port » : le point lu peut être à plusieurs kilomètres du port, et le SHOM reste la référence, nommée.
- **Ce que le service ne donne pas** est dit en une ligne (« Non fourni par le service pour ce point : la houle, le clapot... »), avec sa colonne et sa réserve retirées. Jamais un zéro, jamais une colonne de tirets entière.
- **Réserves** : une par grandeur effectivement montrée (vagues, houle et clapot, eau, niveau), en ton faible et petite taille. Ni avis de navigation, ni mesure.
- **380 px** : le tableau défile dans sa région (« Mer, toutes les trois heures », focalisable au clavier) ; la page ne déborde jamais.

### 6.14 Fiabilité : les probabilités de pluie annoncées sont-elles justes ? (J8)

Feuillet « Probabilités vérifiées » de l'onglet Fiabilité, **replié d'office** (douzième feuillet, après « Confiance annoncée »). Il répond à une seule question : quand Relevé annonce « 60 % de pluie », pleut-il environ six fois sur dix ?

```
┌──────────────────────────────────────────────────────────┐
│ PROBABILITÉS VÉRIFIÉES                                   │
│ Les probabilités de pluie annoncées sont-elles justes ?  │
│ ──────────────────────────────────────────────────────── │
│ Depuis le 12 septembre, 36 jours vérifiés sur cet        │
│ appareil : la probabilité de pluie annoncée la veille    │
│ (la part des membres de l'ensemble qui prévoient au      │
│ moins 1 mm), face au jour réellement pluvieux ou sec.    │
│ Sur 36 jours, 16 ont été pluvieux, pour 15,1 attendus    │  provenance du verdict
│ d'après les probabilités annoncées : le total colle à    │
│ ce qui était annoncé.                                    │
│ Probabilité de pluie annoncée la veille, face aux        │
│ jours pluvieux                                           │
│ ANNONCÉ    JOURS  ANNONCÉ    PLUIE           LECTURE     │  region nommée,
│ LA VEILLE         EN MOYENNE OBSERVÉE                    │  focalisable, defile
│ Moins de    6       4 %     0 jour sur 6 (0 %)  en       │  a 380 px
│ 10 %                                            collecte │
│ 10 à 30 %  11      21 %     2 jours sur 11 (18 %)  cohérent│
│ 30 à 50 %   7      41 %     5 jours sur 7 (71 %)  il a   │
│ ...                                             plu plus │
│ 50 à 70 %   0       -       -                  aucun jour│
│ ...                                                      │
│ 31 jours tranchés d'après la station, 5 d'après la       │
│ réanalyse ERA5, une estimation sur une maille d'environ  │
│ 30 km, pas une mesure.                                   │
│ 2 jours annoncés attendent encore leur vérification.     │
│ Une probabilité annoncée est la part des membres ...     │  petit, ton faible
└──────────────────────────────────────────────────────────┘
```

- **Quatre états, jamais une conclusion sans jours.** (1) Aucun jour gardé : une phrase dit comment le bilan commence (« ouvrez ce lieu un jour, la pluie se vérifie ensuite »), sans tableau. (2) Des jours gardés, aucun tranché : la phrase d'en-tête dit « Aucun jour annoncé n'est encore vérifié sur cet appareil » et la ligne d'attente dit combien attendent, toujours sans tableau. (3) Des jours tranchés mais moins de **30**, dont **10 annoncés entre 10 et 90 %** : le tableau est montré, la phrase de conclusion dit seulement ce qui manque (« Il y en a 12, dont 4 ») et ne porte aucune provenance : elle n'affirme rien. (4) Assez de jours : la conclusion (« le total colle », « il a plu plus souvent qu'annoncé », « il a plu moins souvent qu'annoncé »).
- **Six tranches, toujours présentes** (moins de 10 %, 10 à 30 %, 30 à 50 %, 50 à 70 %, 70 à 90 %, 90 % et plus), vides comprises : le tableau ne change pas de forme quand un jour s'ajoute. Une tranche vide montre la valeur absente (un tiret) et « aucun jour », jamais « 0 % » : aucun jour n'est pas zéro jour pluvieux. **Sous 8 jours dans une tranche**, la lecture dit « en collecte : 6 jours sur 8 » et aucune comparaison n'est faite.
- **Provenance, dans les mots et dans les attributs** : la colonne « Annoncé en moyenne » est `forecast` (ce que Relevé a annoncé). La colonne « Pluie observée » est `observed` quand chaque jour de la tranche est tranché par la station, `estimated` **dès qu'un seul jour vient de la réanalyse** ; la phrase de conclusion suit la même règle sur l'ensemble des jours. La colonne « Jours » est un décompte, sans provenance. Une case vide n'en porte pas. La ligne de source dit en toutes lettres combien de jours viennent de la station et combien de la réanalyse, et que celle-ci est « une estimation sur une maille d'environ 30 km, pas une mesure ».
- **Lecture de chaque tranche** : « cohérent avec ce qui était annoncé » quand la probabilité annoncée en moyenne tombe dans l'intervalle de Wilson à 95 % de la part observée ; sinon « il a plu plus souvent qu'annoncé » ou « il a plu moins souvent qu'annoncé ». Les mots disent le sens de l'écart, jamais une note ni une couleur seule (la lecture est du texte, la couleur n'y ajoute rien).
- **Conclusion sur l'ensemble** : le nombre de jours pluvieux est comparé à la somme des probabilités annoncées (« 16 ont été pluvieux, pour 15,1 attendus »). Les écarts des tranches peuvent se compenser dans ce total : c'est pourquoi le tableau reste sous la phrase, à lire avec elle.
- **Légende du tableau** courte (« Probabilité de pluie annoncée la veille, face aux jours pluvieux ») : c'est le nom que lit un lecteur d'écran à chaque entrée. L'explication longue (ce qu'est une probabilité annoncée, ce qu'est un jour pluvieux, la durée de garde, les jours abandonnés) est une note en petit, en ton faible, **sous** le tableau.
- **Jours en attente** : une ligne dit combien attendent encore (« la station n'a pas assez mesuré, ou la réanalyse ERA5 ne publie un jour qu'avec environ cinq jours de retard »). Un jour que rien ne tranche est abandonné au bout de 40 jours, jamais compté sec.
- **380 px** : le tableau défile dans sa région (focalisable au clavier, nommée par la légende) ; la page ne déborde jamais.

### 6.15 Application Android : proposer une mise à jour (J11)

Deux endroits, jamais dans un navigateur : un bandeau quand une version plus récente est publiée, et une section des réglages. L'application n'est pas dans un magasin : sans eux, rien ne dit qu'une nouvelle APK existe, et la page qu'elle embarque ne change qu'avec elle.

```
┌──────────────────────────────────────────────┐
│ (contenu du relevé)                          │
│                                              │
│ ┌──────────────────────────────────────────┐ │  posé au-dessus de la barre
│ │ Une nouvelle version de l'application    │ │  d'onglets, hors du flux
│ │ est disponible : 0.1.14 (vous avez la    │ │  (aucun décalage), role="status"
│ │ 0.1.12).                                 │ │
│ │ [ PLUS TARD ]        [ TÉLÉCHARGER ]     │ │  deux commandes de 44 px
│ │ Le fichier s'ouvre dans votre navigateur.│ │
│ │ Android demande de confirmer             │ │  petit, ton faible
│ │ l'installation ; vos lieux et vos        │ │
│ │ réglages restent sur l'appareil.         │ │
│ └──────────────────────────────────────────┘ │
│ [ Aujourd'hui ] [ Heures ] [ Jours ] ...     │
└──────────────────────────────────────────────┘

RÉGLAGES > APPLICATION ANDROID
Version installée : 0.1.12 (n° 12).
Version plus récente publiée : 0.1.14 (n° 14), commit 920bf07, 6,1 Mo, envoyée le 28 décembre à 09h06.
Dernière lecture de la publication : 28 décembre à 09h12.
[ Télécharger l'APK ]
[ Vérifier maintenant ]
> Empreinte SHA-256 de l'APK                      replié
  b599476795ffd930...                             calculée par GitHub
Relevé n'est pas dans un magasin d'applications ... (une requête anonyme, rien n'est installé sans vous)
```

- **Une seule fois, jamais en dehors de l'application** : le bandeau et la section n'existent que si le pont natif donne la version installée. Dans un navigateur, ni l'un ni l'autre n'existent et aucune requête ne part vers GitHub.
- **Le bandeau est un message de statut** (`role="status"`) : annoncé sans prendre le focus, et il ne bouge rien (position fixe, comme l'invitation à installer). Il est masqué quand les réglages sont ouverts, qui disent la même chose, et sous l'impression.
- **« Plus tard » masque cette version seulement** : une version encore plus récente le fait revenir. Le focus passe au titre du lieu (le bouton qui l'avait disparaît avec le bandeau). La version repoussée est gardée sur l'appareil (`meteo-fr:apk-update-postponed`) ; « Purger les données locales » l'efface. Les réglages disent toujours la mise à jour, repoussée ou non.
- **« Télécharger » est un vrai lien** vers une adresse fixe, ouvert dans le navigateur du téléphone : la WebView ne télécharge rien, et c'est Android qui demande de confirmer l'installation. Le bandeau le dit en une phrase, sans surenchère.
- **Jamais « à jour » sans le savoir** : quand la publication ne dit pas sa version, la section écrit « La publication ne dit pas sa version : rien n'est proposé. » et le bandeau n'apparaît pas. « Aucune version plus récente n'est publiée. » ne s'écrit que lorsque la version publiée est lue et n'est pas plus récente. Une vérification qui échoue le dit (« Vérification impossible : GitHub ne répond pas pour l'instant. Réessayez plus tard. »), et une copie gardée est dite (« Copie gardée sur l'appareil : GitHub ne répond pas. ») : un échec ne retire pas une mise à jour déjà connue.
- **L'empreinte SHA-256** n'apparaît que lorsqu'une version plus récente est proposée **et** que GitHub la donne ; elle est dans un élément natif replié (`<details>`), avec la commande qui la recalcule sur un ordinateur (`sha256sum`). Elle est celle de GitHub, jamais reconstituée.
- **Cibles et couleurs** : 44 px pour « Plus tard », « Télécharger », « Télécharger l'APK » et « Vérifier maintenant » ; encre et papier du reste de l'application, aucune couleur seule ne porte le sens ; contrôlé par axe en thème clair et sombre (`tests/e2e/apk-update.spec.ts`).

### 6.16 Aujourd'hui : le bulletin d'avalanche, et la clé qui l'ouvre (K2)

Feuillet « Bulletin d'avalanche » de la rubrique « Montagne », ouvert d'office, **pour les lieux dans un massif seulement** (les 35 massifs officiels, retrouvés par les coordonnées du lieu). Un lieu hors massif ne montre rien de plus qu'avant : ni feuillet, ni requête, et loin des massifs même pas la lecture des contours. Le bulletin est celui de Météo-France, **cité tel que publié** : Relevé n'en tire ni résumé, ni conseil, ni couleur, et ne dit pas si une sortie est raisonnable.

```
┌──────────────────────────────────────────────────────────┐
│ MONTAGNE                                                 │
│ Bulletin d'avalanche                                  ^  │
│ ──────────────────────────────────────────────────────── │
│ Mont-Blanc · Alpes du Nord                               │  police de titre
│ Bulletin de hier 16h, valable jusqu'à aujourd'hui 18h    │  ton faible
│ (heure de Paris).                                        │
│  - Sous 2000 m : 1 (faible)                              │  liste nommée,
│  - Au-dessus de 2000 m : 2 (limité)                      │  indice en gras
│ « Au-dessus de 2000m indice de risque limité, plus bas   │  serif italique :
│ indice faible. »                                         │  la phrase du bulletin
│ Altitude du lieu : 1035 m (lue dans la prévision).       │
│ Les tranches d'altitude valent pour l'ensemble du massif,│  petit, ton faible
│ pas pour un point précis : Relevé ne dit pas laquelle... │
│ Pentes signalées : toutes les orientations.              │
│ DÉPARTS SPONTANÉS                                        │
│ Départs au sol dans les pentes raides et lisses.         │  retours à la ligne
│ DÉCLENCHEMENTS PAR UN SKIEUR                             │  du bulletin gardés
│ Plaques à vent réactives en altitude.                    │
│ Tendance pour le 29 décembre                             │
│ Indice de risque limité                                  │
│ > SITUATION AVALANCHEUSE                         replié  │  deux <details>
│ > NEIGE ET CONDITIONS                            replié  │
│ Bulletin d'estimation du risque d'avalanche de           │  petit, ton faible
│ Météo-France ... Les textes sont cités tels que publiés. │
│ Bulletin officiel de Météo-France                        │  lien de la zone
└──────────────────────────────────────────────────────────┘
```

- **Cité, jamais calculé** : les phrases sont celles du bulletin (risque, pentes, départs spontanés, déclenchements par un skieur, tendance du lendemain, situation avalancheuse, neige) ; ce que le bulletin ne dit pas n'est pas remplacé par un texte de Relevé (un bloc absent est absent). Les retours à la ligne et les puces du bulletin sont gardés (`white-space: pre-line`), et le texte revient à la ligne à 380 px.
- **L'indice a son nom, jamais une couleur** : « 2 (limité) » est écrit en chiffre et en mot, ceux de Météo-France ; il n'a ni pastille, ni jauge, ni fond coloré (ni `--vigilance-*`, ni `--risque-*`) : une couleur de danger serait la nôtre, et ce bulletin est celui des prévisionnistes. Une tranche dont le risque évolue le dit (« évoluant en 3 (marqué) »).
- **Les tranches d'altitude valent pour tout le massif** : l'altitude du lieu est dite à côté (« Altitude du lieu : 1035 m (lue dans la prévision). », ou « non lue » plutôt qu'un 0 inventé), avec la phrase qui dit que Relevé ne choisit pas la tranche du lieu : les contours englobent des piémonts (le centre de Grenoble est dans « Chartreuse »), et c'est au lecteur d'en juger.
- **Heure et échéance toujours dites**, en heure de Paris (« Bulletin de hier 16h, valable jusqu'à aujourd'hui 18h »). Un bulletin **amendé** le dit ; un avis de Météo-France (« fort risque d'avalanche ») est cité en tête, en gras avec un filet, jamais interprété.
- **Un bulletin périmé ne se montre pas** : le feuillet dit « Le dernier bulletin lu pour ce massif a pris fin le 18 septembre à 18h (heure de Paris) : il n'est plus en vigueur, Relevé ne l'affiche pas. Consultez le bulletin officiel. » et rien d'autre (ni indice, ni texte). Même règle que la vigilance. Une copie enregistrée (réseau absent) le dit : « Copie enregistrée : le réseau ne répond pas. »
- **Les états** : contours illisibles (« Relevé ne peut pas dire si ce lieu est dans un massif », lien vers les bulletins de Météo-France), **sans clé** (le massif, ce que c'est, « aucune demande n'est faite sans elle », bouton « Régler la clé »), lecture en cours, erreur (clé refusée ou expirée avec « Régler la clé » ; **« Météo-France ne publie pas de bulletin pour ce massif en ce moment » sans accuser la clé** ; réseau ; limite d'appels ; service en panne), bulletin périmé, bulletin en vigueur. Chacun garde le lien « Bulletin officiel de Météo-France » de la zone du massif.
- **Lecture rapide** : le feuillet reste affiché (un bulletin officiel de montagne que l'on a pris la peine de régler ne se cache pas) ; il n'apparaît qu'à sa place sous « Montagne » en lecture complète, et après le créneau sec en lecture rapide, jamais deux fois.
- **Cibles et couleurs** : 44 px pour « Régler la clé », le lien officiel et les titres des deux `<details>` ; encre et papier du reste de l'application ; contrôlé par axe en thème clair et sombre (`tests/e2e/avalanche.spec.ts`).

**Réglages > Montagne : bulletin d'avalanche (facultatif)** : l'explication (la clé reste sur l'appareil, ni sauvegardée, ni partagée, envoyée seulement à Météo-France dans un en-tête, jamais dans une adresse ; sans clé, aucune demande ; la mesure d'une station « se règle à part, dans la section suivante »), les **quatre étapes** (créer un compte gratuit sur le portail, souscrire à l'API « DonneesPubliquesBRA », **générer une clé de type « API Key » avec une longue durée : la durée proposée par défaut est d'une heure**, la coller), le champ « Clé API Météo-France pour le bulletin d'avalanche » (masqué, avec « Afficher la clé »), « Enregistrer », « Tester la clé » (une lecture du Mont-Blanc : « Clé acceptée par Météo-France : le bulletin du Mont-Blanc a été lu. », ou, si Météo-France répond sans bulletin, « répond et ne refuse pas la clé »), « Effacer la clé ». **Aucun message ne cite la clé** : on dit sa longueur (« Une clé de 30 caractères est enregistrée sur cet appareil. »), jamais son contenu. Le panneau est chargé à l'ouverture des Réglages (importation dynamique).

**Réglages > Mesures des stations de Météo-France (facultatif)** (K16) : une seconde section, juste sous la première, pour la clé de l'API « Données d'observation » (le sol et la neige mesurés à une station, feuillet « Sol, neige et eau »). Mêmes commandes que la première, dans le même ordre : le champ « Clé API Météo-France pour les mesures des stations » (masqué, avec « Afficher la clé »), « Enregistrer », « Tester la clé », « Effacer la clé ». **Chaque commande se prend dans sa section** : les deux sections se partagent les mêmes intitulés de boutons, et se distinguent par leur nom de région (« Montagne : bulletin d'avalanche », « Mesures des stations de Météo-France »). L'explication dit que cette API demande elle aussi une clé personnelle et gratuite, que **si le portail en a donné une distincte de celle du bulletin il faut la saisir ici**, et que **sans clé propre à cette API la clé du bulletin d'avalanche est essayée** ; la zone d'état le redit tant que c'est le cas (« Pas de clé propre à cette API : la clé du bulletin d'avalanche est essayée. », y compris après l'effacement de la clé propre). Les trois étapes : souscrire à l'API « Données d'observation », générer une clé « API Key » à longue durée, la coller. « Tester la clé » **lit la liste des stations** (une requête, rien de gardé) et dit « Clé acceptée par Météo-France : la liste de ses stations d'observation a été lue (N stations). » : **jamais « bulletin », jamais « mesure »**, puisque ce n'est ni l'un ni l'autre. Aucun message ne cite la clé (sa longueur seulement). Même chargement à la demande que le premier panneau.

### 6.17 Aujourd'hui : sol, neige et eau (K3)

Feuillet « Sol, neige et eau » de la rubrique « Jardin, terre et neige », **replié d'office** (un confort par appareil, comme les autres feuillets secondaires), après « Mer et houle ». Il vaut pour **tous les lieux**. Son contenu est importé à la demande.

```
┌──────────────────────────────────────────────────────────┐
│ JARDIN, TERRE ET NEIGE                                   │
│ Sol, neige et eau                                     v  │
│ ──────────────────────────────────────────────────────── │
│ Sol à 6 cm : 18,0 °C. Humidité de 3 à 9 cm : 33 % du     │  police de titre
│ volume.                                                  │
│ Pas de neige au sol maintenant, ni annoncée sur les sept │
│ jours.                                                   │
│ Pluie moins ET0 sur 7 jours : -9,1 mm (pluie 8,4 mm,     │  moins typographique
│ ET0 17,5 mm).                                            │
│ PLUIE ET ÉVAPOTRANSPIRATION, JOUR PAR JOUR               │
│ JOUR      PLUIE     ET0      BILAN                       │  region nommee,
│ lun. 28   0,0 mm    2,5 mm   -2,5 mm                     │  focalisable, defile
│ mar. 29   0,0 mm    2,5 mm   -2,5 mm                     │  a 380 px
│ mer. 30   6,0 mm    2,5 mm   +3,5 mm                     │
│ ...                                                      │
│ TEMPÉRATURE DU SOL, MAINTENANT ET SUR 48 HEURES          │
│ PROFONDEUR       MAINTENANT   SUR 48 H                   │
│ Surface (0 cm)   20,0 °C      10,0 à 20,0 °C             │
│ 6 cm             18,0 °C      12,0 à 18,0 °C             │
│ ...                                                      │
│ HUMIDITÉ DU SOL, MAINTENANT ET SUR 48 HEURES             │
│ COUCHE           MAINTENANT   SUR 48 H                   │
│ 0 à 1 cm         31 %         31 %                       │
│ ...                                                      │
│ Source : ICON, le modèle du service météorologique       │  petit, ton faible
│ allemand (DWD), lu par Open-Meteo. Ce n'est pas le       │
│ modèle retenu plus haut : AROME et ARPEGE ne donnent ni  │
│ le sol ni la neige au sol. Indicatif. Rien ici n'est un  │
│ conseil d'arrosage, de semis ou de traitement.           │
│ ET0 : ... Bilan du jour = pluie du jour moins ET0 du     │
│ jour, en millimètres, chacune arrondie au dixième...     │
└──────────────────────────────────────────────────────────┘
```

- **Provenance** : tout est `forecast`, d'**un seul modèle nommé, ICON (DWD)**, qui n'est pas le modèle retenu de la page : la phrase de source le dit, et dit que la pluie du bilan est celle d'ICON, comme l'ET0, donc peut différer de celle du modèle retenu. Chaque phrase qui porte un chiffre et chaque case des trois tableaux portent `data-provenance="forecast"` (`td[data-donnee]`).
- **Une absence n'est pas un zéro** : « Pas de neige au sol » n'est dit que sur une hauteur connue et inférieure à un demi-centimètre (le seuil est un choix de l'application, dit dans sa réserve, pas une valeur de la source) ; sans valeur, la phrase est « ICON ne donne pas de hauteur de neige pour ce point. ». Une case sans valeur porte le tiret des tableaux (la constante `MISSING`). Une grandeur qu'ICON ne donne pas pour ce point est dite en une ligne (« Non fourni par ICON (DWD) pour ce point : la température du sol et la hauteur de neige. »), avec son tableau retiré, jamais une colonne de tirets entière.
- **Le bilan est écrit, pas seulement donné** : « Bilan du jour = pluie du jour moins ET0 du jour, en millimètres, chacune arrondie au dixième. Bilan sur 7 jours = somme des 7 bilans. » Le total n'est donné que si les sept jours ont leurs 24 heures ; sinon la phrase dit « incomplet : 5 jours sur 7 ont leurs 24 heures » et les jours complets restent dans le tableau. Le bilan est signé (plus devant un excédent, signe moins typographique devant un déficit) ; un bilan négatif n'est ni une sécheresse ni un manque d'eau dans le sol, la réserve le dit.
- **Pas de verdict, pas de conseil** : l'humidité du sol est une **part du volume** (« 33 % du volume »), sans nature de sol : la réserve dit qu'elle se compare d'un jour à l'autre, pas à un seuil. Ni couleur, ni jauge, ni mot « sec » ou « détrempé », ni arrosage, ni semis, ni traitement. L'ET0 est dite pour ce qu'elle est (l'eau qu'un gazon court et bien alimenté rendrait à l'air), pas pour la consommation d'une culture.
- **Le sol à 6 cm et l'humidité de 3 à 9 cm ouvrent le feuillet** parce que ce sont les profondeurs des semis et des racines superficielles ; les autres profondeurs sont dans les tableaux, avec le minimum et le maximum des 48 prochaines heures (une valeur seule quand les deux s'arrondissent pareil).
- **Les états** : lecture (« Lecture du sol… »), indisponible (« Sol et neige indisponibles pour l'instant. », **sans le mot quota** : la cause se lit dans le journal des sources des Réglages), valeurs, et valeurs d'une copie gardée (« Ces valeurs viennent d'une copie gardée sur l'appareil, que le service n'a pas pu renouveler. »).
- **380 px** : les trois tableaux défilent dans leur région (nommée, focalisable au clavier) ; la page ne déborde jamais. Le titre du feuillet est une cible de 44 px comme celui des autres feuillets ; contrôlé par axe en thème clair et sombre (l'onglet « Aujourd'hui » ouvre tous les feuillets).

### 6.18 Réglages : l'actualisation automatique (K13)

Section « Actualisation automatique » des Réglages, **avant** « Veille en arrière-plan » : elle règle ce que la veille et les widgets lisent. Un groupe de trois boutons radio (`radiogroup` nommé « Rythme de l'actualisation »), puis trois paragraphes.

```
┌──────────────────────────────────────────────────────────┐
│ ACTUALISATION AUTOMATIQUE                                │  eyebrow, id actualisation-titre
│ (o) Toutes les heures                                    │
│ ( ) Toutes les 2 heures                                  │  cibles de 44 px
│ ( ) Jamais                                               │
│ Relevé ouvert, la prévision du lieu affiché est relue    │  aria-live poli : change avec le choix
│ toutes les heures, tant que l'écran est visible et le    │
│ réseau disponible. Application fermée : rien, ce         │
│ navigateur ne le permet pas. Chrome et Edge le           │
│ permettent, une fois Relevé installé et la veille        │
│ activée plus bas.                                        │
│ Aucune actualisation en arrière-plan pour l'instant.     │  ou « Dernière actualisation en arrière-plan :
│                                                          │  lundi 15h27 (widgets Android), 3 lieux relus. »
│ Chaque lecture compte pour le quota gratuit              │  petit, ton faible
│ d'Open-Meteo, partagé avec les autres usagers de votre   │
│ connexion : Relevé s'arrête dès que le service demande   │
│ d'attendre, et ne tente rien hors ligne.                 │
└──────────────────────────────────────────────────────────┘
```

- **Le défaut est « Toutes les heures »** : c'est la durée de vie du cache de la prévision (1 heure). Un réglage ne se lit jamais comme « le plus souvent possible » : il n'y a pas de choix plus rapide, la ressource est un quota gratuit.
- **Chaque phrase dit ce que cet appareil fera vraiment**, par plateforme (`ui/refreshPresentation.ts`, pur) : **navigateur sans veille**, rien application fermée, et la phrase le dit en toutes lettres ; **navigateur avec veille** (Chromium installé, veille activée), le navigateur réveille Relevé quand il le décide, souvent toutes les 12 heures ou plus ; **application Android**, Android recalcule les widgets au rythme choisi, choisit le moment, jamais sans réseau, retardé par l'économie d'énergie. **Aucune promesse de temps réel, jamais.**
- **« Jamais » est une vraie position**, dite pour ce qu'elle coûte : application Android, les widgets et les alertes ne se mettent à jour qu'à l'ouverture ou à la demande (le travail périodique est annulé) ; navigateur, la veille des alertes garde ses lectures ordinaires.
- **Une actualisation en arrière-plan est datée et nommée** (« lundi 15h27 (widgets Android), 3 lieux relus ») ; quand elle n'a pas tout lu, **la raison est dite** : « 1 lieu relu sur 3 : le service gratuit a demandé d'attendre (quota atteint) ». Le jour et l'heure sont ceux de Paris, formatés comme partout (`formatDayHour`). Sans actualisation, la phrase le dit : jamais une heure inventée.
- **Écran ouvert, rien ne bouge à l'écran** : la prévision se relit sans retour à un écran de chargement, sans perdre le défilement ni le feuillet ouvert. Une relecture qui échoue **laisse l'écran tel qu'il est** et ne montre pas de bandeau : l'heure de la lecture affichée dit ce qui est vrai. Aucune minuterie ne tourne quand la page est cachée ou le réseau absent.
- **Aucun accent de couleur, aucune animation** : la section est faite des mêmes éléments que « Veille en arrière-plan ». Contrôlée par axe en thème clair et sombre (les Réglages sont ouverts par `a11y.spec.ts`).

### 6.19 Cartes : vent, rafales, neige et mesures d'aérodromes (K5)

La carte de prévision de l'onglet Cartes passe de trois à **six couches**, dans cet ordre : Pluie, Neige, Température, Vent, Rafales, Orage. La carte du désaccord entre modèles garde ses deux couches d'écart (pluie, température) : ni le vent, ni les rafales, ni la neige n'y ont de grille d'écarts.

```
┌──────────────────────────────────────────────────────────┐
│ PRÉVISION                                                │
│ Pluie, neige, température, vent et orage selon AROME,    │
│ 48 heures                                                │
│ ┌────────┬────────┬─────────────┬────────┐               │  six boutons de 44 px,
│ │ PLUIE  │ NEIGE  │ TEMPÉRATURE │  VENT  │               │  qui passent à la ligne
│ ├────────┴─┬──────┴─────────────┴────────┤               │  à 380 px (un trait d'encre
│ │ RAFALES  │            ORAGE            │               │  de 1 px les sépare)
│ └──────────┴─────────────────────────────┘               │
│ lundi 17h (dans 2 h) prévu                               │
│ ┌────────────────────────────────────────┐               │
│ │  ↖ 9   ↑18   ↑19   ↗ 9                 │               │  la flèche pointe là où va le vent
│ │      ┌────────┐                        │               │
│ │      │ 4 °C   │  étiquette à bord plein│               │  une mesure d'aérodrome, observée,
│ │      │LFLL·20 │  = mesure, datée       │               │  datée, à sa place exacte
│ │      └────────┘                        │               │
│ └────────────────────────────────────────┘               │
│ Vent de 20 km/h ou plus sur 11 cases sur 81, jusqu'à     │  phrase de résumé, police de titre
│ 24 km/h.                                                 │
│ CASES LES PLUS VENTÉES (PRÉVU)                           │
│ • À 38 km au sud : 24 km/h du S                          │
│ MESURES D'AÉRODROMES (OBSERVÉ)                           │
│ • Lyon/St-Exupéry (LFLL), à 19 km à l'est, altitude      │
│   234 m : 9 km/h du SE, bulletin d'il y a 20 min.        │
│   Prévu dans la case : 17 km/h du S.                     │
│ dès 20 ▇ 40 ▇ 60 ▇ 80 km/h et plus                       │  légende de la couche
│ Vent moyen à 10 m prévu par AROME (maille 1,3 km), une   │
│ case tous les 12,5 km : ... ne résout ni les vallées     │  la limite de la maille
│ étroites ni les crêtes ...                               │
└──────────────────────────────────────────────────────────┘
```

- **Vent** : vitesse moyenne à 10 m, en km/h ou en nœuds selon les réglages, avec une **flèche qui pointe là où va le vent** (la direction d'où il vient est dite dans la liste : « 24 km/h du S »). Pas de flèche sous 5 km/h ni quand la direction manque. La couleur commence à 20 km/h (échelle 20, 40, 60, 80 km/h, quatre lavis de vert) ; dessous la valeur reste écrite. En nœuds, **les seuils de couleur restent définis en km/h** et la légende les arrondit : la phrase sous la carte le dit.
- **Rafales** : le maximum de l'heure écoulée à 10 m, échelle 40, 60, 80, 100 km/h (quatre lavis d'ocre et de rouille) dont **les trois derniers seuils sont ceux de l'alerte « vent fort »** (`PHENOMENON_THRESHOLDS.strongWind`), une seule définition. **Une case sans rafale fournie est pointillée et dite sans valeur : ce n'est pas une rafale nulle, et le vent moyen ne la remplace pas** (la phrase le dit).
- **Neige** : la hauteur de neige fraîche que le modèle compte faire tomber (`snowfall`, en cm), **cumulée sur les 24 heures qui suivent l'échéance affichée** (échelle 0,5, 2, 5, 10, 20 cm, cinq lavis de turquoise, distincts du bleu de la pluie). Ce n'est pas l'épaisseur qui restera au sol : elle se tasse et fond. **Le curseur s'arrête 24 heures avant la fin du modèle** : plus loin, le cumul serait incomplet ; une grille qui ne couvre pas 24 heures dit « Cumul de neige non calculable ». **Une case à laquelle il manque au moins une heure est pointillée et non classée : jamais un zéro.** Le libellé de l'échéance ajoute « cumul des 24 h suivantes ». La pluie, elle, dit qu'elle compte la neige en équivalent eau.
- **La neige d'AROME est lue chez AROME France** (K5b) : AROME (1,3 km), le modèle retenu par défaut en France, renvoie `snowfall` et `weather_code` **entièrement à `null`** (réponse réelle d'Open-Meteo du 29 décembre 2026, 81 points sur 81 ; sa fiche le disait déjà) : sans correctif, la couche Neige serait vide par défaut. Quand le modèle de la carte ne donne aucune valeur de neige (`hasSnowfall`), **la carte la lit chez son voisin du même producteur et du même domaine, AROME France (2,5 km)** (`SNOW_DONORS`), et **le dit en toutes lettres** sous la carte : « Neige prévue par AROME France, et non par AROME : AROME ne la fournit pas, la carte la lit donc chez son voisin du même producteur (maille 2,5 km), une case tous les 12,5 km, cumulée sur les 24 heures ... ». Les autres couches, le titre de la section, le nom de la carte et le curseur restent ceux d'AROME, et la neige reste « prévu » : deux calculs, jamais fondus en un seul sans le dire. **À la demande seulement** : la grille du voisin coûte 81 appels de plus au quota ; elle n'est demandée qu'au premier choix de la couche Neige, pour le lieu ouvert, et gardée ensuite. En attente : « AROME ne fournit pas la neige : la carte la lit chez AROME France, elle se charge… » ; en échec : « AROME ne fournit pas la neige, et AROME France ne l'a pas donnée pour l'instant : la couche reste vide. » : jamais un zéro, ni une liste de cases, et le reste de la carte reste lisible. Les heures du voisin s'alignent sur celles du modèle **par leur date** ; une heure qu'il ne donne pas reste vide. **La carte n'est pas recadrée** à l'arrivée de la neige du voisin : le zoom et la position de l'utilisateur restent. Le code météo d'AROME, lui aussi absent, **n'est pas emprunté** : la couche Orage reste celle de la CAPE d'AROME (« Une case pointillée n'a ni CAPE ni code météo »).
- **Aucune quantité de neige observée** : il n'existe pas de grille de neige mesurée gratuite et sans clé. La carte le dit en toutes lettres, et **jamais un modèle n'est présenté comme une mesure**. Sous le radar, une phrase dit que la teinte propre à la neige des tuiles RainViewer donne le type de précipitation, jamais une quantité.
- **Mesures d'aérodromes** (relais d'observations, J5) : une **étiquette à bord plein** par bulletin, sur fond de papier, à la place exacte de l'aérodrome (une case prévue, elle, est un texte sans cadre : les deux ne se confondent pas). Elle porte la valeur mesurée et, en petit, « OACI · âge » (« LFLL · 20 min »). **Un bulletin de plus de 1 h 30 est posé mais dit « ancien »** (trait en pointillés) ; **au-delà de 3 heures, il n'est pas posé**. Seulement **à l'heure en cours** (le bulletin dit le temps de maintenant : en avançant le curseur, les étiquettes disparaissent et la carte le dit) ; seulement sur les couches **température, vent, rafales** (le relais ne mesure ni la pluie, ni la neige, ni l'orage). **Pas de rafale au bulletin : pas d'étiquette**, et la liste dit « aucune rafale signalée dans le bulletin (ce n'est pas une rafale nulle) ».
- **Deux valeurs, deux provenances, jamais fondues** : la liste « Mesures d'aérodromes (observé) » donne, pour chaque aérodrome, la mesure (`data-provenance="observed"`) **et à côté ce que prévoit la case qui le contient** (`data-provenance="forecast"`), avec sa distance et sa direction depuis le lieu, son altitude et l'âge du bulletin. Elle dit que la case est la valeur calculée au centre de sa maille de 12,5 km, **pas à l'aérodrome** : le relief et l'altitude peuvent expliquer un écart.
- **Le relais absent ne casse rien** : tant qu'il n'est pas publié (404) ou lu, la carte ne pose rien et **ne dit rien de lui**. Publié mais sans bulletin récent dans la zone : « Aucun bulletin d'aérodrome récent dans la zone de la carte. »
- **Toujours une liste en mots** (cases les plus ventées, aux rafales les plus fortes, où il tombe le plus de neige, puis les mesures d'aérodromes) : la couleur seule ne se lit pas partout (lecteur d'écran, basse vision, daltonisme). Chaque liste suit l'échéance choisie.
- **Six boutons à 380 px** : le groupe passe à la ligne (un tracé d'encre de 1 px, fond du groupe, sépare les boutons entre eux comme les rangées), chaque bouton garde 44 px de haut et le groupe ne fait jamais déborder la page.

### 6.20 Fiabilité : le modèle fait-il mieux qu'une règle simple ? (K6)

Feuillet « Règles simples » de l'onglet Fiabilité, **replié d'office**, treizième et dernier feuillet (après « Qui a vu juste à ... »). Il répond à une seule question : 1,2 °C d'erreur, est-ce bien ? La réponse est une **comparaison**, jamais un verdict : l'erreur du modèle pour la prévision de la veille est mise à côté de celle de deux règles sans modèle, sur les mêmes jours.

```
┌──────────────────────────────────────────────────────────┐
│ RÈGLES SIMPLES                                           │
│ Le modèle fait-il mieux que « demain comme aujourd'hui » ?│
│ ──────────────────────────────────────────────────────── │
│ Une erreur moyenne ne dit pas, seule, si un modèle est   │
│ bon : elle se lit à côté de ce que donnerait une règle   │
│ sans aucun modèle. ...                                   │
│ Une erreur moyenne sur au plus 30 jours bouge vite : ... │  petit, ton faible
│                                                          │
│ Température maximale du jour    erreur moyenne en °C     │
│ ● Référence : mesures de la station Lyon / Bron (10,2 km,│  provenance observed
│   +30 m), du 30 août au 28 septembre.                    │
│ MODÈLE    ERREUR     DEMAIN COMME   NORMALE     JOURS    │  region nommée,
│           DU MODÈLE  AUJOURD'HUI    1991-2020            │  focalisable, defile
│ AROME     1,0        2,1            10,1        27       │  la plus basse :
│ ICON-D2   0,6        2,1            10,1        27       │  gras et soulignee
│ ARPEGE    en collecte : 7 jours comparables sur 10 au    │  ligne sans chiffre
│           moins                                          │
│ ...                                                      │
│ La normale est la moyenne 1991-2020 des maximales ...    │  petit, ton faible
│                                                          │
│ Pluie : jours de pluie ou secs bien annoncés             │
│ MODÈLE   JOURS BIEN   DEMAIN COMME  TOUJOURS LA SITUATION│
│          ANNONCÉS     AUJOURD'HUI   LA PLUS FRÉQUENTE JOURS│
│ AROME    24 sur 28    20 sur 28     « sec » : 19 sur 28  │
│                                     28 (dont 9 de pluie) │
└──────────────────────────────────────────────────────────┘
```

- **Un tableau par grandeur** : température maximale du jour, température minimale, vent moyen du jour (km/h), puis la pluie. Une grandeur sans référence (ni station ni réanalyse) ou qu'aucun modèle ne chiffre n'a pas de tableau ; aucun tableau n'est jamais vide : si rien n'est comparable, une phrase le dit (« Pas encore assez de données appariées pour comparer les modèles à une règle simple »).
- **Les trois erreurs d'une ligne portent sur les mêmes jours** : modèle (la prévision émise la veille), « demain comme aujourd'hui » (la mesure de la veille prise pour la prévision du jour) et la normale 1991-2020 (la moyenne des maximales ou des minimales autour de ce jour). Le vent n'a pas de normale : la colonne manque et une note dit pourquoi. Température sans climat chargé : la case montre un tiret (la valeur absente) et une note dit que la normale n'est pas chargée pour l'instant ; le modèle et la veille restent comparés.
- **La plus basse de la ligne est marquée** (gras et trait épais, jamais la couleur seule) et dite aux lecteurs d'écran par un texte masqué (« la meilleure de la ligne »), `data-best` à l'appui. La comparaison se fait **sur les valeurs affichées à une décimale** : deux cases qui montrent 1,1 sont toutes deux marquées. **Le marquage vaut aussi quand une règle simple gagne** : c'est le but de la comparaison. Pour la pluie, la case marquée est celle qui a **le plus de jours bien annoncés**.
- **La pluie est comptée en jours, pas en millimètres** : un jour « de pluie » est un jour à 1 mm au moins ; chaque ligne dit « 24 sur 28 » jours bien annoncés pour le modèle, pour « demain comme aujourd'hui » et pour « toujours la situation la plus fréquente » (le cas, pluie ou sec, le plus fréquent sur ces jours ; à égalité, sec). Une note sous le tableau dit que cette dernière règle est choisie sur les jours mêmes qu'elle devine : elle est avantagée.
- **« En collecte », jamais un chiffre sur trop peu de jours** : sous **10 jours** comparables la ligne n'a pas de chiffre, une seule cellule étendue dit « en collecte : 7 jours comparables sur 10 au moins ». Pour la pluie, il faut aussi **3 jours de pluie et 3 jours secs** au moins : « en collecte : 2 jours de pluie et 10 jours secs sur 12, il en faut 3 au moins de chaque ». Le nombre de jours de la ligne reste affiché (une mesure de la fenêtre, sans provenance de prévision).
- **Provenance** : chaque chiffre (`data-donnee`) porte `data-provenance` = celle de la **référence de la grandeur** : `observed` si la station la mesure, `estimated` si elle vient de la réanalyse ERA5. Une ligne de référence (« Référence : mesures de la station Lyon / Bron (10,2 km, +30 m), du 30 août au 28 septembre » ou « réanalyse ERA5, une estimation et non une mesure ») est posée sous chaque titre avec la même provenance. La normale est elle-même une estimation ERA5 : la note le dit (« une estimation, jamais une mesure »). **Dès qu'une grandeur est comparée à la réanalyse**, l'avertissement du tableau des échéances est repris en tête, mot pour mot (« ERA5 est produite par l'ECMWF sur une maille d'environ 30 km : elle avantage ECMWF et pénalise les modèles fins ... ») ; il est absent quand la station mesure tout.
- **La limite de l'échantillon est dite une fois, en tête** : au plus 30 jours, quelques jours de plus ou de moins peuvent changer l'ordre ; un jour compte s'il a au moins 22 heures communes au modèle et à la mesure ; seule la prévision de la veille (J+1) est comparée ; ces erreurs portent sur le maximum, le minimum ou la moyenne de chaque journée, **pas heure par heure** comme dans le tableau des échéances (les deux ne se comparent pas).
- **Aucun verdict, aucune couleur d'alerte, aucune note** : le feuillet n'est pas dans « Fiabilité en un coup d'oeil » et n'entre pas dans le bilan partageable. La page ne dit jamais « ce modèle est meilleur » : elle donne les chiffres et la ligne la plus basse.
- **380 px** : chaque tableau défile dans sa région (nommée, focalisable au clavier, légende pour les lecteurs d'écran) ; la page ne déborde jamais. Aucune cible interactive nouvelle.

### 6.21 Aujourd'hui : les créneaux qui respectent mes seuils (K7)

Feuillet « Mes seuils » de l'onglet Aujourd'hui, **replié d'office**, juste avant « Alertes personnelles » (les deux sont des limites de la personne), absent en lecture rapide. Il répond à : « quand, dans les trois jours qui viennent, la prévision reste-t-elle dans ce que je supporte ? ». C'est une liste **selon les seuils écrits**, jamais un conseil.

```
┌──────────────────────────────────────────────────────────┐
│ MES SEUILS                                               │
│ Les créneaux qui respectent mes seuils               ▾   │
│ ──────────────────────────────────────────────────────── │
│ Écrivez ce que vous supportez : la liste donne les       │  petit, ton faible
│ créneaux ... Ce n'est pas un conseil : c'est une liste   │
│ selon vos seuils, gardée sur cet appareil.               │
│                                                          │
│ Pluie, au plus     Rafales, au plus   Température,  ...  │  libellés petits
│ (mm par heure)     (km/h)             au moins (°C)        │
│ [ 0,2          ]   [ 40           ]   [ 8          ]     │  44 px
│ Heures de la journée                                     │
│ De [ 9 h      v]   À [ 18 h     v]                       │
│ [ CHERCHER LES CRÉNEAUX ]  [ EFFACER MES SEUILS ]        │
│                                                          │
│ Vos seuils : pluie d'au plus 0,2 mm par heure, ...       │
│ Selon vos seuils, 3 créneaux dans les 72 prochaines      │  role="status"
│ heures.                                                  │
│ ──────────────────────────────────────────────────────── │
│ Aujourd'hui 19h jusqu'à demain 13h (18 heures)           │  gras
│ Modèle : ICON-D2.                                        │  ton faible
│ Rafales prévues : au plus 30 km/h                        │  provenance prévu
│ Ensemble ECMWF : 19 membres sur 51 respectent aussi vos  │  ton faible
│ seuils sur tout le créneau.                              │
│ ──────────────────────────────────────────────────────── │
│ Après-demain, de 09h à 18h (9 heures)                    │
│ Modèles : ICON-D2 de 09h à 15h, puis ICON-EU de 15h à 18h│  bascule dite
│ Température prévue : de 19,5 à 21 °C                     │
│ Ensemble ECMWF : 38 membres sur 51 respectent ...        │
└──────────────────────────────────────────────────────────┘
```

- **Les champs** : pluie au plus (mm par heure), rafales au plus (dans l'unité choisie : km/h ou nœuds), température au moins et au plus (°C), et une plage d'heures (deux listes « De » et « À », « Toute la journée » par défaut, minuit compris, au moins deux heures). Un champ vide veut dire « pas de limite » ; **« 0 » est un seuil** (« aucune pluie »). Des champs texte à clavier décimal, qui acceptent la virgule, le point et le signe moins ; chaque commande mesure 44 px au moins. Les libellés sont de vrais `label` : **un message d'erreur n'entre jamais dans le nom accessible du champ**.
- **Le vent se dit « rafales »** : c'est la seule grandeur de vent que l'ensemble ECMWF fournit, donc la seule dont on peut dire la part des membres d'accord. Une note le dit, comme dans les alertes.
- **Rien n'est gardé tant que l'on tape** : seul « Chercher les créneaux » lit le formulaire, le range et lance la recherche (les champs montrent alors ce qui a été gardé : arrondi, vent dans l'unité choisie). « Effacer mes seuils » vide tout, garde un formulaire vide et rend le focus au premier champ.
- **Les fautes de saisie** sont dites sous le champ, en mots (« Écrivez un nombre, par exemple 0,2. », « La pluie va de 0 à 50 mm par heure. », « Le minimum dépasse le maximum. », « Choisissez aussi l'heure de fin. », « La plage doit durer au moins 2 heures. »), reliées par `aria-describedby`, `aria-invalid` sur le champ, `role="alert"` ; **le focus va sur la première faute** ; **rien n'est gardé** tant qu'une faute reste. Les bornes d'une vitesse sont dites dans l'unité choisie.
- **Les résultats** : une phrase de tête (`role="status"`, la seule zone annoncée) dit « Selon vos seuils, N créneaux dans les 72 prochaines heures » (ou « aucun créneau d'au moins 2 heures », ou « Pas de prévision exploitable ... ») ; elle est précédée de la reformulation des seuils (« Vos seuils : ... »). **Aucun mot de verdict** (idéal, parfait, conseillé, recommandé, meilleur), **aucune suggestion d'élargir un seuil**. Sans seuil de pluie, de rafales ou de température, la phrase invite à en écrire un.
- **Chaque créneau** (`li`, `data-provenance="forecast"`) dit : son jour et ses heures (« Aujourd'hui, de 11h à 18h (7 heures) », ou sur deux jours « Aujourd'hui 19h jusqu'à demain 13h (18 heures) »), son **modèle**, et quand le modèle change à l'intérieur du créneau **la bascule avec son heure** (« Modèles : ICON-D2 de 09h à 15h, puis ICON-EU de 15h à 18h »), les modèles qui ont **complété** une valeur absente, les **valeurs prévues** des grandeurs qui ont un seuil (la plus forte pour la pluie et les rafales, l'étendue pour la température ; chacune avec `data-donnee` et `data-provenance="forecast"`), et la **part des membres de l'ensemble ECMWF** d'accord.
- **La part de l'ensemble se dit en membres** (« 38 membres sur 51 respectent aussi vos seuils sur tout le créneau ») et dit combien de membres sans toutes les valeurs ne sont pas comptés. Quand elle ne se calcule pas, la ligne dit pourquoi : lecture en cours, ensemble indisponible, ou trop peu de membres comptables (moins de 10) ; jamais un pourcentage inventé, jamais zéro à la place d'un manque.
- **Une heure sans valeur ne compte pas comme bonne** : un créneau ne traverse jamais une heure sans donnée. Un créneau dure **deux heures au moins** (une heure seule n'en est pas un).
- **Aucune couleur nouvelle** : le texte, des filets en pointillés entre les créneaux, `--alerte` seulement pour une faute de saisie, toujours accompagnée de son texte.
- **380 px** : les champs passent à la ligne ; la page ne défile jamais de côté ; les deux boutons, les listes et les champs gardent 44 px.
- **Impression** : le formulaire disparaît (les commandes ne s'impriment pas) ; la phrase « Vos seuils : ... » et la liste des créneaux restent.
- **Visuel** : le feuillet est replié et loin sous le premier écran de l'accueil ; **aucune référence visuelle ne change**.

### 6.22 Aujourd'hui : lune, crépuscules et nuit (K8)

Feuillet « Astronomie » de l'onglet Aujourd'hui, **replié d'office**, juste après « Les créneaux qui respectent mes seuils » et avant « Alertes personnelles », absent en lecture rapide. Il répond à : « où en est la lune, quand tombe la nuit, et que prévoit-on dans le ciel cette nuit ? ». Deux provenances y cohabitent et ne se mélangent jamais : **calculé** (la lune et les crépuscules, une formule d'éphéméride) et **prévu** (la nébulosité de la nuit, un modèle nommé).

```
┌──────────────────────────────────────────────────────────┐
│ ASTRONOMIE                                               │
│ Lune, crépuscules et nuit                            ▾   │
│ ──────────────────────────────────────────────────────── │
│ Gibbeuse décroissante, 95 % du disque éclairé.           │  corps --pas-m, titre
│                                                          │
│ LA LUNE AUJOURD'HUI (CALCULÉ, HEURE DE PARIS)            │  petites capitales
│ Lever                     19h53                          │
│ Coucher                   09h41                          │
│ Prochaine pleine lune     lundi 26 octobre, 05h12        │
│ Prochaine nouvelle lune   samedi 10 octobre, 17h50       │
│                                                          │
│ LES CRÉPUSCULES AUJOURD'HUI (CALCULÉ, HEURE DE PARIS)    │
│ Crépuscule        Début, le matin   Fin, le soir         │
│ Civil             07h05             19h56                │
│  soleil à 6° sous l'horizon                              │  petit, ton faible
│ Nautique          06h31             20h31                │
│ Astronomique      05h55             21h06                │
│ ──────────────────────────────────────────────────────── │
│ NÉBULOSITÉ PRÉVUE DE LA NUIT                             │
│ Cette nuit, de 19h56 à 07h07 : nébulosité moyenne        │
│ prévue de 57 %.                                          │
│  1. De 20h à 00h : ciel dégagé, nébulosité de 5 à 20 %.  │
│  2. De 00h à 02h : ciel variable, nébulosité de 30 à 40 %│
│  3. De 02h à 08h : ciel couvert, nébulosité de 80 à 100 %│
│ Modèles : ICON-D2 de 20h à 02h, puis AROME France de 02h │  ton faible
│ à 04h, puis ICON-D2 de 04h à 08h. ICON-D2 n'a pas la     │
│ nébulosité pour ces heures : elle vient d'AROME France.  │
│ Nébulosité totale à l'heure juste : elle ne distingue    │
│ pas un voile haut d'un plafond bas.                      │
│                                                          │
│ « Calculé » : la lune et les crépuscules viennent de la  │  note, ton faible
│ date, du lieu et d'une formule d'éphéméride publiée, ... │
└──────────────────────────────────────────────────────────┘
```

- **« Calculé » est une provenance à part.** La lune et les crépuscules ne sont ni mesurés, ni estimés, ni prévus : l'application les calcule d'une date et d'un lieu. Chaque valeur porte `data-provenance="computed"`, **le mot est écrit dans le titre de chaque tableau** (« calculé, heure de Paris ») et dans la note, jamais par une couleur ni une pastille. La nébulosité, elle, reste `data-provenance="forecast"` avec le modèle nommé. Aucune valeur météo ne porte « calculé » et aucune valeur d'astronomie ne manque de provenance (vérifié par les tests, dans les deux sens).
- **Les heures** sont celles de Paris, arrondies à la **minute la plus proche** (« 07h » pile, « 19h53 »). Le lever, le coucher et les crépuscules sont ceux du **jour de Paris** en cours. Une lune qui ne se lève pas ce jour-là s'écrit « pas de lever aujourd'hui » (jamais l'heure du lendemain) ; un crépuscule qui n'existe pas s'écrit « aucun », avec la note « le soleil ne franchit pas ce seuil aujourd'hui, à cette latitude ».
- **L'éclairement** s'écrit en pourcentage entier ; il ne devient jamais « 100 % » sans être la pleine lune ni « 0 % » sans être la nouvelle lune (l'arrondi ne contredit pas le nom de la phase). Les huit noms de phase : nouvelle lune, premier croissant, premier quartier, gibbeuse croissante, pleine lune, gibbeuse décroissante, dernier quartier, dernier croissant.
- **La nuit** va du crépuscule civil du soir à celui du matin ; en pleine nuit, la phrase dit « Jusqu'à 07h07 ». Sans nuit dans les 36 heures (nuits blanches), la phrase le dit et explique pourquoi (« le soleil ne descend pas à 6° sous l'horizon ») et la liste n'existe pas. Sans prévision pour la nuit, ou sans aucune valeur de nébulosité, la phrase le dit aussi.
- **Les tranches** (`ol` nommée « Nébulosité prévue de la nuit ») regroupent les heures qui se suivent au même niveau : « ciel dégagé » (25 % ou moins), « ciel variable », « ciel couvert » (75 % ou plus), avec l'étendue en pourcentage ; une heure sans valeur est dite « nébulosité absente », jamais 0 %. **Aucune phrase ne juge la nuit** : ni « bonne nuit pour observer », ni conseil, ni couleur de verdict.
- **Le modèle est dit, et sa bascule avec son heure.** Quand le modèle retenu ne donne pas la nébulosité pour ces heures (AROME 1,3 km chez Open-Meteo), une phrase le dit et nomme le modèle qui la donne à sa place. La note rappelle que la nébulosité est **totale** : elle ne distingue pas un voile haut d'un plafond bas.
- **Aucune couleur nouvelle** : texte, filets en pointillés, petites capitales des titres de tableau. Rien d'animé.
- **380 px** : les deux tableaux défilent dans leur cadre (jamais la page) ; seul le `summary` du feuillet est une commande, à 44 px.
- **Impression** : tout le feuillet s'imprime tel quel (aucune commande à cacher), les tableaux sans défilement.
- **Visuel** : le feuillet est replié et loin sous le premier écran de l'accueil ; **aucune référence visuelle ne change**.

### 6.23 Aujourd'hui : rang et extrêmes du jour (K9)

Feuillet « Climat » de l'onglet Aujourd'hui, **replié d'office**, après « Repères du jour » et avant « Qualité de l'air et pollens », absent en lecture rapide et tant que la réanalyse n'est pas lue. Il répond à : « cette température est-elle courante, pour cette date ? ».

```
┌──────────────────────────────────────────────────────────┐
│ CLIMAT                                                   │
│ Rang et extrêmes du jour, sur 30 ans                 ▾   │
│ ──────────────────────────────────────────────────────── │
│ ICON-D2 prévoit un maximum de 28 °C aujourd'hui : plus   │  corps --pas-m, titre
│ élevé que celui de 74 % des jours comparables de 1991 à  │  (« prévu » puis « estimé »)
│ 2020 (réanalyse ERA5, estimation).                       │
│ ICON-D2 prévoit un minimum de 18 °C aujourd'hui : plus   │
│ élevé que celui de 69 % des jours comparables de 1991 à  │
│ 2020 (réanalyse ERA5, estimation).                       │
│                                                          │
│ MAXIMUM DES JOURS COMPARABLES : 210 JOURS SUR 30 ANS,    │  petites capitales
│ DE 1991 À 2020 (RÉANALYSE ERA5, ESTIMATION)              │
│ Le plus bas    5,0 °C                                    │
│                le 27 septembre 2014                      │  petit, ton faible
│ Le plus haut   35,0 °C                                   │
│                le 29 septembre 2019                      │
│ (le même tableau pour le minimum)                        │
│                                                          │
│ Jours comparables : les 7 jours autour de la date ...    │  note, ton faible
│ Les extrêmes ne sont pas des records de station : la     │
│ réanalyse lisse les extrêmes, et la série s'arrête en    │
│ 2020.                                                    │
└──────────────────────────────────────────────────────────┘
```

- **Deux provenances dans une phrase, chacune à sa place.** La prévision (« ICON-D2 prévoit un maximum de 28 °C aujourd'hui ») est `forecast` et nomme son modèle ; tout ce qui vient de la réanalyse (le rang, les extrêmes) est `estimated` et le dit en toutes lettres : « réanalyse ERA5, estimation ». Aucune pastille : les mots portent la provenance, les attributs `data-donnee` / `data-provenance` la rendent vérifiable.
- **Le rang se lit du côté court.** Au-dessus de la moitié des jours comparables : « plus élevé que celui de 74 % des jours comparables » ; en dessous : « plus bas que celui de 88 % des jours comparables » (le complément, pas « 12 % »). **Jamais « 0 % » ni « 100 % »** : au-dessus ou au-dessous de **tous**, on écrit « plus élevé que celui des 210 jours comparables, sans exception » ; quand l'arrondi donnerait 100 mais que ce n'est pas tous, « d'au moins 99 % » ; quand tous les jours sont égaux, « identique ». Les égalités comptent pour moitié (la note le dit).
- **La période est « de 1991 à 2020 »**, jamais « depuis 1991 » : la série s'arrête en 2020. Le titre dit « sur 30 ans », la légende dit le nombre de jours (« 210 jours sur 30 ans »).
- **Le mot « record » n'est écrit qu'une fois**, pour le nier : « Les extrêmes ne sont pas des records de station : la réanalyse lisse les extrêmes, et la série s'arrête en 2020. » Les extrêmes sont ceux de la réanalyse sur la fenêtre, pas ceux d'une station.
- **Aucun jugement** : ni « exceptionnel », ni « anormal », ni conseil. Un rang et deux extrêmes, avec leur date.
- **Mise en page** : un tableau par série (Maximum, Minimum), côte à côte quand la place le permet, l'un sous l'autre à 380 px ; la date sous la valeur, pas de colonne de plus ; **aucune zone défilante**. Sans prévision pour le jour (ou sans minimum prévu), la phrase manque et le tableau reste ; sans assez de jours comparables, le feuillet dit « Pas assez de jours comparables dans la réanalyse pour situer cette date » et n'affiche aucun chiffre.
- **Visuel** : le feuillet est replié et loin sous le premier écran de l'accueil ; **aucune référence visuelle ne change**.
- **Impression** : tout le feuillet s'imprime tel quel (aucune commande à cacher), les tableaux sans défilement.
- **Si son code n'arrive pas** : la phrase du paragraphe « États non nominaux » (6.5) remplace le contenu du feuillet, et le titre du feuillet reste.

### 6.24 Accueil : les trois cartes du premier lancement (K10)

Trois cartes disent ce que garantit chaque étiquette de provenance (observé, estimé, prévu). Elles sont posées **dans le flux**, en tête du contenu, sur l'accueil de recherche (aucun lieu) et sur l'onglet Aujourd'hui d'un lieu ; jamais sur les autres onglets, jamais par-dessus le relevé, jamais en fenêtre.

```
┌──────────────────────────────────────────────────────────┐
│ PREMIER LANCEMENT                          [ TOUT FERMER ]│  petites capitales ; commande de 44 px
│ Ce que garantit chaque étiquette                          │  h2, serif
│ ┌──────────────────────────────────────────────────────┐ │
│ │ ● Observé                                         ✕  │ │  pastille pleine, encre pleine
│ │ Une mesure réelle : station, aérodrome, radar ou     │ │
│ │ satellite. Pastille pleine. La source est nommée à   │ │
│ │ côté de la valeur. Lire                              │ │  lien dans la phrase
│ └──────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ ○ Estimé                                          ✕  │ │  pastille creuse, encre pâle
│ │ Un calcul sur le passé, comme une réanalyse : jamais │ │
│ │ une mesure faite ici. Pastille creuse, encre pâle.   │ │
│ │ Lire                                                 │ │
│ └──────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────┐ │
│ │   Prévu                                           ✕  │ │  ni pastille ni encre affaiblie
│ │ Ce qu'un modèle nommé calcule pour plus tard, sans   │ │
│ │ pastille. Jamais présenté comme une mesure ; l'écart │ │
│ │ entre modèles est montré. Lire                       │ │
│ └──────────────────────────────────────────────────────┘ │
│ Un quatrième mot, « calculé », ne sert que pour la lune  │  note, ton faible
│ et les crépuscules : une formule publiée, sans mesure ni │
│ modèle météo. Lire                                       │
└──────────────────────────────────────────────────────────┘
```

- **Chaque carte montre l'étiquette telle que le relevé l'écrit** (table du 5) : pastille pleine et encre pleine pour une mesure (`--observe`), pastille creuse et encre affaiblie pour une estimation (`--estime`), ni pastille ni encre affaiblie pour une prévision (`--encre`). La place de la pastille est gardée même quand il n'y en a pas : les trois mots s'alignent. Aucune valeur météo n'est montrée en exemple : un exemple inventé serait une donnée sans provenance.
- **Le quatrième mot a sa note, pas sa carte.** « Calculé » (K8) ne sert qu'à l'astronomie ; la tâche demande trois cartes, et une carte de plus ferait croire qu'une valeur météo peut être « calculée ». La note disparaît avec la dernière carte.
- **Rien ne bloque.** Aucun voile, aucune fenêtre, aucun piège du focus : la recherche, les réglages et les onglets restent à portée, et Tab les parcourt dans l'ordre de la page. Les cartes se ferment une à une (✕), ou d'un coup (« Tout fermer », tant qu'il en reste plusieurs).
- **Mémorisé sur l'appareil**, carte par carte : fermer « Estimé » ne ferme pas les autres. La clé est `meteo-fr:welcome-closed` (la liste des cartes fermées) ; elle n'entre pas dans la sauvegarde, et « Purger les données locales » remet les cartes, tout de suite, comme sur un appareil neuf. Quand le stockage local est fermé (mode privé strict), la fermeture ne vaut que pour la visite.
- **Les utilisateurs d'avant ce lot voient les cartes une fois** : rien ne distingue un appareil neuf d'un appareil sans la clé, et deviner « déjà utilisé » d'après d'autres clés serait fragile. Elles se ferment en un geste.
- **Clavier et lecteur d'écran.** Un ensemble nommé par son titre (`h2`), un `h3` par carte, la pastille cachée aux lecteurs d'écran (le mot de l'étiquette suffit). Le lien dit « Lire » et son nom accessible commence par ce mot : « Lire ce que garantit « Observé » » (WCAG 2.5.3, et trois « Lire » identiques ne se lisent pas hors contexte). Le bouton de fermeture dit « Fermer l'explication « Observé » » : **pas le mot « carte »**, qui désigne ici les cartes du temps. Après une fermeture, **le focus passe à la carte qui prend la place** (la nouvelle dernière quand c'était la dernière) ; après la dernière, il passe au titre du lieu, ou, sur l'accueil de recherche, au contenu (`#contenu`, `tabindex="-1"`, sans cadre : ce n'est pas une commande). Le lien d'évitement « Aller au relevé » mène à cet élément, qui prend donc le focus au lieu de seulement faire défiler la page.
- **Cibles et couleurs** : 44 px pour chaque ✕ et pour « Tout fermer » ; les liens « Lire » sont dans la phrase (la cible est la ligne, comme les autres liens de texte). Une colonne sous 640 px, trois colonnes au-delà ; aucun défilement horizontal à 380 px. Contrôlé par axe en thème clair et sombre, sur l'accueil et sur un lieu (`tests/e2e/welcome.spec.ts`).
- **Visuel.** Les captures de l'accueil partent d'un appareil qui a **déjà fermé les cartes** (`tests/e2e/fixtures.ts`, option `firstLaunch`) : ces captures ne montrent que la fenêtre, et trois cartes y remplaceraient le relevé. **Aucune de leurs références ne change.** Les cartes ont leur propre capture (« premier-lancement », clair et sombre, `visual.spec.ts`), produite par la procédure de J9.
- **Impression** : les cartes ne s'impriment pas.
- **Si le code d'un feuillet n'arrive pas** : sans objet, les cartes sont dans le paquet initial.

### 6.25 Heures et jours : « Enregistrer en CSV » (K11)

Un lien en forme de bouton, « Enregistrer en CSV », se tient à droite du titre de chaque section qui montre un tableau de valeurs : « Relevé horaire » (72 heures) et « De 3 à 10 jours, pas de 3 heures » de l'onglet « Heure par heure », « Jour par jour » de l'onglet « 15 jours ». Il fabrique, sur l'appareil, **ce que la section montre** : les mêmes lignes, le même modèle retenu à chaque ligne.

```
┌──────────────────────────────────────────────────────────┐
│ 72 HEURES                                                │  petites capitales
│ Relevé horaire                      Enregistrer en CSV   │  titre serif ; lien souligné, 44 px de haut
│ ──────────────────────────────────────────────────────── │
│ HEURE   16h    17h    18h    19h                         │
│ ...                                                      │
└──────────────────────────────────────────────────────────┘
```

- **Où, et où pas.** Dans l'emplacement `aside` de `Section`, avec le style des autres liens de section (`styles.link`, 44 px de haut). Pas sur l'onglet Aujourd'hui : ses 24 heures et ses cinq jours sont des aperçus, et un fichier tiré d'un aperçu ferait croire à un fichier complet. Quand la section est vide, le bouton n'est pas là.
- **Ce que dit le nom.** Texte visible : « Enregistrer en CSV ». Nom accessible : « Enregistrer en CSV : relevé horaire sur 72 heures » (il **commence par le texte visible**, WCAG 2.5.3, et distingue les deux boutons de l'onglet « Heure par heure »).
- **L'en-tête du fichier** (lignes qui commencent par « # », sans virgule ni guillemet pour qu'un tableur les range chacune dans une cellule) : le titre, le lieu avec son altitude et ses coordonnées, l'heure à laquelle la prévision a été lue et celle du fichier (heure de Paris), **l'attribution d'Open-Meteo (CC BY 4.0) avant la première donnée**, les modèles présents et la licence de leur producteur (ceux du fichier seulement), l'explication de la provenance, les unités, le format.
- **Le corps.** Une colonne `provenance_*` **pour chaque valeur** (`forecast`, `estimated`, `observed`), **vide quand la valeur est vide** ; une colonne `modele` qui nomme le modèle retenu à la ligne, **sans lissage entre deux modèles** (règle 6) ; une colonne `complete_par` qui nomme le modèle donneur quand le retenu n'avait pas une valeur. **Une cellule vide dit « valeur absente », jamais 0** (règle 3). Le vent est dans l'unité choisie, et le nom de la colonne la porte (`vent_kmh` ou `vent_kt`).
- **Ce que le fichier dit de plus que l'écran.** Dans l'export des jours, la ligne du jour en cours dit `estimated` : une valeur journalière devient une estimation une fois midi passé (`provenanceAt(now, date T12:00)` dans le mapper), et le fichier reprend ce que la valeur porte, **même quand l'écran « 15 jours » ne la marque pas d'une pastille** (écart consigné dans BACKLOG). Au pas de 3 heures, la pluie est celle de l'heure indiquée, pas un cumul sur trois heures : une ligne d'en-tête le dit.
- **Le format** : RFC 4180 (virgule, fin de ligne CRLF), décimale au point, UTF-8 **avec BOM** (sans lui, Excel lit les accents de travers). Excel en français a besoin de son assistant d'import (séparateur virgule) ; LibreOffice et Google Sheets l'ouvrent directement ; pandas saute l'en-tête avec `comment='#'`.
- **Remise.** Dans l'application Android, le fichier est proposé à la feuille de partage d'Android et la page dit « Choisissez où envoyer le tableau. » (elle ne sait pas ce que l'utilisateur en fera : ni « enregistré » ni « partagé »). Sur le web, c'est un **téléchargement** (« Tableau enregistré. ») et jamais la feuille de partage d'un navigateur, que l'on ne veut pas entre l'utilisateur et son dossier. En cas d'échec : « Impossible de créer le tableau sur cet appareil. »
- **Annonce.** Une zone `role="status"` toujours présente, hors de l'écran, dit l'issue sans prendre le focus ; la phrase disparaît au bout de 2,5 secondes. Un second appui pendant la fabrication n'en lance pas un second.
- **Noms de fichier** : `releve-horaire-<lieu>-<date>.csv`, `releve-3-heures-<lieu>-<date>.csv`, `releve-jours-<lieu>-<date>.csv` (le lieu sans accents ni espaces, la date de Paris du moment de la fabrication).
- **Rien n'est envoyé nulle part.** Le fichier ne contient pas de clé, pas d'identifiant, et ne quitte l'appareil que par le geste de l'utilisateur.

### 6.26 Aujourd'hui : cours d'eau (K1)

Feuillet « Cours d'eau » de la rubrique « Rivières », **replié d'office**, après « Mer et houle » et avant « Sol, neige et eau ». Il vaut pour **tous les lieux**, son contenu est importé à la demande, et **il ne lit rien tant qu'il est replié** (l'état ouvert est retenu par l'appareil : un feuillet laissé ouvert se lit à chaque affichage ; l'impression ouvre le feuillet sans le lire, la phrase d'attente reste et dit pourquoi). Le titre est « Cours d'eau », pas « Rivières et crues » : le feuillet ne dit rien d'une crue.

```
┌──────────────────────────────────────────────────────────┐
│ RIVIÈRES                                                 │
│ Cours d'eau                                           v  │
│ ──────────────────────────────────────────────────────── │
│ La Saône à Lyon [Pont La Feuillée], à 0,9 km du lieu     │  police de titre
│ (station U472002001).                                    │
│ HAUTEUR D'EAU                                            │  petites capitales
│ 2,24 m   Mesure de 15h, il y a 27 min.                   │  valeur en police de donnée
│ En hausse de 1 cm depuis 3 h.                            │
│ Sur 48 h : de 2,13 à 2,33 m.                             │
│ Donnée brute, pas encore validée. Valeur mesurée par la  │  petit, ton faible
│ station.                                                 │
│ 2,35 ┤                                                   │
│      │ ───╮    ╭──╮                  ╭─ ... ──●          │  trait plein, dernier point
│ 2,10 ┤    ╰────╯  ╰─    (trou)        ...                │  plein, un trou reste un trou
│      └── dim. 27 ──── 12h ──── lun. 28 ──── 12h ───      │
│ Voir les valeurs                                         │  lien souligné, 44 px de haut
│ AUTRES STATIONS PROCHES                                  │
│ Le Rhône à Lyon - Perrache-CNR, à 1,1 km : débit 446     │
│ m³/s (il y a 27 min).                                    │
│ Le Rhône à Lyon - Pont Morand, à 1,3 km : hauteur d'eau  │
│ 0,50 m (il y a 27 min).                                  │
│ L'Yzeron à Francheville - Pont, à 5,2 km : hauteur d'eau │
│ 0,30 m (il y a 27 min) ; débit 399 l/s, calculé par le   │
│ producteur (il y a 27 min).                              │
│ ──────────────────────────────────────────────────────── │
│ Ce service ne donne aucun seuil : rien ici ne dit qu'un  │  petit, ton faible
│ niveau est haut, bas ou dangereux. Vigicrues, la         │
│ vigilance officielle sur les cours d'eau.                │
│ Mesures des stations hydrométriques françaises, diffusées│
│ par Hub'Eau (Eaufrance). Les valeurs récentes sont       │
│ brutes : ...                                             │
│ La hauteur est lue à l'échelle de la station : ...       │
└──────────────────────────────────────────────────────────┘
```

- **Provenance** : `observed` pour une valeur que la station a **mesurée** (méthode 0 du service), `estimated` pour une valeur **calculée, reconstituée ou interpolée par le producteur**, ou de méthode inconnue ; jamais `forecast`. La valeur de la carte (`strong[data-donnee]`), chaque case du tableau et la phrase de chaque station voisine portent `data-provenance`, et un débit « calculé par le producteur » (l'Yzeron) le dit en toutes lettres et en `estimated`. Les phrases de tendance et d'extrêmes portent la provenance de la grandeur qu'elles décrivent.
- **La donnée dit son état** : « Donnée brute, pas encore validée. » tant que la dernière mesure est brute (état 4 du service), « corrigée », « pré-validée » ou « validée » sinon, suivi du mode d'obtention (« Valeur mesurée par la station. » ou « Valeur calculée par le producteur à partir d'autres mesures (la hauteur, par exemple), pas mesurée directement. »). L'état de chaque heure est dans le tableau.
- **Aucun verdict, aucune couleur d'alerte** : pas de jauge, pas d'échelle de couleur, pas de « haut », « bas » ni « dangereux » de notre part, pas de mot « crue » hors du nom de Vigicrues. Hub'Eau ne donne aucun seuil et l'application n'en invente pas : une note le dit, et renvoie à la page d'accueil de Vigicrues (les liens par station répondent 404). Un essai de composant liste les mots interdits.
- **Le graphique** : une courbe sur 48 heures, axe du temps **linéaire** (les stations ne mesurent pas toutes à la même cadence) ; **trait plein d'encre** pour une valeur mesurée, **trait pointillé d'encre plus pâle** (6 px, 4 px) pour une valeur estimée, de sorte que la différence ne tient pas à la couleur seule ; le dernier point est un rond plein ; **un trou de mesure reste un trou** (la courbe est coupée, jamais un trait qui l'enjambe). Graduations toutes les 12 heures pour 48 heures (6, 3 ou 1 heure sur une période plus courte), à des heures pleines locales ; à minuit, le jour (« dim. 27 ») remplace « 00h ». L'axe des valeurs part de zéro pour un débit, pas pour une hauteur (une échelle qui part de zéro aplatirait un écart de quelques centimètres). Pas de remplissage, pas de légende : le titre de la carte nomme la grandeur et l'unité est sur l'axe.
- **« Voir les valeurs »** : le tableau heure par heure (48 lignes au plus) avec trois colonnes, l'heure, la valeur et **l'état de la donnée** (« brute », « validée »...) ; une heure sans mesure porte le tiret des tableaux et la provenance de la grandeur. Région nommée, focalisable au clavier.
- **Les stations voisines** : trois au plus, de la plus proche à la plus lointaine, avec leur dernière mesure et son âge. **La phrase entière est la donnée** : elle porte `data-provenance`, et elle se lit comme du texte (police du corps, pas de la police de donnée), parce qu'elle mêle noms, mesures et mode d'obtention.
- **Une station sans hauteur** : la station la plus proche peut ne mesurer que le débit (Perrache, au centre de Lyon) : le feuillet lit alors le débit seul, sans carte de hauteur ni note d'échelle, et **ne dit pas** que la hauteur vaut zéro ou manque.
- **Les états** : fermé (« Ce feuillet lit les stations de mesure des cours d'eau quand vous l'ouvrez. »), lecture (« Lecture des stations de mesure… »), indisponible (« Stations de mesure indisponibles pour l'instant. », **sans le mot quota** : la cause se lit dans le journal des sources), aucune station en service à 20 km (« Aucune station de mesure de cours d'eau n'est en service à moins de 20 km de ce lieu. »), toutes muettes depuis plus de 3 heures (« Les stations proches n'ont rien transmis depuis plus de 3 h. La plus proche : ... »), valeurs, **mesure ancienne** (« Mesure ancienne : la station n'a rien transmis depuis plus de 2 h. »), **station la plus proche sautée** (« La station la plus proche, ... (à 0,9 km), n'a rien transmis depuis plus de 3 h : celle-ci est la plus proche qui l'a fait. ») et copie gardée (« Copie enregistrée : le service ne répond pas, ces mesures ne sont peut-être plus à jour. »).
- **Typographie** : espace insécable entre un nombre et son unité, y compris les distances (« 0,9 km ») et les durées (« il y a 27 min », « 2 h 30 »), pour qu'une ligne ne se coupe pas entre le chiffre et l'unité ; le signe moins est le vrai signe (U+2212).
- **380 px** : la courbe fait 200 px de haut et la largeur du feuillet ; la page ne déborde jamais ; « Voir les valeurs » est une cible de 44 px ; les phrases des stations voisines passent à la ligne. Contrôlé par axe en thème clair et sombre, le graphique et son tableau ouverts.

### 6.27 Aujourd'hui : sol et neige mesurés à une station (K3b)

Un **bloc** à la fin du feuillet « Sol, neige et eau » (6.17), pas un feuillet de plus : il vaut pour tous les lieux, mais **ne lit la station que lorsque le feuillet est ouvert** (comme 6.26 : `Collapsible` donne l'état d'ouverture de l'utilisateur à son contenu ; replié, il dit en une phrase « Ce feuillet lit aussi la station de Météo-France la plus proche, avec votre clé, quand vous l'ouvrez. », et l'impression ouvre le feuillet sans rien lire). Ses valeurs sont des **mesures**, d'une autre source que les prévisions d'ICON qui le précèdent : elles ne se mêlent jamais à elles (autre tableau, autre titre, autre provenance).

```
┌──────────────────────────────────────────────────────────┐
│ ... prévisions d'ICON (6.17), puis leur note de source   │
│ ──────────────────────────────────────────────────────── │
│ Mesuré à une station de Météo-France                     │  titre de niveau 3
│ LYON-BRON (station 69029001), à 9,3 km du lieu, à 198 m  │
│ d'altitude (28 m plus haut que le lieu).                 │  police du corps
│ Mesure de 14h57, il y a 30 min.                          │
│ ┌───────────────┬──────────────────┐                     │
│ │ Profondeur    │ Mesure           │  en-têtes de colonne│
│ ├───────────────┼──────────────────┤                     │
│ │ 10 cm         │ 15,6 °C          │  en-tête de ligne,  │
│ │ 20 cm         │ 15,1 °C          │  valeur en police   │
│ │ 50 cm         │ 14,9 °C          │  de donnée          │
│ │ 100 cm        │ 14,2 °C          │                     │
│ └───────────────┴──────────────────┘                     │
│ État du sol : surface du sol humide (code 1 de           │
│ Météo-France).                                           │
│ Neige au sol : aucune, la station publie 0 cm.           │
│ Mesures du réseau sol de Météo-France (API « Données     │  petit, ton faible
│ d'observation », licence ouverte Etalab 2.0) ...         │
│ Météo-France publie ces températures en kelvins ; ...    │
└──────────────────────────────────────────────────────────┘
```

- **Provenance** : `observed` sur chaque mesure (`td[data-donnee]` du tableau, paragraphes de l'état du sol et de la neige), jamais `forecast`. La conversion des kelvins en degrés Celsius n'en fait pas une estimation : la note le dit (« sans autre calcul »).
- **La station est nommée**, avec son **numéro** (pour la retrouver), sa **distance** et son **altitude** ; quand l'altitude du lieu est connue, l'écart est écrit (« 28 m plus haut que le lieu »), sans correction ni verdict. Un lieu ouvert sans altitude (0 m par défaut) n'a pas d'écart calculé : un écart à partir de zéro serait faux.
- **Les mots de Météo-France pour l'état du sol** : le tableau officiel de 0 à 9 est cité tel quel (« surface du sol humide », « inondé », « surface du sol gelée »...), avec le code. Aucun mot de notre part (« trop sec », « à arroser ») : rien ici n'est un conseil.
- **Une absence est dite, jamais un zéro** : un capteur que la station ne publie pas devient « Neige au sol : non mesurée par cette station. », « État du sol : non indiqué par cette station. » ; sans aucune température, une phrase remplace le tableau (« Température du sol : non mesurée par cette station. ») ; **une profondeur isolée sans mesure** garde sa ligne avec le tiret des tableaux. **Un 0 publié est cité tel quel** (« Neige au sol : aucune, la station publie 0 cm. ») : rien ne le distingue d'un capteur absent, et le texte ne prétend pas le contraire. Sous un demi-centimètre (le seuil de 6.17), la neige est dite « aucune », avec la valeur publiée.
- **Les âges** : « Mesure de 14h57, il y a 30 min. » (l'heure de Paris de la mesure, l'âge d'une durée sans coupure) ; **au-delà de 90 minutes**, une phrase le dit en plus (« Mesure ancienne : la station publie une mesure par heure et n'a rien publié depuis plus de 1 h 30. ») ; **au-delà de 3 heures, ou sans aucun capteur de sol ni de neige, la mesure n'est pas montrée** et la phrase dit pourquoi.
- **Les stations passées** : trois au plus sont lues, de la plus proche à la plus lointaine ; quand la retenue n'est pas la plus proche, une phrase le dit (« Une station plus proche n'a pas de mesure récente du sol ni de la neige : celle-ci est la plus proche qui en donne. »). Aucune station dans les 50 km, ou aucune qui mesure : une phrase (« Les 2 stations du réseau de Météo-France à moins de 50 km n'ont pas de mesure récente du sol ni de la neige. »), sans tableau.
- **Sans clé** : une phrase (« Météo-France mesure aussi le sol et la neige dans ses stations. Relevé peut citer la mesure de la station la plus proche avec votre clé personnelle et gratuite... Aucune demande n'est faite sans clé. ») et le bouton « Régler la clé » (cible d'au moins 44 px) qui ouvre les Réglages. **Clé refusée ou API non souscrite** : une phrase qui dit la cause (« Météo-France refuse l'accès (réponse 403) : l'application liée à la clé n'est peut-être pas souscrite à l'API « Données d'observation »... »), le même bouton ; les erreurs de réseau, de service ou de limite d'appels sont des phrases sans bouton et **sans le mot quota**. Une réponse inattendue dit que la lecture a été écrite d'après la documentation et ajoute « Détail : » avec ce qui a été vu.
- **Les états** : fermé (la phrase ci-dessus), lecture (« Lecture de la station de mesure... »), valeurs, copie périmée (« Copie enregistrée : le service ne répond pas, cette mesure n'est peut-être plus à jour. »), sans clé, indisponible. Le reste du feuillet (les prévisions d'ICON) reste lisible dans chacun.
- **Typographie** : espace insécable entre un nombre et son unité (« 9,3 km », « 28 m », « 15,6 °C », « 30 min »), le vrai signe moins pour une température négative (U+2212), une décimale pour les températures.
- **380 px** : le tableau tient dans la largeur du feuillet, les phrases passent à la ligne, la page ne déborde jamais. Contrôlé par axe en thème clair et sombre (valeurs, sans clé).

### 6.28 Pluie, neige, pluie et neige mêlées (K15)

Demande de l'utilisateur du 2026-12-30 : « quand on indique quand il risque de neiger c'est écrit en mm. C'est mm de neige (en général plus que la pluie) ou équivalent pluie ? D'ailleurs le texte indique mm de pluie quand l'icône est neige. Il faudrait pouvoir dire aussi si c'est un mélange pluie neige ». Avant ce lot, l'écran disait « Pluie » et « mm » sous un flocon comme sous une goutte.

**Ce que sont les millimètres.** Des **millimètres d'eau** : `precipitation` d'Open-Meteo est le total de la pluie, des averses et de la neige, la neige comptée en équivalent eau. La neige fraîche est une autre grandeur, `snowfall`, en **centimètres**, que la documentation relie à l'eau par un rapport fixe de 0,7 cm par millimètre (« 7 cm snow = 10 mm precipitation water equivalent »). C'est le rapport du modèle, pas celui du terrain : une neige froide et légère fait plus de centimètres, une neige lourde et humide moins. L'écran le dit **une fois**, sous la neige, pas à chaque ligne : « Les millimètres sont des millimètres d'eau : la neige y est comptée en équivalent eau. Quand le modèle annonce une hauteur de neige fraîche, elle est donnée en centimètres… ».

**Comment la phase est lue** (`src/domain/precipitationPhase.ts`, pur ; une lecture de la prévision d'un modèle, jamais une observation) :

| Ce que dit la donnée | Phase | Mot à l'écran |
|---|---|---|
| Cumul sous 0,1 mm | sec | « sec » |
| Cumul et neige annoncés, part de neige (cm / 0,7 / mm, plafonnée à 1) jusqu'à 10 % | pluie | « Pluie » |
| Entre 10 % et 90 % | **mélange** | « Pluie et neige mêlées » |
| À partir de 90 % | neige | « Neige » |
| Cumul ou neige absent : le code de temps seul (pluie 51 à 57, 61 à 67, 80 à 82, 95 à 99 ; neige 71 à 77, 85, 86) | pluie ou neige | comme ci-dessus |
| Le code dit pluie, les quantités neige (ou l'inverse) | **mélange** (le modèle annonce les deux) | « Pluie et neige mêlées » |
| Rien de connu | **inconnue** | « Précipitations » (jamais « pluie » par défaut) |

Les deux seuils (10 % et 90 %) sont des **choix de Relevé** : rien dans Open-Meteo ne dit à partir de quelle part de neige une heure est mêlée. Sur une fenêtre (les 24 heures d'une alerte, un jour de trois heures en trois heures), le mélange l'emporte dès qu'une heure l'est ou que la pluie et la neige s'y trouvent.

**La rédaction ne change que quand la donnée dit que ce n'est pas de la pluie simple** : une heure ou un jour de pluie, ou de temps sec, se lit comme avant (« Pluie », « 3,2 mm de pluie », « sec »).

```
┌──────────────────────────────────┐
│ MAINTENANT                       │
│  [goutte flocon goutte]  1,0 °C  │  symbole du mélange, valeur Mono
│     Pluie et neige mêlées        │  l'étiquette dit le mélange
│ PRÉCIPITATIONS   1,2 mm/h d'eau  │  libellé « Précipitations », unité « d'eau »
│ NEIGE            0,5 cm/h        │  la neige fraîche, en centimètres, à part
│ Les millimètres sont des         │  la note, une fois, seulement quand il
│ millimètres d'eau : la neige y   │  neige ou que la pluie se mêle
│ est comptée en équivalent eau…   │
├──────────────────────────────────┤
│ HEURE     15h    16h    17h      │
│ TEMPS     [m]    [m]    [n]      │  [m] mélange, [n] neige
│ PRÉCIP.   1,2    1,0    2,0      │  « Précip. » (et non « Pluie ») dès qu'une heure gèle
│ NEIGE     0,5    0,7    1,4      │  ligne en cm, seulement si une heure en annonce 0,1 cm
├──────────────────────────────────┤
│ mar. 29   [m]  10 mm d'eau       │  jour de mélange
│ 5 h de pluie et de neige         │
│ · 3,5 cm de neige                │
└──────────────────────────────────┘
```

- **Le symbole du mélange** : le nuage de pluie, avec **une goutte de chaque côté d'un flocon** (`WeatherSymbol` `phase="mixed"`, `data-phase="mixed"`, nom accessible « Pluie et neige mêlées »). Il se dessine **même quand le code de temps ne le dit pas** (un code de pluie sous des quantités mêlées, ou aucun code), **jamais sur un code d'orage** (95 et plus : l'orage garde son éclair). La planche de légende (`SymbolLegend`) le montre avec une phrase qui dit que le mélange se lit dans les quantités.
- **Maintenant.** L'étiquette du temps dit « Pluie et neige mêlées » ; le libellé de la mesure devient « Précipitations » (« Pluie » reste pour la pluie et le sec), avec l'unité « mm/h d'eau » quand il neige ou que la pluie se mêle ; une mesure « Neige » en cm/h apparaît quand il neige ou que la pluie se mêle (**vide si l'heure n'annonce que le code de neige** : une hauteur absente n'est pas 0 cm) ; la note sous les mesures dit ce que sont les millimètres.
- **Relevé horaire.** Le titre de la ligne devient « Précip. » dès qu'une heure du relevé est de la neige, du mélange ou de phase inconnue ; la ligne « Neige » (cm) n'existe que si une heure en annonce au moins 0,1 cm (**des traces ne la font pas apparaître**) ; la note sous le relevé s'écrit une fois, avec « La ligne « Neige » est en centimètres. » quand elle est là.
- **Jours.** « 6 h de neige · 4,9 cm de neige », « 5 h de pluie et de neige · 3,5 cm de neige » ; l'unité du cumul dit « mm d'eau » ; la note sous la liste, une fois, si un jour au moins gèle. Un jour de pluie garde sa phrase.
- **Phase inconnue.** « Précipitations », « 4,2 mm de précipitations » : l'écran ne devine pas.
- **Alerte « pluie à venir ».** Le sujet suit la phase de la **première heure mouillée**, le cumul celle de la fenêtre : « Neige attendue dès lundi 17h selon ARPEGE : 1,4 cm de neige (2,0 mm d'eau) sur 24 h. » ; le titre de la notification dit « Neige à venir », « Pluie et neige à venir » ou « Précipitations à venir » ; le réglage de la veille dit « Pluie ou neige à venir ».
- **Ce qui ne bouge pas** : K15 n'avait changé que les surfaces qui chiffrent la pluie des heures et des jours ; **K18 a repris toutes les autres** (6.29). Les colonnes du CSV ne changent pas (sa ligne d'unités dit que les mm sont de l'eau).

### 6.29 Dire ce qui tombe partout où la donnée le dit (K18)

Demande de l'utilisateur du 2026-12-30 : « Mets à jour les écrans encore en pluie ». K15 avait laissé « pluie » sur les surfaces qui mêlent plusieurs sources ou comptent des membres ; K18 les reprend.

**La règle.** Un texte qui chiffre la grandeur « précipitations » du modèle (l'eau tombée, la neige comptée en équivalent eau) dit **ce qui tombe quand la donnée qu'il a sous les yeux le porte**, et le mot neutre « précipitations » quand elle ne le porte pas. Il ne devine jamais : une phase absente ne devient pas « pluie ». Et **tant qu'il ne tombe que de la pluie ou rien, le texte reste exactement celui d'avant** (aucune capture visuelle ne change).

| Ce que la donnée porte | Mot | Unité | Note « Les millimètres sont des millimètres d'eau… » |
|---|---|---|---|
| Pluie, ou temps sec | « pluie » (les mots d'avant, **à l'identique**) | mm | aucune |
| Neige | « neige » ; un cumul se dit « 3 cm de neige (2,1 mm d'eau) » | mm d'eau | une fois par section |
| Pluie et neige mêlées | « pluie et neige mêlées » | mm d'eau | une fois par section |
| Phase inconnue, ou source qui ne la porte pas | « précipitations » (« 4,2 mm de précipitations ») | mm d'eau | une fois par section |

**Une note par section, pas par page.** Chaque section titrée qui chiffre des millimètres d'eau explique ce qu'ils sont, parce qu'elle se lit seule (un feuillet s'ouvre sans les autres). Une exception, sur « 15 jours » : la liste des jours et l'éventail d'ensemble se suivent sous les yeux, et la note n'y est écrite qu'une fois, sous la liste (`daysAreFrozen`, `EnsembleChart.withNote`) ; l'éventail la garde quand la liste se tait, c'est-à-dire pour une phase inconnue.

**D'où vient la phase, écran par écran.** Rien n'est lu ailleurs que dans la donnée affichée.

| Écran | Phase lue sur |
|---|---|
| « 15 jours » (phrase d'ouverture) | les sept premiers jours (`weekCumulSentence`) : « Cumul de neige prévu, aujourd'hui compris : 12 cm de neige (17,1 mm d'eau) sur 7 jours, selon AROME. », et « Cumul de pluie prévu... » comme avant tant qu'il ne tombe que de la pluie |
| Lieux suivis (tableau) | le résumé de 24 h de chaque lieu ; l'en-tête devient « Précip. » dès qu'un lieu annonce autre chose que de la pluie, la hauteur de neige s'écrit sous le cumul du **seul lieu qui en annonce**, **le tri reste sur l'eau tombée** |
| Comparaison de lieux | les 48 heures de chaque lieu (`comparisonPhase`) : « Précipitations par heure » dès qu'un lieu annonce de la neige |
| Quart d'heure (nowcast) | la **prévision horaire** des deux prochaines heures (`upcomingPhase`) : le quart d'heure ne donne que l'eau, et l'écran le dit sous le graphique |
| Créneau sec, « Sortir sans... » | les heures de jour qui restent (`dryWindowPhase`) : « précipitations ou rafales » |
| Éventail d'ensemble, « Quand ? » | la prévision de l'heure ou de la fenêtre : les membres de l'ensemble ne disent pas ce qui tombe, et la phrase le dit : « 40 % des 30 scénarios annoncent des précipitations » |
| « Pourquoi les modèles divergent » | tous les modèles, sur la fenêtre de l'écart (`divergencePhase`) |
| Dérive de la prévision | la phase de chaque jour, avant et maintenant (`driftPhase`) ; **une veille de neige n'est jamais relue « pluie »** |
| Alertes, diagnostics | la grandeur « Précipitations en une heure », jamais « pluie » |
| Valeurs des créneaux de l'utilisateur | les heures du créneau (`rainPhase`) : « Précipitations prévues : au plus 0,3 mm d'eau par heure » ; le **seuil** garde « Pluie, au plus (mm par heure) », c'est le mot que l'utilisateur a choisi |
| Bilan du sol | aucune : la série d'ICON ne la porte pas, donc « précipitations moins ET0 » partout (le bilan compte l'eau tombée en neige, et la formule le dit) |

**Exemple.** Deux lieux suivis dont un seul neige : l'en-tête « Pluie » devient « Précip. » (en mm d'eau), la hauteur « 2,8 cm de neige » s'écrit sous le cumul de ce lieu et d'aucun autre, la note qui explique les millimètres s'écrit une fois sous le tableau, et un clic sur l'en-tête trie toujours sur l'eau tombée.

**Ce qui reste « pluie » à dessein** (BACKLOG, K18, « Écarts constatés ») : la vérification (« Pluie ou sec J+1 », étalonnage), les mesures et relevés (contrôle de pluie, stations, relevés personnels, « Il pleut »), les seuils de l'utilisateur, la couche « Pluie » de la carte (la neige a la sienne), les colonnes du CSV (un schéma que les tableurs relisent), « Forte pluie » et « Pluie verglaçante » (la part liquide), le résumé de la sauvegarde. La page « Lire les graphiques » (`lire.html`) les liste.

**Widget Android.** La phrase « Sur 24 h » suit la même règle (Kotlin, `WidgetFormat.precipitation`) : « 3 cm de neige (2,1 mm d'eau) », « 3,2 mm d'eau, pluie et neige mêlées (dont 2 cm de neige) », « 2,4 mm de précipitations », et « 2,4 mm de pluie » pour la pluie, le sec et un contenu écrit avant les champs `snowCm` et `phase`. Les températures du widget s'écrivent avec le vrai signe moins ; la vignette compte ce signe comme un chiffre pour choisir la taille du texte.

## 7. Rédaction de l'interface

- Nommer les choses par ce que l'utilisateur reconnaît. « Relevé du 17/08 à 14h », pas « cache hit, TTL expired ».
- Le bouton dit ce qui se passe. « Enregistrer ce lieu » puis notification « Lieu enregistré ». Le verbe ne change pas en route.
- Les erreurs ne s'excusent pas et ne sont jamais vagues. Elles disent ce qui a échoué et ce que l'utilisateur peut faire.
- Les écrans vides invitent à agir.
- Les unités sont toujours affichées, en `--encre-faible`, à un pas en dessous de la valeur.
- Les noms de modèles `AROME`, `AROME France`, `ICON-D2`, `ARPEGE`, `ICON-EU`, `ECMWF IFS`, `GFS` sont conservés tels quels. Ne pas les traduire ni les vulgariser, l'audience les cherche.
- Une justification dit le vrai critère, chiffré. Un critère défavorable au modèle retenu est dit aussi, à part (« Moins juste ici sur le vent… »).
- Espaces insécables entre un nombre et son unité, et avant les deux-points.
- **Un nombre négatif s'écrit avec le vrai signe moins (U+2212), jamais avec le trait d'union, et jamais « -0 »** : un négatif qui s'arrondit à zéro s'écrit sans signe (« 0,0 », « 0 »). Les trois formateurs de `ui/format.ts` (`formatOneDecimal`, `formatInteger`, `formatCompact`) le font pour tout l'écran (le grand chiffre de Maintenant, la rosée, le ressenti, les tableaux « Voir les valeurs », les seuils d'alerte, les phrases), ainsi que les graduations et les infobulles des graphiques (`axisY`, `tooltipNumber`) ; une règle ESLint interdit de lire `formattedValue` en direct. Le trait d'union reste dans ce qu'une machine ou la personne relit : les champs de saisie (qui acceptent les deux signes), le CSV, les adresses.- Ne jamais écrire « pluie » pour de l'eau dont la donnée dit qu'elle tombe en neige ou en mélange, ni pour une phase que la donnée ne dit pas : « précipitations » (6.28).

## 8. Mouvement

Peu, et seulement au service de la compréhension.

- Transition de la bande d'incertitude quand on change de variable : 180 ms, `ease-out`.
- Changement d'onglet : fondu de 150 ms.
- Bascule du mode comparaison : ouverture du panneau, 220 ms.
- Aucune animation d'entrée en cascade, aucun effet de survol décoratif, aucun compteur qui s'incrémente.
- `@media (prefers-reduced-motion: reduce)` supprime toute transition, sans exception.

## 9. Plancher de qualité

- Responsive jusqu'à 320 px de large.
- Focus clavier visible sur tout élément interactif, contour de 2 px en `--encre`, jamais `outline: none` sans remplacement.
- Chaque graphique propose « Voir les valeurs » (`src/ui/components/ChartValues.tsx`) : un lien-bouton discret sous le tracé (même style que les autres liens-boutons du carnet, 44 px de haut), qui ouvre le tableau de ce qu'il dessine dans une région nommée et défilable au clavier. Le tableau n'est plus masqué visuellement : il est pour tous. Sa légende dit la provenance (prévue, estimée, mesurée), ses en-têtes de ligne sont l'heure ou le jour en toutes lettres, une valeur absente est « – ». Il n'est rendu qu'ouvert, et masqué à l'impression. Un test le vérifie pour tout composant qui dessine une figure de données (`src/ui/chartValuesGuard.test.ts`).
- Les cartes de prévision listent sous elles, en mots, leurs cases les plus marquées (`MapCells`) : la couleur ne porte jamais seule l'information.
- Cibles tactiles de 44 px minimum.
- Impression : la grille de fond et les commandes disparaissent, les graphiques et valeurs restent.

## 10. Directions visuelles

Une direction visuelle est un jeu de jetons et de règles de mise en page, qu'on choisit dans Réglages, « Style », **indépendamment** de Clair, Sombre et Auto : chaque direction existe en clair et en sombre. Le moteur, les données, leur provenance et les encodages de la section 5 sont les mêmes partout ; seul le CSS change (plus, pour les icônes et pour les noms des quatre actions de l'en-tête, un contexte React qui ne porte que le nom de la direction).

La demande d'origine (« plusieurs design directions, le moteur reste le même, donc des thèmes en CSS seulement ») a d'abord été tenue par quatre palettes, jugées trop semblables ; elle l'est maintenant par cinq directions qui changent aussi la place des choses, la navigation, la densité, la typographie, les icônes et les formes. La proposition a été validée sur maquettes avant d'être écrite.

### 10.1 Principe

- `data-direction` sur `<html>` : `console`, `gazette`, `ciel` ou `lisible`. Le **carnet** (l'aspect d'origine, toutes les sections ci-dessus) ne pose aucun attribut : ce sont les jetons de `:root` (`styles/tokens.css`). Aux largeurs courantes, il est resté identique à l'image près (comparaison de captures avant et après), hors les corrections de mise en page du paragraphe 10.8 et le bruit de rendu des graphiques.
- Deux feuilles par direction. Les **jetons** (couleurs en clair et en sombre, polices, échelle, rayons, filets) sont dans `styles/directions.css`. La **structure** est dans `styles/structure/<nom>.css` : elle place les choses, et ne vise que des repères stables, jamais les classes hachées des composants.
- Les repères : `data-part` (le registre est `ui/parts.ts`, posé par l'assistant `part('nom')` : `page`, `masthead`, `brand`, `actions`, `search`, `buttons`, `action`, `place`, `tabs`, `tablist`, `tab`, `main`, `stack`, `sheet`, `sheet-head`, `now-main`, `now-temperature`, `stamp`, `footer`, etc.), `data-sheet` (`now`, `wide`, `fold`), `data-tab`, `data-action`. Deux essais tiennent la liste : chaque repère écrit dans une feuille de direction existe dans le registre, et chaque repère du registre est posé quelque part.
- Règles d'écriture de la structure : tout sous `@media screen` (à l'impression, la page garde la mise en page du carnet avec les jetons **clairs** de la direction, même si l'écran est sombre) ; des sélecteurs plats, `:root[data-direction='x'] [data-part='y']` (pas d'imbrication CSS, pas de `:has()`) ; les seuls jetons d'espacement `--esp-1` à `--esp-12`, qui suivent l'échelle `--u` de la direction ; cibles tactiles de 44 px au moins (60 px en Lisible).
- Un composant ne connaît pas les directions, sauf les icônes et le nom des actions de l'en-tête (`ui/directionContext.ts`, `ui/tabIcons.tsx`, `ui/components/ActionLabel.tsx`). Les deux familles d'aspect (jetons, structure) passent par le CSS.

### 10.2 Les cinq directions

| | Carnet | Console | Gazette | Ciel | Lisible |
|---|---|---|---|---|---|
| Idée | Le carnet du météorologue : papier crème, encre bleu-noir, onglets de classeur. L'aspect d'origine. | Un poste de pilotage dense : tuiles sur une grille, traits fins, chiffres en chasse fixe. | Le bulletin de presse : noir, blanc et un rouge, une une de journal, des rubriques en texte. | Douce et arrondie, aux couleurs du ciel : cartes très arrondies, chiffre géant et fin. | Grand format et contraste maximal : gros caractères, gros boutons avec un mot, une valeur par ligne. |
| Polices | EB Garamond, IBM Plex | IBM Plex Sans (Condensed), IBM Plex Mono | Playfair Display, Source Serif 4 (le grand chiffre en IBM Plex Sans Condensed) | Nunito | Atkinson Hyperlegible |
| Navigation | Onglets de classeur | Rail d'icônes à gauche | Rubriques en texte sous un double filet | Barre flottante en bas, l'onglet ouvert porte son nom | Grosses touches : colonne à gauche qui suit le défilement dès 1200 px, grille de trois par deux sur téléphone (deux par ligne sous 360 px), dans le flux, jamais en barre fixe |
| Icônes | Glyphes ★ ☆ ⚙ et pictogrammes au trait fin | Trait carré | Aucune : des mots | Deux tons, à plat | Trait arrondi épais, avec un mot |
| Formes | Filets, coins vifs | Aucun arrondi, aucune ombre | Aucun arrondi, aucune ombre, colonnes séparées par un filet | Très arrondies, ombre douce | Cadres de 3 px |
| Contraste du texte | 4,5:1 | 4,5:1 | 4,5:1 | 4,5:1 | 7:1 |

Les noms et les phrases que les réglages montrent sont dans `ui/designDirections.ts` (`DIRECTION_TEXTS`) ; les familles d'icônes, l'épaisseur du trait et les actions nommées sont dans `DIRECTION_TRAITS`.

### 10.3 Ce qui ne change jamais

C'est la règle qui fait qu'un style reste un style : aucune direction ne peut diluer la transparence de la provenance.

- Les encodages de la section 5 : la couleur appartient au modèle, la texture du trait dit la confiance, la bande hachurée dit l'écart entre modèles, le tampon nomme le modèle retenu, la note dit pourquoi.
- La provenance (`observed`, `estimated`, `forecast`) : **l'observé est l'encre pleine, l'estimé l'encre affaiblie**, dans toutes les directions, et la prévision ne porte pas de pastille. Aucune direction n'invente une teinte propre à l'observé ou à l'estimé (un essai le vérifie).
- Les couleurs officielles de la vigilance (`--vigilance-*`) ne sont redéfinies par aucune direction.
- Les textes, leur ordre de lecture et l'ordre de tabulation : une direction déplace les blocs à l'écran (la Gazette range l'en-tête par `order`), pas dans le DOM.
- Les widgets Android portent le style choisi, clair ou sombre, mais dessiné avec ce que leur bibliothèque sait faire (10.9) : ils sont dessinés en Kotlin, hors de la page, et ne reprennent que les couleurs, les formes et les pictogrammes de la direction, jamais ses polices hébergées.
- L'impression : toujours claire, toujours la mise en page du carnet.

### 10.4 Jetons

- Chaque bloc de direction définit **tous** les jetons de couleur du carnet (un oubli hériterait en silence du carnet). Les blocs sombres, celui du thème forcé et celui du thème automatique, sont identiques (`styles/themeBlocks.ts` les compare).
- Le texte atteint 4,5:1 sur les trois papiers (7:1 en Lisible), les traces de modèle 3:1 (4,5:1 en Lisible) : `styles/contrast.test.ts` et `styles/directions.test.ts` le calculent pour chaque direction, en clair et en sombre.
- `--font-note` est la police des notes en marge, propre à chaque direction. L'italique est un invariant : une note est toujours en italique, quelle que soit la police, parce que c'est ce qui la distingue d'une mesure ; `styles/notes.test.ts` relit toutes les feuilles de style et refuse une règle qui emploie `--font-note` sans italique.
- Un jeton qui n'existe pas est une erreur : un essai refuse toute `var(--x)` des feuilles de direction dont `--x` n'est défini nulle part.
- Les aperçus des réglages (10.6) portent les mêmes jetons sur un petit élément (`[data-preview-direction]`), sans changer la page.
- **Ce qui est dessiné suit les jetons, et rien d'autre** : les graphiques relisent l'encre, la grille et la couleur de chaque modèle dans les jetons de la direction **à chaque création** (`chartTheme.ts`, `cssVar` lit le style calculé de `<html>`) ; comme Réglages remplace le relevé à l'écran, les graphiques sont recréés au retour, avec les couleurs du style choisi. Les pictogrammes du temps prennent leurs teintes dans les jetons `--picto-*` (les quatre directions autres que le carnet en ont de propres, clairs et sombres). Le fond des cartes prend son filtre dans `--carte-filtre` (gris sépia pour le carnet, gris franc pour Console et Gazette, bleuté pour Ciel, contrasté pour Lisible), et les couches de données ne sont jamais filtrées. **Limite** : le texte dessiné dans un canevas (graduations, légendes) garde IBM Plex Mono, qui est livré avec tous les styles : un canevas ne lit pas `--font-corps`.

### 10.5 Structure

- **Console.** Un rail d'icônes à gauche (76 px), une barre haute (52 px) avec le logo, la recherche et les actions ; les feuillets sont des tuiles qui se touchent, séparées par un trait de 1 px. En dessous de 360 px, la barre garde ses deux colonnes.
- **Gazette.** L'en-tête est vide de boîte (`display: contents`) pour que la ligne d'outils, la manchette centrée, les rubriques sous leur double filet et le titre du lieu à la une se rangent dans l'ordre d'une une (`order`). Le contenu suit en colonnes séparées par un filet.
- **Ciel.** Un fond en dégradé qui s'éclaircit vers le bas, des cartes très arrondies, une grande carte bleue pour « Maintenant », une recherche en pilule, des boutons ronds, une barre d'onglets flottante en bas.
- **Lisible.** Une colonne de texte étroite (`--colonne-texte: 52rem`), une navigation en grosses touches, des boutons hauts qui portent un mot, des cadres de 3 px. Dès 1200 px la navigation est une colonne à gauche (17 rem) qui suit le défilement, face à la colonne de texte ; sur téléphone c'est une grille dans le flux, qui ne masque jamais le contenu.
- Les feuillets de `data-sheet="now"`, `"wide"` et `"fold"` restent sur toute la largeur dans les directions à colonnes : un bloc insécable plus haut que la moitié de la pile rend l'équilibrage des colonnes de Chromium très lent (7 s à chaque mise en page dans la vue Fiabilité), et un accordéon qui s'ouvre ne doit pas faire sauter les autres feuillets d'une colonne à l'autre.
- Les composants qui ont une mise en page propre à leur largeur (liste des jours, rose des vents, comparaison à la station, choix du style) la règlent par une requête de conteneur, pas de fenêtre : dans une demi-colonne ou une colonne de rail, la fenêtre ne dit rien de la place que le composant a.

### 10.6 Le choix dans les réglages

- « Style » est un groupe de cinq boutons radio, sous Thème. Chaque carte montre un aperçu **vivant** (les jetons de la direction, clairs ou sombres selon le thème en cours), donc l'aperçu ne ment pas sur ce que le choix donnera ; l'aperçu est décoratif (`aria-hidden`), le nom et la phrase sont ce que lit un lecteur d'écran. Une note dit que le style ne change ni les données ni leur provenance.
- Le choix est une préférence (`preferences.direction`), gardée avec les autres, comprise dans la sauvegarde ; un enregistrement d'avant les directions, ou une valeur inconnue, vaut « carnet ».
- Le script de pré-peinture de `index.html` pose le thème et la direction enregistrés avant le premier affichage : pas d'éclair du carnet avant le style choisi. Il ne pose rien pour le carnet.
- La barre du navigateur (`<meta name="theme-color">`) et les barres du système dans l'application Android reprennent la couleur réelle du fond de la page (`hooks/pageBackground.ts`, `useThemeColorMeta`, `useAndroidBars`), relue au lieu d'être recopiée dans une table qui se désynchroniserait des jetons.

### 10.7 Polices

Les polices sont auto-hébergées (`public/fonts/`, woff2, licence OFL jointe pour chaque famille, crédits dans `public/sources.html`). Un `@font-face` ne charge rien tant qu'aucun texte n'en a besoin : un utilisateur du carnet ne télécharge rien de plus. Les fichiers ne sont pas dans le précache du service worker ; ils se gardent au premier usage (cache d'abord, `SERVICE_WORKER.md`). `tests/fonts.test.ts` garantit que chaque `@font-face` cite un fichier présent, que chaque fichier est cité, et que chaque famille a sa licence.

### 10.8 Règle d'alignement : aucun texte ne sort de son cadre

Une direction change les tailles, les polices et les rangements : chaque changement peut faire sortir un texte de son élément. La règle, qui vaut pour le carnet aussi, de 320 px à 1600 px, en clair et en sombre, sur tous les écrans :

- aucun texte ne dépasse de son cadre, ni de la page, ni ne se coupe en silence ;
- aucun texte n'en recouvre un autre, et aucune commande ne recouvre le texte d'un autre élément ;
- l'invite d'un champ vide et le choix affiché d'une liste tiennent dans leur champ (sinon, une ellipse le dit : elle n'est qu'un filet de sécurité aux largeurs sous 320 px, qui n'est plus une largeur prise en charge) ;
- un pictogramme garde sa taille : une flèche de vent, une icône d'onglet ne s'écrase pas pour laisser passer du texte ;
- le remède d'un tableau large est la zone qui défile (`overflow-x: auto`), pas un texte coupé.

`tests/e2e/layoutAudit.ts` la mesure sur le rendu réel, `tests/e2e/directions-layout.spec.ts` la fait tenir pour les cinq directions (TESTING.md 6.8). Corrections faites au carnet au passage, parce que l'audit les a trouvées : la flèche du vent de « Maintenant », qui tombait à 4 px à 520 px et à 0 px à 768 px, garde ses 28 px et la valeur passe dessous quand la place manque ; la rose des vents laisse sa légende sous le dessin quand la colonne est étroite ; la ligne de commandes de la carte radar garde un curseur d'au moins 3 rem ; les réglages d'alertes tiennent à 320 px ; la planche des symboles garde ses pictogrammes à 32 px ; le nom « Relevé » n'est plus recouvert par le premier bouton à 320 px.

### 10.9 Les widgets Android suivent le style

Les trois widgets (vignette, petit, moyen) prennent le **style** choisi dans l'application (Réglages, Style) et son **clair ou sombre** : la page dit ses deux choix à la coque (`ReleveAndroid.setLook(direction, theme)`, `hooks/useAndroidLook.ts`), l'application les garde (`WidgetLookStore`) et redessine les widgets tout de suite. Tant que la page n'a rien dit (première installation, ou version du pont sans la méthode), les widgets ont le carnet et suivent le téléphone. Chaque widget garde son propre réglage (Réglages du widget, « Clair ou sombre ») : **Comme l'application** (par défaut), Toujours clair ou Toujours sombre. Le **style**, lui, est toujours celui de l'application, pour tous les widgets.

- **Les couleurs viennent des jetons, jamais d'une copie à la main.** `WidgetLookData.kt` est un fichier **généré** (`ui/styles/widgetLooks.ts`, qui lit `tokens.css` et `directions.css` par les mêmes blocs que les essais de contraste) : quinze rôles (papier, fond en relief, filet, encre, encre affaiblie, marge, alerte, pluie, soleil, lune, nuage, nuage sombre, goutte, flocon, éclair) par style et par mode. Après un changement de jeton, `UPDATE_WIDGET_LOOKS=1 npx vitest run tests/widgetLooks.test.ts` réécrit le fichier ; sans cela, l'essai échoue. Il vérifie aussi que le texte atteint 4,5:1 (7:1 en Lisible) sur le papier et sur la colonne d'aujourd'hui, en clair et en sombre.
- **Ce que chaque style change dans un widget** :

| | Carnet | Console | Gazette | Ciel | Lisible |
|---|---|---|---|---|---|
| Feuille | coins de 16 dp, filet rouge à gauche | coins de 4 dp, cadre de 1 dp, filet ambre de 2 dp en haut | angles droits, double filet noir en haut | coins de 28 dp, marge intérieure plus large | coins de 10 dp, cadre de 3 dp |
| Chiffres | police du téléphone | chasse fixe (`monospace`) | à empattements (`serif`) | fins (`sans-serif-light`) | moyens (`sans-serif-medium`) |
| Titres de section | capitales | capitales condensées | capitales condensées | sans capitales | sans capitales |
| Filet entre les blocs | 1 dp | 1 dp | noir, 1 dp | aucun | 2 dp |
| Courbe de 24 h | encre, 2 dp, lavis | ambre, 1,5 dp, lavis léger, quadrillage pointillé | encre, 1,5 dp, sans lavis | couleur du style, 3 dp, lavis marqué | encre, 3 dp, lavis léger, points |
| Aujourd'hui et ligne « prévoit » | fond en relief, coins de 8 dp | coins de 2 dp | angles droits | pastille de 14 dp | coins de 6 dp |

- **Les pictogrammes sont ceux de la page** (nuages au trait d'encre, soleil et lune, gouttes, flocons, éclair), redessinés en 25 couches vectorielles d'une couleur (`res/drawable/wg_*.xml`) que Glance teinte à l'exécution avec les jetons `--picto-*` du style : la Gazette les garde à l'encre (noir et blanc), les autres styles ont leurs teintes, claires et sombres. Les tracés du nuage, de l'éclair et du brouillard et chaque épaisseur de trait sont ceux de `WeatherSymbol.tsx` : `tests/widgetGlyphs.test.ts` les compare.
- **La provenance ne change pas** : « AROME prévoit 14 °C », la confiance, l'âge d'un contenu ancien (en couleur d'alerte du style) et la ligne du pied sont les mêmes dans les cinq styles ; les trois couleurs de bande de la courbe (un modèle chacune) sont fixes, comme sur la page.
- **Rien ne sort de son cadre** : le cadre, le filet ou la marge d'un style prend de la place (jusqu'à 8 dp en hauteur pour Ciel, 6 dp pour la Gazette et Lisible), donc les paliers de hauteur et de largeur d'un widget comptent la taille **utile** (la taille donnée moins ce que prend le cadre, en plus du carnet qui sert de référence : `FrameShape.lossX` et `lossY`) ; la vignette 1×1 mesure ses textes avec la chasse du style (chiffres de Console plus larges, `FitMetrics`). Des essais JVM le font tenir pour chaque style, de 57 à 130 dp. La rangée « température, icône » des bulletins ajuste de même le corps de la température à la largeur de sa colonne (`TemperatureFit`) et ne garde l'icône que si elle laisse plus des deux tiers du corps demandé (le nom du temps est écrit dessous) ; la pastille de Ciel passe sur trois lignes plutôt que de couper « confiance élevée », qui est de la provenance.
- **Limites** (ce que Glance ne sait pas faire) : pas de polices hébergées (les familles du téléphone, au plus proche de chaque style : `serif` pour Playfair et Source Serif, `monospace` pour IBM Plex Mono, `sans-serif-light` pour Nunito fin, `sans-serif-medium` pour Atkinson), ni ombre douce, ni dégradé, ni trait pointillé ou hachuré sur une vue (le quadrillage de Console existe dans la courbe, qui est une image) ; les coins arrondis ne s'appliquent qu'à partir d'Android 12 (en dessous, la feuille est rectangulaire) ; Lisible garde les tailles de texte des autres styles (la graisse seulement) : un widget n'est pas agrandi sans qu'on le redimensionne ; la courbe est dessinée à la composition, donc un passage du téléphone du clair au sombre ne la change qu'à la prochaine actualisation (le reste suit tout de suite) ; les maquettes des directions publiées en artefact ne contenaient aucun widget : **l'aspect d'un widget par style est dérivé des jetons et de la structure réels de la page**, pas recopié d'une maquette.
