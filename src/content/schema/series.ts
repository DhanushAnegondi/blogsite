import { z } from 'zod';

// A member is a published-or-draft Article file (`slug`) or a title announced before it exists (`planned`).
const member = z.union([z.object({ slug: z.string().min(1) }).strict(), z.object({ planned: z.string().min(1) }).strict()], {
  error: 'is not a member: write { slug: <file name in content/writing> } for a written piece or { planned: <title> } for an unwritten one, with no other key',
});

export const STOCKS = ['orange', 'lime', 'cyan', 'mustard'] as const;

export const seriesSchema = z
  .object({
    title: z.string().min(1),
    description: z.string().min(1),
    call_letters: z.string().regex(/^[A-Z]{3}$/, 'must be 3 capital letters'),
    stock: z.enum(STOCKS),
    members: z.array(member),
  })
  .strict();

export type SeriesFrontmatter = z.infer<typeof seriesSchema>;
export type SeriesMember = SeriesFrontmatter['members'][number];
export type Stock = (typeof STOCKS)[number];
