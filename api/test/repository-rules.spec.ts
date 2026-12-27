import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { envSchema } from '../src/config/env.schema';

// Repository rules a review could miss (docs/SECURITY.md sections 7 and 8).
const ROOT = join(__dirname, '..', '..');

const read = (path: string) => readFile(join(ROOT, path), 'utf8');

function variablesIn(text: string, pattern: RegExp): Set<string> {
  return new Set([...text.matchAll(pattern)].map((match) => match[1] ?? ''));
}

describe('line endings', () => {
  // Git for Windows defaults to core.autocrlf=true. Without .gitattributes a clone there gets
  // CRLF, which Prettier rejects and the shell scripts run in containers cannot take.
  it('checks every text file out with LF and leaves every binary file untouched', () => {
    // One line per tracked file: index ending, working tree ending, attributes, a tab, the path.
    const files = execFileSync('git', ['ls-files', '--eol'], { cwd: ROOT, encoding: 'utf8' })
      .split('\n')
      .filter((line) => line !== '');
    const textWithLf = /^i\/(lf|none) .*attr\/text=auto eol=lf *\t/;
    const markedBinary = /^i\/-text .*attr\/-text *\t/;

    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((line) => !textWithLf.test(line) && !markedBinary.test(line))).toEqual([]);
  });
});

describe('.env.example', () => {
  it('documents every variable read by the API, the CLIs and the compose files, and no other', async () => {
    const compose = (await read('docker-compose.yml')) + (await read('docker-compose.prod.yml'));
    const readByCode = [
      ...Object.keys(envSchema.shape),
      // Read by the seed CLI only (src/config/cli-config.ts).
      'SEED_DEMO_PASSWORD',
      ...variablesIn(compose, /\$\{([A-Z][A-Z0-9_]*)/g),
    ];

    const documented = variablesIn(await read('.env.example'), /^([A-Z][A-Z0-9_]*)=/gm);

    expect([...documented].sort()).toEqual([...new Set(readByCode)].sort());
  });
});

describe('dependencies', () => {
  it.each(['api/package.json', 'web/package.json'])(
    'pins every npm dependency of %s to an exact version',
    async (file) => {
      const manifest = z
        .object({
          dependencies: z.record(z.string(), z.string()),
          devDependencies: z.record(z.string(), z.string()),
        })
        .parse(JSON.parse(await read(file)));
      const versions = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies });

      for (const [name, version] of versions) {
        expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
      }
    },
  );

  it('pins every GitHub Action to a commit SHA', async () => {
    const files = await readdir(join(ROOT, '.github', 'workflows'));
    const uses = (
      await Promise.all(files.map((file) => read(join('.github', 'workflows', file))))
    ).flatMap((text) => [...text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1] ?? ''));

    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) {
      expect(action).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});
