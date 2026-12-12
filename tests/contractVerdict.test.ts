// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/*
 * Le verdict d'un controle des sources en echec (scripts/contract-verdict.sh) : sur une PR, un
 * service seulement injoignable (quota 429, reseau) ne fait pas echouer le job, puisque cela ne
 * dit rien du code ; tout le reste echoue, et le controle hebdomadaire echoue toujours.
 */

const SCRIPT = join(process.cwd(), 'scripts', 'contract-verdict.sh');

function report(messages: readonly string[]): string {
  return JSON.stringify({
    testResults: [
      {
        name: '/repo/tests/contract/forecast.contract.ts',
        assertionResults: [
          { title: 'un test qui passe', status: 'passed', failureMessages: [] },
          ...messages.map((message) => ({
            title: 'un test',
            status: 'failed',
            failureMessages: [`Error: ${message}\n    at somewhere`],
          })),
        ],
      },
    ],
  });
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'verdict-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(json: string | null, event: string) {
  const file = join(dir, 'contract-report.json');
  if (json !== null) {
    writeFileSync(file, json);
  }
  return spawnSync('bash', [SCRIPT, file, event], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_STEP_SUMMARY: join(dir, 'summary.md') },
  });
}

describe('contract-verdict.sh', () => {
  it('ne fait pas échouer une PR dont tous les échecs sont des services injoignables, et le dit', () => {
    const result = run(
      report(['[injoignable] prévision : rate_limited', '[injoignable] grille : rate_limited']),
      'pull_request',
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::Sources injoignables (2');
  });

  it('fait échouer une PR dès qu’un contrat est rompu, même si d’autres services sont injoignables', () => {
    const result = run(
      report([
        '[injoignable] prévision : rate_limited',
        '[contrat rompu] vigilance : clé disparue',
      ]),
      'pull_request',
    );
    expect(result.status).toBe(1);
  });

  it('fait échouer une PR dont l’échec n’a pas d’étiquette (le contrôle lui-même est cassé)', () => {
    expect(run(report(['TypeError: x is not a function']), 'pull_request').status).toBe(1);
  });

  it('fait toujours échouer le contrôle hebdomadaire, même pour des services injoignables', () => {
    expect(run(report(['[injoignable] prévision : rate_limited']), 'schedule').status).toBe(1);
    expect(
      run(report(['[injoignable] prévision : rate_limited']), 'workflow_dispatch').status,
    ).toBe(1);
  });

  it('fait échouer le job quand le rapport manque (le contrôle s’est arrêté avant de rendre compte)', () => {
    expect(run(null, 'pull_request').status).toBe(1);
  });

  it('fait échouer le job quand le contrôle a échoué sans qu’aucune vérification ne soit en échec', () => {
    expect(run(report([]), 'pull_request').status).toBe(1);
  });

  it('exige un rapport et un événement', () => {
    expect(() => execFileSync('bash', [SCRIPT], { stdio: 'pipe' })).toThrow();
  });
});
