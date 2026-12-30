#!/usr/bin/env bash
# Verdict d'un controle des sources qui a echoue (voir .github/workflows/sources.yml).
# Usage : contract-verdict.sh rapport.json evenement
# Sortie 0 (le controle ne fait pas echouer le job) seulement pour une PR dont TOUS les echecs sont
# [injoignable] : un quota 429 ou une panne de reseau ne disent rien du code de la PR, et rien n'a
# pu etre verifie. Tout le reste echoue : un contrat rompu sur une PR, et tout echec du controle
# hebdomadaire (ou lance a la main), ou un service injoignable doit se voir et ouvrir un ticket.
set -euo pipefail

report="${1:?rapport JSON attendu}"
event="${2:?evenement attendu}"

if [ "$event" != "pull_request" ] || [ ! -f "$report" ]; then
  exit 1
fi

failed=$(jq '[.testResults[].assertionResults[] | select(.status == "failed")] | length' "$report")
others=$(jq '
  [.testResults[].assertionResults[] | select(.status == "failed")
   | ((.failureMessages[0] // "") | split("\n")[0])
   | select(contains("[injoignable]") | not)] | length
' "$report")

if [ "$failed" -gt 0 ] && [ "$others" -eq 0 ]; then
  echo "::warning::Sources injoignables (${failed} vérification(s)) : rien n'a pu être vérifié sur cette PR. Cela ne dit rien de son code ; le contrôle hebdomadaire échoue, lui, dans ce cas."
  bash "$(dirname "$0")/contract-report.sh" "$report" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit 0
fi
exit 1
