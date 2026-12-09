import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const pkg = () => JSON.parse(read('package.json'));

const localFolders = [
  'tests',
  'scratch',
  'design-spec',
  'design-prototypes',
  'prototypes-standalone',
  '_bmad',
  '_bmad-output',
  '.claude',
  'ledger',
];

describe('scaffold', () => {
  it('pins every dependency to an exact version', () => {
    const p = pkg();
    for (const version of [...Object.values(p.dependencies), ...Object.values(p.devDependencies)]) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  // text checks, not an import of eslint.config.mjs: loading eslint-config-next took 43-57s under the parallel suite (issue 216)
  it('configs exclude local folders', () => {
    const tsconfig = JSON.parse(read('tsconfig.json'));
    expect(tsconfig.compilerOptions.allowImportingTsExtensions).toBe(true);
    expect(tsconfig.exclude).toEqual(expect.arrayContaining(localFolders));

    const eslintText = read('eslint.config.mjs');
    expect(eslintText).toContain('AD-11');
    for (const folder of localFolders) {
      expect(eslintText, folder).toMatch(new RegExp(`['"]${folder}(/\\*\\*|/)?['"]`));
    }
    expect(eslintText).toMatch(/'@next\/next\/no-img-element':\s*'off'/);
  });
});
