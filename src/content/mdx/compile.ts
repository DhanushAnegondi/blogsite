// AD-4: the one MDX compile. E01 creates it with remark-gfm and rehypeHeadingIds; E02 adds remarkCodeMorph and
// remarkConcepts before rehypeHeadingIds (chain order: gfm, code-morph, concepts, heading ids).
import { evaluate } from '@mdx-js/mdx';
import type { MDXContent } from 'mdx/types';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import { mdxComponents } from '../../components/mdx/map';
import { deriveFromBody, type Heading } from '../headings';
import rehypeHeadingIds from './rehype-heading-ids';

/**
 * Compiles an MDX body to a React component. Pass the Article's `headings` so the ids are the loader's; without
 * them the body is parsed here once (for a page such as /about that has no Article record).
 */
export async function compileMdx(source: string, headings: readonly Heading[] = deriveFromBody(source).headings): Promise<MDXContent> {
  const { default: Content } = await evaluate(source, {
    ...(runtime as object as Pick<typeof runtime, 'Fragment' | 'jsx' | 'jsxs'>),
    remarkPlugins: [remarkGfm],
    rehypePlugins: [[rehypeHeadingIds, { headings }]],
    useMDXComponents: () => mdxComponents,
  });
  return Content;
}
