// AD-4: one mdast parse per MDX body gives the h2/h3 headings (with ids), the prose text and the word count.
// The compile's rehypeHeadingIds reads the same `headings`, so anchors (E02) and search hits (E03) cannot drift.
import { createProcessor } from '@mdx-js/mdx';
import type { Root, RootContent } from 'mdast';
import GithubSlugger, { slug } from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';

export type Heading = { depth: 2 | 3; id: string; text: string };
/** `line` is the heading's own line in `proseText.split('\n')`, or -1 when it has no text and so no line (issue 178). */
type LocatedHeading = Heading & { line: number };
export type Derived = { headings: LocatedHeading[]; proseText: string; wordCount: number };

// Same syntax extensions as the compile (remark-gfm), so a table parses the same way here and there.
const parser = createProcessor({ remarkPlugins: [remarkGfm] });

// Nodes that hold no prose. `code` is the fenced/indented block; inline code stays, it is read inside the sentence.
// `image` is skipped as a whole so its alt text does not count as prose.
const NOT_PROSE = new Set(['code', 'image', 'imageReference', 'definition', 'html', 'yaml', 'toml', 'mdxjsEsm', 'mdxFlowExpression', 'mdxTextExpression']);

// Blocks whose text is one line of prose; everything else is a container to descend into.
const TEXT_BLOCKS = new Set(['paragraph', 'heading', 'tableCell']);

// The one place heading ids are made (AD-4). GitHub's slug rules via github-slugger: lower-case, punctuation dropped,
// spaces to hyphens, non-ASCII letters kept, repeats numbered `-1`, `-2` in document order.
/** A heading with no letters or digits slugs to ''; it still needs an id the anchor and the index can share. */
const EMPTY = 'section';

/** One id per heading text, unique within the list. Same input gives the same output. */
export function slugifyHeadings(texts: readonly string[]): string[] {
  const slugger = new GithubSlugger();
  return texts.map((text) => slugger.slug(slug(text) ? text : EMPTY)); // test emptiness statelessly: slugger.slug('') would still be counted
}

const isWord = (token: string): boolean => /[\p{L}\p{N}]/u.test(token); // a lone dash or bullet is not a word

export function deriveFromBody(body: string): Derived {
  const tree = parser.parse(body) as Root;

  const found: { depth: 2 | 3; text: string; line: number }[] = [];
  const lines: string[] = [];

  const walk = (node: RootContent | Root): void => {
    if (NOT_PROSE.has(node.type)) return;
    if (TEXT_BLOCKS.has(node.type)) {
      const text = textOf(node);
      if (node.type === 'heading' && (node.depth === 2 || node.depth === 3)) found.push({ depth: node.depth, text, line: text ? lines.length : -1 });
      if (text) lines.push(text);
      return;
    }
    if ('children' in node) node.children.forEach((child) => walk(child as RootContent));
  };
  walk(tree);

  const ids = slugifyHeadings(found.map((h) => h.text));
  const proseText = lines.join('\n');
  const wordCount = proseText.split(/\s+/).filter(isWord).length;
  return { headings: found.map((h, i) => ({ ...h, id: ids[i] })), proseText, wordCount };
}

const textOf = (node: RootContent | Root): string => toString(withoutNonProse(node)).replace(/\s+/g, ' ').trim();

/** A copy of the node without image and expression children, so `toString` reads only prose. */
function withoutNonProse<T extends RootContent | Root>(node: T): T {
  if (!('children' in node)) return node;
  const children = (node.children as RootContent[]).filter((c) => !NOT_PROSE.has(c.type)).map((c) => withoutNonProse(c));
  return { ...node, children } as T;
}
