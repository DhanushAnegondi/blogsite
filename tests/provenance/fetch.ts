/**
 * Provenance (AD-13, INV-17, INV-18). Every fact of an Article quotes a line of a repo file at a pinned commit, and every
 * number in the prose appears in a fact's `text` and `quote`.
 *
 * Author time: `node tests/provenance/fetch.ts [--slug <slug>]` copies each file a fact names into tests/provenance/out/
 * (gitignored: it holds private-repo files that must never reach the public repo). A repo listed in repos.local.json
 * (untracked, `{ "<repo>": { "dir": "<local clone>" } }`) is read with `git show <ref>:<path>`, any other with `gh api`.
 * The Vitest suite only reads that cache, so it starts no process and makes no request.
 * CONTENT_DIR overrides the content root (default `content`). Relative imports with .ts extensions only (Node type
 * stripping), so this file cannot import src/content/index.ts.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProcessor } from '@mdx-js/mdx';
import matter from 'gray-matter';
import yaml from 'js-yaml';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import { appearsAsNumber, articleSchema, type ArticleFrontmatter, type Fact, type SourceRef } from '../../src/content/schema/article.ts';

export type Article = ArticleFrontmatter & { file: string; body: string };
type FactFile = { fact: Fact; source: SourceRef; file: string };

export const cachePath = (cacheDir: string, repo: string, ref: string, path: string): string => join(cacheDir, repo, ref, path);

/** CRLF and every whitespace run become one space, so a quote wrapped across lines still matches. */
export const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** True when the normalised quote is in the file; `lines` ("12" or "12-18", counted from 1) limits the search to that range. */
export function quoteFound(fileText: string, quote: string, lines?: string): boolean {
  const wanted = normalise(quote);
  if (!wanted) return false;
  let text = fileText;
  if (lines) {
    const [a, b = a] = lines.split('-').map(Number);
    if (a < 1 || b < a) return false;
    text = fileText.split(/\r?\n/).slice(a - 1, b).join('\n');
  }
  return normalise(text).includes(wanted);
}

// Same syntax extensions as the compile and src/content/headings.ts, so a table parses the same way here and there.
const parser = createProcessor({ remarkPlugins: [remarkGfm] });
const SCANNED_ATTRIBUTES = new Set(['caption', 'label', 'title']);
type Node = { type: string; value?: string; attributes?: { type: string; name?: string; value?: unknown }[] };

/** Every number the reader sees: `text` nodes (prose, headings, table cells, link text) and the caption, label and title
 *  attributes of MDX elements; never code, inline code or alt text. `allow` literals are removed first, longest first. */
export function numeralsIn(body: string, allow: string[]): string[] {
  const parts: string[] = [];
  visit(parser.parse(body) as never, (node: Node) => {
    if (node.type === 'text') parts.push(node.value ?? '');
    else if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
      for (const a of node.attributes ?? []) if (a.type === 'mdxJsxAttribute' && SCANNED_ATTRIBUTES.has(a.name ?? '') && typeof a.value === 'string') parts.push(a.value);
    }
  });
  let text = parts.join('\n');
  for (const literal of [...allow].sort((x, y) => y.length - x.length)) text = text.replaceAll(literal, ' ');
  return text.match(/\d+(?:[.,]\d+)*/g) ?? [];
}

/** The cache file of each fact. A fact naming an unknown source is left out: the article schema already fails it. */
export function factFiles(article: Article, cacheDir: string): FactFile[] {
  return article.facts.flatMap((fact) => {
    const source = article.sources.find((s) => s.id === fact.source);
    return source ? [{ fact, source, file: cachePath(cacheDir, source.repo, source.ref, fact.path) }] : [];
  });
}

export function checkQuotes(article: Article, cacheDir: string): string[] {
  return factFiles(article, cacheDir).flatMap(({ fact, source, file }) => {
    const where = `${article.file}: fact ${fact.id}`;
    if (!existsSync(file)) return [`${where}: no cache for ${source.repo}@${source.ref}:${fact.path}: run node tests/provenance/fetch.ts`];
    return quoteFound(readFileSync(file, 'utf8'), fact.quote, fact.lines) ? [] : [`${where}: quote not found in ${fact.path} at ${source.ref}`];
  });
}

const NO_CACHE = 'no cache: copy ledger/plans/e07/repos.local.json and run node tests/provenance/fetch.ts (the json goes next to fetch.ts)';

/** Why the quote checks of this article cannot run here, else undefined: the cache directory is absent (a fresh clone),
 *  or on CI a file of the article is missing (the repos are private). A half-fetched cache on a local run still fails. */
export function quoteCheckSkip(article: Article, cacheDir: string, ci = !!process.env.CI): string | undefined {
  if (!existsSync(cacheDir)) return NO_CACHE;
  return ci && factFiles(article, cacheDir).some((f) => !existsSync(f.file)) ? NO_CACHE : undefined;
}

export function checkNumerals(article: Article, allow: string[]): string[] {
  const traced = (n: string): boolean => article.facts.some((f) => appearsAsNumber(f.text, n) && appearsAsNumber(f.quote, n));
  return [...new Set(numeralsIn(article.body, allow))].filter((n) => !traced(n)).map((n) => `${article.file}: numeral ${n} has no fact`);
}

export const check = (article: Article, { cacheDir, allow }: { cacheDir: string; allow: string[] }): string[] => [
  ...checkQuotes(article, cacheDir),
  ...checkNumerals(article, allow),
];

// ---- author-time script ----

const here = dirname(fileURLToPath(import.meta.url));
const MAX_FILE = 64 * 1024 * 1024; // execFileSync's default 1 MB would cut a repo screenshot
const matterOptions = { engines: { yaml: (text: string) => yaml.load(text, { schema: yaml.CORE_SCHEMA }) as object } };

/** `--slug a` or `--slug=a`; anything else is an error, so a typo cannot fetch the wrong set. */
function parseArgs(argv: string[]): string | undefined {
  let slug: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--slug') slug = argv[++i];
    else if (a.startsWith('--slug=')) slug = a.slice('--slug='.length);
    else throw new Error(`unknown argument "${a}": the only option is --slug <slug>`);
    if (!slug) throw new Error('--slug needs an Article slug');
  }
  return slug;
}

function loadArticles(contentDir: string, slug?: string): Article[] {
  const dir = join(contentDir, 'writing');
  const names = (existsSync(dir) ? readdirSync(dir) : []).filter((n) => /\.mdx?$/.test(n)).sort();
  const chosen = slug ? names.filter((n) => n.replace(/\.mdx?$/, '') === slug) : names;
  if (slug && !chosen.length) throw new Error(`no article "${slug}" in ${dir}`);
  return chosen.map((name) => {
    const file = join(dir, name).split('\\').join('/');
    const parsed = matter(readFileSync(file, 'utf8'), matterOptions);
    const result = articleSchema.safeParse(parsed.data);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new Error(`${file}: field "${issue.path.join('.') || 'frontmatter'}": ${issue.message}`);
    }
    return { file, body: parsed.content, ...result.data };
  });
}

function localClones(): Record<string, { dir?: string }> {
  const file = join(here, 'repos.local.json');
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function readRepoFile(repo: string, ref: string, path: string, clones: ReturnType<typeof localClones>): Buffer {
  const dir = clones[repo]?.dir;
  const opts = { maxBuffer: MAX_FILE, stdio: ['ignore', 'pipe', 'pipe'] as ['ignore', 'pipe', 'pipe'] };
  if (dir) return execFileSync('git', ['-C', dir, 'show', `${ref}:${path}`], opts);
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return execFileSync('gh', ['api', `repos/${repo}/contents/${encoded}?ref=${ref}`, '-H', 'Accept: application/vnd.github.raw'], opts);
}

function main(argv: string[]): void {
  const articles = loadArticles(process.env.CONTENT_DIR ?? 'content', parseArgs(argv));
  const cacheDir = join(here, 'out');
  const clones = localClones();
  const seen = new Set<string>();
  const failures: string[] = [];
  let fetched = 0;
  for (const article of articles) {
    for (const { fact, source, file } of factFiles(article, cacheDir)) {
      if (seen.has(file)) continue;
      seen.add(file);
      const label = `${source.repo}@${source.ref}:${fact.path}`;
      const rel = relative(cacheDir, file);
      if (rel.startsWith('..') || isAbsolute(rel)) {
        failures.push(`${article.file}: fact ${fact.id}: path "${fact.path}" leaves the repo`);
      } else if (existsSync(file)) {
        console.log(`cached  ${label}`);
      } else {
        try {
          const bytes = readRepoFile(source.repo, source.ref, fact.path, clones);
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, bytes);
          console.log(`fetched ${label}`);
          fetched++;
        } catch (e) {
          const stderr = String((e as { stderr?: Buffer }).stderr ?? (e as Error).message).trim();
          const hint = !clones[source.repo]?.dir && /not found|404/i.test(stderr) ? ': add a dir entry to repos.local.json' : '';
          failures.push(`${article.file}: fact ${fact.id}: cannot read ${label} (${stderr})${hint}`);
        }
      }
    }
  }
  console.log(`provenance: ${seen.size - failures.length} files in ${cacheDir} (${fetched} fetched), ${failures.length} failed`);
  if (failures.length) {
    failures.forEach((f) => console.error(f));
    process.exitCode = 1;
  }
}

// Run only as a script, not when a test imports it. realpath: argv[1] keeps junctions and drive-letter case.
if (process.argv[1] && realpathSync.native(resolve(process.argv[1])) === realpathSync.native(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`provenance: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
