import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    'out/**',
    'next-env.d.ts',
    'tests/**',
    'scratch/**',
    'design-spec/**',
    'design-prototypes/**',
    'prototypes-standalone/**',
    '_bmad/**',
    '_bmad-output/**',
    '.claude/**',
    'ledger/**',
  ]),
  {
    // AD-11: raster images render as plain <img> with width, height and srcset; no Next image optimizer.
    rules: { '@next/next/no-img-element': 'off' },
  },
]);
