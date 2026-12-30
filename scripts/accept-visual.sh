#!/usr/bin/env bash
# Accepte un changement de rendu voulu dans la regression visuelle (TESTING.md 6.3).
#
# Les captures de reference (tests/e2e/*.spec.ts-snapshots) sont produites sur l'executeur de la CI, jamais
# sur un poste. Ce script demande au workflow « Visual references » de les produire pour le commit pousse
# de la branche courante (en posant l'etiquette « update-visual » sur sa PR), attend la fin, telecharge
# l'artefact et ecrit les images dans le depot. Il ne commite rien : on relit les images, puis on commite.
#
# Prerequis : git, tar, la CLI GitHub (gh) connectee, et unzip ou python3. Il n'emploie que l'API REST.
# GITHUB_REPOSITORY (proprietaire/nom) remplace le depot lu dans le remote « origin ».
set -euo pipefail

LABEL="update-visual"
WORKFLOW="visual.yml"
ARTIFACT="visual-references"
ARCHIVE="visual-references.tar.gz"
START_WAIT_S=180
RUN_WAIT_S=1500
# Intervalle entre deux lectures de l'etat du workflow (les essais le ramenent a 0).
POLL_S="${ACCEPT_VISUAL_POLL_S:-10}"

die() {
  echo "accept-visual: $*" >&2
  exit 1
}

command -v gh > /dev/null || die "la CLI GitHub (gh) est necessaire"
command -v tar > /dev/null || die "tar est necessaire"
command -v unzip > /dev/null || command -v python3 > /dev/null || die "unzip ou python3 est necessaire"

root="$(git rev-parse --show-toplevel)"
cd "$root"

repo="${GITHUB_REPOSITORY:-}"
if [ -z "$repo" ]; then
  url="$(git remote get-url origin)"
  repo="$(printf '%s' "$url" | sed -E 's#^(git@github\.com:|ssh://git@github\.com/|https://([^@/]+@)?github\.com/)##; s#\.git$##')"
fi
case "$repo" in
  */*) ;;
  *) die "depot illisible dans le remote origin (${url:-?}) : definir GITHUB_REPOSITORY=proprietaire/nom" ;;
esac
owner="${repo%%/*}"

branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" != "HEAD" ] || die "tete detachee : se placer sur la branche de la PR"
head="$(git rev-parse HEAD)"
pushed="$(git ls-remote origin "refs/heads/$branch" | cut -f1)"
[ "$pushed" = "$head" ] || die "le commit $head n'est pas pousse sur origin/$branch : le pousser d'abord, les references viennent du code pousse"

pr="$(gh api "repos/$repo/pulls?head=$owner:$branch&state=open" --jq '.[0].number // empty')"
[ -n "$pr" ] || die "aucune PR ouverte pour $branch : le workflow se lance par une etiquette posee sur une PR"

# Une minute de marge : l'horloge de ce poste peut retarder sur celle de GitHub.
since="$(date -u -d '60 seconds ago' +%Y-%m-%dT%H:%M:%SZ 2> /dev/null || date -u -v-60S +%Y-%m-%dT%H:%M:%SZ)"
echo "Depot $repo, branche $branch, PR #$pr, commit ${head:0:7}."
# Une etiquette restee d'un essai interrompu ne declencherait rien : on la retire d'abord.
gh api -X DELETE "repos/$repo/issues/$pr/labels/$LABEL" > /dev/null 2>&1 || true
gh api -X POST "repos/$repo/issues/$pr/labels" -f "labels[]=$LABEL" > /dev/null
echo "Etiquette « $LABEL » posee, en attente du workflow..."

# Une erreur passagere de l'API (reseau, limite de debit) ne doit pas faire perdre une attente de dix minutes :
# chaque lecture rate est simplement reprise a l'intervalle suivant.
run_id=""
while [ -z "$run_id" ]; do
  [ "$SECONDS" -lt "$START_WAIT_S" ] || die "le workflow $WORKFLOW ne s'est pas lance en ${START_WAIT_S} s (le fichier est-il dans la PR ?)"
  sleep "$POLL_S"
  run_id="$(gh api "repos/$repo/actions/workflows/$WORKFLOW/runs?event=pull_request&branch=$branch&per_page=20" \
    --jq "[.workflow_runs[] | select(.created_at >= \"$since\" and .head_sha == \"$head\")] | sort_by(.created_at) | last | .id // empty" 2> /dev/null || true)"
done
echo "Execution $run_id : https://github.com/$repo/actions/runs/$run_id"

while true; do
  state="$(gh api "repos/$repo/actions/runs/$run_id" --jq '"\(.status) \(.conclusion // "none")"' 2> /dev/null || echo 'unknown none')"
  [ "${state%% *}" != "completed" ] || break
  [ "$SECONDS" -lt "$((START_WAIT_S + RUN_WAIT_S))" ] || die "delai depasse en attendant l'execution $run_id"
  sleep "$POLL_S"
done
conclusion="${state#* }"
[ "$conclusion" = "success" ] || die "le workflow a fini en « $conclusion » : voir https://github.com/$repo/actions/runs/$run_id"

artifact_id="$(gh api "repos/$repo/actions/runs/$run_id/artifacts" \
  --jq ".artifacts[] | select(.name == \"$ARTIFACT\" and (.expired | not)) | .id" | head -n 1)"
[ -n "$artifact_id" ] || die "pas d'artefact « $ARTIFACT » sur l'execution $run_id"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
gh api "repos/$repo/actions/artifacts/$artifact_id/zip" > "$tmp/artifact.zip"
mkdir "$tmp/unzipped"
if command -v unzip > /dev/null; then
  unzip -q -o "$tmp/artifact.zip" -d "$tmp/unzipped"
else
  python3 -I -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$tmp/artifact.zip" "$tmp/unzipped"
fi
[ -f "$tmp/unzipped/$ARCHIVE" ] || die "l'artefact ne contient pas $ARCHIVE"

# Rien d'autre que des images de reference ne doit sortir de l'archive (aucun chemin absolu ni « .. »).
unexpected="$(tar -tzf "$tmp/unzipped/$ARCHIVE" | grep -v -E '^tests/e2e/[A-Za-z0-9._-]+-snapshots/[A-Za-z0-9._-]+\.png$' || true)"
[ -z "$unexpected" ] || die "entrees inattendues dans l'archive : $unexpected"

# Toutes les references sont reprises de l'archive : une capture retiree des essais ne reste pas.
rm -f tests/e2e/*-snapshots/*.png
tar -xzf "$tmp/unzipped/$ARCHIVE" -C "$root"

echo
echo "References ecrites (produites sur l'executeur de la CI) :"
git status --short -- 'tests/e2e/*-snapshots/*.png'
echo
echo "Relire les images, puis les commiter : git add tests/e2e/*-snapshots"
