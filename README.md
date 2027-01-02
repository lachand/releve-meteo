# Branche de données

Cette branche ne contient pas de code. Elle est écrite toutes les demi-heures par la tâche
`.github/workflows/observations.yml` : un seul commit, remplacé à chaque passage, ne garde que le
dernier état. Ne la modifiez pas à la main.

`latest.json` rassemble le dernier bulletin METAR de chaque aérodrome français, lu chez NOAA
(Aviation Weather Center). L'application le lit pour afficher une mesure récente près du lieu ouvert.
Forme du fichier : section « Relais des observations » de `ARCHITECTURE.md`.
