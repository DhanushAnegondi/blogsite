// The one module that reads files under `content/` (AD-2). Every other module goes through readCollection,
// getArticles or getSeries, so drafts, slugs and missing fields follow one set of rules.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import yaml from 'js-yaml';
import type { z } from 'zod';
import { deriveFromBody, type Derived } from './headings';
import { articleSchema, type ArticleFrontmatter } from './schema/article';
import { conceptSchema, type ConceptFrontmatter } from './schema/concept';
import { seriesSchema, type SeriesFrontmatter } from './schema/series';

/** `headings`, `proseText` and `wordCount` come from one mdast parse of `body` (AD-4); `readMinutes` from the word count (AD-5). */
export type Article = ArticleFrontmatter & { slug: string; file: string; body: string } & Derived & { readMinutes: number };
export type Series = SeriesFrontmatter & { slug: string; file: string };
export type Concept = ConceptFrontmatter & { id: string; file: string };
type CollectionEntry = { slug: string; file: string; data: Record<string, unknown>; body: string };

/** A problem in one frontmatter field: its key (dotted for nested) and what is wrong and how to fix it. */
type FieldProblem = { field: string; detail: string };

/** A build-time content error. `file` is the path to the bad file, `field` the frontmatter key (dotted for nested).
 *  A file with several bad fields passes them all in `more`, so one build shows every fix; `field` stays the first. */
export class ContentError extends Error {
  readonly fields: string[];
  constructor(
    readonly file: string,
    readonly field: string,
    detail: string,
    more: FieldProblem[] = [],
  ) {
    super([`${file}: field "${field}": ${detail}`, ...more.map((m) => `also field "${m.field}": ${m.detail}`)].join('\n'));
    this.name = 'ContentError';
    this.fields = [field, ...more.map((m) => m.field)];
  }
}

// gray-matter's own YAML engine resolves `2026-11-01` to a Date and rolls `2026-02-30` over to March 2. The core schema
// has no timestamp type, so dates stay strings and the schema judges them as written.
const matterOptions = { engines: { yaml: (text: string) => yaml.load(text, { schema: yaml.CORE_SCHEMA }) as object } };

// AD-5: the one read-time rule. 200 words a minute, rounded up, never less than a minute.
export const readMinutes = (wordCount: number): number => Math.max(1, Math.ceil(wordCount / 200));

const REQUIRED_FOLDERS = ['writing', 'series'];

export const contentRoot = (): string => path.resolve(process.env.CONTENT_DIR ?? 'content');

function displayPath(abs: string): string {
  const rel = path.relative(process.cwd(), abs);
  return (rel.startsWith('..') || path.isAbsolute(rel) ? abs : rel).split(path.sep).join('/');
}

/** Every `.md` / `.mdx` file in `content/<dir>`, frontmatter parsed but not validated, sorted by file name. */
export function readCollection(dir: string, root: string = contentRoot()): CollectionEntry[] {
  // A missing root is a misconfiguration (a mistyped CONTENT_DIR, the wrong working directory) and must not ship an
  // empty site. An existing root without this one folder is fine: optional collections may be absent.
  if (!existsSync(root)) throw new ContentError(root, 'content root', 'does not exist: create it or point CONTENT_DIR at the folder that holds writing/ and series/');
  const folder = path.join(root, dir);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => /\.mdx?$/.test(name))
    .sort()
    .map((name) => {
      const file = displayPath(path.join(folder, name));
      let parsed: matter.GrayMatterFile<string>;
      try {
        parsed = matter(readFileSync(path.join(folder, name), 'utf8'), matterOptions);
      } catch (e) {
        throw new ContentError(file, 'frontmatter', e instanceof Error ? e.message : String(e));
      }
      return { slug: name.replace(/\.mdx?$/, ''), file, data: parsed.data, body: parsed.content };
    });
}

const valueAt = (data: unknown, keys: PropertyKey[]): unknown =>
  keys.reduce<unknown>((v, k) => (v !== null && typeof v === 'object' ? (v as Record<PropertyKey, unknown>)[k] : undefined), data);

/** True when the schema lets the key at `path` be absent: only then is "remove the key" good advice. */
function isOptionalAt(schema: z.ZodType, path: PropertyKey[]): boolean {
  type Node = { _zod: { def: { type: string; shape?: Record<PropertyKey, Node>; element?: Node; innerType?: Node }; optin?: string } };
  const unwrap = (n: Node): Node => (n._zod.def.innerType && n._zod.def.type !== 'pipe' ? unwrap(n._zod.def.innerType) : n);
  let node = schema as unknown as Node | undefined;
  for (const key of path) {
    if (!node) return false;
    const def = unwrap(node)._zod.def;
    node = def.type === 'object' ? def.shape?.[key] : def.type === 'array' ? def.element : undefined;
  }
  return node?._zod.optin === 'optional';
}

/** Zod says "expected string, received undefined"; an author needs "add it" or "give it a value" (an optional key may
 *  also be removed). A member's blank `slug` is told the same way instead of zod's "Too small". */
function problemsOf(issue: z.core.$ZodIssue, data: unknown, schema: z.ZodType): FieldProblem[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((k) => ({ field: [...issue.path, k].join('.'), detail: `is not a field of this file: remove it or fix the spelling` }));
  }
  const field = issue.path.join('.') || 'frontmatter';
  const shape = /date|humanized/.test(field) ? ' as YYYY-MM-DD' : '';
  const blank = (): FieldProblem => ({ field, detail: `is blank: give it a value${shape}${isOptionalAt(schema, issue.path) ? ' or remove the key' : ''}` });
  const value = valueAt(data, issue.path);
  if (issue.code === 'invalid_type') {
    if (value === undefined) return [{ field, detail: `is missing: add "${field}:"${shape} to the frontmatter` }];
    if (value === null) return [blank()];
  }
  // A blank string (`date: ''`, `summary: "   "`) fails as "too small", "invalid format" or a trim check: one message for all.
  if (typeof value === 'string' && value.trim() === '') return [blank()];
  if (issue.code === 'invalid_type' && issue.expected === 'string') return [{ field, detail: 'must be text: write plain words, in quotes if it looks like a number or a date' }];
  return [{ field, detail: issue.message }];
}

function validate<S extends z.ZodType>(schema: S, entry: CollectionEntry): z.output<S> {
  const result = schema.safeParse(entry.data);
  if (result.success) return result.data;
  const [first, ...rest] = result.error.issues.flatMap((issue) => problemsOf(issue, entry.data, schema));
  throw new ContentError(entry.file, first.field, first.detail, rest);
}

const CONCEPT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const conceptCache = new Map<string, Concept[]>();

/** Concept cards (AD-3, E02-REQ-14): `content/concepts/<id>.md`, the file name is the id. Sorted by id. No concepts folder
 *  is an empty list; a missing content root is readCollection's error. Cached per root with the rest of the content. */
export function getConcepts(root: string = contentRoot()): Concept[] {
  const hit = conceptCache.get(root);
  if (hit) return hit;
  const seen = new Map<string, string>();
  const concepts = readCollection('concepts', root).map((entry) => {
    if (!CONCEPT_ID.test(entry.slug)) {
      throw new ContentError(entry.file, 'id', `"${entry.slug}" is not a usable id: name the file with lower-case words joined by hyphens, such as watermark.md`);
    }
    const other = seen.get(entry.slug);
    if (other) throw new ContentError(entry.file, 'id', `"${entry.slug}" is already used by ${other}: keep one file per concept`);
    seen.set(entry.slug, entry.file);
    return { ...validate(conceptSchema, entry), id: entry.slug, file: entry.file };
  });
  conceptCache.set(root, concepts);
  return concepts;
}

type Loaded = { articles: Article[]; series: Series[] };
const cache = new Map<string, Loaded>();

export const clearContentCache = (): void => {
  cache.clear();
  conceptCache.clear();
};

/** A site needs `writing/` or `series/`: a root with neither is the wrong folder (CONTENT_DIR='' means the working
 *  directory, `src/`, the repo root), and it must not ship an empty site. An empty `writing/` is still a valid site. */
function assertSiteRoot(root: string): void {
  if (!existsSync(root)) return; // readCollection names a missing root
  if (REQUIRED_FOLDERS.some((dir) => existsSync(path.join(root, dir)))) return;
  throw new ContentError(root, 'content root', `holds neither writing/ nor series/: point CONTENT_DIR at the folder that holds them`);
}

function load(root: string): Loaded {
  const hit = cache.get(root);
  if (hit) return hit;
  assertSiteRoot(root);

  const series: Series[] = readCollection('series', root).map((e) => ({ ...validate(seriesSchema, e), slug: e.slug, file: e.file }));
  const bySlug = new Map(series.map((s) => [s.slug, s]));
  const seenLetters = new Map<string, string>();
  for (const s of series) {
    const other = seenLetters.get(s.call_letters);
    if (other) throw new ContentError(s.file, 'call_letters', `"${s.call_letters}" is already used by series "${other}"`);
    seenLetters.set(s.call_letters, s.slug);
  }

  const articles: Article[] = readCollection('writing', root).map((e) => {
    const frontmatter = validate(articleSchema, e);
    let derived: Derived;
    try {
      derived = deriveFromBody(e.body);
    } catch (err) {
      throw new ContentError(e.file, 'body', err instanceof Error ? err.message : String(err));
    }
    return { ...frontmatter, slug: e.slug, file: e.file, body: e.body, ...derived, readMinutes: readMinutes(derived.wordCount) };
  });
  const stickerOwner = new Map<string, string>();
  for (const a of articles) {
    if (!bySlug.has(a.series)) {
      throw new ContentError(a.file, 'series', `series "${a.series}" has no file content/series/${a.series}.md`);
    }
    const key = `${a.series}/${a.sticker}`;
    const other = stickerOwner.get(key);
    if (other) throw new ContentError(a.file, 'sticker', `"${a.sticker}" is already used by "${other}" in series "${a.series}"`);
    stickerOwner.set(key, a.slug);
  }

  const slugs = new Set(articles.map((a) => a.slug));
  for (const s of series) {
    s.members.forEach((m, i) => {
      if ('slug' in m && !slugs.has(m.slug)) {
        throw new ContentError(s.file, `members.${i}.slug`, `names no file content/writing/${m.slug}.mdx (use { planned: title } for an unwritten piece)`);
      }
    });
  }

  getConcepts(root); // a malformed concept file fails the build whether or not an article uses it (issue 180)

  const loaded = { articles, series };
  cache.set(root, loaded);
  return loaded;
}

const isPublic = (a: Article): boolean => a.status === 'published' && a.humanized !== undefined; // INV-15

/** Published and humanized Articles, newest first. Throws ContentError on any bad file, drafts included. */
export function getArticles(root: string = contentRoot()): Article[] {
  return load(root)
    .articles.filter(isPublic)
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

/** Every Series with its members in metadata order, published or planned. */
export function getSeries(root: string = contentRoot()): Series[] {
  return load(root).series;
}
