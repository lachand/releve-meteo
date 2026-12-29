#!/usr/bin/env bash
# L'essai de l'APK sur emulateur (une WebView sans interface, les widgets) et sa relance bornee.
# Lance depuis android/ par reactivecircus/android-emulator-runner (.github/workflows/android.yml) ;
# teste par tests/androidTrial.test.ts avec de faux gradlew et adb.
#
# Pourquoi une relance. L'image AOSP de l'emulateur porte sa propre WebView (Chromium 133). Deux fois le
# 29 decembre 2026 (executions de PR de 3e8799b et de cd6bc9a), le processus de l'essai y est mort sur
# « [FATAL:partition_alloc_support.cc(770)] Detected dangling raw_ptr in unretained » (fil Chrome_IOThread),
# toujours au sixieme des 14 essais, le premier a creer une WebView seule juste apres la fin de
# MainActivityTest. Les executions « push » des memes commits passaient. La cause n'est pas etablie (aucune
# pile lisible) mais elle est dans Chromium : aucune assertion de l'application n'a echoue.
#
# La regle est volontairement etroite : UNE seule relance, et seulement quand TOUT ceci est vrai.
#   1. Gradle dit « Instrumentation run failed due to Process crashed » : le processus est mort.
#   2. Le journal de l'emulateur porte la signature de Chromium « Detected dangling raw_ptr in unretained ».
#   3. Un seul essai est en echec, celui que le plantage a emporte : un second echec est reel.
# Tout autre echec (assertion, compilation, reseau, autre plantage, Play Services) reste rouge, sans relance.
# La relance est dite (annotation de l'execution), les rapports de la premiere tentative sont ranges avec les
# autres (androidTest-results/attempt1) et un second plantage fait echouer la tache : rien n'est cache, et
# TOUS les essais doivent passer sur la tentative gardee.

set -u

RESULTS=app/build/outputs/androidTest-results
REPORTS=app/build/reports/androidTests
RENDERINGS=/sdcard/Pictures/releve-widgets
TRIAL=(./gradlew --no-daemon :app:connectedDirectDebugAndroidTest)

# Nombre d'essais en echec (echecs et erreurs) dans les rapports JUnit de la tentative qui vient de finir.
failed_tests() {
  local total=0 n
  while IFS= read -r n; do
    total=$((total + n))
  done < <(grep -rhoE '(failures|errors)="[0-9]+"' "$RESULTS/connected" 2> /dev/null | grep -oE '[0-9]+')
  printf '%s\n' "$total"
}

# Range le journal complet de l'emulateur (systeme, evenements, noyau) : il dit qui tue le processus
# (memoire du noyau, lmkd, Play Services, WebView).
save_emulator_logs() {
  mkdir -p "$RESULTS"
  adb logcat -b all -d > "$RESULTS/emulator-logcat.txt"
  adb shell dmesg > "$RESULTS/emulator-dmesg.txt"
}

# is_known_webview_crash <journal de Gradle> <journal de l'emulateur> : vrai pour le plantage decrit plus haut.
is_known_webview_crash() {
  local gradle_log="$1" logcat="$2"
  grep -q 'Instrumentation run failed due to Process crashed' "$gradle_log" 2> /dev/null &&
    grep -q 'Detected dangling raw_ptr in unretained' "$logcat" 2> /dev/null &&
    [ "$(failed_tests)" = 1 ]
}

mkdir -p "$RESULTS" widget-screens

"${TRIAL[@]}" 2>&1 | tee "$RESULTS/gradle-trial.log"
status=${PIPESTATUS[0]}

if [ "$status" -ne 0 ]; then
  save_emulator_logs
  if is_known_webview_crash "$RESULTS/gradle-trial.log" "$RESULTS/emulator-logcat.txt"; then
    echo "::warning title=Essai sur émulateur relancé::La WebView de l'image Android a planté (Detected dangling raw_ptr in unretained) pendant l'essai ; il est relancé une fois. Les rapports de la première tentative sont dans l'artefact android-test-reports, dossier attempt1."
    # La premiere tentative est rangee avec les rapports, puis la relance repart d'un journal vide : le
    # journal garde apres elle ne contient que ses propres lignes.
    mkdir -p "$RESULTS/attempt1"
    mv "$RESULTS/gradle-trial.log" "$RESULTS/emulator-logcat.txt" "$RESULTS/emulator-dmesg.txt" "$RESULTS/attempt1/"
    mv "$RESULTS/connected" "$RESULTS/attempt1/connected" 2> /dev/null || true
    mv "$REPORTS" "$RESULTS/attempt1/reports" 2> /dev/null || true
    adb logcat -b all -c
    "${TRIAL[@]}" 2>&1 | tee "$RESULTS/gradle-trial.log"
    status=${PIPESTATUS[0]}
    if [ "$status" -ne 0 ]; then
      save_emulator_logs
    fi
  fi
fi

# Les rendus des widgets (WidgetScreenshotTest) sont enregistres dans Pictures/releve-widgets de l'emulateur :
# on les recupere avant son arret, meme si un essai echoue.
adb pull "$RENDERINGS" widget-screens || true

exit "$status"
