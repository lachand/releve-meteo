#!/usr/bin/env bash
# Rapport lisible du controle des sources, a partir du rapport JSON de Vitest.
# Usage : scripts/contract-report.sh contract-report.json > rapport.md
# Sert le resume du job et le corps du ticket (voir .github/workflows/sources.yml).
# Chaque echec porte l'etiquette que lui donne tests/contract/support.ts :
#   [contrat rompu]  le service repond, mais autrement : a corriger dans Relevé ;
#   [injoignable]    le service ne repond pas : souvent passager, a surveiller.
set -euo pipefail

report="${1:?rapport JSON attendu}"

if [ ! -f "$report" ]; then
  echo "## Contrôle des sources : pas de rapport"
  echo
  echo "Le contrôle s'est arrêté avant de produire son rapport (installation ou configuration). Voir le journal du job."
  exit 0
fi

failures=$(jq '[.testResults[].assertionResults[] | select(.status == "failed")] | length' "$report")
total=$(jq '[.testResults[].assertionResults[]] | length' "$report")

# Une ligne par echec : fichier, test, premier ligne du message sans le nom de l'erreur.
list() {
  jq -r --arg tag "$1" '
    .testResults[] | (.name | split("/") | last) as $file
    | .assertionResults[] | select(.status == "failed")
    | ((.failureMessages[0] // "") | split("\n")[0] | sub("^[A-Za-z]*Error: "; "")) as $message
    | select($message | startswith($tag))
    | "- **\($file)**, \(.title) : \($message)"
  ' "$report"
}

echo "## Contrôle des sources : ${failures} échec(s) sur ${total} vérifications"
echo

broken=$(list "[contrat rompu]")
unreachable=$(list "[injoignable]")
other=$(jq -r '
  .testResults[] | (.name | split("/") | last) as $file
  | .assertionResults[] | select(.status == "failed")
  | ((.failureMessages[0] // "") | split("\n")[0]) as $message
  | select(($message | contains("[contrat rompu]") | not) and ($message | contains("[injoignable]") | not))
  | "- **\($file)**, \(.title) : \($message)"
' "$report")

if [ -n "$broken" ]; then
  echo "### Contrat rompu"
  echo
  echo "Le service répond, mais autrement que ce que Relevé lit : une clé a disparu ou changé de type, un statut est devenu 4xx, une série est vide, ou les données ne sont plus rafraîchies. À corriger dans le code de l'application."
  echo
  echo "$broken"
  echo
fi
if [ -n "$unreachable" ]; then
  echo "### Injoignable"
  echo
  echo "Le service n'a pas répondu (réseau, délai, erreur 5xx ou quota 429), même après deux reprises. Souvent passager : relancer le contrôle avant de conclure."
  echo
  echo "$unreachable"
  echo
fi
if [ -n "$other" ]; then
  echo "### Autre"
  echo
  echo "$other"
  echo
fi
