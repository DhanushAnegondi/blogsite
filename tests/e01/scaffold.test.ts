import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const pkg = () => JSON.parse(read('package.json'));

// Arch spine Stack table (2026-12-05), copied here because CI cannot read _bmad-output.
const dependencies: Record<string, string> = {
  next: '16.4.6',
  react: '19.3.1',
  'react-dom': '19.3.1',
  motion: '14.14.0',
  gsap: '3.15.1',
  '@gsap/react': '2.1.2',
  lenis: '1.3.30',
  '@mdx-js/mdx': '3.1.1',
  'mdast-util-to-string': '4.0.0',
  'remark-gfm': '4.0.1',
  'unist-util-visit': '5.2.0',
  'github-slugger': '2.0.0',
  shiki: '4.6.0',
  'gray-matter': '4.0.3',
  'js-yaml': '4.3.2', // the loader's YAML core schema (#127)
  zod: '4.6.7',
  clsx: '2.1.1',
  'class-variance-authority': '0.7.1', // Breadcrumbs vendor file (#46)
  'lucide-react': '1.82.0', // Toolbar dynamic vendor file icons (#46)
  'tailwind-merge': '3.7.3',
};
const devDependencies: Record<string, string> = {
  typescript: '6.0.3',
  '@types/react': '19.3.3',
  '@types/react-dom': '19.3.0',
  '@types/node': '24.19.4',
  tailwindcss: '4.3.5',
  '@tailwindcss/postcss': '4.3.5',
  '@types/mdx': '2.0.14',
  '@types/js-yaml': '4.0.9',
  sharp: '0.35.6',
  'opentype.js': '2.0.0',
  'fast-xml-parser': '5.12.1',
  vitest: '5.1.2',
  vite: '8.4.1',
  eslint: '9.39.5',
  'eslint-config-next': '16.4.6',
};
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

type EslintEntry = { ignores?: string[]; rules?: Record<string, unknown> };

describe('scaffold', () => {
  it('pins exact Stack versions', () => {
    const p = pkg();
    expect(p.dependencies).toEqual(dependencies);
    expect(p.devDependencies).toEqual(devDependencies);
    for (const version of [...Object.values(p.dependencies), ...Object.values(p.devDependencies)]) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('configs exclude local folders', async () => {
    const tsconfig = JSON.parse(read('tsconfig.json'));
    expect(tsconfig.compilerOptions.allowImportingTsExtensions).toBe(true);
    expect(tsconfig.exclude).toEqual(expect.arrayContaining(localFolders));

    const eslintText = read('eslint.config.mjs');
    expect(eslintText).toContain('AD-11');
    const config: EslintEntry[] = (await import(pathToFileURL(path.join(root, 'eslint.config.mjs')).href)).default;
    const ignored = config.flatMap((entry) => entry.ignores ?? []);
    for (const folder of localFolders) {
      expect(ignored.some((pattern) => [folder, `${folder}/`, `${folder}/**`].includes(pattern)), folder).toBe(true);
    }
    const imgRule = config.filter((entry) => entry.rules?.['@next/next/no-img-element'] !== undefined);
    expect(imgRule.at(-1)?.rules?.['@next/next/no-img-element']).toBe('off');
    // importing eslint.config.mjs loads eslint-config-next: 2s alone, 43-57s when the whole suite runs in parallel (issue 216)
  }, 120_000);

  it('CI scripts and motion pins', () => {
    const p = pkg();
    expect(p.scripts).toMatchObject({
      lint: 'eslint .',
      typecheck: 'next typegen && tsc --noEmit',
      test: 'vitest run --config tests/vitest.config.ts',
      build: 'next build',
      dev: 'next dev',
    });
    expect(p.dependencies.gsap).toBe('3.15.1');
    expect(p.dependencies['@gsap/react']).toBe('2.1.2');
    expect(p.dependencies.lenis).toBe('1.3.30');
  });
});
