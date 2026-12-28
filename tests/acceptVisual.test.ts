// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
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
 * `npm run visual:accept` (scripts/accept-visual.sh) : il pose l'etiquette qui lance le workflow
 * « Visual references », attend la fin, telecharge l'artefact et ecrit les images dans le depot, sans rien
 * commiter. Les essais le font tourner dans un depot jetable (le « origin » est un depot nu local) avec une
 * fausse commande `gh` qui repond a ce que le script demande a l'API REST de GitHub : rien ne part vers
 * GitHub.
 */

const SCRIPT = join(process.cwd(), 'scripts', 'accept-visual.sh');
const SNAPSHOTS = 'tests/e2e/visual.spec.ts-snapshots';

const hasPython = spawnSync('python3', ['--version']).status === 0;

let root: string;
let work: string;
let bin: string;
let log: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function write(path: string, content: string | Buffer): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
}

/** Un fichier ZIP, comme celui que GitHub sert pour un artefact, qui contient `visual-references.tar.gz`. */
function artifactZip(members: readonly string[]): string {
  const stage = join(root, 'stage');
  rmSync(stage, { recursive: true, force: true });
  for (const member of members) write(join(stage, member), `contenu de ${member}`);
  const archive = join(root, 'visual-references.tar.gz');
  execFileSync('tar', ['-czf', archive, '-C', stage, ...members]);
  const zip = join(root, 'artifact.zip');
  execFileSync('python3', [
    '-I',
    '-c',
    'import sys, zipfile\nz = zipfile.ZipFile(sys.argv[1], "w")\nz.write(sys.argv[2], "visual-references.tar.gz")\nz.close()',
    zip,
    archive,
  ]);
  return zip;
}

/** Une fausse `gh` : elle note chaque appel et repond comme l'API le ferait au script. */
function installFakeGh(): void {
  const gh = join(bin, 'gh');
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
echo "$*" >> "$FAKE_GH_LOG"
case "$*" in
  *"-X DELETE"*) exit 0 ;;
  *"-X POST"*) exit 0 ;;
  *"/pulls?head="*) echo "\${FAKE_PR-18}" ;;
  *"/workflows/visual.yml/runs"*) echo 777 ;;
  *"/actions/runs/777/artifacts"*) echo 42 ;;
  *"/actions/runs/777"*) echo "completed \${FAKE_CONCLUSION:-success}" ;;
  *"/actions/artifacts/42/zip"*) cat "$FAKE_ZIP" ;;
  *) echo "appel inattendu : $*" >&2; exit 1 ;;
esac
`,
  );
  chmodSync(gh, 0o755);
}

function accept(env: Record<string, string> = {}) {
  return spawnSync('bash', [SCRIPT], {
    cwd: work,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      GITHUB_REPOSITORY: 'octo/releve',
      ACCEPT_VISUAL_POLL_S: '0',
      FAKE_GH_LOG: log,
      ...env,
    },
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'accept-visual-'));
  bin = join(root, 'bin');
  mkdirSync(bin);
  log = join(root, 'gh.log');
  writeFileSync(log, '');
  installFakeGh();

  const remote = join(root, 'remote.git');
  git(root, 'init', '--bare', '--initial-branch=feature', remote);
  work = join(root, 'work');
  mkdirSync(work);
  git(work, 'init', '--initial-branch=feature');
  git(work, 'config', 'user.email', 'test@example.invalid');
  git(work, 'config', 'user.name', 'Test');
  git(work, 'remote', 'add', 'origin', remote);
  write(join(work, SNAPSHOTS, 'ancienne-chromium-linux.png'), 'reference d un poste');
  write(join(work, 'README.md'), 'depot jetable');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'initial');
  git(work, 'push', '-q', 'origin', 'feature');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe.skipIf(!hasPython)('scripts/accept-visual.sh', () => {
  it("ecrit les references de la CI, retire celles d'un poste et ne commite rien", () => {
    const head = git(work, 'rev-parse', 'HEAD');
    const zip = artifactZip([
      `${SNAPSHOTS}/accueil-chromium-linux.png`,
      'tests/e2e/quick.spec.ts-snapshots/rapide-chromium-linux.png',
    ]);

    const result = accept({ FAKE_ZIP: zip });

    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(work, SNAPSHOTS, 'accueil-chromium-linux.png'), 'utf8')).toBe(
      `contenu de ${SNAPSHOTS}/accueil-chromium-linux.png`,
    );
    expect(
      existsSync(join(work, 'tests/e2e/quick.spec.ts-snapshots/rapide-chromium-linux.png')),
    ).toBe(true);
    // Une capture retiree des essais ne reste pas : toutes les references viennent de l'archive.
    expect(existsSync(join(work, SNAPSHOTS, 'ancienne-chromium-linux.png'))).toBe(false);
    // Rien n'est commite : on relit les images d'abord.
    expect(git(work, 'rev-parse', 'HEAD')).toBe(head);
    expect(result.stdout).toContain('Relire les images');
    // Le script liste ce qui a change, pour qu'on sache quelles images ouvrir (un filtre de chemin qui ne
    // correspondait a rien l'a deja laisse muet).
    expect(result.stdout).toContain('accueil-chromium-linux.png');
    expect(result.stdout).toContain('ancienne-chromium-linux.png');
  });

  it("retire l'etiquette restee d'un essai puis la pose, sur la PR de la branche", () => {
    const zip = artifactZip([`${SNAPSHOTS}/accueil-chromium-linux.png`]);

    expect(accept({ FAKE_ZIP: zip }).status).toBe(0);

    const calls = readFileSync(log, 'utf8').split('\n');
    const remove = calls.findIndex((c) =>
      c.includes('-X DELETE repos/octo/releve/issues/18/labels/update-visual'),
    );
    const add = calls.findIndex((c) => c.includes('-X POST repos/octo/releve/issues/18/labels'));
    expect(remove).toBeGreaterThanOrEqual(0);
    expect(add).toBeGreaterThan(remove);
    expect(calls[add]).toContain('labels[]=update-visual');
    expect(calls.some((c) => c.includes('pulls?head=octo:feature&state=open'))).toBe(true);
  });

  it("refuse un commit qui n'est pas pousse : les references viennent du code pousse", () => {
    write(join(work, 'nouveau.txt'), 'pas encore pousse');
    git(work, 'add', '.');
    git(work, 'commit', '-m', 'local');

    const result = accept();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("n'est pas pousse");
    // Aucune etiquette posee : rien n'a ete demande a GitHub.
    expect(readFileSync(log, 'utf8')).not.toContain('-X POST');
  });

  it("refuse quand la branche n'a pas de PR ouverte", () => {
    const result = accept({ FAKE_PR: '' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('aucune PR ouverte');
    expect(readFileSync(log, 'utf8')).not.toContain('-X POST');
  });

  it('dit la conclusion du workflow quand il echoue, sans toucher aux references', () => {
    const result = accept({ FAKE_CONCLUSION: 'failure' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('« failure »');
    expect(result.stderr).toContain('/actions/runs/777');
    expect(existsSync(join(work, SNAPSHOTS, 'ancienne-chromium-linux.png'))).toBe(true);
  });

  it("refuse une archive qui sortirait des images de reference, avant d'effacer quoi que ce soit", () => {
    const zip = artifactZip([`${SNAPSHOTS}/accueil-chromium-linux.png`, 'src/intrus.ts']);

    const result = accept({ FAKE_ZIP: zip });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('entrees inattendues');
    expect(result.stderr).toContain('src/intrus.ts');
    expect(existsSync(join(work, 'src/intrus.ts'))).toBe(false);
    expect(existsSync(join(work, SNAPSHOTS, 'ancienne-chromium-linux.png'))).toBe(true);
    expect(existsSync(join(work, SNAPSHOTS, 'accueil-chromium-linux.png'))).toBe(false);
  });
});
