// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/*
 * La publication du relais (scripts/publish-observations.sh) : le fichier des observations devient
 * l'unique commit de la branche de donnees `observations`, remplace de force a chaque passage. La
 * branche ne grossit donc jamais, et la copie de travail n'est pas touchee. Les essais poussent
 * vers un depot nu local, jamais vers GitHub.
 */

const SCRIPT = join(process.cwd(), 'scripts', 'publish-observations.sh');

let root: string;
let work: string;
let remote: string;
let data: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function publish(directory: string = data) {
  return spawnSync('bash', [SCRIPT, directory, remote, 'observations'], {
    cwd: work,
    encoding: 'utf8',
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'publish-'));
  work = join(root, 'work');
  remote = join(root, 'remote.git');
  data = join(root, 'data');
  mkdirSync(work);
  mkdirSync(data);
  git(root, 'init', '--bare', '--initial-branch=main', remote);
  git(work, 'init', '--initial-branch=main');
  git(work, 'config', 'user.name', 'Someone Else');
  git(work, 'config', 'user.email', 'someone@example.invalid');
  writeFileSync(join(work, 'app.txt'), 'application\n');
  git(work, 'add', 'app.txt');
  git(work, 'commit', '-m', 'work in progress');
  writeFileSync(join(data, 'latest.json'), '{"version":1,"stations":[]}\n');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('publish-observations.sh', () => {
  it('publie le fichier comme l unique commit de la branche de donnees', () => {
    const result = publish();
    expect(result.status).toBe(0);
    expect(git(remote, 'rev-list', '--count', 'observations')).toBe('1');
    expect(git(remote, 'show', 'observations:latest.json')).toBe('{"version":1,"stations":[]}');
    expect(git(remote, 'ls-tree', '--name-only', 'observations').split('\n')).toEqual([
      'README.md',
      'latest.json',
    ]);
    expect(git(remote, 'show', '--no-patch', '--format=%P', 'observations')).toBe('');
  });

  it('explique la branche a qui tombe dessus, en francais et sans tiret long', () => {
    publish();
    const readme = git(remote, 'show', 'observations:README.md');
    expect(readme).toContain('observations.yml');
    expect(readme).toContain('latest.json');
    for (const code of [0x2013, 0x2014]) {
      expect(readme).not.toContain(String.fromCharCode(code));
    }
  });

  it('remplace le commit precedent au lieu d en empiler un autre', () => {
    publish();
    const first = git(remote, 'rev-parse', 'observations');
    writeFileSync(join(data, 'latest.json'), '{"version":1,"stations":[{"id":"LFLL"}]}\n');
    expect(publish().status).toBe(0);
    expect(git(remote, 'rev-parse', 'observations')).not.toBe(first);
    expect(git(remote, 'rev-list', '--count', 'observations')).toBe('1');
    expect(git(remote, 'show', 'observations:latest.json')).toContain('LFLL');
  });

  it('marque le commit pour que les constructions automatiques l ignorent', () => {
    publish();
    expect(git(remote, 'log', '-1', '--format=%s', 'observations')).toMatch(
      /^Observations \d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z \[skip ci\]$/,
    );
  });

  it('signe d une identite generique, jamais de celle de la copie de travail', () => {
    publish();
    const author = git(remote, 'log', '-1', '--format=%an <%ae>%n%cn <%ce>', 'observations');
    expect(author).not.toContain('Someone Else');
    expect(author).not.toContain('example.invalid');
    expect(author.split('\n')[0]).toBe(
      'observations-relay <observations-relay@users.noreply.github.com>',
    );
  });

  it('ne touche ni a la copie de travail ni a sa branche', () => {
    const before = git(work, 'rev-parse', 'HEAD');
    publish();
    expect(git(work, 'rev-parse', 'HEAD')).toBe(before);
    expect(git(work, 'status', '--porcelain')).toBe('');
    expect(git(work, 'branch', '--show-current')).toBe('main');
    expect(readFileSync(join(work, 'app.txt'), 'utf8')).toBe('application\n');
  });

  it('ecrase une branche de donnees dont l historique n a rien a voir', () => {
    git(work, 'push', remote, 'main:refs/heads/observations');
    expect(git(remote, 'rev-list', '--count', 'observations')).toBe('1');
    expect(publish().status).toBe(0);
    expect(git(remote, 'show', 'observations:latest.json')).toContain('"version":1');
    expect(git(remote, 'rev-list', '--count', 'observations')).toBe('1');
  });

  it('echoue sans rien pousser quand le fichier manque', () => {
    rmSync(join(data, 'latest.json'));
    const result = publish();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('latest.json');
    expect(() => git(remote, 'rev-parse', 'observations')).toThrow();
  });
});
