import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { toTestDatabaseUrl, toTestRedisUrl } from './test/support/test-database-url.js';

// e2e tests reach PostgreSQL and Redis through DATABASE_URL and REDIS_URL. Locally they come from
// the repository's .env; in CI from the job environment, which loadEnvFile does not override.
const rootEnvFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

// Every test process, the global setup included, sees the test databases, never the dev ones.
if (process.env.DATABASE_URL !== undefined) {
  process.env.DATABASE_URL = toTestDatabaseUrl(process.env.DATABASE_URL);
}
if (process.env.REDIS_URL !== undefined) {
  process.env.REDIS_URL = toTestRedisUrl(process.env.REDIS_URL);
}

// For each class used as a type in a decorated signature, Oxc emits
// `typeof X === "undefined" ? Object : X`. Coverage counts it as a branch, although it is in no
// source file and its first arm cannot run. The hint keeps the branch threshold about our code.
const ignoreDecoratorMetadataBranches = {
  name: 'ignore-decorator-metadata-branches',
  enforce: 'post' as const,
  transform(code: string, id: string) {
    if (!id.includes('/src/') || !code.includes('_decorateMetadata(')) {
      return null;
    }
    return {
      code: code.replace(
        /typeof ([\w$.]+) === "undefined" \? Object : \1(?![\w$.])/g,
        '/* v8 ignore next */ $&',
      ),
      map: null,
    };
  },
};

// Nest resolves constructor dependencies from decorator metadata. Vitest transforms TypeScript
// with Oxc, which emits it because tsconfig.json sets emitDecoratorMetadata (docs/adr/0001).
export default defineConfig({
  plugins: [ignoreDecoratorMetadataBranches],
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          include: ['test/**/*.e2e-spec.ts'],
          globalSetup: ['test/support/global-setup.ts'],
          setupFiles: ['test/support/e2e-setup.ts'],
          // e2e files share one database; running them one at a time keeps resets from racing.
          fileParallelism: false,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Process entry points: they parse argv and env, then call tested functions.
      exclude: [
        'src/main.ts',
        'src/worker.ts',
        'src/cli/**',
        'src/generated/**',
        'src/**/*.spec.ts',
      ],
      thresholds: { lines: 85, branches: 85 },
    },
  },
});
