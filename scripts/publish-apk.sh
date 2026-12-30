#!/usr/bin/env bash
# Publie l'APK de debug comme piece de la pre-publication « apk-latest », EN PLACE.
# Usage : scripts/publish-apk.sh chemin/vers/app-direct-debug.apk
# Variables fournies par Actions : GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_REF_NAME.
#
# Pourquoi en place. L'ancienne etape supprimait la publication et son tag a chaque envoi, puis les
# recreait. Cinq envois en cinquante minutes ont laisse « apk-latest » en BROUILLON (adresse
# « untagged-... »), dont le telechargement direct repond 404 : le lien donne a l'utilisateur etait
# casse, sans que rien ne le dise. Supprimer le tag d'une publication la repasse en brouillon : on ne
# supprime donc plus rien. Le tag est deplace, la piece remplacee, les notes mises a jour, puis le
# resultat est LU : une publication qui n'est pas publiee avec l'APK fait echouer l'etape.
set -euo pipefail

# Les notes (lues par l'application pour proposer les mises a jour) et la relecture de la version de l'APK.
# shellcheck source=scripts/apk-notes.sh
source "$(dirname "${BASH_SOURCE[0]}")/apk-notes.sh"

apk="${1:?chemin du fichier APK attendu}"
repo="${GITHUB_REPOSITORY:?}"
sha="${GITHUB_SHA:?}"
branch="${GITHUB_REF_NAME:?}"
# Le numero d'execution de la CI : celui que Gradle a fait versionCode de l'APK (android/app/build.gradle.kts).
build="${GITHUB_RUN_NUMBER:?}"

tag="apk-latest"
asset="releve-debug.apk"
title="APK de test (debug)"
# Un APK de debug de Relevé pese environ 6 Mo : en dessous, la piece est vide ou tronquee.
min_bytes=1000000

# La version que les notes vont dire doit etre celle de l'APK : sinon l'application proposerait sans fin
# une mise a jour qu'elle a deja. Rien n'est publie, ni deplace, avant ce controle.
check_apk_version "$apk" "$build"

# Deux envois rapproches : seul le plus recent publie, sinon un envoi lent remplacerait un APK
# recent par un ancien. Si la tete de la branche est illisible, on publie quand meme.
tip=$(gh api "repos/${repo}/git/ref/heads/${branch}" --jq '.object.sha' 2>/dev/null || true)
if [ -n "$tip" ] && [ "$tip" != "$sha" ]; then
  echo "Un commit plus recent (${tip:0:7}) est arrive sur ${branch} : il publiera l'APK (celui-ci : ${sha:0:7})."
  exit 0
fi

# Un brouillon « apk-latest » (reste d'un envoi interrompu) n'est pas trouve par son tag : on le
# retrouve par la liste, on le supprime par son identifiant.
draft_ids() {
  gh api --paginate "repos/${repo}/releases" \
    --jq ".[] | select(.draft and .tag_name == \"${tag}\") | .id"
}
for id in $(draft_ids); do
  echo "Suppression du brouillon ${tag} (${id})."
  gh api -X DELETE "repos/${repo}/releases/${id}"
done

# Le tag se deplace sur le commit de l'APK ; la publication qui lui est rattachee reste publiee.
git tag -f "$tag" "$sha"
git push --force origin "refs/tags/${tag}"

dir=$(mktemp -d)
cp "$apk" "${dir}/${asset}"
notes=$(apk_notes "$branch" "$sha" "$build")

if gh api "repos/${repo}/releases/tags/${tag}" --silent 2>/dev/null; then
  gh release upload "$tag" "${dir}/${asset}" --clobber --repo "$repo"
  gh release edit "$tag" --repo "$repo" --prerelease --title "$title" --notes "$notes"
else
  gh release create "$tag" "${dir}/${asset}" --repo "$repo" --prerelease --title "$title" --notes "$notes"
fi

# Le resultat est lu, pas suppose : publiee (pas en brouillon), avec l'APK, de taille plausible.
published_size() {
  gh api "repos/${repo}/releases/tags/${tag}" \
    --jq "select(.draft == false) | .assets[] | select(.name == \"${asset}\" and .state == \"uploaded\" and .size > ${min_bytes}) | .size" \
    2>/dev/null || true
}
size=""
for attempt in 1 2 3 4; do
  size=$(published_size)
  if [ -n "$size" ]; then
    break
  fi
  echo "Essai ${attempt} : « ${tag} » n'est pas publiée avec ${asset} (brouillon, ou pièce absente)."
  # Un brouillon est publie par son identifiant ; sinon on laisse un instant a GitHub.
  for id in $(draft_ids); do
    gh api -X PATCH "repos/${repo}/releases/${id}" -F draft=false --silent
  done
  sleep 5
done

if [ -z "$size" ]; then
  echo "::error::La pré-publication ${tag} n'est pas publiée avec ${asset} : le lien de téléchargement ne fonctionnerait pas."
  gh api --paginate "repos/${repo}/releases" \
    --jq ".[] | select(.tag_name == \"${tag}\") | {id, draft, prerelease, assets: [.assets[] | {name, state, size}]}" || true
  exit 1
fi

link="https://github.com/${repo}/releases/download/${tag}/${asset}"
echo "APK publié (${size} octets) : ${link}"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  echo "APK publié, commit ${sha:0:7} : ${link}" >> "$GITHUB_STEP_SUMMARY"
fi

# Ce que verrait l'utilisateur : le lien direct, sans connexion (un seul octet demande, pas les 6 Mo).
# Un avertissement seulement (depot prive, delai du CDN) ; la lecture authentifiee ci-dessus fait foi.
code=$(curl -s -o /dev/null -L -r 0-0 -w '%{http_code}' "$link" || true)
if [ "$code" != "200" ] && [ "$code" != "206" ]; then
  echo "::warning::Le lien de téléchargement direct répond ${code} sans connexion : ${link}"
fi
