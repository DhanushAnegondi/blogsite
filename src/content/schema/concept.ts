import { z } from 'zod';

export const SUMMARY_MAX = 280;
const WEB_ADDRESS = /^https?:\/\//i;

// One concept card per file: `content/concepts/<id>.md`, frontmatter only (AD-3). The id is the file name.
export const conceptSchema = z
  .object({
    term: z.string().trim().min(1),
    // The explanation the card shows. Counted in characters, not UTF-16 units, so an emoji is one.
    summary: z
      .string()
      .trim()
      .min(1)
      .refine((s) => Array.from(s).length <= SUMMARY_MAX, { error: (issue) => `is ${Array.from(String(issue.input).trim()).length} characters: shorten it to ${SUMMARY_MAX} or fewer` }),
    // INV-17: a concept names where its explanation comes from, a repo path or a paper address.
    source: z
      .string()
      .trim()
      .min(1)
      .refine((s) => !WEB_ADDRESS.test(s) || URL.canParse(s), { error: 'starts like a web address but is not a valid one: write https://host/path or a repo path' }),
    // An article anchor or inspect-block id for the card's "Read more" link.
    more: z.string().trim().min(1).optional(),
  })
  .strict();

export type ConceptFrontmatter = z.infer<typeof conceptSchema>;
