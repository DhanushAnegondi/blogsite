// AD-4: gives every h2/h3 the id the loader already made for it. Ids are read from `headings` by order, never
// slugged again here, so the anchor in the page and the hit in the search index cannot differ.
import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';
import type { Heading } from '../headings';

export type RehypeHeadingIdsOptions = { headings: readonly Heading[] };

const DEPTH: Record<string, 2 | 3 | undefined> = { h2: 2, h3: 3 };

// remark-gfm appends `<h2 id="footnote-label" class="sr-only">Footnotes</h2>` after the body when a footnote exists.
// It is not in the loader's list and the footnote links point at its id, so it is neither counted nor re-id'd.
const FOOTNOTE_LABEL_ID = 'footnote-label';

export default function rehypeHeadingIds({ headings }: RehypeHeadingIdsOptions) {
  return (tree: Root): void => {
    let next = 0;
    visit(tree, 'element', (node: Element) => {
      const depth = DEPTH[node.tagName];
      if (!depth) return;
      if (depth === 2 && node.properties.id === FOOTNOTE_LABEL_ID) return;
      const expected = headings[next];
      if (!expected || expected.depth !== depth) {
        throw new Error(`MDX heading ${next + 1} is an h${depth} but the loader's headings list holds ${expected ? `an h${expected.depth}` : 'nothing'} there`);
      }
      node.properties.id = expected.id;
      next += 1;
    });
    if (next !== headings.length) {
      throw new Error(`MDX holds ${next} h2/h3 headings but the loader's headings list holds ${headings.length}`);
    }
  };
}
