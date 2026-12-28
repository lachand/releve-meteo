# Fixtures

Réponses Open-Meteo au format `/v1/forecast`, structurellement conformes à
l'API réelle (vérifiée le 2026-08-17), avec des valeurs synthétiques et une
fenêtre réduite à quelques heures pour rester lisibles. Chaque fichier ne
porte qu'une seule intention de test, décrite ici plutôt qu'en commentaire
JSON (le JSON n'en supporte pas).

| Fichier | Capturé / généré le | Reproduit |
|---|---|---|
| `nominal-summer.json` | 2026-08-17 | 4 modèles présents, aucune valeur `null`, cas nominal. |
| `arome-truncated.json` | 2026-08-17 | AROME passe à `null` à partir d'un certain index (fin d'échéance), les trois autres modèles continuent. |
| `arome-missing.json` | 2026-08-17 | AROME est entièrement absent des clés `hourly` (modèle non couvert pour ce point). |
| `dst-spring.json` | 2026-08-17 | La timeline traverse le passage à l'heure d'été du 29/03/2026 : l'heure 02:00 est absente, la série saute directement à 03:00. |
| `dst-autumn.json` | 2026-08-17 | La timeline traverse le passage à l'heure d'hiver du 25/10/2026 : l'heure 02:00 apparaît deux fois. |
| `malformed-lengths.json` | 2026-08-17 | La série `temperature_2m` d'ARPEGE n'a que 3 valeurs pour une timeline de 6 heures. |
| `all-dry.json` | 2026-08-17 | Précipitations nulles chez les 4 modèles à chaque heure : coefficient de variation à 0, pas de `NaN`, confiance élevée. |
| `high-divergence.json` | 2026-08-17 | Écart de température de 8 à 9 °C entre modèles à chaque heure (offsets fixes par modèle) : confiance basse, bande d'incertitude large. |

Régénérées par un script ad hoc non versionné (même approche que
`scripts/generate-coastline.py`) ; à reconstruire à la main si une nouvelle
fixture est nécessaire, en gardant le format ci-dessus.

## Captures réelles (`live/`) et leur aide

| Fichier | Capturé le | Reproduit |
|---|---|---|
| `live/metar-france.json` | 2026-12-13 | Réponse brute de l'API METAR de NOAA (`aviationweather.gov`, boîte de la France, 3 heures) : 132 bulletins, soit 126 bulletins français (les deux plus récents de 63 aérodromes) et 6 bulletins étrangers (EDDR, EDFM, EHBK, LIML, LSGS, LSZS). Certains noms portent un tiret demi-cadratin d'origine : le fichier est écrit en ASCII, tout caractère non ASCII y est échappé. |
| `live/relay-france.json` | 2026-12-13 | Le fichier du relais que le script en tire : `node scripts/observations-relay.mjs --from tests/fixtures/live/metar-france.json --out <dossier> --now 1797162000`, puis copie de `latest.json`. Un test exige l'égalité octet pour octet : si le script change, régénérer ce fichier de la même façon. |
| `live/eumetview-ir105-capabilities.xml` | 2026-12-13 | Capacités WMS de la couche `mtg_fd:ir105_hrfi` d'EUMETView (infrarouge à 10,5 µm), telles que le service les renvoie : dimension `time` « début/dernière/PT10M » dont la valeur par défaut est la dernière image publiée (15:00 UTC à la capture). Un caractère non ASCII (µ), conservé. Lue par `parseLatestFrameTime` (`eumetview.test.ts`). |
| `live/eumetview-cloudtype-capabilities.xml` | 2026-12-13 | Les mêmes capacités pour `mtg_fd:rgb_cloudtype` (type de nuage, produit de jour) : même forme, un attribut de plus sur la dimension de temps (`nearestValue`), instant par défaut 15:00 UTC à la capture. |
| `live/marine-marseille.json` | 2026-12-13 | Réponse d'Open-Meteo Marine pour Marseille (Méditerranée), à l'adresse exacte que construit le client (onze variables horaires, `timezone=Europe/Paris`, `forecast_days=3`) : 72 heures à partir de 2026-12-13T00:00, point de mer lu à 43,2917 °N 5,3750 °E. Niveau de la mer de -0,66 à -0,42 m (0,24 m d'écart : pas de marée sensible), eau à 15,7 à 16,0 °C. Seul caractère non ASCII : `°`. |
| `live/archive-rain-lyon.json` | 2026-12-28 | Réponse de l'archive d'Open-Meteo pour la pluie horaire de la réanalyse **ERA5** à Lyon (`hourly=precipitation&models=era5&timezone=Europe/Paris`, du 15 au 28 décembre 2026, lue le 28) : 336 heures demandées, **193 connues**, la dernière le 23 à minuit (une seule heure ce jour-là, à 0 mm), toutes les suivantes `null` : ERA5 est publiée avec environ cinq jours de retard. Maille lue à 45,75 °N 4,75 °E (0,25 °). Cumuls du 17 au 22 : 0 ; 6,9 ; 12,1 ; 5,2 ; 7,6 ; 13,7 mm. **Sans `models=era5`**, le même jour donnait d'autres cumuls (7,0 mm le 19, 12,1 avec ERA5) et des valeurs jusqu'au jour même, sur une autre maille (45,729 °N 4,826 °E) : voir « Écarts constatés » du BACKLOG. Sert aux essais du client (`rainReanalysis.test.ts`) et à la forme que contrôle `tests/contract/openMeteoSecondary.contract.ts`. |
| `live/github-release-apk-latest.json` | 2026-12-28 | Réponse de l'API publique de GitHub (`/repos/<depot>/releases/tags/apk-latest`, sans compte), **réduite aux champs que lit l'application** (`tag_name`, `name`, `draft`, `prerelease`, `created_at`, `published_at`, `body`, et pour la pièce `name`, `content_type`, `state`, `size`, `digest`, `created_at`, `updated_at`, `browser_download_url`) : la vraie réponse en porte bien d'autres (auteur, liens, etc.). Les notes (`body`) sont celles d'**avant** J11 : elles ne disent pas la version, ce que les essais veulent aussi (la publication sans version). Le `digest` est celui que GitHub calcule : il est égal au SHA-256 du fichier téléchargé ce jour-là (6 127 612 octets). Sert aux essais du client (`apkRelease.test.ts`), à ceux de l'application (`App.test.tsx`, les essais de bout en bout les réécrivent avec les notes voulues) et à la forme que contrôle `tests/contract/apkRelease.contract.ts`. |
| `live/marine-dunkerque.json` | 2026-12-13 | La même réponse pour Dunkerque (mer du Nord) : point de mer lu à 51,2083 °N (19 km du lieu), niveau de la mer de -2,60 à +2,27 m (4,87 m d'écart, deux pleines mers par jour), eau à 9,1 à 9,4 °C. Sert aux pleines et basses mers (huit extrêmes alternés sur 48 h). |
| `marine.ts` | (aide) | `shiftedMarine(capture, firstDay)` : la capture de la mer dont l'axe du temps commence à minuit du jour voulu, pour que les essais de bout en bout (horloge figée au 28 septembre 2026) tombent sur des valeurs. Seules les heures changent. |
| `relay.ts` | (aide) | `shiftedRelay(relay, now, ageMinutes)` : le fichier du relais décalé pour que son bulletin le plus récent ait l'âge voulu à l'instant figé d'un test (Vitest et Playwright lisent le JSON chacun à sa façon, l'aide ne lit rien). |
