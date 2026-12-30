import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

/*
 * Controle des sources (TESTING.md section 6.2) : appelle les vrais services, un a un, avec
 * le vrai code de src/data/. Jamais lance par `npm test` (pas de reseau en test unitaire) :
 * `npm run contract`, et le workflow hebdomadaire `.github/workflows/sources.yml`.
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node',
      include: ['tests/contract/**/*.contract.ts'],
      // Un service lent ou deux reprises du client HTTP (10 a 25 s chacune) tiennent dans ce delai.
      testTimeout: 90_000,
      hookTimeout: 90_000,
      // Un service a la fois : on est poli avec des API gratuites, et la sortie se lit.
      fileParallelism: false,
      sequence: { concurrent: false },
      // Une defaillance passagere du reseau ne doit pas ouvrir un ticket : deux reprises.
      retry: 2,
      reporters: ['default', 'json'],
      outputFile: { json: 'contract-report.json' },
    },
  }),
);
