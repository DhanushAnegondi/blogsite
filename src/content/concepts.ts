// Concept cards (AD-3, E02-REQ-14): `content/concepts/<id>.md`, one file per concept, the file name is the id. Read
// only through the loader's readCollection (AD-2), so a missing root, bad frontmatter and file names behave as they
// do for articles and series.
import type { z } from 'zod';
import { ContentError, contentRoot, readCollection, type CollectionEntry, type FieldProblem } from './index';
import { conceptSchema, type ConceptFrontmatter } from './schema/concept';

export type Concept = ConceptFrontmatter & { id: string; file: string };

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const valueAt = (data: unknown, keys: PropertyKey[]): unknown =>
  keys.reduce<unknown>((v, k) => (v !== null && typeof v === 'object' ? (v as Record<PropertyKey, unknown>)[k] : undefined), data);

/** What an author needs to read: "add it" or "give it a value", not zod's "expected string, received undefined". */
function problemsOf(issue: z.core.$ZodIssue, data: unknown): FieldProblem[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((k) => ({ field: k, detail: 'is not a field of this file: remove it or fix the spelling (a concept has term, summary, source and optional more)' }));
  }
  const field = issue.path.join('.') || 'frontmatter';
  const value = valueAt(data, issue.path);
  if (value === undefined) return [{ field, detail: `is missing: add "${field}:" to the frontmatter` }];
  if (value === null || (typeof value === 'string' && value.trim() === '')) {
    return [{ field, detail: `is blank: give it a value${field === 'more' ? ' or remove the key' : ''}` }];
  }
  if (issue.code === 'invalid_type') return [{ field, detail: 'must be text: write plain words, in quotes if it looks like a number or a date' }];
  return [{ field, detail: issue.message }];
}

function toConcept(entry: CollectionEntry): Concept {
  if (!ID.test(entry.slug)) {
    throw new ContentError(entry.file, 'id', `"${entry.slug}" is not a usable id: name the file with lower-case words joined by hyphens, such as watermark.md`);
  }
  const result = conceptSchema.safeParse(entry.data);
  if (!result.success) {
    const [first, ...rest] = result.error.issues.flatMap((i) => problemsOf(i, entry.data));
    throw new ContentError(entry.file, first.field, first.detail, rest);
  }
  return { ...result.data, id: entry.slug, file: entry.file };
}

/** Every concept, sorted by id. No concepts folder is an empty list; a missing content root is the loader's error. */
export function getConcepts(root: string = contentRoot()): Concept[] {
  const seen = new Map<string, string>();
  return readCollection('concepts', root).map((entry) => {
    const other = seen.get(entry.slug);
    if (other) throw new ContentError(entry.file, 'id', `"${entry.slug}" is already used by ${other}: keep one file per concept`);
    seen.set(entry.slug, entry.file);
    return toConcept(entry);
  });
}
