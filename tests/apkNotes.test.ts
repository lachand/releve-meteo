// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseApkNotes } from '../src/domain/apkUpdate';

/*
 * Les notes de la pre-publication « apk-latest » (scripts/apk-notes.sh) sont lues par l'application
 * (src/domain/apkUpdate.ts) pour proposer les mises a jour : ce test garde les deux cotes ensemble, avec
 * le vrai script. Il garde aussi la relecture de la version ecrite dans l'APK avant la publication : un
 * numero faux dans les notes ferait proposer a l'infini une mise a jour deja installee.
 */

const HELPER = join(process.cwd(), 'scripts', 'apk-notes.sh');

let root: string;
let bin: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'apk-notes-'));
  bin = join(root, 'bin');
  mkdirSync(bin);
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function run(command: string, env: Record<string, string> = {}) {
  return spawnSync('bash', ['-c', `source "${HELPER}"; ${command}`], {
    encoding: 'utf8',
    // Un PATH sans SDK Android : seul le faux aapt2 de l'essai, s'il y en a un, est trouve.
    env: { PATH: `${bin}:/usr/bin:/bin`, ANDROID_HOME: '', ANDROID_SDK_ROOT: '', ...env },
  });
}

/** Un faux aapt2 : ce qu'il imprime pour `dump badging`, le code de sortie voulu. */
function fakeAapt2(output: string, status = 0): void {
  const file = join(bin, 'aapt2');
  writeFileSync(file, `#!/usr/bin/env bash\ncat <<'END'\n${output}\nEND\nexit ${status}\n`);
  chmodSync(file, 0o755);
}

const badging = (code: string, name: string) =>
  `package: name='fr.releve.meteo' versionCode='${code}' versionName='${name}' platformBuildVersionName='14' platformBuildVersionCode='34' compileSdkVersion='34'\nsdkVersion:'26'`;

describe('apk_notes', () => {
  it('ecrit des notes que l application lit : version, numero et commit', () => {
    const result = run(
      'apk_notes claude/busy-gauss-njnm1s 920bf070f4727b70ded5437a591404cae8776d4c 14',
    );
    expect(result.status).toBe(0);
    expect(parseApkNotes(result.stdout)).toEqual({
      version: { code: 14, name: '0.1.14' },
      commit: '920bf07',
    });
  });

  it('garde la phrase d origine, en francais, sans tiret long ni espace insecable', () => {
    const { stdout } = run('apk_notes main 920bf07aaaa 3');
    expect(stdout).toBe(
      'APK de debug de Relevé, non signé pour la publication. Branche : main. Commit : 920bf07. Version : 0.1.3 (code 3). Remplacé par chaque nouvel envoi.',
    );
    for (const code of [0x2013, 0x2014, 0xa0, 0x202f]) {
      expect(stdout).not.toContain(String.fromCharCode(code));
    }
  });

  it('ne laisse pas un nom de branche inhabituel casser les notes', () => {
    const { stdout } = run("apk_notes 'fix/100%s-x' 920bf07 21");
    expect(stdout).toContain('Branche : fix/100%s-x.');
    expect(parseApkNotes(stdout)?.version.code).toBe(21);
  });
});

describe('check_apk_version', () => {
  it('laisse publier quand l APK porte la version que les notes diront', () => {
    fakeAapt2(badging('14', '0.1.14'));
    const result = run('check_apk_version app.apk 14');
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('::');
  });

  it('refuse de publier quand le numero de l APK est autre, et dit pourquoi', () => {
    fakeAapt2(badging('13', '0.1.13'));
    const result = run('check_apk_version app.apk 14');
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('::error::');
    expect(result.stdout).toContain('0.1.13 (code 13)');
    expect(result.stdout).toContain('0.1.14 (code 14)');
  });

  it('refuse aussi quand seul le nom de version differe', () => {
    fakeAapt2(badging('14', '1.0'));
    expect(run('check_apk_version app.apk 14').status).toBe(1);
  });

  it('avertit sans bloquer quand aapt2 est introuvable', () => {
    const result = run('check_apk_version app.apk 14');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::aapt2 introuvable');
  });

  it('avertit sans bloquer quand aapt2 ne dit rien de lisible', () => {
    fakeAapt2('ERROR: dump failed', 1);
    const result = run('check_apk_version app.apk 14');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::aapt2 ne donne pas la version');
  });

  it('trouve aapt2 dans le SDK Android quand il n est pas sur le PATH', () => {
    const tools = join(root, 'sdk', 'build-tools');
    for (const version of ['33.0.2', '34.0.0']) {
      mkdirSync(join(tools, version), { recursive: true });
    }
    const file = join(tools, '34.0.0', 'aapt2');
    writeFileSync(file, `#!/usr/bin/env bash\necho "${badging('14', '0.1.14')}"\n`);
    chmodSync(file, 0o755);
    const old = join(tools, '33.0.2', 'aapt2');
    writeFileSync(old, `#!/usr/bin/env bash\necho "${badging('99', '0.1.99')}"\n`);
    chmodSync(old, 0o755);
    const result = run('check_apk_version app.apk 14', { ANDROID_HOME: join(root, 'sdk') });
    // Le plus recent des outils : 34.0.0 (code 14), pas 33.0.2 (code 99).
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('::');
  });
});
