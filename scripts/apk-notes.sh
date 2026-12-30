#!/usr/bin/env bash
# Les notes de la pre-publication « apk-latest » et la verification de la version de l'APK.
# Source par scripts/publish-apk.sh ; teste par tests/apkNotes.test.ts.
#
# Les notes sont lues par l'application Android (src/domain/apkUpdate.ts, parseApkNotes) : elle y lit
# « Version : 0.1.14 (code 14) » et la compare a la version qu'Android lui donne, pour proposer une mise a
# jour. Les deux cotes sont gardes ensemble par le test : changer le format ici sans changer la lecture
# casserait les mises a jour sans que rien ne le dise.
#
# Le numero est celui de l'execution de la CI : android/app/build.gradle.kts en fait le versionCode et le
# versionName (« 0.1.<numero> »). Un numero plus grand que celui de l'APK ferait proposer a l'infini une
# mise a jour deja installee : avant de publier, la version ECRITE DANS l'APK est relue (check_apk_version).

# apk_notes <branche> <commit> <numero d'execution>
apk_notes() {
  local branch="$1" sha="$2" build="$3"
  printf 'APK de debug de Relevé, non signé pour la publication. Branche : %s. Commit : %s. Version : 0.1.%s (code %s). Remplacé par chaque nouvel envoi.' \
    "$branch" "${sha:0:7}" "$build" "$build"
}

# Chemin d'aapt2 : sur le PATH, sinon le plus recent des outils de construction du SDK Android.
find_aapt2() {
  if command -v aapt2 > /dev/null 2>&1; then
    command -v aapt2
    return 0
  fi
  local sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}" found
  [ -n "$sdk" ] || return 1
  found=$(ls -d "$sdk"/build-tools/*/aapt2 2> /dev/null | sort -V | tail -n 1 || true)
  [ -n "$found" ] || return 1
  printf '%s\n' "$found"
}

# check_apk_version <apk> <numero d'execution> : rend 1 quand l'APK porte une AUTRE version que celle que
# les notes vont dire. Quand aapt2 est absent ou ne dit rien de lisible, avertit et rend 0 : on ne bloque
# pas une publication sur un outil manquant, on le dit.
check_apk_version() {
  local apk="$1" build="$2" aapt badging
  if ! aapt=$(find_aapt2); then
    echo "::warning::aapt2 introuvable : la version écrite dans l'APK n'est pas relue avant la publication."
    return 0
  fi
  badging=$("$aapt" dump badging "$apk" 2> /dev/null || true)
  local pattern="versionCode='([0-9]+)' versionName='([^']*)'"
  if [[ ! "$badging" =~ $pattern ]]; then
    echo "::warning::aapt2 ne donne pas la version de l'APK : elle n'est pas relue avant la publication."
    return 0
  fi
  local code="${BASH_REMATCH[1]}" name="${BASH_REMATCH[2]}"
  if [ "$code" != "$build" ] || [ "$name" != "0.1.${build}" ]; then
    echo "::error::L'APK porte la version ${name} (code ${code}), les notes diraient 0.1.${build} (code ${build}) : l'application proposerait sans fin une mise à jour déjà installée."
    return 1
  fi
  return 0
}
