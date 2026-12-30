// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/*
 * L'essai sur emulateur (scripts/android-trial.sh) relance UNE fois, et seulement pour le plantage natif de
 * la WebView de l'image AOSP vu deux fois le 29 decembre 2026. Ce test joue le vrai script avec de faux
 * gradlew et adb : chaque tentative dit ce que Gradle imprime, ce que l'emulateur journalise et ce que les
 * rapports JUnit comptent, et le test lit la suite exacte des appels. Une relance trop large cacherait de
 * vrais echecs (une assertion, un second essai en echec) : chaque cas qui ne doit PAS relancer est garde ici.
 */

const SCRIPT = join(process.cwd(), 'scripts', 'android-trial.sh');
const RESULTS = 'app/build/outputs/androidTest-results';

const GRADLE = 'gradlew --no-daemon :app:connectedDirectDebugAndroidTest';
const SAVE_LOGS = ['adb logcat -b all -d', 'adb shell dmesg'];
const CLEAR_LOGCAT = 'adb logcat -b all -c';
const PULL = 'adb pull /sdcard/Pictures/releve-widgets widget-screens';

// Les lignes reelles de l'execution de PR de cd6bc9a (13 h 18 UTC), l'essai emporte par le plantage.
const FAILED_LINE =
  'fr.releve.meteo.SharedStorageTest > theWidgetPageReadsThePlacesTheAppMirrored[emulator-5554 - 16] FAILED';
const CRASH_LINE =
  'Test run failed to complete. Instrumentation run failed due to Process crashed.';
const DANGLING =
  '12-29 13:18:51.122  2469  2499 F chromium: [FATAL:partition_alloc_support.cc(770)] Detected dangling raw_ptr in unretained with id=0x0000035a00255ffc:';
const PLAY_SERVICES_KILL =
  '12-13 09:41:02.511  1203  1203 W ActivityManager: Killing 4242:fr.releve.meteo/u0a105 (adj 0): depends on provider com.google.android.gms/.fonts.provider.FontsProvider in dying proc com.google.android.gms.persistent';

const junit = (failures: number, errors = 0) =>
  `<?xml version='1.0' encoding='UTF-8' ?>\n<testsuite name="fr.releve.meteo.InstalledVersionTest" tests="6" failures="${failures}" errors="${errors}" skipped="0" time="21.11">\n</testsuite>\n`;

interface Attempt {
  status: number;
  /** Ce que Gradle imprime sur la sortie standard. */
  out: string;
  /** Ce que Gradle imprime sur la sortie d'erreur. */
  err?: string;
  /** Le rapport JUnit ; absent quand aucun essai n'a laisse de resultat. */
  xml?: string;
  /** Ce que l'emulateur ajoute a son journal pendant cette tentative. */
  logcat: string;
}

const PASSES: Attempt = {
  status: 0,
  out: 'BUILD SUCCESSFUL in 2m 3s\n',
  xml: junit(0),
  logcat: 'I boot\n',
};

/** Le plantage connu : processus mort (message sur la sortie d'erreur), un seul essai en echec, signature de Chromium. */
const crash = (marker: string): Attempt => ({
  status: 1,
  out: `${FAILED_LINE}\nTests on emulator-5554 - 16 failed: There was 1 failure(s).\n`,
  err: `${CRASH_LINE}\n`,
  xml: junit(1),
  logcat: `${marker}\n${DANGLING}\n`,
});

let root: string;
let android: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'android-trial-'));
  android = join(root, 'android');
  mkdirSync(android);
  mkdirSync(join(root, 'bin'));
  mkdirSync(join(root, 'plan'));
  // Faux gradlew : la tentative numero n fait ce que plan/<n>.* dit, et laisse ses rapports comme AGP.
  const gradlew = [
    '#!/usr/bin/env bash',
    'n=$(( $(cat "$STUB_ROOT/count" 2> /dev/null || echo 0) + 1 ))',
    'echo "$n" > "$STUB_ROOT/count"',
    'echo "gradlew $*" >> "$STUB_ROOT/calls"',
    'if [ ! -f "$STUB_ROOT/plan/$n.status" ]; then echo "no plan for attempt $n" >&2; exit 99; fi',
    'cat "$STUB_ROOT/plan/$n.out"',
    '[ -f "$STUB_ROOT/plan/$n.err" ] && cat "$STUB_ROOT/plan/$n.err" >&2',
    'if [ -f "$STUB_ROOT/plan/$n.xml" ]; then',
    '  mkdir -p app/build/outputs/androidTest-results/connected/debug/flavors/direct',
    '  cp "$STUB_ROOT/plan/$n.xml" app/build/outputs/androidTest-results/connected/debug/flavors/direct/TEST-emulator-5554.xml',
    'fi',
    'mkdir -p app/build/reports/androidTests/connected',
    'echo "report of attempt $n" > app/build/reports/androidTests/connected/index.html',
    'cat "$STUB_ROOT/plan/$n.logcat" >> "$STUB_ROOT/logcat"',
    'exit "$(cat "$STUB_ROOT/plan/$n.status")"',
    '',
  ].join('\n');
  // Faux adb : note l'appel ; le journal s'accumule d'une tentative a l'autre et « logcat -c » le vide.
  const adb = [
    '#!/usr/bin/env bash',
    'echo "adb $*" >> "$STUB_ROOT/calls"',
    'case "$*" in',
    '  "logcat -b all -d") cat "$STUB_ROOT/logcat" 2> /dev/null ;;',
    '  "logcat -b all -c") : > "$STUB_ROOT/logcat" ;;',
    '  "shell dmesg") echo "dmesg of the stub" ;;',
    'esac',
    'exit 0',
    '',
  ].join('\n');
  for (const [file, text] of [
    [join(android, 'gradlew'), gradlew],
    [join(root, 'bin', 'adb'), adb],
  ] as const) {
    writeFileSync(file, text);
    chmodSync(file, 0o755);
  }
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** Ce que la tentative numero `n` fait (les fichiers que lit le faux gradlew). */
function attempt(n: number, a: Attempt): void {
  const plan = (extension: string, text: string) =>
    writeFileSync(join(root, 'plan', `${n}.${extension}`), text);
  plan('status', String(a.status));
  plan('out', a.out);
  plan('logcat', a.logcat);
  if (a.err !== undefined) plan('err', a.err);
  if (a.xml !== undefined) plan('xml', a.xml);
}

/** Joue le vrai script depuis le dossier android/, avec les faux outils d'abord sur le PATH. */
function run() {
  const result = spawnSync('bash', [SCRIPT], {
    cwd: android,
    encoding: 'utf8',
    env: { PATH: `${join(root, 'bin')}:/usr/bin:/bin`, STUB_ROOT: root },
  });
  const callsFile = join(root, 'calls');
  const calls = existsSync(callsFile) ? readFileSync(callsFile, 'utf8').trim().split('\n') : [];
  return { status: result.status, stdout: result.stdout, calls };
}

const read = (path: string) => readFileSync(join(android, path), 'utf8');

describe('scripts/android-trial.sh', () => {
  it('un essai qui passe ne relance rien, ne range aucun journal et recupere les rendus', () => {
    attempt(1, PASSES);
    const result = run();
    expect(result.status).toBe(0);
    expect(result.calls).toEqual([GRADLE, PULL]);
    expect(result.stdout).not.toContain('::warning');
    expect(existsSync(join(android, RESULTS, 'attempt1'))).toBe(false);
    expect(existsSync(join(android, RESULTS, 'emulator-logcat.txt'))).toBe(false);
  });

  it('une assertion en echec reste rouge, sans relance, avec le journal de l emulateur et le code de Gradle', () => {
    attempt(1, {
      status: 7,
      out: `fr.releve.meteo.MainActivityTest > theBackKeyGoesBackInThePageHistory[emulator-5554 - 16] FAILED\n\tjava.lang.AssertionError: expected:<2> but was:<1>\nTests on emulator-5554 - 16 failed: There was 1 failure(s).\n`,
      xml: junit(1),
      logcat: 'I ordinary\n',
    });
    const result = run();
    expect(result.status).toBe(7);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, PULL]);
    expect(result.stdout).not.toContain('::warning');
    expect(read(`${RESULTS}/emulator-logcat.txt`)).toBe('I ordinary\n');
    expect(read(`${RESULTS}/emulator-dmesg.txt`)).toBe('dmesg of the stub\n');
    expect(existsSync(join(android, RESULTS, 'attempt1'))).toBe(false);
  });

  it('le plantage connu de la WebView est relance une fois, dit, et la premiere tentative est rangee', () => {
    attempt(1, crash('ATTEMPT-ONE'));
    attempt(2, PASSES);
    const result = run();
    expect(result.status).toBe(0);
    // Journal sauve, puis vide AVANT la relance, puis les rendus en dernier : la suite exacte.
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, CLEAR_LOGCAT, GRADLE, PULL]);
    expect(result.stdout).toMatch(
      /^::warning title=Essai sur émulateur relancé::.*dangling raw_ptr/m,
    );
    // Tout ce que la premiere tentative a laisse est garde sous attempt1/.
    const first = `${RESULTS}/attempt1`;
    expect(read(`${first}/gradle-trial.log`)).toContain(
      'Instrumentation run failed due to Process crashed',
    );
    expect(read(`${first}/emulator-logcat.txt`)).toContain('ATTEMPT-ONE');
    expect(read(`${first}/emulator-logcat.txt`)).toContain(
      'Detected dangling raw_ptr in unretained',
    );
    expect(read(`${first}/emulator-dmesg.txt`)).toBe('dmesg of the stub\n');
    expect(read(`${first}/connected/debug/flavors/direct/TEST-emulator-5554.xml`)).toContain(
      'failures="1"',
    );
    expect(read(`${first}/reports/connected/index.html`)).toBe('report of attempt 1\n');
    // Les rapports de l'emplacement habituel sont ceux de la relance.
    expect(read('app/build/reports/androidTests/connected/index.html')).toBe(
      'report of attempt 2\n',
    );
    expect(read(`${RESULTS}/gradle-trial.log`)).toContain('BUILD SUCCESSFUL');
  });

  it('un second plantage fait echouer la tache : une seule relance, le journal garde est celui de la relance', () => {
    attempt(1, crash('ATTEMPT-ONE'));
    attempt(2, { ...crash('ATTEMPT-TWO'), status: 9 });
    const result = run();
    expect(result.status).toBe(9);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, CLEAR_LOGCAT, GRADLE, ...SAVE_LOGS, PULL]);
    expect(read(`${RESULTS}/emulator-logcat.txt`)).toContain('ATTEMPT-TWO');
    expect(read(`${RESULTS}/emulator-logcat.txt`)).not.toContain('ATTEMPT-ONE');
    expect(read(`${RESULTS}/attempt1/emulator-logcat.txt`)).toContain('ATTEMPT-ONE');
    expect(read(`${RESULTS}/attempt1/emulator-logcat.txt`)).not.toContain('ATTEMPT-TWO');
  });

  it('une relance qui echoue autrement (une assertion) fait echouer la tache avec son code', () => {
    attempt(1, crash('ATTEMPT-ONE'));
    attempt(2, {
      status: 3,
      out: `${FAILED_LINE}\njava.lang.AssertionError\n`,
      xml: junit(1),
      logcat: 'I ordinary\n',
    });
    const result = run();
    expect(result.status).toBe(3);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, CLEAR_LOGCAT, GRADLE, ...SAVE_LOGS, PULL]);
  });

  it('un processus mort sans la signature de Chromium (Play Services, memoire) n est pas relance', () => {
    attempt(1, { ...crash('ATTEMPT-ONE'), logcat: `${PLAY_SERVICES_KILL}\n` });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, PULL]);
    expect(result.stdout).not.toContain('::warning');
  });

  it('la signature de Chromium dans le journal ne suffit pas sans processus mort : une assertion n est pas relancee', () => {
    attempt(1, {
      status: 1,
      out: `${FAILED_LINE}\njava.lang.AssertionError\n`,
      xml: junit(1),
      logcat: `${DANGLING}\n`,
    });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, PULL]);
  });

  it('un plantage qui emporte un essai de plus qu un seul n est pas relance : le second echec est reel', () => {
    attempt(1, { ...crash('ATTEMPT-ONE'), xml: junit(2) });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, PULL]);
  });

  it('une erreur compte comme un echec : un echec et une erreur font deux essais, pas de relance', () => {
    attempt(1, { ...crash('ATTEMPT-ONE'), xml: junit(1, 1) });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, PULL]);
  });

  it.each([
    ['sans rapport JUnit', undefined],
    ['avec un rapport a zero echec', junit(0)],
  ])('un plantage dont aucun essai n est compte en echec (%s) n est pas relance', (_case, xml) => {
    attempt(1, { ...crash('ATTEMPT-ONE'), xml });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, PULL]);
  });

  it('le message du plantage est lu sur les deux sorties de Gradle', () => {
    // Sur la sortie standard seulement, comme sur la sortie d'erreur seulement (le cas du reste du fichier).
    attempt(1, { ...crash('ATTEMPT-ONE'), out: `${FAILED_LINE}\n${CRASH_LINE}\n`, err: undefined });
    attempt(2, PASSES);
    const result = run();
    expect(result.status).toBe(0);
    expect(result.calls).toEqual([GRADLE, ...SAVE_LOGS, CLEAR_LOGCAT, GRADLE, PULL]);
  });

  it('l annotation est en francais, sans tiret long, tiret demi-cadratin ni espace insecable', () => {
    const text = readFileSync(SCRIPT, 'utf8');
    expect(text).toMatch(/::warning title=Essai sur émulateur relancé::/);
    for (const forbidden of ['\u2014', '\u2013', '\u00a0', '\u202f', '\u2212']) {
      expect(text).not.toContain(forbidden);
    }
  });
});
