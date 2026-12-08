import { z } from 'zod';

/** True when `value` is a number the text writes whole: it holds a digit and starts and ends on a number boundary, so
 *  "12" is not found in "112", "1.2" or "12,5", and "4" or "200" are not found in "4,200". Punctuation and words fail. */
export function appearsAsNumber(text: string, value: string): boolean {
  if (!/\d/.test(value)) return false;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  const before = /^\d/.test(value) ? String.raw`(?<!\d)(?<!\d[.,])` : '';
  const after = /\d$/.test(value) ? String.raw`(?!\d)(?![.,]\d)` : '';
  return new RegExp(before + escaped + after).test(text);
}

// The 10 die-cut stickers (the raw art folder at the repo root, one PNG per id). E05 owns the art; the ids are the contract.
export const STICKER_IDS = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'] as const;

// Frontmatter is parsed with YAML's core schema (see readCollection), so an unquoted `2026-11-01` stays a string and
// `2026-02-30` reaches this check as written instead of rolling over to 2026-03-02.
const isoDate = z.iso.date();

const source = z
  .object({
    id: z.string().min(1),
    repo: z.string().min(1),
    visibility: z.enum(['public', 'private']),
    ref: z.string().regex(/^[0-9a-f]{7,40}$/, 'must be a commit SHA (7 to 40 hex characters)'),
    path: z.string().min(1).optional(),
    url: z.url().optional(),
  })
  .strict()
  .refine((s) => !(s.visibility === 'private' && s.url !== undefined), {
    path: ['url'],
    message: 'a private source must not carry a url (INV-18)',
  });

const fact = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1),
    quote: z.string().min(1),
    source: z.string().min(1),
    path: z.string().min(1),
    lines: z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string().regex(/^\d+(-\d+)?$/, 'use "12" or "12-18"')).optional(),
  })
  .strict();

export const articleSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    date: isoDate,
    summary: z.string().trim().min(1).max(200),
    series: z.string().min(1),
    status: z.enum(['draft', 'published']),
    humanized: isoDate.optional(),
    sticker: z.enum(STICKER_IDS),
    cover: z.string().min(1), // `sticker` builds the fallback cover; anything else is a cover manifest id (E05)
    sources: z.array(source),
    facts: z.array(fact),
    // `value` is the number the index row shows next to `unit`; it must appear as a whole number in the named fact's text (checked below).
    headline_fact: z
      .object({
        id: z.string().min(1),
        value: z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string().min(1)),
        unit: z.string().min(1),
      })
      .strict()
      .optional(),
  })
  .strict() // frontmatter carries no `slug`: the file name is the slug (AD-2)
  .superRefine((a, ctx) => {
    const sourceIds = new Set(a.sources.map((s) => s.id));
    a.facts.forEach((f, i) => {
      if (!sourceIds.has(f.source)) {
        ctx.addIssue({ code: 'custom', path: ['facts', i, 'source'], message: `names no entry of sources: "${f.source}" (INV-17)` });
      }
    });
    const headline = a.headline_fact;
    if (headline) {
      const named = a.facts.find((f) => f.id === headline.id);
      if (!named) {
        ctx.addIssue({ code: 'custom', path: ['headline_fact', 'id'], message: `names no entry of facts: "${headline.id}" (INV-17)` });
      } else if (!appearsAsNumber(named.text, headline.value)) {
        ctx.addIssue({
          code: 'custom',
          path: ['headline_fact', 'value'],
          message: `"${headline.value}" is not a whole number in the text of fact "${named.id}" (INV-17); copy it as the fact writes it and quote it in YAML (value: "4.50")`,
        });
      }
    }
  });

export type ArticleFrontmatter = z.infer<typeof articleSchema>;
export type SourceRef = ArticleFrontmatter['sources'][number];
export type Fact = ArticleFrontmatter['facts'][number];
export type StickerId = (typeof STICKER_IDS)[number];
