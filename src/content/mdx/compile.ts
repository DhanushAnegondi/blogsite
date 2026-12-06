// AD-4: the one MDX compile. E01 creates it with remark-gfm and rehypeHeadingIds; E02 adds remarkCodeMorph and
// remarkConcepts before rehypeHeadingIds (chain order: gfm, code-morph, concepts, heading ids).
import { evaluate } from '@mdx-js/mdx';
import type { MDXContent } from 'mdx/types';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import { mdxComponents } from '../../components/mdx/map';
import { deriveFromBody, type Heading } from '../headings';
import rehypeHeadingIds from './rehype-heading-ids';
import remarkCodeMorph, { type CodeMorphStep } from './remark-code-morph';

/**
 * Until the map holds the code-morph component (#51), CodeMorph nodes render their code as plain text, still without
 * a `pre` (INV-16). The map entry wins as soon as it exists; #51 deletes this.
 */
function CodeMorphPending({ steps }: { steps: CodeMorphStep[] }) {
  return createElement(
    'div',
    { 'data-code-morph': '' },
    steps.map((s, i) => createElement('code', { key: i, className: 'block overflow-x-auto whitespace-pre font-mono text-code' }, s.code)),
  );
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
      remarkPlugins: [remarkGfm, remarkCodeMorph],
      rehypePlugins: [[rehypeHeadingIds, { headings }]],
      useMDXComponents: () => ({ CodeMorph: CodeMorphPending, ...mdxComponents }),
    },
  );
  return Content;
}
