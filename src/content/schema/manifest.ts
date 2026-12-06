/**
 * The cover manifest (content/covers/manifest.json): every outside image a cover or QSL card may use, and what we
 * know about the right to use it (E05-REQ-09, E05-REQ-13). Read by the art scripts at author time, so this file
 * imports only zod and uses relative .ts imports (AD-9: Node type stripping, no enums).
 *
 * rights: `cleared` is the only value that lets the generator read the image. `pending` is "not looked at yet" or
 * "no reuse right shown", `style-only` is a reference we copy the look of and never embed (taste.md).
 * licence: Flickr photos (myQSL, QSL cards) are "All rights reserved" unless the photo says otherwise, so a Flickr
 * entry also needs `licence: checked` (we read the photo's licence and it allows reuse), with its name in `licence_name`.
 */
import { z } from 'zod';

export const FILL_NAMES = ['lilac', 'orange', 'pink', 'lime', 'cyan', 'butter', 'violet', 'red', 'mustard'] as const;
export type FillName = (typeof FILL_NAMES)[number];

const entrySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lower-case words joined by hyphens'),
    title: z.string().min(1),
    source: z.enum(['newberry', 'flickr', 'own']),
    url: z.url(),
    file: z.string().min(1), // image file name inside assets/covers/ (local, untracked)
    credit: z.string().min(1).optional(),
    rights: z.enum(['cleared', 'pending', 'style-only']),
    licence: z.enum(['checked', 'unchecked']).optional(),
    licence_name: z.string().min(1).optional(),
    fill: z.enum(FILL_NAMES).optional(), // the one taste.md fill this image's cover may use besides ink, cream and the stock
  })
  .strict();

export type CoverEntry = z.infer<typeof entrySchema>;

const where = (id: unknown, index: number) => (typeof id === 'string' && id ? `"${id}"` : `#${index + 1}`);

/** Parse the manifest text. Every error names the entry (by id, else by position) and the field. */
export function parseManifest(text: string, file = 'content/covers/manifest.json'): CoverEntry[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error(`${file}: not valid JSON (${(e as Error).message})`);
  }
  const list = (json as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(list)) throw new Error(`${file}: expected { "entries": [ ... ] }`);
  const seen = new Set<string>();
  return list.map((raw, i) => {
    const id = (raw as { id?: unknown } | null)?.id;
    const parsed = entrySchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(`${file}: entry ${where(id, i)}, field "${issue.path.join('.') || 'entry'}": ${issue.message}`);
    }
    if (seen.has(parsed.data.id)) throw new Error(`${file}: entry "${parsed.data.id}" appears twice`);
    seen.add(parsed.data.id);
    return parsed.data;
  });
}

/** The rights gate: null when the entry may be used, else the reason it may not. Pure, so a test can hit every branch. */
export function whyRefused(entry: CoverEntry): string | null {
  if (entry.rights !== 'cleared') {
    return `rights is "${entry.rights}", not "cleared": record where the right to reuse it was checked, or leave the entry out`;
  }
  if (entry.source === 'flickr' && entry.licence !== 'checked') {
    return `it is a Flickr photo and its licence is not "checked": read the photo's licence, then set licence to "checked" and licence_name to its name`;
  }
  return null;
}
