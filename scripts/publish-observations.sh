#!/usr/bin/env bash
# Publie le fichier des observations sur la branche de donnees `observations` : un seul commit, sans
# parent, pousse de force. La branche ne grossit donc jamais (l'ancien commit n'est plus atteignable),
# et la copie de travail n'est pas touchee : le commit est construit directement dans la base d'objets.
# Voir .github/workflows/observations.yml.
#
# Usage : publish-observations.sh dossier [remote] [branche]
#   dossier  contient latest.json (sortie de scripts/observations-relay.mjs)
#   remote   defaut : origin
#   branche  defaut : observations
#
# « [skip ci] » dans le message evite qu'une construction se declenche a chaque passage (une
# demi-heure) sur une branche qui ne contient que des donnees.
set -euo pipefail

dir="${1:?dossier contenant latest.json attendu}"
remote="${2:-origin}"
branch="${3:-observations}"

file="$dir/latest.json"
if [ ! -f "$file" ]; then
  echo "publish-observations: $file introuvable" >&2
  exit 1
fi

readme="$(mktemp)"
trap 'rm -f "$readme"' EXIT
cat > "$readme" <<'EOF'
# Branche de données

Cette branche ne contient pas de code. Elle est écrite toutes les demi-heures par la tâche
`.github/workflows/observations.yml` : un seul commit, remplacé à chaque passage, ne garde que le
dernier état. Ne la modifiez pas à la main.

`latest.json` rassemble le dernier bulletin METAR de chaque aérodrome français, lu chez NOAA
(Aviation Weather Center). L'application le lit pour afficher une mesure récente près du lieu ouvert.
Forme du fichier : section « Relais des observations » de `ARCHITECTURE.md`.
EOF

blob="$(git hash-object -w "$file")"
readme_blob="$(git hash-object -w "$readme")"
tree="$(printf '100644 blob %s\tREADME.md\n100644 blob %s\tlatest.json\n' "$readme_blob" "$blob" | git mktree)"

# Identite generique : ni celle de la personne qui lance la tache, ni un nom de projet.
export GIT_AUTHOR_NAME="observations-relay"
export GIT_AUTHOR_EMAIL="observations-relay@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME"
export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
commit="$(git commit-tree "$tree" -m "Observations $(date -u +%Y-%m-%dT%H:%MZ) [skip ci]")"

git push --force "$remote" "$commit:refs/heads/$branch"
