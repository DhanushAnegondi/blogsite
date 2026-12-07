// AD-4: the one MDX compile. E01 creates it with remark-gfm and rehypeHeadingIds; E02 adds remarkCodeMorph and
// remarkConcepts before rehypeHeadingIds (chain order: gfm, code-morph, concepts, heading ids).
import { evaluate } from '@mdx-js/mdx';
import type { MDXContent } from 'mdx/types';
import { createElement, type ReactNode } from 'react';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import { mdxComponents } from '../../components/mdx/map';
import { deriveFromBody, type Heading } from '../headings';
import rehypeHeadingIds from './rehype-heading-ids';
import remarkCodeMorph, { type CodeMorphStep } from './remark-code-morph';
import remarkConcepts from './remark-concepts';

/**
 * Until the map holds the code-morph component (#51), a CodeMorph node renders its last step (the final code, as the
 * reduced-motion state does) as plain text, still without a `pre` (INV-16). The map entry wins once it exists; #51
 * deletes this.
 */
function CodeMorphPending({ steps }: { steps: CodeMorphStep[] }) {
  return createElement('code', { 'data-code-morph': '', className: 'block overflow-x-auto whitespace-pre font-mono text-code' }, steps.at(-1)!.code);
}

/** Until the map holds the concept card (#55), a concept link reads as its words, tagged with its id. #55 deletes this. */
function ConceptPending({ id, children }: { id: string; children?: ReactNode }) {
  return createElement('span', { 'data-concept': id }, children);
}

/**
 * Compiles an MDX body to a React component. Pass the Article's `headings` so the ids are the loader's; without
 * them the body is parsed here once (for a page such as /about that has no Article record). `file` names the source
 * in build errors (a bad code fence reports "<file>: code fence <n> (body line <l>): ...").
 */
export async function compileMdx(
  source: string,
  headings: readonly Heading[] = deriveFromBody(source).headings,
  file?: string,
): Promise<MDXContent> {
  const { default: Content } = await evaluate(
    { value: source, path: file },
    {
      ...(runtime as object as Pick<typeof runtime, 'Fragment' | 'jsx' | 'jsxs'>),
      remarkPlugins: [remarkGfm, remarkCodeMorph, remarkConcepts],
      rehypePlugins: [[rehypeHeadingIds, { headings }]],
      useMDXComponents: () => ({ CodeMorph: CodeMorphPending, Concept: ConceptPending, ...mdxComponents }),
    },
  );
  return Content;
}
