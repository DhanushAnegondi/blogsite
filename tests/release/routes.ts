// The release route list (E08 #93): one public route per line for console.sh and widths.sh, later the other release scripts.
// Usage: node tests/release/routes.ts <baseUrl>. Needs a running server: the published article and series slugs come from
// its /search-index.json (the loader's published set, so drafts never join and new Articles join by themselves).
import { readdirSync } from 'node:fs';
import { sep } from 'node:path';
import type { SearchIndex } from '../../src/search/types.ts';

// Harness pages 404 in a production build, and /suggestions only exists with ENABLE_SUGGESTIONS=1 (probed below).
const NOT_PUBLIC = /^\/(lab|icons-lab|e2e-tooltip|suggestions)(\/|$)/;
const NOT_FOUND_PROBE = '/no-signal-probe';

const base = process.argv[2]?.replace(/\/$/, '');
if (!base) {
  console.error('usage: node tests/release/routes.ts <baseUrl>');
  process.exit(1);
}

const appDir = new URL('../../app/', import.meta.url);
const routes = new Set<string>([NOT_FOUND_PROBE]);
for (const file of readdirSync(appDir, { recursive: true, encoding: 'utf8' })) {
  const path = file.split(sep).join('/');
  if (!/(^|\/)page\.tsx$/.test(path) || path.includes('[')) continue;
  const route = '/' + path.replace(/(^|\/)page\.tsx$/, '');
  if (!NOT_PUBLIC.test(route)) routes.add(route);
}

let res: Response;
try {
  res = await fetch(`${base}/search-index.json`);
} catch (e) {
  console.error(`routes: cannot reach ${base}/search-index.json: ${(e as Error).message}`);
  process.exit(1);
}
if (res.status !== 200) {
  console.error(`routes: ${base}/search-index.json answered ${res.status}, want 200 (is the server up and the index built?)`);
  process.exit(1);
}
const { records } = (await res.json()) as SearchIndex;
const articles = records.filter((r) => r.kind === 'article');
if (articles.length === 0) {
  console.error('routes: /search-index.json holds zero article records, so the list would prove nothing');
  process.exit(1);
}
for (const r of records) {
  if (r.kind === 'article') routes.add(`/writing/${r.slug}`);
  if (r.kind === 'series') routes.add(`/series/${r.slug}`);
}

if ((await fetch(`${base}/suggestions`)).status === 200) routes.add('/suggestions');

console.log([...routes].sort().join('\n'));
